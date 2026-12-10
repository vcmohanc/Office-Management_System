// 差戻し・保留・取消の記録（Case / Claim 共通）。設計：docs/処理側_設計案.md §2-2
export const lifecycleSchemaFields = {
  returnReason: { type: String, default: '' }, // 差戻し理由
  returnedBy: { type: String, default: '' },
  returnedAt: { type: Date },
  holdReason: { type: String, default: '' }, // 保留理由
  heldBy: { type: String, default: '' },
  heldAt: { type: Date },
  statusBeforeHold: { type: String, default: '' },
  cancelReason: { type: String, default: '' }, // 取消理由
  cancelledBy: { type: String, default: '' }, // 取消者
  cancelledAt: { type: Date }, // 取消日時
  statusBeforeCancel: { type: String, default: '' }
};
