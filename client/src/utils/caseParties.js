import { classifyParty, determineProcessType, getProcessTypeGroup } from './expenseRules.js';

// 対象区分 (サービススタッフ / クライアント（農家） / その他)
export const TARGET_CATEGORIES = [
  { value: 'staff', label: 'サービススタッフ' },
  { value: 'farm', label: 'クライアント（農家）' },
  { value: 'other', label: 'その他' },
];

export const targetCategoryLabel = (value) =>
  TARGET_CATEGORIES.find((c) => c.value === value)?.label || '';

/**
 * 立替者 (person / farm), 対象区分 and 対象 of a case. Values the registrant has not touched
 * follow the case: 立替者 from the 立替者区分, 対象 from the 処理区分
 * (給与系 → スタッフ, 農家系 → クライアント（農家）).
 * @param {object} caseItem
 * @param {{ staffName?: string, partnerName?: string, userName?: string, paymentTypes?: Array }} ctx
 */
export function resolveCaseParties(caseItem, ctx = {}) {
  const advancerKind = classifyParty(caseItem.advancerCategory);
  const defaultPayer = {
    STAFF: ctx.staffName,
    FARM: ctx.partnerName,
    SUPPORT: ctx.userName,
    VC: 'VC',
  }[advancerKind] || '';

  const processType = determineProcessType(caseItem.advancerCategory, caseItem.bearingParty, ctx.paymentTypes);
  const group = getProcessTypeGroup(processType);
  const defaultCategory = processType === 'farm_deduction_salary_deduction' ? 'staff'
    : group === 'staff' ? 'staff'
    : group === 'farm' ? 'farm'
    : 'other';
  const targetCategory = caseItem.targetCategory ?? defaultCategory;
  const defaultTarget = targetCategory === 'staff' ? ctx.staffName : targetCategory === 'farm' ? ctx.partnerName : '';

  return {
    payerName: caseItem.payerName ?? (defaultPayer || ''),
    targetCategory,
    targetName: caseItem.targetName ?? (defaultTarget || ''),
  };
}
