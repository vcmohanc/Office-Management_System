import express from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import ProcessingItem from '../models/ProcessingItem.js';
import Case from '../models/Case.js';
import Claim from '../models/Claim.js';
import { requirePermission } from '../utils/permissions.js';
import { writeAudit, diffFields } from '../utils/audit.js';
import Resignation from '../models/Resignation.js';
import Option from '../models/Option.js';
import { recalcItem, syncSourceStatus, METHOD_LABELS, AUTO_DONE_METHODS, FARM_INVOICE_METHODS, RESIGNATION_METHODS, CANCELLED, ON_HOLD } from '../utils/processing.js';

// 処理（精算・回収）の一覧と更新。設計：docs/処理側_設計案.md §1, §3-1
const router = express.Router();

const MODELS = { case: Case, claim: Claim };

// Case / Claim の _id は Mixed（ObjectId と文字列が混在）なので両方で探す
const byIdQuery = (id) => (mongoose.Types.ObjectId.isValid(id)
  ? { $or: [{ _id: new mongoose.Types.ObjectId(id) }, { _id: id }] }
  : { _id: id });

const idsQuery = (ids) => {
  const values = [];
  for (const id of ids) {
    values.push(id);
    if (mongoose.Types.ObjectId.isValid(id)) values.push(new mongoose.Types.ObjectId(id));
  }
  return { _id: { $in: values } };
};

const SOURCE_FIELDS = {
  case: 'case_id staff_name staff_id expense_type payment_process_type expense_amount actual_amount limit_amount status target_name target_category partner_name branch_farm_name payer_name advancer_category bearing_party occurrence_date expense_period_start installment_requested installment_memo',
  claim: 'claim_id full_name staff_id expense_type payment_process_types expense_amount actual_amount limit_amount status target_name target_category partner_name branch_farm_name payer_name advancer_category bearing_party occurrence_date expense_period_start installment_requested installment_memo'
};

/** 一覧に出す案件側の情報（対象・種別・実費・処理金額など） */
function summarizeSource(kind, doc) {
  if (!doc) return null;
  const isClaim = kind === 'claim';
  return {
    code: isClaim ? doc.claim_id : doc.case_id,
    staffName: (isClaim ? doc.full_name : doc.staff_name) || '',
    staffId: doc.staff_id || '',
    expenseType: doc.expense_type || '',
    processType: (isClaim ? doc.payment_process_types : doc.payment_process_type) || '',
    actualAmount: doc.actual_amount ?? doc.expense_amount ?? null,
    expenseAmount: doc.expense_amount ?? null,
    limitAmount: doc.limit_amount ?? null,
    status: doc.status || '',
    targetName: doc.target_name || '',
    targetCategory: doc.target_category || '',
    partnerName: doc.partner_name || doc.branch_farm_name || '',
    advancer: doc.payer_name || doc.advancer_category || '',
    bearer: doc.bearing_party || '',
    occurrenceDate: doc.occurrence_date || doc.expense_period_start || null,
    installmentRequested: Boolean(doc.installment_requested),
    installmentMemo: doc.installment_memo || ''
  };
}

router.get('/', requirePermission('VIEW_PROCESSING'), async (req, res) => {
  try {
    const query = {};
    if (req.query.status) query.status = { $in: String(req.query.status).split(',') };
    if (req.query.kind) query.kind = req.query.kind;
    if (req.query.targetMonth) query.targetMonth = req.query.targetMonth;
    if (req.query.includeCancelled !== 'true' && !req.query.status) query.status = { $ne: CANCELLED };
    const items = await ProcessingItem.find(query).sort({ targetMonth: 1, createdAt: -1 }).limit(2000).lean();

    // 案件側の情報をまとめて取ってくっつける
    const sources = {};
    for (const kind of ['case', 'claim']) {
      const ids = [...new Set(items.filter(i => i.source.kind === kind).map(i => i.source.id))];
      if (!ids.length) continue;
      const docs = await MODELS[kind].find(idsQuery(ids)).select(SOURCE_FIELDS[kind]).lean();
      for (const d of docs) sources[`${kind}:${String(d._id)}`] = summarizeSource(kind, d);
    }
    const rows = items.map(i => ({ ...i, sourceInfo: sources[`${i.source.kind}:${i.source.id}`] || null }));
    res.json({ items: rows, methodLabels: METHOD_LABELS });
  } catch (error) {
    console.error('Error listing processing items:', error);
    res.status(500).json({ message: '処理一覧の取得に失敗しました' });
  }
});

// ── 立替一覧（要件定義 1-15・1-16）と CSV 3種類（1-19）用のデータ。設計：§3-2, §3-4 ──
const LEDGER_FIELDS = {
  case: `${SOURCE_FIELDS.case} registered_by partner_id receipts attachments settlement_method collection_method statusBeforeHold statusBeforeCancel createdAt updatedAt`,
  claim: `${SOURCE_FIELDS.claim} registered_by partner_id bill_receipt_url attachments settlement_method collection_method statusBeforeHold statusBeforeCancel createdAt updatedAt`
};
const ITEM_FIELDS = 'source sourceCode kind method partyType partyName plannedAmount doneAmount remainingAmount targetMonth processedDate handler status autoCompleted installments farmInvoice resignation note updatedAt';

/** 添付ファイルと書類の種類（receipts / bill_receipt_url と attachments の重複を除く） */
function attachmentList(kind, doc) {
  const files = new Map();
  for (const a of doc.attachments || []) if (a?.file) files.set(a.file, a.docType || '');
  for (const f of (kind === 'claim' ? doc.bill_receipt_url : doc.receipts) || []) if (f && !files.has(f)) files.set(f, '');
  return [...files].map(([file, docType]) => ({ file, docType }));
}

router.get('/ledger', requirePermission('VIEW_PROCESSING'), async (req, res) => {
  try {
    const includeCancelled = req.query.includeCancelled === 'true';
    const statusQuery = includeCancelled ? {} : { status: { $ne: CANCELLED } };
    const [cases, claims, types, items] = await Promise.all([
      Case.find(statusQuery).select(LEDGER_FIELDS.case).sort({ createdAt: -1 }).limit(5000).lean(),
      Claim.find(statusQuery).select(LEDGER_FIELDS.claim).sort({ createdAt: -1 }).limit(5000).lean(),
      Option.find({ type: 'ExpenseType' }).select('value label requireReceipt').lean(),
      ProcessingItem.find(includeCancelled ? {} : { status: { $ne: CANCELLED } }).select(ITEM_FIELDS).lean()
    ]);
    const receiptRequired = new Set(types.filter(t => t.requireReceipt).flatMap(t => [t.value, t.label]));
    const itemsBySource = {};
    for (const item of items) {
      const key = `${item.source.kind}:${item.source.id}`;
      (itemsBySource[key] ||= []).push(item);
    }
    const toRow = (kind) => (doc) => {
      const attachments = attachmentList(kind, doc);
      return {
        id: String(doc._id),
        isClaim: kind === 'claim',
        ...summarizeSource(kind, doc),
        payerName: doc.payer_name || '',
        advancerCategory: doc.advancer_category || '',
        partnerId: doc.partner_id || '',
        registeredBy: doc.registered_by || '',
        settlementMethod: doc.settlement_method || '',
        collectionMethod: doc.collection_method || '',
        statusBeforeHold: doc.statusBeforeHold || '',
        attachments,
        attachmentCount: attachments.length,
        receiptRequired: receiptRequired.has(doc.expense_type),
        createdAt: doc.createdAt || null,
        updatedAt: doc.updatedAt || doc.createdAt || null,
        items: itemsBySource[`${kind}:${String(doc._id)}`] || []
      };
    };
    const rows = [...cases.map(toRow('case')), ...claims.map(toRow('claim'))];
    res.json({ rows, methodLabels: METHOD_LABELS });
  } catch (error) {
    console.error('Error building case ledger:', error);
    res.status(500).json({ message: '立替一覧の取得に失敗しました' });
  }
});

/** 更新できる処理か確認して、処理と案件を返す。だめなら { error: [code, message] } */
async function loadEditable(itemId) {
  if (!mongoose.Types.ObjectId.isValid(itemId)) return { error: [404, '処理が見つかりません'] };
  const item = await ProcessingItem.findById(itemId);
  if (!item) return { error: [404, '処理が見つかりません'] };
  if (item.status === CANCELLED) return { error: [409, '取消済みの処理は変更できません'] };
  const source = await MODELS[item.source.kind].findOne(byIdQuery(item.source.id));
  if (source && (source.status === CANCELLED || source.status === ON_HOLD)) {
    return { error: [409, '案件が取消・保留中のため処理を更新できません'] };
  }
  return { item, source };
}

const AUDIT_KEYS = ['doneAmount', 'remainingAmount', 'status', 'processedDate', 'targetMonth', 'note', 'handler', 'method', 'installments', 'resignation', 'farmInvoice'];

const installmentView = (list) => (list || []).map(i => ({ month: i.month, amount: i.amount, doneAmount: i.doneAmount, status: i.status }));

/** 保存後：操作履歴を書き、案件のステータスを付け直す */
async function finishItemUpdate({ item, source, before, req, comment = '' }) {
  const beforeView = { ...before, installments: installmentView(before.installments) };
  const afterObj = item.toObject();
  const afterView = { ...afterObj, installments: installmentView(afterObj.installments) };
  const diff = diffFields(beforeView, afterView, AUDIT_KEYS);
  if (diff.keys.length) {
    await writeAudit({
      kind: 'processing', id: item._id, code: item.sourceCode, sourceId: item.source.id,
      action: item.kind === 'settlement' ? 'SETTLEMENT' : 'COLLECTION', req,
      before: diff.before, after: diff.after, comment
    });
  }
  let sourceStatus = source?.status;
  if (source) {
    const previousStatus = source.status;
    const changedTo = await syncSourceStatus(source, item.source.kind);
    if (changedTo) {
      sourceStatus = changedTo;
      await writeAudit({ kind: item.source.kind, id: source._id, code: item.sourceCode, action: 'STATUS_CHANGE', req, before: { status: previousStatus }, after: { status: changedTo }, comment: '処理の状態から自動更新' });
    }
  }
  return sourceStatus;
}

const monthRe = /^\d{4}-(0[1-9]|1[0-2])$/;
const patchSchema = z.object({
  doneAmount: z.number().finite().optional(),
  status: z.enum(['PENDING', 'DONE', 'ON_HOLD']).optional(),
  processedDate: z.string().max(40).optional().nullable(),
  targetMonth: z.string().regex(monthRe).optional().or(z.literal('')),
  note: z.string().max(2000).optional(),
  handler: z.string().max(100).optional(),
  method: z.string().max(50).optional()
});

router.patch('/:id', requirePermission('UPDATE_PROCESSING'), async (req, res) => {
  try {
    const parsed = patchSchema.safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ message: '入力内容を確認してください', errors: parsed.error.issues });
    const data = parsed.data;

    const { item, source, error } = await loadEditable(req.params.id);
    if (error) return res.status(error[0]).json({ message: error[1] });
    if (data.method && !METHOD_LABELS[item.kind][data.method]) return res.status(400).json({ message: '方法の値が正しくありません' });
    if (data.doneAmount !== undefined && item.installments.length) {
      return res.status(400).json({ message: '分割の処理は、明細ごとに済みにしてください' });
    }

    const before = item.toObject();
    if (data.method !== undefined) {
      item.method = data.method;
      item.autoCompleted = AUTO_DONE_METHODS.includes(data.method);
    }
    if (data.targetMonth !== undefined) item.targetMonth = data.targetMonth;
    if (data.note !== undefined) item.note = data.note;
    if (data.handler !== undefined) item.handler = data.handler;
    if (data.processedDate !== undefined) item.processedDate = data.processedDate ? new Date(data.processedDate) : undefined;
    if (data.doneAmount !== undefined) item.doneAmount = data.doneAmount;

    if (data.status === 'ON_HOLD') {
      item.status = ON_HOLD;
    } else if (data.status === 'PENDING') {
      if (item.status === ON_HOLD) item.status = 'PENDING'; // 保留解除：金額から状態を付け直す
      else if (data.doneAmount === undefined && !item.installments.length) item.doneAmount = 0; // 未処理に戻す
    } else if (data.status === 'DONE' && !item.installments.length && data.doneAmount === undefined) {
      item.doneAmount = item.plannedAmount;
    }
    if (item.status !== ON_HOLD && (data.doneAmount !== undefined || data.status === 'DONE') && data.processedDate === undefined) {
      item.processedDate = new Date();
    }
    if (!item.handler) item.handler = req.user.username || '';
    recalcItem(item);
    await item.save();

    const sourceStatus = await finishItemUpdate({ item, source, before, req, comment: data.note || '' });
    res.json({ item, sourceStatus });
  } catch (error) {
    console.error('Error updating processing item:', error);
    res.status(500).json({ message: '処理の更新に失敗しました' });
  }
});

// 分割明細を組む（要件定義 1-10）。合計は処理予定額と一致させる。済みの明細は消したり金額を変えたりできない
const installmentsSchema = z.object({
  rows: z.array(z.object({
    _id: z.string().max(40).optional(),
    month: z.string().regex(monthRe),
    amount: z.number().finite().positive(),
    note: z.string().max(500).optional()
  })).max(60)
});

router.put('/:id/installments', requirePermission('UPDATE_PROCESSING'), async (req, res) => {
  try {
    const parsed = installmentsSchema.safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ message: '分割明細の入力内容を確認してください（月と金額は必須です）', errors: parsed.error.issues });
    const { rows } = parsed.data;

    const { item, source, error } = await loadEditable(req.params.id);
    if (error) return res.status(error[0]).json({ message: error[1] });
    if (!item.installments.length && item.doneAmount !== 0) {
      return res.status(409).json({ message: 'すでに処理済みの金額があるため、分割を組めません' });
    }

    const existingById = new Map(item.installments.map(i => [String(i._id), i]));
    for (const done of item.installments.filter(i => i.status !== 'PENDING')) {
      const row = rows.find(r => r._id === String(done._id));
      if (!row || row.amount !== done.amount || row.month !== done.month) {
        return res.status(409).json({ message: `${done.month} の明細は処理済みのため、変更・削除できません` });
      }
    }

    const months = rows.map(r => r.month);
    if (new Set(months).size !== months.length) return res.status(400).json({ message: '同じ月が2回入っています' });
    const total = rows.reduce((s, r) => s + r.amount, 0);
    if (rows.length && Math.abs(total - item.plannedAmount) > 0.5) {
      return res.status(400).json({ message: `分割の合計（¥${total.toLocaleString()}）が処理予定額（¥${item.plannedAmount.toLocaleString()}）と一致しません。差額 ¥${(item.plannedAmount - total).toLocaleString()}` });
    }

    const before = item.toObject();
    item.installments = rows
      .slice()
      .sort((a, b) => a.month.localeCompare(b.month))
      .map(r => {
        const old = r._id ? existingById.get(r._id) : null;
        if (old && old.status !== 'PENDING') return old;
        return { ...(old ? { _id: old._id } : {}), month: r.month, amount: r.amount, doneAmount: 0, status: 'PENDING', note: r.note ?? old?.note ?? '' };
      });
    if (!item.installments.length) item.doneAmount = 0;
    if (item.installments.length) item.targetMonth = item.installments[0].month;
    if (!item.handler) item.handler = req.user.username || '';
    recalcItem(item);
    await item.save();

    const sourceStatus = await finishItemUpdate({ item, source, before, req, comment: rows.length ? `分割 ${rows.length} 回` : '分割を解除' });
    res.json({ item, sourceStatus });
  } catch (error) {
    console.error('Error saving installments:', error);
    res.status(500).json({ message: '分割明細を保存できませんでした' });
  }
});

// 分割明細の1か月分を更新（済み・未処理・スキップ）
const installmentPatchSchema = z.object({
  status: z.enum(['PENDING', 'DONE', 'SKIPPED']),
  doneAmount: z.number().finite().min(0).optional(),
  processedDate: z.string().max(40).optional().nullable(),
  note: z.string().max(500).optional()
});

router.patch('/:id/installments/:instId', requirePermission('UPDATE_PROCESSING'), async (req, res) => {
  try {
    const parsed = installmentPatchSchema.safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ message: '入力内容を確認してください', errors: parsed.error.issues });
    const data = parsed.data;

    const { item, source, error } = await loadEditable(req.params.id);
    if (error) return res.status(error[0]).json({ message: error[1] });
    if (item.status === ON_HOLD) return res.status(409).json({ message: '処理が保留中です' });
    const inst = item.installments.id(req.params.instId);
    if (!inst) return res.status(404).json({ message: '分割明細が見つかりません' });

    const before = item.toObject();
    inst.status = data.status;
    if (data.status === 'DONE') {
      inst.doneAmount = data.doneAmount ?? inst.amount;
      inst.processedDate = data.processedDate ? new Date(data.processedDate) : new Date();
    } else {
      inst.doneAmount = 0;
      inst.processedDate = undefined;
    }
    if (data.note !== undefined) inst.note = data.note;
    item.processedDate = inst.processedDate || item.processedDate;
    if (!item.handler) item.handler = req.user.username || '';
    recalcItem(item);
    await item.save();

    const sourceStatus = await finishItemUpdate({ item, source, before, req, comment: `${inst.month} 分を${data.status === 'DONE' ? '処理済み' : data.status === 'SKIPPED' ? 'スキップ' : '未処理'}に変更` });
    res.json({ item, sourceStatus });
  } catch (error) {
    console.error('Error updating installment:', error);
    res.status(500).json({ message: '分割明細を更新できませんでした' });
  }
});

// まとめて処理済みにする（給与締め用）。分割のある処理は指定月の明細だけ、無い処理は全額を済みにする
const bulkSchema = z.object({
  ids: z.array(z.string().max(40)).min(1).max(500),
  month: z.string().regex(monthRe).optional()
});

router.post('/bulk-done', requirePermission('UPDATE_PROCESSING'), async (req, res) => {
  try {
    const parsed = bulkSchema.safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ message: '入力内容を確認してください', errors: parsed.error.issues });
    const { ids, month } = parsed.data;

    const result = { done: 0, skipped: [] };
    for (const id of ids) {
      const { item, source, error } = await loadEditable(id);
      if (error) { result.skipped.push({ id, reason: error[1] }); continue; }
      if (item.status === 'DONE' || item.status === ON_HOLD) { result.skipped.push({ id, reason: item.status === ON_HOLD ? '保留中' : '処理済み' }); continue; }

      const before = item.toObject();
      if (item.installments.length) {
        const inst = item.installments.find(i => i.status === 'PENDING' && (!month || i.month === month));
        if (!inst) { result.skipped.push({ id, reason: `${month || ''} の未処理の明細がありません` }); continue; }
        inst.status = 'DONE';
        inst.doneAmount = inst.amount;
        inst.processedDate = new Date();
      } else {
        item.doneAmount = item.plannedAmount;
      }
      item.processedDate = new Date();
      if (!item.handler) item.handler = req.user.username || '';
      recalcItem(item);
      await item.save();
      await finishItemUpdate({ item, source, before, req, comment: 'まとめて処理済み' });
      result.done++;
    }
    res.json(result);
  } catch (error) {
    console.error('Error in bulk processing:', error);
    res.status(500).json({ message: 'まとめて処理できませんでした' });
  }
});

// ── 退職時の天引き（要件定義 1-11）────────────────────────────────────────

/** 退職時の天引きで足りない項目。誓約書が無くても保存はできる（警告だけ。お客様の確認待ち：設計案 §8） */
export function resignationWarnings(r) {
  const warnings = [];
  if (!r) return warnings;
  if (!r.pledgeFile) warnings.push('天引き誓約書が添付されていません');
  if (!r.consentDate) warnings.push('本人同意日が入力されていません');
  if (!r.confirmedBy) warnings.push('確認者が入力されていません');
  return warnings;
}

const dateOrEmpty = z.string().max(40).refine(v => !v || !Number.isNaN(new Date(v).getTime()), '日付の形式が正しくありません');
const resignationSchema = z.object({
  resignationId: z.string().max(40).optional().default(''),
  consentDate: dateOrEmpty.optional().default(''),
  pledgeFile: z.string().max(300).optional().default(''),
  confirmedBy: z.string().max(100).optional().default(''),
  collectibleInFinalPay: z.boolean().nullable().optional().default(null),
  uncollectibleAmount: z.number().finite().min(0).optional().default(0),
  uncollectedAction: z.enum(['', 'cash', 'vc_burden', 'other']).optional().default(''),
  uncollectedNote: z.string().max(1000).optional().default(''),
  note: z.string().max(2000).optional().default('')
});

const employeeStaffCode = (emp) => (emp?._id ? `ID-${String(emp._id).slice(-6).toUpperCase()}` : '');

// その処理のスタッフの退職データ（案件の staff_id は「ID-」＋社員の _id 末尾6桁。名前でも探す）
router.get('/:id/resignations', requirePermission('EDIT_RESIGNATION'), async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) return res.status(404).json({ message: '処理が見つかりません' });
    const item = await ProcessingItem.findById(req.params.id).lean();
    if (!item) return res.status(404).json({ message: '処理が見つかりません' });
    const source = await MODELS[item.source.kind].findOne(byIdQuery(item.source.id)).select('staff_id staff_name full_name').lean();
    const staffId = source?.staff_id || '';
    const staffName = (source?.staff_name || source?.full_name || '').trim();
    const list = await Resignation.find({ status: { $ne: 'キャンセル' } }).populate('employeeId', 'staffId romajiName katakanaName').sort({ createdAt: -1 }).lean();
    const matches = list.filter(r => {
      const emp = r.employeeId;
      if (!emp) return false;
      return (staffId && (staffId === employeeStaffCode(emp) || staffId === emp.staffId)) ||
        (staffName && [emp.romajiName, emp.katakanaName].filter(Boolean).some(n => n.trim() === staffName));
    }).map(r => ({
      _id: String(r._id),
      name: r.employeeId?.romajiName || r.employeeId?.katakanaName || '',
      status: r.status,
      resignationDate: r.resignationDate || null,
      lastWorkingDate: r.lastWorkingDate || null,
      finalPayDate: r.finalPayDate || null
    }));
    res.json(matches);
  } catch (error) {
    console.error('Error finding resignations:', error);
    res.status(500).json({ message: '退職データを取得できませんでした' });
  }
});

router.patch('/:id/resignation', requirePermission('EDIT_RESIGNATION'), async (req, res) => {
  try {
    const parsed = resignationSchema.safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ message: '退職時の天引きの入力内容を確認してください', errors: parsed.error.issues });
    const data = parsed.data;

    const { item, source, error } = await loadEditable(req.params.id);
    if (error) return res.status(error[0]).json({ message: error[1] });
    if (!RESIGNATION_METHODS.includes(item.method)) {
      return res.status(400).json({ message: '退職時の天引きは、給与天引きの処理にだけ登録できます' });
    }
    if (data.collectibleInFinalPay === false) {
      if (!(data.uncollectibleAmount > 0)) return res.status(400).json({ message: '最終給与で回収できない金額を入力してください' });
      if (data.uncollectibleAmount > Math.max(item.remainingAmount, 0)) {
        return res.status(400).json({ message: `回収できない金額が残額（¥${Math.max(item.remainingAmount, 0).toLocaleString()}）を超えています` });
      }
      if (!data.uncollectedAction) return res.status(400).json({ message: '未回収のときの対応を選んでください' });
    }
    if (data.resignationId && !mongoose.Types.ObjectId.isValid(data.resignationId)) {
      return res.status(400).json({ message: '退職データの指定が正しくありません' });
    }

    let finalPayDate = null;
    if (data.resignationId) {
      const r = await Resignation.findById(data.resignationId).select('finalPayDate').lean();
      if (!r) return res.status(400).json({ message: '退職データが見つかりません' });
      finalPayDate = r.finalPayDate || null;
    }

    const before = item.toObject();
    item.resignation = {
      ...data,
      consentDate: data.consentDate ? new Date(data.consentDate) : null,
      uncollectibleAmount: data.collectibleInFinalPay === false ? data.uncollectibleAmount : 0,
      uncollectedAction: data.collectibleInFinalPay === false ? data.uncollectedAction : '',
      finalPayDate
    };
    item.markModified('resignation');
    await item.save();

    const warnings = resignationWarnings(item.resignation);
    const sourceStatus = await finishItemUpdate({ item, source, before, req, comment: warnings.length ? `退職時の天引き（注意：${warnings.join('・')}）` : '退職時の天引き' });
    res.json({ item, sourceStatus, warnings });
  } catch (error) {
    console.error('Error saving resignation deduction:', error);
    res.status(500).json({ message: '退職時の天引きを保存できませんでした' });
  }
});

// ── 派遣先請求・控除（要件定義 1-12）───────────────────────────────────────

const farmInvoiceSchema = z.object({
  partnerId: z.string().max(100).optional(),
  partnerName: z.string().max(200).optional(),
  invoiceMonth: z.string().regex(monthRe).or(z.literal('')).optional(),
  staffId: z.string().max(100).optional(),
  staffName: z.string().max(200).optional(),
  amount: z.number().finite().min(0),
  deductionReason: z.string().max(1000).optional(),
  invoiceText: z.string().max(500).optional()
});

router.patch('/:id/farm-invoice', requirePermission('UPDATE_PROCESSING'), async (req, res) => {
  try {
    const parsed = farmInvoiceSchema.safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ message: '派遣先請求・控除の入力内容を確認してください', errors: parsed.error.issues });
    const data = parsed.data;

    const { item, source, error } = await loadEditable(req.params.id);
    if (error) return res.status(error[0]).json({ message: error[1] });
    if (!FARM_INVOICE_METHODS.includes(item.method)) {
      return res.status(400).json({ message: '派遣先請求・控除は「派遣先へ請求」「派遣先請求額から控除」の処理にだけ登録できます' });
    }
    // 送られた項目だけ上書きする（送らなかった項目は今の値のまま）
    const merged = { ...(item.farmInvoice || {}) };
    for (const [k, v] of Object.entries(data)) if (v !== undefined) merged[k] = v;
    if (!merged.partnerName) return res.status(400).json({ message: '対象の派遣先・農家を入力してください' });
    if (!merged.invoiceMonth) return res.status(400).json({ message: '対象請求月を入力してください' });
    if (item.method === 'invoice_deduction' && !String(merged.deductionReason || '').trim()) {
      return res.status(400).json({ message: '控除理由を入力してください' });
    }

    const before = item.toObject();
    item.farmInvoice = merged;
    item.markModified('farmInvoice');
    if (!item.targetMonth) item.targetMonth = merged.invoiceMonth;
    await item.save();

    const sourceStatus = await finishItemUpdate({ item, source, before, req, comment: item.method === 'invoice_deduction' ? '派遣先請求額から控除の内容' : '派遣先への請求の内容' });
    res.json({ item, sourceStatus });
  } catch (error) {
    console.error('Error saving farm invoice:', error);
    res.status(500).json({ message: '派遣先請求・控除を保存できませんでした' });
  }
});

export default router;
