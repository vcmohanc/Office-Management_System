// 立替者 × 負担先 から、承認時に作る処理（精算・回収）の方法を決める。
// server/utils/processing.js の planProcessing / METHOD_LABELS と同じ内容（processingPlan.test.js で一致を確認）。
// 設計：docs/処理側_設計案.md §1-1, §1-2

import { classifyParty } from './expenseRules.js';

export const METHOD_LABELS = {
  settlement: {
    salary_addition: '振込（給与上乗せ）',
    invoice_deduction: '派遣先請求額から控除',
    cash: '現金精算',
    vc_expense: 'VC経費処理',
    none: '処理不要',
    other: 'その他'
  },
  collection: {
    salary_deduction: '給与天引き',
    client_invoice: '派遣先へ請求',
    cash: '現金回収',
    vc_burden: 'VC負担',
    none: '回収不要',
    other: 'その他'
  }
};

const SETTLEMENT_BY_ADVANCER = { STAFF: 'salary_addition', FARM: 'invoice_deduction', SUPPORT: 'cash', VC: 'none' };
const COLLECTION_BY_BEARER = { STAFF: 'salary_deduction', FARM: 'client_invoice', VC: 'vc_burden' };

/**
 * @returns {{ settlement: string, collection: string }} 方法の値（METHOD_LABELS のキー）
 */
export function planProcessing(advancer, bearer) {
  const a = classifyParty(advancer);
  const b = classifyParty(bearer);
  if (a === 'VC' && b === 'VC') return { settlement: 'vc_expense', collection: 'none' };
  return {
    settlement: SETTLEMENT_BY_ADVANCER[a] || 'other',
    collection: COLLECTION_BY_BEARER[b] || 'other'
  };
}

/** 精算方法・回収方法の表示名（立替者・負担先が分からなければ空） */
export function plannedMethodLabels(advancer, bearer) {
  if (!classifyParty(advancer) || !classifyParty(bearer)) return { settlement: '', collection: '' };
  const plan = planProcessing(advancer, bearer);
  return {
    settlement: METHOD_LABELS.settlement[plan.settlement],
    collection: METHOD_LABELS.collection[plan.collection]
  };
}
