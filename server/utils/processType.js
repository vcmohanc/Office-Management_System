import Option from '../models/Option.js';

// 処理区分 is decided from 立替者 × 負担先 (EN spec 「Automatic Processing Determination」).
// Keep in sync with client/src/utils/expenseRules.js (classifyParty / PROCESS_TYPE_RULES / determineProcessType).

const isFarmParty = (p) =>
  p.includes('farm') || p.includes('ファーム') || p.includes('クライアント') || p.includes('client') ||
  p.includes('host') || p.includes('ホスト') || p.includes('dispatch') || p.includes('農家');

/**
 * Classifies a 立替者 / 負担先 value as STAFF, SUPPORT, VC or FARM ('' when not a concrete party).
 * @param {string} party
 * @returns {'STAFF' | 'SUPPORT' | 'VC' | 'FARM' | ''}
 */
export function classifyParty(party = '') {
  const p = String(party || '').trim().toLowerCase();
  if (!p) return '';
  if (p.includes('support') || p.includes('サポート') || p.includes('社内')) return 'SUPPORT';
  if (p.includes('staff') || p.includes('スタッフ')) return 'STAFF';
  if (p === 'vc' || p.startsWith('vc ') || p.includes('(vc') || p === 'office' || p === 'オフィス') return 'VC';
  if (isFarmParty(p)) return 'FARM';
  return '';
}

export const PROCESS_TYPE_RULES = [
  { advancer: 'VC', bearer: 'STAFF', value: 'salary_deduction' },
  { advancer: 'STAFF', bearer: 'VC', value: 'salary_addition' },
  { advancer: 'VC', bearer: 'FARM', value: 'client_invoice' },
  { advancer: 'FARM', bearer: 'VC', value: 'farm_deduction' },
  { advancer: 'FARM', bearer: 'STAFF', value: 'farm_deduction_salary_deduction' },
  { advancer: 'SUPPORT', bearer: 'VC', value: 'internal_reimbursement' },
  { advancer: 'VC', bearer: 'VC', value: 'vc_expense' },
];

/**
 * Rules saved in 経費設定 → 処理区分 come first; a saved standard value replaces its built-in pair.
 * @returns {string} 処理区分 value, or '' when the pair has no rule
 */
export function determineProcessType(advancer = '', bearer = '', paymentTypeOptions = []) {
  const a = classifyParty(advancer);
  const b = classifyParty(bearer);
  if (!a || !b) return '';

  const dbRules = (Array.isArray(paymentTypeOptions) ? paymentTypeOptions : [])
    .filter(opt => opt && opt.value && opt.isActive !== false && opt.defaultAdvancerCategory && opt.defaultBearingParty)
    .map(opt => ({
      advancer: classifyParty(opt.defaultAdvancerCategory),
      bearer: classifyParty(opt.defaultBearingParty),
      value: opt.value
    }))
    .filter(rule => rule.advancer && rule.bearer);
  const overridden = new Set(dbRules.map(rule => rule.value));
  const rules = [...dbRules, ...PROCESS_TYPE_RULES.filter(rule => !overridden.has(rule.value))];

  return rules.find(rule => rule.advancer === a && rule.bearer === b)?.value || '';
}

/** determineProcessType using the PaymentType rules stored in the DB. */
export async function resolveProcessType(advancer, bearer) {
  const paymentTypes = await Option.find({ type: 'PaymentType' }).lean();
  return determineProcessType(advancer, bearer, paymentTypes);
}

export const PROCESS_TYPE_ERROR_MESSAGE =
  'この立替者と費用負担先の組み合わせでは処理区分を判定できません。組み合わせを見直すか、経費設定の「処理区分」に登録してください。';
