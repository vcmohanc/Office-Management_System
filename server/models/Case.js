import mongoose from 'mongoose';
import { lifecycleSchemaFields } from './lifecycleFields.js';

const caseSchema = new mongoose.Schema({
  _id: { type: mongoose.Schema.Types.Mixed, default: () => new mongoose.Types.ObjectId() },
  case_id: { type: String, required: true, unique: true },
  case_type: { type: String, required: true },
  staff_name: { type: String, required: true },
  staff_id: { type: String, required: true },
  location: { type: String, required: true },
  branch_farm_name: { type: String },
  partner_id: { type: String, default: '' },
  partner_name: { type: String, default: '' },
  partner_industry: { type: String, default: '' },
  hostCompany: { type: String, default: '' },
  visa_status: { type: String },
  visa_available_time: { type: Date },
  expense_type: { type: String, required: true },
  advancer_category: { type: String, required: true },
  payment_process_type: { type: String, required: true }, // Was advancerName
  bearing_party: { type: String, required: true },
  expense_amount: { type: Number, required: true },
  actual_amount: { type: Number }, // 実費 (what was paid)
  limit_amount: { type: Number }, // 上限 when MIN(実費, 上限) applied; expense_amount holds the 処理金額
  additional_fields: { type: Array, default: [] }, // 追加入力項目 of the expense type: [{ name, type, value }]
  payer_name: { type: String, default: '' }, // 立替者（個人・農家）
  target_category: { type: String, default: '' }, // 対象区分: staff / farm / other
  target_name: { type: String, default: '' }, // 対象
  installment_requested: { type: Boolean, default: false }, // 分割希望
  installment_memo: { type: String, default: '' }, // 分割希望のメモ
  attachments: { type: [{ _id: false, file: String, docType: String }], default: [] }, // 添付と書類の種類 (receipts are kept too)
  type_details: { type: Object, default: {} }, // 種別ごとの項目 (寮名・診察代・備品名・WIFIのクライアントなど)
  occurrence_date: { type: Date }, // 発生日: basis for monthly processing
  expense_period_start: { type: Date, required: true },
  expense_period_end: { type: Date, required: true },
  sender: { type: String },
  recipient: { type: String },
  departure: { type: String },
  destination: { type: String },
  transport_method: { type: String },
  receipts: [{ type: String }],
  remark: { type: String },
  total_expense: { type: Number, required: true },
  currency: { type: String, default: 'JPY' },
  previous_unsettled_balance: { type: Number, default: 0 },
  includeBalance: { type: Boolean, default: false }, // Keeping this one as it wasn't requested changed but is useful
  final_total_amount: { type: Number, required: true },
  settlement_method: { type: String, required: true },
  expected_settlement_date: { type: Date, required: true },
  collection_method: { type: String, required: true },
  installment_plan: { type: String, required: true },
  installment_count: { type: Number, required: true },
  collection_start_month: { type: String, required: true },
  monthly_deduction: { type: Number, required: true },
  payroll_month: { type: String, default: '' }, // 給与反映月 (YYYY-MM) for payroll additions
  settlement_note: { type: String, default: '' }, // 精算メモ entered at registration
  paidTerms: { type: Number, default: 0 },
  bouncedCount: { type: Number, default: 0 },
  nextPaymentDate: { type: Date },
  nextPaymentAmount: { type: Number },
  installment_records: [{
    term_number: Number,
    due_date: Date,
    amount: Number,
    status: { type: String, enum: ['PENDING', 'DEDUCTED', 'SKIPPED'], default: 'PENDING' }
  }],
  status: { type: String, default: 'Pending' },
  statusMessage: { type: String, default: '' },
  messages: [{
    text: String,
    date: Date,
    author: String,
    readBySupport: { type: Boolean, default: false }
  }],
  hasAccountNotification: { type: Boolean, default: false },
  hasSupportNotification: { type: Boolean, default: false },
  supportUpdatedFields: [{ type: String }],
  consentRecorded: { type: Boolean, default: false },
  consentDate: { type: Date },
  isHostCompanyCase: { type: Boolean, default: false },
  registered_by: { type: String, default: 'account_user' },
  registered_by_role: { type: String, default: 'account' },
  ...lifecycleSchemaFields
}, { timestamps: true });

export default mongoose.model('Case', caseSchema);
