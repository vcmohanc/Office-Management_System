import { classifyParty, determineProcessType, getProcessTypeGroup } from './expenseRules.js';

// 対象区分 (サービススタッフ / クライアント / その他)
export const TARGET_CATEGORIES = [
  { value: 'staff', label: 'サービススタッフ' },
  { value: 'farm', label: 'クライアント' },
  { value: 'other', label: 'その他' },
];

export const targetCategoryLabel = (value) =>
  TARGET_CATEGORIES.find((c) => c.value === value)?.label || '';

/**
 * 立替者 (person / farm), 対象区分 and 対象 of a case. Values the registrant has not touched
 * follow the case: 立替者 from the 立替者区分, 対象 from the 処理区分
 * (給与系 → スタッフ, 農家系 → クライアント).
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

  // スタッフ・クライアント・VC は、スタッフ情報・クライアント情報で選んだものをそのまま使う
  // （同じ人を何度も入れないため。手で入れるのは サポートスタッフ と その他 のときだけ）
  const payerAuto = advancerKind === 'STAFF' || advancerKind === 'FARM' || advancerKind === 'VC';
  // 対象は、その案件にスタッフ／クライアントが関わる（＝その情報の欄が出る）ときだけ自動にする
  const bearerKind = classifyParty(caseItem.bearingParty);
  const involves = (kind) => advancerKind === kind || bearerKind === kind;
  const targetAuto = (targetCategory === 'staff' && involves('STAFF')) || (targetCategory === 'farm' && involves('FARM'));

  return {
    payerName: payerAuto ? (defaultPayer || '') : (caseItem.payerName ?? (defaultPayer || '')),
    payerAuto,
    payerKind: advancerKind,
    targetCategory,
    targetName: targetAuto ? (defaultTarget || '') : (caseItem.targetName ?? (defaultTarget || '')),
    targetAuto,
  };
}

/**
 * クライアントを選ぶ欄をどこに出すか。
 * 立替者・対象がクライアントならその欄（'party'）、費用負担先だけがクライアントなら費用負担先の隣（'bearer'）、
 * クライアントが関わらなければ出さない（null）。
 */
export function clientPickerPlace(caseItem, ctx = {}) {
  const parties = resolveCaseParties(caseItem, ctx);
  if ((parties.payerAuto && parties.payerKind === 'FARM') || (parties.targetAuto && parties.targetCategory === 'farm')) return 'party';
  if (classifyParty(caseItem.bearingParty) === 'FARM') return 'bearer';
  return null;
}
