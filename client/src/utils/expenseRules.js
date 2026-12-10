import { lookupPostalRate, lookupTravelRate } from './regionHelper.js';

export const EXPENSE_RULES_MAPPING = {
  'Postage': {
    advancerCategory: 'Service staff',
    bearingParty: 'VC',
  },
  'Transportation Expenses / Flight Fare': {
    advancerCategory: 'Service staff',
    bearingParty: 'VC',
  },
  'Visa Application Fee': {
    advancerCategory: 'VC',
    bearingParty: 'Service staff',
  },
  'Visa application fee': {
    advancerCategory: 'VC',
    bearingParty: 'Service staff',
  },
  'Accommodation cost': {
    advancerCategory: 'VC',
    bearingParty: 'Service staff',
  },
  'Language Course Fee': {
    advancerCategory: 'VC',
    bearingParty: 'Service staff',
  },
  'Waiting Dormitory Fee': {
    advancerCategory: 'VC',
    bearingParty: 'Service staff',
  },
  'Equipment / Consumable Items': {
    advancerCategory: 'VC',
    bearingParty: 'Dispatch destination: Farm',
  },
  'Equipment/Supplies': {
    advancerCategory: 'VC',
    bearingParty: 'Dispatch destination: Farm',
  },
  'Hospital/ Drugs Expenses': {
    advancerCategory: 'Dispatch destination: Farm',
    bearingParty: 'Service staff',
  },
  'Hospital Fee': {
    advancerCategory: 'Dispatch destination: Farm',
    bearingParty: 'Service staff',
  },
  'Drugs': {
    advancerCategory: 'Dispatch destination: Farm',
    bearingParty: 'Service staff',
  },
  'Wifi': {
    advancerCategory: 'VC',
    bearingParty: 'Dispatch destination: Farm',
  },
  'WIFI': {
    advancerCategory: 'VC',
    bearingParty: 'Dispatch destination: Farm',
  }
};

export const optionLabelJP = {
  // Expense types
  'Postage': '郵便料金',
  'Transportation Expenses / Flight Fare': '交通費 / 航空運賃',
  'Visa Application Fee': 'ビザ申請料',
  'Visa application fee': 'ビザ申請料',
  'Accommodation cost': '宿泊費',
  'Language Course Fee': '語学講習費',
  'Waiting Dormitory Fee': '待機寮費',
  'Hospital/ Drugs Expenses': '病院費/薬代',
  'Hospital Fee': '病院費',
  'Equipment / Consumable Items': '備品・消耗品',
  'Equipment/Supplies': '備品・消耗品',
  'Wifi': 'WIFI',
  'WIFI': 'WIFI',
  'others': 'その他',
  'Others': 'その他',
  'Drugs': '薬代',

  // Advancer / Bearer categories
  'サポートスタッフ': 'サポートスタッフ',
  'Support Staff': 'サポートスタッフ',
  'Support staff': 'サポートスタッフ',
  'VC': 'VC',
  'Farm': 'クライアント',
  'ファーム': 'クライアント',
  'クライアント': 'クライアント',
  'Dispatch destination: Farm': '派遣先: クライアント',
  'Select for each project': 'プロジェクト毎に選択',
  'Office': 'オフィス',
  'Service Staff': 'サービススタッフ',
  'Service staff': 'サービススタッフ',
  'Staff': 'スタッフ',
  'Host Company': 'ホスト企業',

  // Payment / Settlement / Collection Methods
  'salary_addition': '給与上乗せ',
  'salary_deduction': '給与天引き',
  'client_invoice': '農家へ請求',
  'farm_deduction': '農家控除',
  'farm_deduction_salary_deduction': '農家控除＋給与天引き',
  'internal_reimbursement': '社内立替精算',
  'vc_expense': 'VC経費',
  'direct_transfer': '銀行振込',
  'bank_transfer': '銀行振込',
  'Bank Transfer': '銀行振込',
  'Company Expense (VC Bears)': '会社経費（VC負担）',
  'Farm and VC Asset Transfer Agreement': 'Farm and VC Asset Transfer Agreement',
  '給与控除': '給与控除',
  '給与振込': '給与控除',
  '給与に加算': '給与加算',
  '給与加算': '給与加算',
  '請求書発行': '顧客請求',
  '顧客へ請求': '顧客請求',
  '顧客請求': '顧客請求',
  '本人へ振込': '銀行振込',
  '本人へ振込・銀行振込': '銀行振込',
  '請求書発行・顧客へ請求': '顧客請求',
  '自動引落': '自動引落',
  '相殺処理': '相殺処理',
  '直接集金': '直接集金',
  '農場への直接回収': '農場への直接回収',
  '経費処理': '経費処理',

  // Statuses
  'Pending': '保留中',
  'Approved': '承認済み',
  'Rejected': '拒否',
  'Returned for Correction': '修正依頼',
  'Resubmitted': '再提出済み',
  'Completed': '完了',
  'NEW': '新た',
  'REJECTED': '拒否',
  'RETURNED_FOR_CORRECTION': '修正依頼',
  'RESUBMITTED': '再提出済み',
  'COMPLETED': '完了',
};

export const toJP = (label) => {
  if (!label) return '';
  return optionLabelJP[label] ?? label;
};

/**
 * Sorts a list of expense types so that 'Others' / 'others' / 'その他'
 * always appears at the very end of the list.
 * Supports array of option objects ({ label, value, ... }) or array of strings.
 *
 * @param {Array} optionsList
 * @returns {Array} sorted array with 'その他' placed at the end
 */
export function sortExpenseTypes(optionsList = []) {
  if (!Array.isArray(optionsList) || optionsList.length === 0) return [];

  const isOthers = (opt) => {
    if (!opt) return false;
    const val = typeof opt === 'string' ? opt : (opt.value || opt.label || '');
    const lbl = typeof opt === 'string' ? opt : (opt.label || '');
    const vLower = String(val).trim().toLowerCase();
    const lLower = String(lbl).trim().toLowerCase();
    const jp = typeof opt === 'string' ? toJP(opt) : toJP(opt.label || opt.value || '');
    return (
      vLower === 'others' || vLower === 'other' || vLower === 'その他' ||
      lLower === 'others' || lLower === 'other' || lLower === 'その他' ||
      jp === 'その他'
    );
  };

  const normal = [];
  const others = [];

  for (const opt of optionsList) {
    if (isOthers(opt)) {
      others.push(opt);
    } else {
      normal.push(opt);
    }
  }

  return [...normal, ...others];
}


/**
 * Checks whether a party string corresponds to Farm / Host Company.
 * @param {string} party - Advancer category or Bearing party
 * @returns {boolean}
 */
export function isFarmParty(party = '') {
  if (!party) return false;
  const p = String(party).trim().toLowerCase();
  return (
    p === 'farm' ||
    p.includes('farm') ||
    p.includes('ファーム') ||
    p.includes('クライアント') ||
    p.includes('client') ||
    p.includes('host') ||
    p.includes('ホスト') ||
    p.includes('dispatch')
  );
}

/**
 * Normalizes an option value against the active list of options from the DB,
 * handling case sensitivity, alias variations, or partial matches.
 * @param {Array} optionsList - Array of { label, value } option items from DB
 * @param {string} currentValue - The currently assigned value string
 * @param {string} fallbackKeyword - Optional substring to match (e.g. 'staff', 'farm', 'project')
 * @returns {string} The normalized option value
 */
export function normalizeOptionValue(optionsList = [], currentValue = '', fallbackKeyword = '') {
  if (!Array.isArray(optionsList) || optionsList.length === 0) {
    return currentValue || '';
  }
  const cur = (currentValue || '').trim();
  const curLower = cur.toLowerCase();

  // 1. Exact match on value or label
  const exact = optionsList.find(opt => opt.value === cur || opt.label === cur);
  if (exact) return exact.value;

  // 2. Case-insensitive match on value or label
  const caseMatch = optionsList.find(opt => 
    (opt.value || '').toLowerCase() === curLower ||
    (opt.label || '').toLowerCase() === curLower
  );
  if (caseMatch) return caseMatch.value;

  // 3. Fallback keyword match if provided (e.g. 'staff', 'farm')
  if (fallbackKeyword) {
    const kwLower = fallbackKeyword.toLowerCase();
    if (curLower.includes(kwLower)) {
      const kwMatch = optionsList.find(opt => 
        (opt.value || '').toLowerCase().includes(kwLower) ||
        (opt.label || '').toLowerCase().includes(kwLower)
      );
      if (kwMatch) return kwMatch.value;
    }
  }

  // 4. Fallback farm keyword match
  if (isFarmParty(curLower)) {
    const farmMatch = optionsList.find(opt => isFarmParty(opt.value) || isFarmParty(opt.label));
    if (farmMatch) return farmMatch.value;
  }

  // 5. Fallback staff keyword match
  if (curLower.includes('staff') || curLower.includes('スタッフ')) {
    const staffMatch = optionsList.find(opt => 
      (opt.value || '').toLowerCase().includes('staff') ||
      (opt.label || '').toLowerCase().includes('staff') ||
      (opt.label || '').includes('スタッフ')
    );
    if (staffMatch) return staffMatch.value;
  }

  return cur;
}

/**
 * Classifies a 立替者 / 負担先 value into one of the four parties used by the spec:
 * STAFF (サービススタッフ), SUPPORT (サポートスタッフ・社内ユーザー), VC, FARM (農家・クライアント).
 * Returns '' when the value is empty or not a concrete party (e.g. 'Select for each project').
 * Keep in sync with server/utils/processType.js.
 */
export function classifyParty(party = '') {
  const p = String(party || '').trim().toLowerCase();
  if (!p) return '';
  if (p.includes('support') || p.includes('サポート') || p.includes('社内')) return 'SUPPORT';
  if (p.includes('staff') || p.includes('スタッフ')) return 'STAFF';
  if (p === 'vc' || p.startsWith('vc ') || p.includes('(vc') || p === 'office' || p === 'オフィス') return 'VC';
  if (isFarmParty(p) || p.includes('農家')) return 'FARM';
  return '';
}

/**
 * 処理区分 decided from 立替者 × 負担先 (EN spec 「Automatic Processing Determination」, 要件定義 パターン).
 * Keep in sync with server/utils/processType.js.
 */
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
 * Determines the 処理区分 for a 立替者 × 負担先 pair.
 * Rules saved in 経費設定 → 処理区分 (PaymentType options with 立替者 and 負担先) come first;
 * a saved rule for a standard value replaces that value's built-in pair.
 * @param {string} advancer - 立替者カテゴリ
 * @param {string} bearer - 負担先
 * @param {Array} paymentTypeOptions - PaymentType options from the DB
 * @returns {string} The 処理区分 value, or '' when the pair has no rule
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

/**
 * Backward-compatible name for determineProcessType without DB rules.
 * @param {string} payer - Advancer Category
 * @param {string} bearer - Bearing Party
 * @returns {string} The 処理区分 value, or '' when the pair has no rule
 */
export function getPaymentMethod(payer = '', bearer = '') {
  return determineProcessType(payer, bearer);
}

/**
 * Display label of a 処理区分: the name edited in 経費設定 → 処理区分 if any, else the standard name.
 * @param {string} value - 処理区分 value
 * @param {Array} paymentTypeOptions - PaymentType options from the DB
 * @returns {string}
 */
export function getProcessTypeLabel(value = '', paymentTypeOptions = []) {
  if (!value) return '';
  const saved = (Array.isArray(paymentTypeOptions) ? paymentTypeOptions : []).find(opt => opt && opt.value === value && opt.label);
  return saved ? (toJP(saved.label) || saved.label) : toJP(value);
}

/**
 * Groups a 処理区分 for the processing screens: スタッフ / クライアント（農家） / その他.
 * @param {string} processType
 * @returns {'staff' | 'farm' | 'other'}
 */
export function getProcessTypeGroup(processType = '') {
  if (['salary_deduction', 'salary_addition'].includes(processType)) return 'staff';
  if (['client_invoice', 'farm_deduction', 'farm_deduction_salary_deduction'].includes(processType)) return 'farm';
  return 'other';
}

/**
 * Returns auto-fill values for a given expense type, matching against available options if provided.
 * @param {string} expenseKey - 経費の種類
 * @param {Array} availableAdvancers - Optional list of option objects from DB
 * @param {Array} availableBearers - Optional list of option objects from DB
 * @param {Array} expenseOptions - Optional list of ExpenseType option objects from DB (with configured defaults)
 * @returns {Object|null} An object containing the auto-filled fields
 */
export function getAutoFill(expenseKey, availableAdvancers = [], availableBearers = [], expenseOptions = [], paymentTypeOptions = []) {
  let rule = null;

  // 1. Dynamic rule configured on the expense type option itself
  if (Array.isArray(expenseOptions) && expenseOptions.length > 0) {
    const opt = expenseOptions.find(o => 
      o.value === expenseKey || 
      o.label === expenseKey ||
      (o.value && (expenseKey || '').trim() && o.value.toLowerCase() === expenseKey.trim().toLowerCase())
    );
    if (opt && (opt.defaultAdvancerCategory || opt.defaultBearingParty)) {
      rule = {
        advancerCategory: opt.defaultAdvancerCategory || '',
        bearingParty: opt.defaultBearingParty || ''
      };
    }
  }

  // 2. Fall back to static EXPENSE_RULES_MAPPING
  if (!rule) {
    rule = EXPENSE_RULES_MAPPING[expenseKey];
  }

  if (rule) {
    let advCat = rule.advancerCategory;
    let bearParty = rule.bearingParty;

    if (Array.isArray(availableAdvancers) && availableAdvancers.length > 0) {
      const match = availableAdvancers.find(o => 
        (o.value || '').toLowerCase() === advCat.toLowerCase() ||
        (o.label || '').toLowerCase() === advCat.toLowerCase() ||
        (advCat.toLowerCase().includes('staff') && (o.value || '').toLowerCase().includes('staff')) ||
        (isFarmParty(advCat) && isFarmParty(o.value || o.label))
      );
      if (match) advCat = match.value;
    }

    if (Array.isArray(availableBearers) && availableBearers.length > 0) {
      const match = availableBearers.find(o => 
        (o.value || '').toLowerCase() === bearParty.toLowerCase() ||
        (o.label || '').toLowerCase() === bearParty.toLowerCase() ||
        (isFarmParty(bearParty) && isFarmParty(o.value || o.label))
      );
      if (match) bearParty = match.value;
    }

    // 処理区分 is decided from 立替者 × 負担先 only (EN spec: the registrant does not choose it)
    const advancerName = determineProcessType(advCat, bearParty, paymentTypeOptions);
    return {
      advancerCategory: advCat,
      bearingParty: bearParty,
      advancerName: advancerName
    };
  }
  return null;
}

/**
 * Unified calculation for suggested costs (Postage & Transportation).
 */
export function calculateSuggestedExpenseCost({
  expenseType,
  sender,
  recipient,
  departure,
  destination,
  transportMethod,
  regions = [],
  postalMatrix = {},
  travelMatrix = {},
  japaneseRegions = [],
  prefPostalRates = {},
  prefTravelRates = {}
}) {
  if (expenseType === 'Postage') {
    if (!sender || !recipient) return 0;
    let numericCost = 0;
    const senderId = regions.find(r => r.name1 === sender || r.name2 === sender)?._id;
    const recipientId = regions.find(r => r.name2 === recipient || r.name1 === recipient)?._id;

    if (senderId && recipientId && postalMatrix[senderId] && postalMatrix[senderId][recipientId]) {
      const rawCost = postalMatrix[senderId][recipientId];
      if (rawCost === 'なし') {
        numericCost = 0;
      } else {
        numericCost = typeof rawCost === 'string' ? Number(rawCost.replace(/,/g, '')) : Number(rawCost);
      }
    }
    if (!numericCost || isNaN(numericCost)) {
      numericCost = lookupPostalRate(sender, recipient, japaneseRegions, prefPostalRates);
    }
    return isNaN(numericCost) ? 0 : Number(numericCost);
  }

  if (expenseType === 'Transportation Expenses / Flight Fare') {
    if (!departure || !destination) return 0;
    let numericCost = 0;
    const departureId = regions.find(r => r.name1 === departure || r.name2 === departure)?._id;
    const destinationId = regions.find(r => r.name2 === destination || r.name1 === destination)?._id;

    if (departureId && destinationId && travelMatrix[departureId] && travelMatrix[departureId][destinationId]) {
      const rawCost = travelMatrix[departureId][destinationId];
      if (typeof rawCost === 'string' || typeof rawCost === 'number') {
        numericCost = typeof rawCost === 'string' ? Number(String(rawCost).replace(/,/g, '')) : Number(rawCost);
      } else if (rawCost && typeof rawCost === 'object') {
        const busCost = rawCost.bus ? Number(String(rawCost.bus).replace(/,/g, '')) : 0;
        const flightCost = rawCost.flight ? Number(String(rawCost.flight).replace(/,/g, '')) : 0;
        if (transportMethod === 'バス') numericCost = busCost;
        else if (transportMethod === '飛行機') numericCost = flightCost;
        else numericCost = Math.max(busCost, flightCost);
      }
    }
    if (!numericCost || isNaN(numericCost)) {
      numericCost = lookupTravelRate(departure, destination, transportMethod, japaneseRegions, prefTravelRates);
    }
    return isNaN(numericCost) ? 0 : Number(numericCost);
  }

  return 0;
}

/** Per-type fields of the registration screens, saved as type_details (key → label for display). */
export const TYPE_DETAIL_LABELS = {
  dateUsed: '利用日',
  transportMethod: '交通手段',
  dormitoryName: '寮名',
  dormitoryStartDate: '利用開始日',
  dormitoryEndDate: '利用終了日',
  consultationDate: '診察日',
  consultationFee: '診察代',
  medicineCost: '薬代',
  itemName: '備品名',
  quantity: '数量',
  purchaseDate: '購入日',
  damageReason: '破損・故障の理由',
  hostCompany: 'クライアント',
  wifiStartDate: 'WIFI利用開始日'
};

/** The filled per-type fields of a case item: { key: value } (empty values left out). */
export function buildTypeDetails(caseItem = {}) {
  const details = {};
  for (const key of Object.keys(TYPE_DETAIL_LABELS)) {
    const value = caseItem[key];
    if (value !== undefined && value !== null && String(value).trim() !== '') details[key] = value;
  }
  return details;
}

/** 添付書類の種類 (要件定義 1-13). */
export const ATTACHMENT_DOC_TYPES = [
  '領収書', 'レシート', '配送伝票', '行先証明', '定額小為替', '診療明細', '請求書', '天引き誓約書', '破損・故障写真', 'その他'
];

/** Attachments to save: [{ file, docType }] for each uploaded receipt (default 領収書). */
export function buildAttachments(receipts = [], receiptTypes = {}) {
  return (Array.isArray(receipts) ? receipts : [])
    .filter(f => typeof f === 'string' && f)
    .map(file => ({ file, docType: receiptTypes?.[file] || ATTACHMENT_DOC_TYPES[0] }));
}

/**
 * Registration settings of an expense type from 経費設定 (費用種別マスタ).
 * Missing settings keep the old behaviour: active, amount required, no attachment rule, no extra fields.
 * @param {string} expenseType - ExpenseType value
 * @param {Array} expenseOptions - ExpenseType options from the DB
 */
export function getExpenseTypeSettings(expenseType = '', expenseOptions = []) {
  const opt = (Array.isArray(expenseOptions) ? expenseOptions : []).find(o => o && (o.value === expenseType || o.label === expenseType));
  return {
    isActive: opt?.isActive !== false,
    amountRequired: opt?.amountRequired !== false,
    requireReceipt: Boolean(opt?.requireReceipt),
    allowFreeExpenseName: Boolean(opt?.allowFreeExpenseName),
    additionalFields: (Array.isArray(opt?.additionalFields) ? opt.additionalFields : [])
      .filter(f => f && String(f.name || '').trim())
  };
}

/** Choices of a 選択肢 additional field, written comma-separated in 経費設定. */
export function parseFieldChoices(choices) {
  if (Array.isArray(choices)) return choices.map(c => String(c).trim()).filter(Boolean);
  return String(choices || '').split(/[,、，]/).map(c => c.trim()).filter(Boolean);
}

/** Additional field values to save on a case / claim: [{ name, type, value }]. */
export function buildAdditionalFieldValues(fields = [], values = {}) {
  return (Array.isArray(fields) ? fields : []).map(f => ({
    name: String(f.name).trim(),
    type: f.type || 'テキスト',
    value: values?.[f.name] ?? ''
  }));
}

/** Name of the first required additional field left empty, or ''. */
export function findMissingRequiredField(fields = [], values = {}) {
  const missing = (Array.isArray(fields) ? fields : []).find(f => f.required && String(values?.[f.name] ?? '').trim() === '');
  return missing ? String(missing.name).trim() : '';
}

/**
 * Whether 処理金額 = MIN(実費, 上限) applies to an expense type: the type's 「郵送費上限を適用する」 setting.
 * When the setting was never saved, only 郵便料金 (Postage) is limited.
 * Keep in sync with isExpenseLimitApplied in server/utils/amountHelper.js.
 * @param {string} expenseType - ExpenseType value
 * @param {Array} expenseOptions - ExpenseType options from the DB
 * @returns {boolean}
 */
export function isExpenseLimitApplied(expenseType = '', expenseOptions = []) {
  const opt = (Array.isArray(expenseOptions) ? expenseOptions : []).find(o => o && (o.value === expenseType || o.label === expenseType));
  if (opt && typeof opt.applyPostageLimit === 'boolean') return opt.applyPostageLimit;
  return expenseType === 'Postage';
}

/**
 * 処理金額 = MIN(実費, 上限) when the limit applies (EN spec 5); otherwise the actual cost.
 * @param {number|string} actualAmount - 実費 entered by the registrant
 * @param {number|string} limitAmount - 上限 (route-based rate); 0 or empty = no limit known
 * @param {boolean} applies - whether the expense type is limited
 * @returns {{ actual: number, limit: number|null, processing: number, excess: number }}
 */
export function applyExpenseLimit(actualAmount, limitAmount, applies = true) {
  const toNum = (v) => Number(String(v ?? '').replace(/,/g, '')) || 0;
  const actual = toNum(actualAmount);
  const limit = toNum(limitAmount);
  if (!applies || limit <= 0) return { actual, limit: null, processing: actual, excess: 0 };
  return { actual, limit, processing: Math.min(actual, limit), excess: Math.max(0, actual - limit) };
}

/**
 * Standard Payment Processing Type options for select inputs.
 */
export const PAYMENT_PROCESSING_OPTIONS = [
  { value: 'salary_deduction', label: '給与天引き (Payroll deduction)' },
  { value: 'salary_addition', label: '給与上乗せ (Payroll addition)' },
  { value: 'client_invoice', label: '農家へ請求 (Invoice to farm)' },
  { value: 'farm_deduction', label: '農家控除 (Deduction from farm payment)' },
  { value: 'farm_deduction_salary_deduction', label: '農家控除＋給与天引き (Farm deduction + payroll deduction)' },
  { value: 'internal_reimbursement', label: '社内立替精算 (Internal reimbursement)' },
  { value: 'vc_expense', label: 'VC経費 (VC operating expense)' },
  { value: 'direct_transfer', label: '銀行振込 (Transfer to person concerned / 旧データ)' },
];

/**
 * Combines standard payment processing options with custom payment types from DB.
 */
export function getMergedPaymentOptions(customPaymentTypes = []) {
  const custom = Array.isArray(customPaymentTypes) ? customPaymentTypes : [];
  // A DB record with a standard value overrides that standard entry's label (edited in 経費設定 → 処理区分)
  const merged = PAYMENT_PROCESSING_OPTIONS.map(std => {
    const override = custom.find(opt => opt && opt.value === std.value && opt.label);
    return override ? { value: std.value, label: toJP(override.label) || override.label } : std;
  });
  const seen = new Set(PAYMENT_PROCESSING_OPTIONS.map(o => o.value));
  if (Array.isArray(customPaymentTypes)) {
    for (const opt of customPaymentTypes) {
      if (opt && opt.value && !seen.has(opt.value)) {
        seen.add(opt.value);
        merged.push({
          value: opt.value,
          label: `${toJP(opt.label || opt.value)}${opt.label !== opt.value ? ` (${opt.value})` : ''}`
        });
      }
    }
  }
  return merged;
}

/**
 * Dependency mapping: Payment Processing Type (処理区分) → Allowed Collection Methods (回収方法).
 */
export const PAYMENT_TO_COLLECTION_MAP = {
  'salary_deduction': [
    { value: '給与控除', label: '給与控除 (Deduction from salary)' },
    { value: '自動引落', label: '自動引落 (Automatic Debit)' }
  ],
  'salary_addition': [
    { value: '給与加算', label: '給与加算 (Payroll Addition)' },
    { value: '給与控除', label: '給与控除 (Payroll Transfer)' },
    { value: '銀行振込', label: '銀行振込 (Bank Transfer)' }
  ],
  'client_invoice': [
    { value: '顧客請求', label: '顧客請求 (Invoice to Client)' },
    { value: '請求書発行', label: '顧客請求 (Invoice Issuance)' },
    { value: '銀行振込', label: '銀行振込 (Bank Transfer)' },
    { value: '相殺処理', label: '相殺処理 (Offset / Settlement)' }
  ],
  'direct_transfer': [
    { value: '銀行振込', label: '銀行振込 (Bank Transfer)' },
    { value: '直接集金', label: '直接集金 (Direct Collection)' },
    { value: '給与控除', label: '給与控除 (Deduction from salary)' }
  ],
  'farm_deduction': [
    { value: '相殺処理', label: '相殺処理 (Deduct from farm payment)' },
    { value: '銀行振込', label: '銀行振込 (Bank Transfer)' }
  ],
  'farm_deduction_salary_deduction': [
    { value: '給与控除', label: '給与控除 (Deduction from salary)' },
    { value: '相殺処理', label: '相殺処理 (Deduct from farm payment)' }
  ],
  'internal_reimbursement': [
    { value: '銀行振込', label: '銀行振込 (Bank Transfer)' },
    { value: '給与加算', label: '給与加算 (Payroll Addition)' }
  ],
  'vc_expense': [
    { value: '経費処理', label: '経費処理 (VC expense)' }
  ]
};

/**
 * Collection methods specific to VC <-> Farm host company transactions.
 */
export const HOST_COMPANY_COLLECTION_METHODS = [
  { value: '銀行振込', label: '銀行振込 (Bank Transfer)' },
  { value: '農場への直接回収', label: '農場への直接回収 (Direct collection to Farm)' }
];

/**
 * Returns available Collection Methods (回収方法) based on Payment Processing Type and optional Advancer / Bearer pairing.
 * When pairing matches VC and Farm, restricts methods directly to 銀行振込 (Bank Transfer) or 農場への直接回収 (Direct collection to Farm).
 * @param {string} paymentType
 * @param {string} [advancer]
 * @param {string} [bearer]
 * @returns {Array<{value: string, label: string}>}
 */
export function getAvailableCollectionMethods(paymentType = '', advancer = '', bearer = '') {
  if (advancer && bearer && isHostCompanyPairing(advancer, bearer)) {
    return HOST_COMPANY_COLLECTION_METHODS;
  }

  if (!paymentType) return [];
  const pt = String(paymentType).trim();
  const normalizedKey = pt.toLowerCase().replace(/[\s-]/g, '_');

  if (PAYMENT_TO_COLLECTION_MAP[normalizedKey]) {
    return PAYMENT_TO_COLLECTION_MAP[normalizedKey];
  }
  if (normalizedKey.includes('deduction') || normalizedKey.includes('控除')) {
    return PAYMENT_TO_COLLECTION_MAP['salary_deduction'];
  }
  if (normalizedKey.includes('addition') || normalizedKey.includes('加算') || normalizedKey.includes('給与')) {
    return PAYMENT_TO_COLLECTION_MAP['salary_addition'];
  }
  if (normalizedKey.includes('invoice') || normalizedKey.includes('請求')) {
    return PAYMENT_TO_COLLECTION_MAP['client_invoice'];
  }
  if (normalizedKey.includes('transfer') || normalizedKey.includes('振込')) {
    return PAYMENT_TO_COLLECTION_MAP['direct_transfer'];
  }

  // Fallback default
  return [
    { value: '給与控除', label: '給与控除 (Deduction from salary)' },
    { value: '銀行振込', label: '銀行振込 (Bank Transfer)' },
    { value: '請求書発行', label: '請求書発行 (Invoice Issuance)' }
  ];
}

/**
 * Checks whether the pairing of Advancer Category and Expense Bearer represents
 * a transaction between VC and Farm (e.g. VC → Farm or Farm → VC).
 * @param {string} advancer - Advancer category
 * @param {string} bearer - Expense bearer (burden party)
 * @returns {boolean}
 */
export function isHostCompanyPairing(advancer = '', bearer = '') {
  const a = String(advancer || '').trim().toLowerCase();
  const b = String(bearer || '').trim().toLowerCase();

  const isVC = (val) => val === 'vc';

  return (isVC(a) && isFarmParty(b)) || (isFarmParty(a) && isVC(b));
}
