// ステータス・操作履歴の表示名（設計：docs/処理側_設計案.md §2, §4）

export const STATUS_LABELS = {
  Pending: '申請中',
  pending: '申請中',
  '保留中': '申請中',
  New: '申請中',
  RESUBMITTED: '再提出済み',
  RETURNED_FOR_CORRECTION: '差戻し',
  REJECTED: '却下',
  APPROVED_FOR_PAYMENT: '未処理',
  Processing: '処理中',
  processing: '処理中',
  Completed: '完了',
  completed: '完了',
  ON_HOLD: '保留',
  CANCELLED: '取消'
};

export const getStatusLabel = (status) => STATUS_LABELS[status] || status || '—';

export const PROCESSING_STATUS_LABELS = {
  PENDING: '未処理',
  IN_PROGRESS: '処理中',
  DONE: '完了',
  ON_HOLD: '保留',
  CANCELLED: '取消'
};

export const AUDIT_ACTION_LABELS = {
  CREATE: '登録',
  UPDATE: '編集',
  AMOUNT_CHANGE: '金額変更',
  ATTACHMENT_ADD: '添付追加',
  ATTACHMENT_REMOVE: '添付削除',
  RETURN: '差戻し',
  REJECT: '却下',
  APPROVE: '承認',
  STATUS_CHANGE: 'ステータス変更',
  HOLD: '保留',
  RESUME: '保留解除',
  SETTLEMENT: '精算処理',
  COLLECTION: '回収処理',
  CANCEL: '取消',
  DELETE: '削除'
};

export const getAuditActionLabel = (action) => AUDIT_ACTION_LABELS[action] || action;

const AUDIT_FIELD_LABELS = {
  status: 'ステータス',
  expense_amount: '処理金額',
  actual_amount: '実費',
  limit_amount: '上限',
  total_expense: '合計',
  total_expense_amount: '合計',
  final_total_amount: '最終合計',
  monthly_deduction: '月額天引き',
  expense_type: '種別',
  payment_process_type: '処理区分',
  payment_process_types: '処理区分',
  advancer_category: '立替者区分',
  bearing_party: '負担先',
  payer_name: '立替者',
  target_category: '対象区分',
  target_name: '対象',
  occurrence_date: '発生日',
  remark: '備考',
  remarks: '備考',
  files: 'ファイル',
  doneAmount: '済み額',
  remainingAmount: '残額',
  processedDate: '処理日',
  targetMonth: '対象月',
  note: '備考',
  handler: '担当',
  method: '方法',
  paidTerms: '支払済み回数',
  amount: '金額',
  installments: '分割明細',
  farmInvoice: '派遣先請求・控除',
  resignation: '退職時の天引き',
  // 派遣先請求・控除（1-12）の項目
  partnerId: '派遣先ID',
  partnerName: '派遣先・農家',
  invoiceMonth: '対象請求月',
  staffId: 'スタッフID',
  staffName: '対象スタッフ',
  deductionReason: '控除理由',
  invoiceText: '請求書への表示内容',
  // 退職時の天引き（1-11）の項目
  resignationId: '退職データ',
  finalPayDate: '最終給与日',
  consentDate: '本人同意日',
  pledgeFile: '天引き誓約書',
  confirmedBy: '確認者',
  collectibleInFinalPay: '最終給与で回収できるか',
  uncollectibleAmount: '回収できない金額',
  uncollectedAction: '未回収のときの対応',
  uncollectedNote: '対応のメモ'
};

export const getAuditFieldLabel = (key) => AUDIT_FIELD_LABELS[key] || key;
