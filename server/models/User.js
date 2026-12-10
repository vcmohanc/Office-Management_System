import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  role: { type: String, default: 'employee' },
  tokenVersion: { type: Number, default: 0 },
  assignedPartners: [{ type: String, trim: true }],
  assignedBranches: [{ type: String, trim: true }],
  // account の担当（要件定義 1-20）。未設定は「担当あり」。設計：docs/処理側_設計案.md §6, utils/permissions.js
  duties: {
    reviewer: { type: Boolean }, // 内容確認者（差戻し・承認・編集・取消）
    payroll: { type: Boolean } // 経理・給与処理担当者（精算・回収の処理）
  },
}, { timestamps: true });

export default mongoose.model('User', userSchema);
