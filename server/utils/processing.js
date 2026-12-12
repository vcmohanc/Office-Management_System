import ProcessingItem from '../models/ProcessingItem.js';
import { classifyParty } from './processType.js';
import { writeAudit } from './audit.js';

// 処理（精算・回収）の作成と、案件ステータスの自動計算。設計：docs/処理側_設計案.md §1, §2

export const METHOD_LABELS = {
  settlement: {
    salary_addition: '振込（給与上乗せ）',
    invoice_deduction: '派遣先請求額から控除',
    cash: '現金精算',
    vc_expense: 'VC経費処理',
    none: '処理不要',
    other: 'その他'
  },
  collection: {
    salary_deduction: '給与天引き',
    client_invoice: '派遣先へ請求',
    cash: '現金回収',
    vc_burden: 'VC負担',
    none: '回収不要',
    other: 'その他'
  }
};

// 作った時点で完了扱いにする方法（処理する作業が無いもの）
export const AUTO_DONE_METHODS = ['none', 'vc_burden'];

// 派遣先請求・控除（要件定義 1-12）の情報を持つ方法
export const FARM_INVOICE_METHODS = ['client_invoice', 'invoice_deduction'];
// 退職時の天引き（要件定義 1-11）の情報を持てる方法
export const RESIGNATION_METHODS = ['salary_deduction'];

// 承認後のステータス（今の値もそのまま含む）
export const POST_APPROVAL_STATUSES = [
  'APPROVED_FOR_PAYMENT', 'Approve for Payment', '支払承認', '承認済 for Payment', 'Payment 保留中',
  '処理中', 'Processing', 'processing', 'Completed', 'completed'
];
export const COMPLETED_STATUSES = ['Completed', 'completed'];
export const ON_HOLD = 'ON_HOLD';
export const CANCELLED = 'CANCELLED';

export const isPostApproval = (status) => POST_APPROVAL_STATUSES.includes(status);

const SETTLEMENT_BY_ADVANCER = { STAFF: 'salary_addition', FARM: 'invoice_deduction', SUPPORT: 'cash', VC: 'none' };
const COLLECTION_BY_BEARER = { STAFF: 'salary_deduction', FARM: 'client_invoice', VC: 'vc_burden' };

/**
 * 立替者 × 負担先 から、作る処理（精算・回収）の方法を決める。
 * 処理区分の表（グループ2）と同じ結果になる：例 農家→スタッフ = 派遣先請求額から控除 ＋ 給与天引き。
 * @returns {{ settlement: string, collection: string, advancerType: string, bearerType: string }}
 */
export function planProcessing(advancer, bearer) {
  const a = classifyParty(advancer);
  const b = classifyParty(bearer);
  if (a === 'VC' && b === 'VC') {
    return { settlement: 'vc_expense', collection: 'none', advancerType: a, bearerType: b };
  }
  return {
    settlement: SETTLEMENT_BY_ADVANCER[a] || 'other',
    collection: COLLECTION_BY_BEARER[b] || 'other',
    advancerType: a,
    bearerType: b
  };
}

/** 案件・請求に保存する精算方法・回収方法（承認時に作る処理と同じ値） */
export function plannedMethods(advancer, bearer) {
  const plan = planProcessing(advancer, bearer);
  return { settlement_method: plan.settlement, collection_method: plan.collection };
}

const monthOf = (d) => {
  if (!d) return '';
  const date = new Date(d);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
};

/** Case / Claim の共通の値を取り出す */
export function sourceInfo(doc, kind) {
  const isClaim = kind === 'claim';
  const staffName = isClaim ? doc.full_name : doc.staff_name;
  const amount = Number(doc.expense_amount ?? (isClaim ? doc.total_expense_amount : doc.total_expense) ?? 0) || 0;
  return {
    id: String(doc._id),
    code: isClaim ? doc.claim_id : doc.case_id,
    processType: isClaim ? doc.payment_process_types : doc.payment_process_type,
    staffName: staffName || '',
    amount,
    targetMonth: doc.payroll_month || doc.collection_start_month || monthOf(doc.occurrence_date || doc.expense_period_start || doc.createdAt)
  };
}

const partyNameFor = (type, doc, info, fallback) => {
  if (type === 'STAFF') return info.staffName;
  if (type === 'FARM') return doc.partner_name || doc.branch_farm_name || doc.payer_name || fallback || '';
  if (type === 'VC') return 'VC';
  return doc.payer_name || fallback || '';
};

/**
 * 処理の済み額・残額・状態を計算し直す（分割明細があれば明細の合計を使う）。保留・取消はそのまま。
 */
export function recalcItem(item) {
  if (item.installments && item.installments.length) {
    item.doneAmount = item.installments.reduce((sum, i) => sum + (Number(i.doneAmount) || 0), 0);
  }
  item.remainingAmount = (Number(item.plannedAmount) || 0) - (Number(item.doneAmount) || 0);
  if (item.status === ON_HOLD || item.status === CANCELLED) return item;
  if (item.autoCompleted) {
    item.status = 'DONE';
  } else if (item.remainingAmount <= 0 && (item.doneAmount > 0 || item.plannedAmount === 0)) {
    item.status = 'DONE';
  } else if (item.doneAmount !== 0) {
    item.status = 'IN_PROGRESS';
  } else {
    item.status = 'PENDING';
  }
  return item;
}

/**
 * 承認時に処理を作る。すでにあれば作らずに今の処理を返す（何度呼んでも同じ）。
 */
export async function ensureProcessingItems(doc, kind, handler = '') {
  const info = sourceInfo(doc, kind);
  const existing = await ProcessingItem.find({ 'source.kind': kind, 'source.id': info.id }).sort({ kind: -1 });
  if (existing.length) return existing;

  const plan = planProcessing(doc.advancer_category, doc.bearing_party);
  const rows = [
    { kind: 'settlement', method: plan.settlement, partyType: plan.advancerType, partyName: partyNameFor(plan.advancerType, doc, info, doc.advancer_category) },
    { kind: 'collection', method: plan.collection, partyType: plan.bearerType, partyName: partyNameFor(plan.bearerType, doc, info, doc.bearing_party) }
  ];

  const items = rows.map(row => {
    const autoCompleted = AUTO_DONE_METHODS.includes(row.method);
    const item = new ProcessingItem({
      farmInvoice: FARM_INVOICE_METHODS.includes(row.method) ? defaultFarmInvoice(doc, info) : undefined,
      source: { kind, id: info.id },
      sourceCode: info.code || '',
      processType: info.processType || '',
      kind: row.kind,
      method: row.method,
      partyType: row.partyType,
      partyName: row.partyName,
      plannedAmount: info.amount,
      doneAmount: 0,
      targetMonth: info.targetMonth,
      handler: autoCompleted ? '' : handler,
      autoCompleted
    });
    return recalcItem(item);
  });
  await ProcessingItem.insertMany(items);
  return items;
}

/**
 * 処理の状態から、案件のステータスを決める（設計案 §2-2）。
 * 自動で完了した処理（処理不要・VC負担）は「処理が進んだ」には数えない。
 * @returns {'Completed' | 'Processing' | 'APPROVED_FOR_PAYMENT' | null}
 */
export function deriveSourceStatus(items) {
  const active = (items || []).filter(i => i.status !== CANCELLED);
  if (!active.length) return null;
  if (active.every(i => i.status === 'DONE')) return 'Completed';
  // 保留中でも処理済み額があれば「処理が進んだ」に数える（保留で未処理に戻さない）
  const progressed = active.some(i => !i.autoCompleted && (i.status === 'DONE' || i.status === 'IN_PROGRESS' || (Number(i.doneAmount) || 0) !== 0));
  return progressed ? 'Processing' : 'APPROVED_FOR_PAYMENT';
}

/**
 * 承認後の案件だけ、処理の状態からステータスを付け直す。保留・取消・承認前の案件は変えない。
 * @returns {Promise<string|null>} the new status when it changed
 */
export async function syncSourceStatus(doc, kind) {
  if (!isPostApproval(doc.status)) return null;
  const items = await ProcessingItem.find({ 'source.kind': kind, 'source.id': String(doc._id) });
  const next = deriveSourceStatus(items);
  if (!next || next === doc.status) return null;
  doc.status = next;
  await doc.save();
  return next;
}

/**
 * 今までの「精算」「天引き」画面で案件が完了になったとき、残っている処理も完了にそろえる。
 */
export async function completeOpenItems(doc, kind, handler = '') {
  await ensureProcessingItems(doc, kind, handler);
  const items = await ProcessingItem.find({ 'source.kind': kind, 'source.id': String(doc._id), status: { $nin: ['DONE', CANCELLED] } });
  for (const item of items) {
    if (item.installments.length) {
      for (const inst of item.installments) {
        if (inst.status === 'PENDING') {
          inst.doneAmount = inst.amount;
          inst.status = 'DONE';
          inst.processedDate = new Date();
        }
      }
    } else {
      item.doneAmount = item.plannedAmount;
    }
    if (item.status === ON_HOLD) item.status = 'PENDING';
    item.processedDate = new Date();
    if (handler && !item.handler) item.handler = handler;
    recalcItem(item);
    await item.save();
  }
}

/**
 * 処理済みの分があるか（取消できるかの判定に使う）。自動で完了した処理は数えない。
 */
export function hasProcessedAmount(items) {
  return (items || []).some(i => !i.autoCompleted && i.status !== CANCELLED && (Number(i.doneAmount) || 0) !== 0);
}

/**
 * PATCH /:id/status のあと：承認なら処理を作って状態を付け直す。手で「完了」にしたら残りの処理も完了にする。
 */
export async function processingAfterStatusChange(doc, kind, status, req) {
  const handler = req?.user?.username || '';
  if (COMPLETED_STATUSES.includes(status)) {
    await completeOpenItems(doc, kind, handler);
  } else if (isPostApproval(status)) {
    await ensureProcessingItems(doc, kind, handler);
    if (status === 'APPROVED_FOR_PAYMENT') await syncSourceStatus(doc, kind);
  }
}

/**
 * 今までの「精算」「天引き」操作のあと、処理データと操作履歴をそろえる。
 * 完了になったら残りの処理も完了にする。途中なら処理を作るだけ（細かい更新は処理一覧で行う）。
 */
export async function afterLegacyProcessing(doc, kind, req, action, amount) {
  const handler = req?.user?.username || '';
  if (COMPLETED_STATUSES.includes(doc.status)) {
    await completeOpenItems(doc, kind, handler);
  } else {
    await ensureProcessingItems(doc, kind, handler);
  }
  const info = sourceInfo(doc, kind);
  await writeAudit({ kind, id: doc._id, code: info.code, action, req, after: { status: doc.status, paidTerms: doc.paidTerms, amount } });
}

/** 処理金額が変わったら、まだ処理していない処理の予定額も合わせる */
export async function syncPlannedAmount(doc, kind, previousAmount) {
  if (doc.expense_amount === previousAmount) return;
  const items = await ProcessingItem.find({ 'source.kind': kind, 'source.id': String(doc._id), status: { $ne: CANCELLED } });
  if (!items.length) return;
  for (const item of items) {
    if (item.doneAmount !== 0 || item.installments.length) continue;
    item.plannedAmount = Number(doc.expense_amount) || 0;
    recalcItem(item);
    await item.save();
  }
  await syncSourceStatus(doc, kind);
}

/** 派遣先請求・控除の初期値（案件から入れる。請求書の文言は画面側で種別の表示名から作る） */
export function defaultFarmInvoice(doc, info = sourceInfo(doc, doc.claim_id ? 'claim' : 'case')) {
  return {
    partnerId: doc.partner_id || '',
    partnerName: doc.partner_name || doc.branch_farm_name || '',
    invoiceMonth: info.targetMonth || '',
    staffId: doc.staff_id || '',
    staffName: info.staffName || '',
    amount: info.amount,
    deductionReason: '',
    invoiceText: ''
  };
}
