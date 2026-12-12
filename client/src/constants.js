export const WORK_PLACES = [
  'Global Bittory',
  'Hotels',
  'Food and Beverage',
  'Food and Beverage Manufacturing',
  'Cleaning',
  'Warehousing/Packaging',
  'Telecommunications/Retail',
  'Registration Support',
  'Agriculture and Forestry',
  'Logistics',
  'Transfer to Headquarters'
];

export const OFFICE_DEPARTMENTS = [
  'Management',
  'Administration',
  'Accounting & Finance',
  'HR / Recruitment',
  'Sales',
  'Marketing',
  'IT / Technical',
  'Customer Support',
  'Purchasing / Procurement',
  'Operations'
];

export const HAKEN_DEPARTMENTS = [
  'Service',
  'Farm Operations'
];

export const ALL_DEPARTMENTS = [...OFFICE_DEPARTMENTS, ...HAKEN_DEPARTMENTS];

// 配属先の表示名（保存値は英語のまま。docs/用語集.md「表示だけ変え値は変えない」）
export const WORK_PLACE_LABELS = {
  'Global Bittory': 'グローバルビクトリー',
  'Hotels': 'ホテル',
  'Food and Beverage': '飲食',
  'Food and Beverage Manufacturing': '飲食製造',
  'Cleaning': '清掃',
  'Warehousing/Packaging': '倉庫/梱包',
  'Telecommunications/Retail': '通信/小売',
  'Registration Support': '登録サポート',
  'Agriculture and Forestry': '農林業',
  'Logistics': '物流',
  'Transfer to Headquarters': '本社へ異動'
};
export const workPlaceLabel = (value) => WORK_PLACE_LABELS[value] || value || '';

// 取引先マスタの業種は英語で登録されているものがあるため、表示だけ日本語にする（保存値は変えない）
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
export const industryLabel = (value) => INDUSTRY_LABELS[value] || value || '';

// スタッフの受入状況（保存値は英語のまま。カンマ区切りで複数入ることがある）
export const ONBOARDING_STATUS_LABELS = {
  'Active': 'アクティブ',
  'Completed': '完了',
  'Missing Documents': '書類未提出',
  'Verification Pending': '確認保留中',
  'Verification 保留中': '確認保留中',
  'Missing Pledges': '誓約書未提出',
};
export const onboardingStatusLabel = (value) => String(value || '')
  .split(',').map(v => v.trim()).filter(Boolean)
  .map(v => ONBOARDING_STATUS_LABELS[v] || v)
  .join('、');

// 空の値（古いデータの「N/A」も含む）を画面では「—」にする
export const shownOrDash = (...values) => {
  const v = values.find(x => x !== undefined && x !== null && String(x).trim() !== '' && x !== 'N/A');
  return v === undefined ? '—' : v;
};

// 部署の表示名（保存値は英語のまま。配列・カンマ区切りどちらでも可）
export const DEPARTMENT_LABELS = {
  'Management': '経営', 'Administration': '総務', 'Accounting & Finance': '経理・財務',
  'HR / Recruitment': '人事・採用', 'Sales': '営業', 'Marketing': 'マーケティング',
  'IT / Technical': 'IT・技術', 'Customer Support': 'カスタマーサポート',
  'Purchasing / Procurement': '購買・調達', 'Operations': 'オペレーション',
  'Service': 'サービス', 'Farm Operations': '農場運営', 'Service Support': 'サービスサポート',
  'Audit & Compliance': '監査・コンプライアンス', 'Taxation': '税務', 'Payroll': '給与計算', 'HR': '人事',
};
export const departmentLabel = (value) => DEPARTMENT_LABELS[value] || value || '';
export const departmentsLabel = (value, sep = '、') => (Array.isArray(value) ? value : String(value || '').split(','))
  .map(v => String(v).trim()).filter(Boolean).map(departmentLabel).join(sep);
