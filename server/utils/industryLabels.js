// 業種の表示名（client/src/constants.js の INDUSTRY_LABELS と同じ。parity は client のテストで確認）
// 取引先マスタの業種は英語で保存されているため、日本語で検索されたら英語の値に置き換えて探す。
export const INDUSTRY_LABELS = {
  'Agriculture & Farming': '農業',
  'Cleaning & Facility Management': '清掃・施設管理',
  'Food & Beverage': '飲食業',
  'Food Manufacturing': '食品製造',
  'Food Manufacturing & Processing': '食品製造・加工',
  'Forestry & Agriculture': '農業・林業',
  'Hotel & Hospitality': 'ホテル・宿泊',
  'Logistics & Transportation': '物流・運輸',
  'Registration & Administrative Support': '登録・事務サポート',
  'Telecom & Retail Services': '通信・小売',
  'Telecommunications & Retail': '通信・小売',
  'Transportation & Logistics': '運輸・物流',
  'Warehousing & Packaging': '倉庫・梱包',
  'Warehousing & Storage': '倉庫・保管',
};

/** 日本語の表示名に search を含む業種の、保存値（英語）の一覧 */
export function industriesMatchingLabel(search) {
  const q = String(search || '').trim();
  if (!q) return [];
  return Object.entries(INDUSTRY_LABELS).filter(([, label]) => label.includes(q)).map(([value]) => value);
}
