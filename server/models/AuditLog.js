import mongoose from 'mongoose';

// 操作履歴（要件定義 1-21）。追記のみ：更新・削除の API は作らない。
// 設計：docs/処理側_設計案.md §4

export const AUDIT_ACTIONS = [
  'CREATE', // 登録
  'UPDATE', // 編集
  'AMOUNT_CHANGE', // 金額変更
  'ATTACHMENT_ADD', // 添付追加
  'ATTACHMENT_REMOVE', // 添付削除
  'RETURN', // 差戻し
  'REJECT', // 却下
  'APPROVE', // 承認
  'STATUS_CHANGE', // ステータス変更
  'HOLD', // 保留
  'RESUME', // 保留解除
  'SETTLEMENT', // 精算処理
  'COLLECTION', // 回収処理
  'CANCEL', // 取消
  'DELETE' // 削除（admin・申請中のみ）
];

const auditLogSchema = new mongoose.Schema({
  target: {
    kind: { type: String, enum: ['case', 'claim', 'processing'], required: true },
    id: { type: String, required: true },
    code: { type: String, default: '' } // case_id / claim_id
  },
  sourceId: { type: String, default: '' }, // 処理の履歴でも案件ごとにまとめて引けるように、案件の _id を入れる
  action: { type: String, enum: AUDIT_ACTIONS, required: true },
  actor: {
    id: { type: String, default: '' },
    username: { type: String, default: '' },
    role: { type: String, default: '' }
  },
  at: { type: Date, default: Date.now },
  before: { type: Object, default: undefined },
  after: { type: Object, default: undefined },
  comment: { type: String, default: '' }
}, { versionKey: false });

auditLogSchema.index({ sourceId: 1, at: -1 });
auditLogSchema.index({ 'target.kind': 1, 'target.id': 1, at: -1 });

export default mongoose.model('AuditLog', auditLogSchema);
