import Option from '../models/Option.js';

/**
 * Checks a registration against its expense type's settings in 経費設定 (費用種別マスタ):
 * 有効/無効, 金額必須, 添付書類必須 and required 追加入力項目.
 * Types without a saved option are not checked.
 * @param {object} data - validated request body
 * @param {Array} attachments - uploaded receipts of the registration
 * @returns {Promise<string|null>} error message, or null when the registration is fine
 */
export async function checkExpenseTypeRules(data, attachments) {
  const opt = await Option.findOne({ type: 'ExpenseType', value: data.expense_type }).lean();
  if (!opt) return null;

  if (opt.isActive === false) {
    return 'この経費の種類は現在使えません（経費設定で無効になっています）。';
  }
  const amount = Number(data.actual_amount ?? data.expense_amount) || 0;
  if (opt.amountRequired !== false && amount <= 0) {
    return '金額を入力してください。';
  }
  if (opt.requireReceipt && !(Array.isArray(attachments) && attachments.length > 0)) {
    return 'この経費の種類は請求書・領収書の添付が必須です。';
  }
  const values = Array.isArray(data.additional_fields) ? data.additional_fields : [];
  const requiredFields = (Array.isArray(opt.additionalFields) ? opt.additionalFields : [])
    .filter(f => f && f.required && String(f.name || '').trim());
  for (const field of requiredFields) {
    const entry = values.find(v => v && v.name === String(field.name).trim());
    if (!entry || String(entry.value ?? '').trim() === '') {
      return `「${String(field.name).trim()}」を入力してください。`;
    }
  }
  return null;
}
