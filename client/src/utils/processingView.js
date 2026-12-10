// 処理一覧（docs/処理側_設計案.md §3-1）の表示用ヘルパー

export const PROCESSING_TABS = [
  { key: 'staff', label: 'スタッフ', hint: '給与天引き・給与上乗せ' },
  { key: 'farm', label: 'クライアント（農家）', hint: '農家へ請求・農家控除' },
  { key: 'other', label: 'その他', hint: 'VC経費・社内立替精算など' }
];

/**
 * 処理の相手でタブを決める。農家×スタッフの案件は、控除がクライアント、天引きがスタッフのタブに出る。
 * @param {{ partyType?: string }} item
 * @returns {'staff' | 'farm' | 'other'}
 */
export function processingTabOf(item) {
  if (item?.partyType === 'STAFF') return 'staff';
  if (item?.partyType === 'FARM') return 'farm';
  return 'other';
}

export const KIND_LABELS = { settlement: '精算', collection: '回収' };

export const yen = (n) => (typeof n === 'number' && Number.isFinite(n) ? `¥${n.toLocaleString()}` : '—');

export const currentMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

/** YYYY-MM に n か月足す */
export function addMonths(month, n) {
  const [y, m] = String(month || currentMonth()).split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * 金額を n 回に分ける。端数は1回目に寄せる（合計は必ず元の金額と一致）。
 * @returns {{ month: string, amount: number }[]}
 */
export function splitEvenly(total, count, startMonth) {
  const n = Math.max(1, Math.floor(Number(count) || 1));
  const amount = Math.max(0, Math.round(Number(total) || 0));
  const base = Math.floor(amount / n);
  const rest = amount - base * n;
  return Array.from({ length: n }, (_, i) => ({ month: addMonths(startMonth, i), amount: base + (i === 0 ? rest : 0) }));
}

// 退職時の天引き：未回収のときの対応
export const UNCOLLECTED_ACTIONS = { cash: '現金回収', vc_burden: 'VC負担', other: 'その他' };

/** 退職時の天引きで足りない項目（サーバーの resignationWarnings と同じ。保存は止めない） */
export function resignationWarnings(r) {
  if (!r) return [];
  const warnings = [];
  if (!r.pledgeFile) warnings.push('天引き誓約書が添付されていません');
  if (!r.consentDate) warnings.push('本人同意日が入力されていません');
  if (!r.confirmedBy) warnings.push('確認者が入力されていません');
  return warnings;
}

/** 請求書に載せる文言の初期値：「{種別} {スタッフ名} {発生日}」 */
export function defaultInvoiceText(typeLabel, staffName, occurrenceDate) {
  const date = occurrenceDate ? new Date(occurrenceDate) : null;
  const dateText = date && !Number.isNaN(date.getTime()) ? `${date.getMonth() + 1}/${date.getDate()}` : '';
  return [typeLabel, staffName, dateText].filter(Boolean).join(' ');
}
