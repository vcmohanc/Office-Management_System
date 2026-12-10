/**
 * 既存の承認済み案件・請求に、精算・回収の「処理」データを作る（docs/処理側_設計案.md §5）。
 * 何度実行しても同じ結果になる：処理がすでにある案件は飛ばす。
 *
 *   node scripts/backfillProcessing.js          … 作る
 *   node scripts/backfillProcessing.js --dry    … 件数だけ表示（書き込まない）
 *
 * - 完了（Completed）の案件 → 精算・回収とも「完了」で作る
 * - 承認済み・処理中の案件   → 立替者 × 負担先 から「未処理」で作る。台帳（SettlementPayment）で
 *                              支払い済みの分は、作業が必要な処理の済み額に入れる
 * - 申請中・差戻し・却下・保留・取消 → 作らない（承認したときに作る）
 */

import mongoose from 'mongoose';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';
import dotenv from 'dotenv';
import Case from '../models/Case.js';
import Claim from '../models/Claim.js';
import ProcessingItem from '../models/ProcessingItem.js';
import SettlementPayment from '../models/SettlementPayment.js';
import {
  ensureProcessingItems, completeOpenItems, recalcItem, deriveSourceStatus,
  isPostApproval, COMPLETED_STATUSES
} from '../utils/processing.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: resolve(__dirname, '../.env') });
dotenv.config({ path: resolve(__dirname, '../../.env') });

const MONGO_URI = process.env.MONGO_URI;
if (!MONGO_URI) { console.error('MONGO_URI が設定されていません'); process.exit(1); }

const dryRun = process.argv.includes('--dry');
const HANDLER = 'backfill';

async function paidAmountFor(doc) {
  const payments = await SettlementPayment.find({ caseId: String(doc._id) }).lean();
  return payments.reduce((sum, p) => sum + (Number(p.paidAmount) || 0), 0);
}

async function backfill(Model, kind) {
  const docs = await Model.find({}).lean(false);
  const counts = { total: docs.length, skippedNotApproved: 0, skippedExisting: 0, createdCompleted: 0, createdOpen: 0 };

  for (const doc of docs) {
    if (!isPostApproval(doc.status)) { counts.skippedNotApproved++; continue; }
    const exists = await ProcessingItem.exists({ 'source.kind': kind, 'source.id': String(doc._id) });
    if (exists) { counts.skippedExisting++; continue; }

    if (COMPLETED_STATUSES.includes(doc.status)) {
      counts.createdCompleted++;
      if (!dryRun) await completeOpenItems(doc, kind, HANDLER);
      continue;
    }

    counts.createdOpen++;
    if (dryRun) continue;
    const items = await ensureProcessingItems(doc, kind, HANDLER);
    const paid = await paidAmountFor(doc);
    const target = items.find(i => !i.autoCompleted && i.kind === 'collection') || items.find(i => !i.autoCompleted);
    if (paid > 0 && target) {
      const item = await ProcessingItem.findById(target._id);
      item.doneAmount = Math.min(paid, item.plannedAmount || paid);
      item.processedDate = new Date();
      recalcItem(item);
      await item.save();
    }
    // 案件のステータスは書き換えない（今の画面の動きを変えないため）。ずれがあればログに出す
    const fresh = await ProcessingItem.find({ 'source.kind': kind, 'source.id': String(doc._id) });
    const derived = deriveSourceStatus(fresh);
    if (derived && derived !== doc.status) {
      console.log(`  参考: ${kind} ${doc.case_id || doc.claim_id} は今 ${doc.status}、処理から見ると ${derived}`);
    }
  }
  return counts;
}

try {
  await mongoose.connect(MONGO_URI);
  console.log(dryRun ? '【確認のみ】書き込みはしません' : '処理データを作成します');
  const caseCounts = await backfill(Case, 'case');
  const claimCounts = await backfill(Claim, 'claim');
  console.log('案件（Case）:', caseCounts);
  console.log('請求（Claim）:', claimCounts);
} catch (err) {
  console.error('移行に失敗しました:', err);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
