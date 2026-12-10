import mongoose from 'mongoose';

// 処理（要件定義 1-7〜1-12）: 1件の立替案件（Case / Claim）にぶら下がる「立替者への精算」と「負担先からの回収」。
// 設計：docs/処理側_設計案.md §1

export const PROCESSING_KINDS = ['settlement', 'collection'];
export const PROCESSING_STATUSES = ['PENDING', 'IN_PROGRESS', 'DONE', 'ON_HOLD', 'CANCELLED'];

const installmentSchema = new mongoose.Schema({
  month: { type: String, default: '' }, // YYYY-MM
  amount: { type: Number, default: 0 },
  doneAmount: { type: Number, default: 0 },
  status: { type: String, enum: ['PENDING', 'DONE', 'SKIPPED'], default: 'PENDING' },
  processedDate: { type: Date },
  note: { type: String, default: '' }
}, { _id: true });

const processingItemSchema = new mongoose.Schema({
  source: {
    kind: { type: String, enum: ['case', 'claim'], required: true },
    id: { type: String, required: true } // String(_id) of the Case / Claim
  },
  sourceCode: { type: String, default: '' }, // case_id / claim_id（表示・検索用）
  processType: { type: String, default: '' }, // 作成時の処理区分
  kind: { type: String, enum: PROCESSING_KINDS, required: true }, // 精算 / 回収
  method: { type: String, required: true }, // 精算方法・回収方法（utils/processing.js の METHOD_LABELS）
  partyType: { type: String, default: '' }, // STAFF / FARM / VC / SUPPORT
  partyName: { type: String, default: '' },
  plannedAmount: { type: Number, default: 0 }, // 処理予定額
  doneAmount: { type: Number, default: 0 }, // 処理済み額
  remainingAmount: { type: Number, default: 0 }, // 残額
  targetMonth: { type: String, default: '' }, // 対象月 YYYY-MM
  processedDate: { type: Date }, // 処理日
  handler: { type: String, default: '' }, // 処理担当者（username）
  status: { type: String, enum: PROCESSING_STATUSES, default: 'PENDING' },
  autoCompleted: { type: Boolean, default: false }, // 処理不要・VC負担など、作成時点で完了扱いの処理
  installments: { type: [installmentSchema], default: [] }, // 分割明細（1-10）
  farmInvoice: { type: Object, default: undefined }, // 派遣先請求・控除（1-12）。段階Dで使う
  resignation: { type: Object, default: undefined }, // 退職時の天引き（1-11）。段階Dで使う
  note: { type: String, default: '' }
}, { timestamps: true });

processingItemSchema.index({ 'source.kind': 1, 'source.id': 1 });
processingItemSchema.index({ status: 1, kind: 1 });

export default mongoose.model('ProcessingItem', processingItemSchema);
