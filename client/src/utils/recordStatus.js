// 状態・操作履歴の表示名（設計：docs/処理側_設計案.md §2, §4）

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
  STATUS_CHANGE: '状態変更',
  HOLD: '保留',
  RESUME: '保留解除',
  SETTLEMENT: '精算処理',
  COLLECTION: '回収処理',
  CANCEL: '取消',
  DELETE: '削除'
};

export const getAuditActionLabel = (action) => AUDIT_ACTION_LABELS[action] || action;

const AUDIT_FIELD_LABELS = {
  status: '状態',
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
  bearing_party: '費用負担先',
  payer_name: '立替者',
  target_category: '対象区分',
  target_name: '対象',
  occurrence_date: '発生日',
  remark: '備考',
  remarks: '備考',
  files: '添付書類',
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
  partnerName: 'クライアント',
  invoiceMonth: '対象請求月',
  staffId: 'スタッフID',
  staffName: '対象スタッフ',
  deductionReason: '控除理由',
  invoiceText: '請求書への表示内容',
  // 退職時の天引き（1-11）の項目
  consentDate: '本人同意日',
  pledgeFile: '天引き誓約書',
  confirmedBy: '確認者',
  collectibleInFinalPay: '最終給与で回収できるか',
  uncollectibleAmount: '回収できない金額',
  uncollectedAction: '未回収のときの対応',
  uncollectedNote: '対応のメモ',
  // 案件・請求の項目
  settlement_method: '精算方法',
  collection_method: '回収方法',
  type_details: '種別ごとの項目',
  additional_fields: '追加項目',
  installment_requested: '分割希望',
  installment_memo: '分割のメモ',
  expense_period_start: '期間（開始）',
  expense_period_end: '期間（終了）',
  sender: '送り元',
  recipient: '送り先',
  departure: '出発地',
  destination: '目的地',
  transport_method: '交通手段',
  payroll_month: '給与月',
  settlement_note: '精算メモ',
  month: '対象月',
  // 種別ごとの項目（expenseRules.js の TYPE_DETAIL_LABELS と同じ）
  dateUsed: '利用日',
  transportMethod: '交通手段',
  dormitoryName: '寮名',
  dormitoryStartDate: '利用開始日',
  dormitoryEndDate: '利用終了日',
  consultationDate: '診察日',
  consultationFee: '診察代',
  medicineCost: '薬代',
  itemName: '備品名',
  quantity: '数量',
  purchaseDate: '購入日',
  damageReason: '破損・故障の理由',
  hostCompany: 'クライアント',
  wifiStartDate: 'WIFI利用開始日'
};

export const getAuditFieldLabel = (key) => AUDIT_FIELD_LABELS[key] || key;
