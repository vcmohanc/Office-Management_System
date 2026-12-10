import React, { useState, useEffect, useMemo } from 'react';
import { 
  Box, 
  Plus, 
  Edit2, 
  Trash2, 
  Search, 
  RotateCcw, 
  Check, 
  X, 
  AlertCircle, 
  ArrowRight, 
  ShieldCheck, 
  Layers, 
  UserCheck, 
  Building2, 
  CreditCard,
  Sparkles,
  RefreshCw,
  SlidersHorizontal,
  GripVertical
} from 'lucide-react';
import toast from 'react-hot-toast';
import { toastConfirm } from '../../utils/toastConfirm.jsx';
import { apiFetch } from '../../utils/apiFetch.js';
import { 
  toJP, 
  determineProcessType, 
  classifyParty, 
  EXPENSE_RULES_MAPPING, 
  sortExpenseTypes,
  optionLabelJP,
  PAYMENT_PROCESSING_OPTIONS,
  getMergedPaymentOptions
} from '../../utils/expenseRules.js';

// 処理ルール: 立替者 × 負担先 → 処理区分 (EN spec). Must match PROCESS_TYPE_RULES in utils/expenseRules.js.
const STANDARD_PAYMENT_TYPES = [
  { value: 'salary_deduction', label: '給与天引き', desc: 'salary_deduction', defaultAdvancerCategory: 'VC', defaultBearingParty: 'Service Staff' },
  { value: 'salary_addition', label: '給与上乗せ', desc: 'salary_addition', defaultAdvancerCategory: 'Service Staff', defaultBearingParty: 'VC' },
  { value: 'client_invoice', label: '農家へ請求', desc: 'client_invoice', defaultAdvancerCategory: 'VC', defaultBearingParty: 'Farm' },
  { value: 'farm_deduction', label: '農家控除', desc: 'farm_deduction', defaultAdvancerCategory: 'Farm', defaultBearingParty: 'VC' },
  { value: 'farm_deduction_salary_deduction', label: '農家控除＋給与天引き', desc: 'farm_deduction_salary_deduction', defaultAdvancerCategory: 'Farm', defaultBearingParty: 'Service Staff' },
  { value: 'internal_reimbursement', label: '社内立替精算', desc: 'internal_reimbursement', defaultAdvancerCategory: 'Support Staff', defaultBearingParty: 'VC' },
  { value: 'vc_expense', label: 'VC経費', desc: 'vc_expense', defaultAdvancerCategory: 'VC', defaultBearingParty: 'VC' },
  { value: 'direct_transfer', label: '銀行振込（旧データ用）', desc: 'direct_transfer' }
];

export const PRESET_EXPENSE_SUGGESTIONS = [
  { label: '駐車場代', code: 'Parking Fee', adv: 'Service staff', bear: 'VC', pay: 'salary_addition' },
  { label: 'ガソリン代・燃料費', code: 'Gasoline Fee', adv: 'Service staff', bear: 'VC', pay: 'salary_addition' },
  { label: '通信費・Wi-Fi通信費', code: 'Communication Expense', adv: 'Service staff', bear: 'VC', pay: 'salary_addition' },
  { label: '消耗品費・文房具代', code: 'Consumables Expense', adv: 'VC', bear: 'Dispatch destination: Farm', pay: 'client_invoice' },
  { label: '宿泊手当・宿泊費', code: 'Accommodation Allowance', adv: 'VC', bear: 'Service staff', pay: 'salary_deduction' },
  { label: '研修費・講習受講料', code: 'Training Course Fee', adv: 'VC', bear: 'Service staff', pay: 'salary_deduction' },
  { label: '制服代・作業着代', code: 'Uniform Fee', adv: 'VC', bear: 'Service staff', pay: 'salary_deduction' },
  { label: '飲食費・交際費', code: 'Entertainment Food Expense', adv: 'Service staff', bear: 'VC', pay: 'salary_addition' },
  { label: '事務手数料・送金手数料', code: 'Administrative Fee', adv: 'VC', bear: 'Service staff', pay: 'salary_deduction' },
  { label: '工具・器具代', code: 'Tools Equipment Expense', adv: 'VC', bear: 'Dispatch destination: Farm', pay: 'client_invoice' },
  { label: '荷物運送費・配送費', code: 'Shipping Delivery Fee', adv: 'Service staff', bear: 'VC', pay: 'salary_addition' },
  { label: 'その他雑費', code: 'Miscellaneous Expense', adv: '', bear: '', pay: '' }
];

// 立替者の決め方 → 立替者カテゴリ used for 処理区分.
// ログインユーザー is the internal user registering for the company (EN spec: VISA申請代 = VC立替 → 給与天引き);
// 社内ユーザー is an internal user who paid personally (→ 社内立替精算). 案件ごとに選択 leaves it to the registrant.
const PAYER_RULE_TO_ADVANCER = {
  'ログインユーザー': 'VC',
  'VC': 'VC',
  'サービススタッフ': 'Service Staff',
  '社内ユーザー': 'Support Staff',
  '農家': 'Farm',
  '案件ごとに選択': ''
};

const ADVANCER_KIND_TO_PAYER_RULE = { VC: 'VC', STAFF: 'サービススタッフ', SUPPORT: '社内ユーザー', FARM: '農家' };
const BEARER_KIND_TO_ELIGIBLE = { VC: 'VC', STAFF: 'Staff', SUPPORT: 'Internal', FARM: 'Farm' };

const PAYMENT_METHOD_LABELS = {
  'salary_addition': { label: '給与上乗せ', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  'salary_deduction': { label: '給与天引き', color: 'bg-rose-50 text-rose-700 border-rose-200' },
  'client_invoice': { label: '農家へ請求', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  'farm_deduction': { label: '農家控除', color: 'bg-sky-50 text-sky-700 border-sky-200' },
  'farm_deduction_salary_deduction': { label: '農家控除＋給与天引き', color: 'bg-orange-50 text-orange-700 border-orange-200' },
  'internal_reimbursement': { label: '社内立替精算', color: 'bg-teal-50 text-teal-700 border-teal-200' },
  'vc_expense': { label: 'VC経費', color: 'bg-slate-100 text-slate-700 border-slate-300' },
  'direct_transfer': { label: '銀行振込', color: 'bg-purple-50 text-purple-700 border-purple-200' },
  '給与に加算': { label: '給与加算', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  '給与加算': { label: '給与加算', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  '給与振込': { label: '給与控除', color: 'bg-rose-50 text-rose-700 border-rose-200' },
  '給与控除': { label: '給与控除', color: 'bg-rose-50 text-rose-700 border-rose-200' },
  '請求書発行・顧客へ請求': { label: '顧客請求', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  '顧客へ請求': { label: '顧客請求', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  '顧客請求': { label: '顧客請求', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  '本人へ振込・銀行振込': { label: '銀行振込', color: 'bg-purple-50 text-purple-700 border-purple-200' },
  '本人へ振込': { label: '銀行振込', color: 'bg-purple-50 text-purple-700 border-purple-200' },
  '銀行振込': { label: '銀行振込', color: 'bg-purple-50 text-purple-700 border-purple-200' }
};

const getPaymentMethodDisplay = (method) => {
  if (!method) return null;
  if (PAYMENT_METHOD_LABELS[method]) {
    return PAYMENT_METHOD_LABELS[method];
  }
  return {
    label: toJP(method),
    color: 'bg-amber-50 text-amber-700 border-amber-200'
  };
};

export default function CaseCategoryManagement() {
  const [subTab, setSubTab] = useState('expenseTypes'); // 'expenseTypes' | 'advancers' | 'bearers' | 'paymentTypes' | 'rules'
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [options, setOptions] = useState([]);

  // Modal states
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState('create'); // 'create' | 'edit'
  const [editingItem, setEditingItem] = useState(null);

  // Form states
  const [formType, setFormType] = useState('ExpenseType');
  const [formLabel, setFormLabel] = useState('');
  const [formValue, setFormValue] = useState('');
  const [formDefaultAdvancer, setFormDefaultAdvancer] = useState('');
  const [formDefaultBearer, setFormDefaultBearer] = useState('');
  const [formDefaultPaymentMethod, setFormDefaultPaymentMethod] = useState('');
  const [isCustomPaymentInput, setIsCustomPaymentInput] = useState(false);
  const [customPaymentText, setCustomPaymentText] = useState('');
  const [isCustomLabelInput, setIsCustomLabelInput] = useState(true);

  // New ExpenseType-specific form state
  const [formDescription, setFormDescription] = useState('');
  const [formPayerRule, setFormPayerRule] = useState('');
  const [formPayerSource, setFormPayerSource] = useState('');
  const [formBearerRule, setFormBearerRule] = useState('');
  const [formEligibleBearerTypes, setFormEligibleBearerTypes] = useState([]);
  const [formRequireReceipts, setFormRequireReceipts] = useState(false);
  const [formApplyPostageLimit, setFormApplyPostageLimit] = useState(false);
  const [formAllowFreeEntry, setFormAllowFreeEntry] = useState(false);
  const [formAdditionalFields, setFormAdditionalFields] = useState([]);
  const [formIsActive, setFormIsActive] = useState(true);
  const [formAmountRequired, setFormAmountRequired] = useState(true);

  // Fetch all options
  const fetchOptions = async () => {
    try {
      setLoading(true);
      const res = await apiFetch('/api/options');
      if (res.ok) {
        const data = await res.json();
        setOptions(Array.isArray(data) ? data : []);
      } else {
        toast.error('案件カテゴリ項目の取得に失敗しました');
      }
    } catch (err) {
      console.error('Error fetching options:', err);
      toast.error('サーバー接続エラー');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOptions();
  }, []);

  // Split into categorized lists
  const expenseTypes = useMemo(() => {
    const list = options.filter(o => o.type === 'ExpenseType');
    return sortExpenseTypes(list);
  }, [options]);

  const advancers = useMemo(() => {
    return options.filter(o => o.type === 'AdvancerCategory');
  }, [options]);

  const bearers = useMemo(() => {
    return options.filter(o => o.type === 'BearingParty');
  }, [options]);

  const customPaymentTypes = useMemo(() => {
    return options.filter(o => o.type === 'PaymentType');
  }, [options]);

  const allPaymentOptions = useMemo(() => {
    const list = STANDARD_PAYMENT_TYPES.map(s => {
      const override = customPaymentTypes.find(c => c.value === s.value);
      if (!override) return { ...s, type: 'PaymentType', isStandard: true };
      return {
        ...s,
        type: 'PaymentType',
        isStandard: true,
        _id: override._id,
        label: override.label || s.label,
        // Blank values on the saved record fall back to the built-in pairing
        defaultAdvancerCategory: override.defaultAdvancerCategory || s.defaultAdvancerCategory || '',
        defaultBearingParty: override.defaultBearingParty || s.defaultBearingParty || ''
      };
    });
    const seen = new Set(STANDARD_PAYMENT_TYPES.map(s => s.value));
    for (const c of customPaymentTypes) {
      if (!seen.has(c.value)) {
        seen.add(c.value);
        list.push({
          type: c.type || 'PaymentType',
          value: c.value,
          label: toJP(c.label) || c.label,
          desc: c.value,
          isStandard: false,
          _id: c._id,
          defaultAdvancerCategory: c.defaultAdvancerCategory || '',
          defaultBearingParty: c.defaultBearingParty || ''
        });
      }
    }
    return list;
  }, [customPaymentTypes]);

  // Quick lookup helper
  const isOthers = (o) => {
    const v = (o.value || '').toLowerCase();
    const l = (o.label || '').toLowerCase();
    return v === 'others' || v === 'other' || v === 'その他' || l === 'others' || l === 'other' || l === 'その他';
  };

  // Filtered lists by search query
  const q = searchQuery.trim().toLowerCase();
  const filterItem = (item) => {
    if (!q) return true;
    const labelJP = toJP(item.label) || '';
    const labelRaw = item.label || '';
    const val = item.value || '';
    return labelJP.toLowerCase().includes(q) || 
           labelRaw.toLowerCase().includes(q) || 
           val.toLowerCase().includes(q);
  };

  const filteredExpenseTypes = useMemo(() => expenseTypes.filter(filterItem), [expenseTypes, q]);
  const filteredAdvancers = useMemo(() => advancers.filter(filterItem), [advancers, q]);
  const filteredBearers = useMemo(() => bearers.filter(filterItem), [bearers, q]);
  const filteredPaymentTypes = useMemo(() => allPaymentOptions.filter(filterItem), [allPaymentOptions, q]);

  // Open Create Modal
  const openCreateModal = (type, manual = true) => {
    setModalMode('create');
    setEditingItem(null);
    setFormType(type);
    setFormLabel('');
    setFormValue('');
    setIsCustomLabelInput(manual);
    setFormDefaultAdvancer(type === 'PaymentType' ? '' : 'Service staff');
    setFormDefaultBearer(type === 'PaymentType' ? '' : 'Service staff');
    setFormDefaultPaymentMethod('');
    setIsCustomPaymentInput(false);
    setCustomPaymentText('');
    setFormDescription('');
    setFormPayerRule('ログインユーザー');
    setFormPayerSource('ログインユーザー');
    setFormBearerRule('選択');
    setFormEligibleBearerTypes(['Staff']);
    setFormRequireReceipts(true);
    setFormApplyPostageLimit(false);
    setFormAllowFreeEntry(false);
    setFormAdditionalFields([]);
    setFormIsActive(true);
    setFormAmountRequired(true);
    setIsModalOpen(true);
  };

  // Open Edit Modal
  const openEditModal = (item) => {
    setModalMode('edit');
    setEditingItem(item);
    const resolvedType = item.type || (
      subTab === 'advancers' ? 'AdvancerCategory' :
      subTab === 'bearers' ? 'BearingParty' :
      subTab === 'paymentTypes' ? 'PaymentType' : 'ExpenseType'
    );
    setFormType(resolvedType);
    setFormLabel(item.label || '');
    setFormValue(item.value || '');
    setIsCustomLabelInput(true);
    
    // Fall back to static mapping if not set on item
    const staticRule = EXPENSE_RULES_MAPPING[item.value] || EXPENSE_RULES_MAPPING[item.label] || {};
    setFormDefaultAdvancer(item.defaultAdvancerCategory || staticRule.advancerCategory || '');
    setFormDefaultBearer(item.defaultBearingParty || staticRule.bearingParty || '');
    
    const curPay = item.defaultPaymentMethod || '';
    setFormDefaultPaymentMethod(curPay);

    const isStandard = !curPay || STANDARD_PAYMENT_TYPES.some(s => s.value === curPay);
    const inCustom = customPaymentTypes.some(c => c.value === curPay);
    if (curPay && !isStandard && !inCustom) {
      setIsCustomPaymentInput(true);
      setCustomPaymentText(curPay);
    } else {
      setIsCustomPaymentInput(false);
      setCustomPaymentText('');
    }

    setFormDescription(item.description || '');
    // Types saved before these rules existed: start from their current 立替者 / 負担先 so saving keeps them
    const currentAdvancer = item.defaultAdvancerCategory || staticRule.advancerCategory || '';
    const currentBearer = item.defaultBearingParty || staticRule.bearingParty || '';
    const derivedPayerRule = ADVANCER_KIND_TO_PAYER_RULE[classifyParty(currentAdvancer)] || 'ログインユーザー';
    setFormPayerRule(item.payerRule || item.initialPayerRule || derivedPayerRule);
    setFormPayerSource(item.payerSource || item.initialPayerSource || derivedPayerRule);
    setFormBearerRule(item.bearerRule || item.finalCostBearerRule || '選択');
    const eligible = Array.isArray(item.eligibleBearerTypes) && item.eligibleBearerTypes.length > 0 
      ? item.eligibleBearerTypes 
      : [BEARER_KIND_TO_ELIGIBLE[classifyParty(currentBearer)] || 'Staff'];
    setFormEligibleBearerTypes(eligible);
    setFormRequireReceipts(item.requireReceipts !== undefined ? !!item.requireReceipts : !!item.requireReceipt);
    // Never saved = only 郵便料金 is limited (same default as registration and the server)
    setFormApplyPostageLimit(typeof item.applyPostageLimit === 'boolean' ? item.applyPostageLimit : item.value === 'Postage');
    setFormAllowFreeEntry(item.allowFreeEntry !== undefined ? !!item.allowFreeEntry : !!item.allowFreeExpenseName);
    setFormAdditionalFields(Array.isArray(item.additionalFields) ? item.additionalFields : []);
    setFormIsActive(item.isActive !== false);
    setFormAmountRequired(item.amountRequired !== false);

    setIsModalOpen(true);
  };

  // Close Modal
  const closeModal = () => {
    setIsModalOpen(false);
    setEditingItem(null);
    setIsCustomLabelInput(true);
    setIsCustomPaymentInput(false);
    setCustomPaymentText('');
    setFormDescription('');
    setFormPayerRule('ログインユーザー');
    setFormPayerSource('ログインユーザー');
    setFormBearerRule('選択');
    setFormEligibleBearerTypes(['Staff']);
    setFormRequireReceipts(true);
    setFormApplyPostageLimit(false);
    setFormAllowFreeEntry(false);
    setFormAdditionalFields([]);
  };

  const toggleBearerType = (typeKey, checked) => {
    setFormEligibleBearerTypes(prev => {
      const set = new Set(prev);
      if (checked) set.add(typeKey);
      else set.delete(typeKey);
      return Array.from(set);
    });
  };

  const addAdditionalField = () => {
    setFormAdditionalFields(prev => [
      ...prev,
      { id: Date.now(), name: '', type: 'テキスト', required: false }
    ]);
  };

  const updateAdditionalField = (idx, field, value) => {
    setFormAdditionalFields(prev => {
      const copy = [...prev];
      copy[idx] = { ...copy[idx], [field]: value };
      return copy;
    });
  };

  const removeAdditionalField = (idx) => {
    setFormAdditionalFields(prev => prev.filter((_, i) => i !== idx));
  };

  // Save Item (Create or Edit)
  const handleSave = async (e) => {
    e?.preventDefault();
    const label = formLabel.trim();
    let value = formValue.trim();
    if (!value) {
      value = label;
    }

    if (!label) {
      toast.error('名称（表示名）を入力してください');
      return;
    }

    // Resolve backward-compatible default advancer and bearing party
    let resolvedAdv = formDefaultAdvancer;
    if (formType === 'ExpenseType') {
      resolvedAdv = PAYER_RULE_TO_ADVANCER[formPayerRule] ?? resolvedAdv;
    }

    let resolvedBear = formDefaultBearer;
    if (formType === 'ExpenseType') {
      if (formEligibleBearerTypes.includes('Farm')) resolvedBear = 'Dispatch destination: Farm';
      else if (formEligibleBearerTypes.includes('VC')) resolvedBear = 'VC';
      else if (formEligibleBearerTypes.includes('Staff')) resolvedBear = 'Service staff';
      else if (formEligibleBearerTypes.includes('Internal')) resolvedBear = 'Support Staff';
      else if (!resolvedBear) resolvedBear = 'Service staff';
    }

    // 処理区分 follows from 立替者 × 負担先 (saved only as a display hint; registration decides it again)
    const resolvedPay = (resolvedAdv && resolvedBear) ? determineProcessType(resolvedAdv, resolvedBear, customPaymentTypes) : '';

    // Standard 処理区分 with no DB record yet: first edit creates the override record
    const isStandardFirstEdit = modalMode === 'edit' && editingItem?.isStandard && !editingItem?._id;
    const keepsPayerBearer = (t) => t === 'ExpenseType' || t === 'PaymentType';
    const payerFor = (t) => t === 'ExpenseType' ? resolvedAdv : t === 'PaymentType' ? formDefaultAdvancer : '';
    const bearerFor = (t) => t === 'ExpenseType' ? resolvedBear : t === 'PaymentType' ? formDefaultBearer : '';
    // The server stores these under initialPayerRule / requireReceipt / ...; send both spellings
    const serverRuleFields = (t) => t === 'ExpenseType' ? {
      initialPayerRule: formPayerRule,
      initialPayerSource: formPayerSource,
      finalCostBearerRule: formBearerRule,
      requireReceipt: formRequireReceipts,
      allowFreeExpenseName: formAllowFreeEntry,
      isActive: formIsActive,
      amountRequired: formAmountRequired
    } : {};

    try {
      if (modalMode === 'create' || isStandardFirstEdit) {
        const payload = {
          type: isStandardFirstEdit ? 'PaymentType' : formType,
          label,
          value: isStandardFirstEdit ? editingItem.value : value,
          description: formDescription,
          defaultAdvancerCategory: keepsPayerBearer(formType) ? payerFor(formType) : '',
          defaultBearingParty: keepsPayerBearer(formType) ? bearerFor(formType) : '',
          defaultPaymentMethod: formType === 'ExpenseType' ? resolvedPay : '',
          payerRule: formType === 'ExpenseType' ? formPayerRule : '',
          payerSource: formType === 'ExpenseType' ? formPayerSource : '',
          bearerRule: formType === 'ExpenseType' ? formBearerRule : '',
          eligibleBearerTypes: formType === 'ExpenseType' ? formEligibleBearerTypes : [],
          requireReceipts: formType === 'ExpenseType' ? formRequireReceipts : false,
          applyPostageLimit: formType === 'ExpenseType' ? formApplyPostageLimit : false,
          allowFreeEntry: formType === 'ExpenseType' ? formAllowFreeEntry : false,
          additionalFields: formType === 'ExpenseType' ? formAdditionalFields : [],
          ...serverRuleFields(formType)
        };

        const res = await apiFetch('/api/options', {
          method: 'POST',
          body: JSON.stringify(payload)
        });

        if (res.ok) {
          const created = await res.json();
          setOptions(prev => [...prev, created]);
          toast.success(isStandardFirstEdit ? `「${toJP(label)}」を更新しました` : `「${toJP(label)}」を追加しました`);
          closeModal();
          window.dispatchEvent(new CustomEvent('oms_options_updated'));
        } else {
          const errData = await res.json().catch(() => ({}));
          toast.error(errData.error || '登録に失敗しました');
        }
      } else {
        // Edit
        const targetType = isOthers(editingItem) ? editingItem.type : formType;
        const payload = {
          type: targetType,
          label,
          value: isOthers(editingItem) ? editingItem.value : value,
          description: formDescription,
          defaultAdvancerCategory: keepsPayerBearer(targetType) ? payerFor(targetType) : '',
          defaultBearingParty: keepsPayerBearer(targetType) ? bearerFor(targetType) : '',
          defaultPaymentMethod: targetType === 'ExpenseType' ? resolvedPay : '',
          payerRule: targetType === 'ExpenseType' ? formPayerRule : '',
          payerSource: targetType === 'ExpenseType' ? formPayerSource : '',
          bearerRule: targetType === 'ExpenseType' ? formBearerRule : '',
          eligibleBearerTypes: targetType === 'ExpenseType' ? formEligibleBearerTypes : [],
          requireReceipts: targetType === 'ExpenseType' ? formRequireReceipts : false,
          applyPostageLimit: targetType === 'ExpenseType' ? formApplyPostageLimit : false,
          allowFreeEntry: targetType === 'ExpenseType' ? formAllowFreeEntry : false,
          additionalFields: targetType === 'ExpenseType' ? formAdditionalFields : [],
          ...serverRuleFields(targetType)
        };

        const editId = editingItem?._id?.$oid || editingItem?._id;
        const res = await apiFetch(`/api/options/${encodeURIComponent(editId)}`, {
          method: 'PUT',
          body: JSON.stringify(payload)
        });

        if (res.ok) {
          const updated = await res.json();
          setOptions(prev => prev.map(o => o._id === updated._id ? updated : o));
          toast.success(`「${toJP(label)}」を更新しました`);
          closeModal();
          window.dispatchEvent(new CustomEvent('oms_options_updated'));
        } else {
          const errData = await res.json().catch(() => ({}));
          toast.error(errData.error || '更新に失敗しました');
        }
      }
    } catch (err) {
      console.error('Error saving option:', err);
      toast.error('保存中にエラーが発生しました');
    }
  };

  // Delete Item
  const handleDelete = async (item) => {
    if (isOthers(item)) {
      toast.error('「その他」はシステムで必須のため削除できません');
      return;
    }

    const confirm = await toastConfirm(`「${toJP(item.label)}」を削除してもよろしいですか？`);
    if (!confirm) return;

    try {
      const rawId = item?._id?.$oid || item?._id || 'by-key';
      const url = `/api/options/${encodeURIComponent(rawId)}?type=${encodeURIComponent(item.type || '')}&value=${encodeURIComponent(item.value || '')}`;
      const res = await apiFetch(url, {
        method: 'DELETE'
      });

      if (res.ok) {
        setOptions(prev => prev.filter(o => (item._id ? o._id !== item._id : !(o.type === item.type && o.value === item.value))));
        toast.success(`「${toJP(item.label)}」を削除しました`);
        window.dispatchEvent(new CustomEvent('oms_options_updated'));
      } else {
        const errData = await res.json().catch(() => ({}));
        toast.error(errData.error || '削除に失敗しました');
      }
    } catch (err) {
      console.error('Error deleting option:', err);
      toast.error('削除中にエラーが発生しました');
    }
  };

  // Sync / populate default rules from EXPENSE_RULES_MAPPING
  const handleSyncDefaultRules = async () => {
    const confirm = await toastConfirm('既定の自動入力ルール（立替者・負担先）を各経費種別に一括適用しますか？');
    if (!confirm) return;

    let updatedCount = 0;
    try {
      setLoading(true);
      for (const exp of expenseTypes) {
        const staticRule = EXPENSE_RULES_MAPPING[exp.value] || EXPENSE_RULES_MAPPING[exp.label];
        if (staticRule) {
          const needUpdate = !exp.defaultAdvancerCategory || !exp.defaultBearingParty;
          if (needUpdate) {
            const res = await apiFetch(`/api/options/${exp._id}`, {
              method: 'PUT',
              body: JSON.stringify({
                label: exp.label,
                value: exp.value,
                defaultAdvancerCategory: exp.defaultAdvancerCategory || staticRule.advancerCategory,
                defaultBearingParty: exp.defaultBearingParty || staticRule.bearingParty,
                defaultPaymentMethod: exp.defaultPaymentMethod || ''
              })
            });
            if (res.ok) updatedCount++;
          }
        }
      }
      await fetchOptions();
      window.dispatchEvent(new CustomEvent('oms_options_updated'));
      toast.success(`${updatedCount}件の自動入力ルールを同期・更新しました`);
    } catch (err) {
      console.error('Error syncing rules:', err);
      toast.error('ルール同期に失敗しました');
    } finally {
      setLoading(false);
    }
  };


  return (
    <div className="flex-1 bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden flex flex-col">
      {/* Header Banner */}
      <div className="p-6 border-b border-gray-200 bg-linear-to-r from-slate-50 to-white">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2.5">
              <div className="p-2 bg-[#162D50] text-white rounded-lg shadow-xs">
                <Box className="w-5 h-5" />
              </div>
              <h2 className="text-xl font-bold text-[#162D50]">案件カテゴリ管理</h2>
              <span className="text-xs bg-blue-100 text-[#162D50] font-semibold px-2.5 py-0.5 rounded-full border border-blue-200">
                経費設定
              </span>
            </div>
            <p className="text-xs sm:text-sm text-gray-500 mt-1.5">
              案件登録や経費申請で利用される「経費の種類」「立替者カテゴリ」「負担先」「処理区分」および連動ルールを管理します。
            </p>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={handleSyncDefaultRules}
              disabled={loading}
              className="flex items-center space-x-1.5 px-3 py-2 text-xs sm:text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 transition-colors shadow-xs cursor-pointer"
              title="初期設定ルールを一括反映"
            >
              <Sparkles className="w-4 h-4 text-amber-500" />
              <span>標準ルール同期</span>
            </button>
            <button
              onClick={fetchOptions}
              disabled={loading}
              className="flex items-center space-x-1.5 px-3 py-2 text-xs sm:text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 transition-colors shadow-xs cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 text-gray-500 ${loading ? 'animate-spin' : ''}`} />
              <span>更新</span>
            </button>
          </div>
        </div>

        {/* Metric Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 mt-5">
          <div className="bg-white p-3.5 rounded-lg border border-gray-200 shadow-xs flex items-center space-x-3">
            <div className="p-2 bg-indigo-50 text-indigo-600 rounded-md">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs text-gray-500 font-medium">経費の種類</p>
              <p className="text-lg font-bold text-gray-900">{expenseTypes.length} <span className="text-xs font-normal text-gray-500">項目</span></p>
            </div>
          </div>
          <div className="bg-white p-3.5 rounded-lg border border-gray-200 shadow-xs flex items-center space-x-3">
            <div className="p-2 bg-emerald-50 text-emerald-600 rounded-md">
              <UserCheck className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs text-gray-500 font-medium">立替者カテゴリ</p>
              <p className="text-lg font-bold text-gray-900">{advancers.length} <span className="text-xs font-normal text-gray-500">項目</span></p>
            </div>
          </div>
          <div className="bg-white p-3.5 rounded-lg border border-gray-200 shadow-xs flex items-center space-x-3">
            <div className="p-2 bg-amber-50 text-amber-600 rounded-md">
              <Building2 className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs text-gray-500 font-medium">負担先</p>
              <p className="text-lg font-bold text-gray-900">{bearers.length} <span className="text-xs font-normal text-gray-500">項目</span></p>
            </div>
          </div>
          <div className="bg-white p-3.5 rounded-lg border border-gray-200 shadow-xs flex items-center space-x-3">
            <div className="p-2 bg-blue-50 text-blue-600 rounded-md">
              <CreditCard className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs text-gray-500 font-medium">処理区分</p>
              <p className="text-lg font-bold text-gray-900">{allPaymentOptions.length} <span className="text-xs font-normal text-gray-500">種類</span></p>
            </div>
          </div>
        </div>
      </div>

      {/* Sub Tabs Bar & Controls */}
      <div className="px-6 py-4 border-b border-gray-200 bg-gray-50/50 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 sm:gap-2">
          <button
            onClick={() => setSubTab('expenseTypes')}
            className={`px-3.5 py-1.5 text-xs sm:text-sm font-semibold rounded-md transition-all cursor-pointer ${
              subTab === 'expenseTypes'
                ? 'bg-[#162D50] text-white shadow-xs'
                : 'bg-white text-gray-700 hover:bg-gray-100 border border-gray-200'
            }`}
          >
            経費の種類 ({expenseTypes.length})
          </button>
          <button
            onClick={() => setSubTab('advancers')}
            className={`px-3.5 py-1.5 text-xs sm:text-sm font-semibold rounded-md transition-all cursor-pointer ${
              subTab === 'advancers'
                ? 'bg-[#162D50] text-white shadow-xs'
                : 'bg-white text-gray-700 hover:bg-gray-100 border border-gray-200'
            }`}
          >
            立替者カテゴリ ({advancers.length})
          </button>
          <button
            onClick={() => setSubTab('bearers')}
            className={`px-3.5 py-1.5 text-xs sm:text-sm font-semibold rounded-md transition-all cursor-pointer ${
              subTab === 'bearers'
                ? 'bg-[#162D50] text-white shadow-xs'
                : 'bg-white text-gray-700 hover:bg-gray-100 border border-gray-200'
            }`}
          >
            負担先 ({bearers.length})
          </button>
          <button
            onClick={() => setSubTab('paymentTypes')}
            className={`px-3.5 py-1.5 text-xs sm:text-sm font-semibold rounded-md transition-all cursor-pointer ${
              subTab === 'paymentTypes'
                ? 'bg-[#162D50] text-white shadow-xs'
                : 'bg-white text-gray-700 hover:bg-gray-100 border border-gray-200'
            }`}
          >
            処理区分 ({allPaymentOptions.length})
          </button>
          <button
            onClick={() => setSubTab('rules')}
            className={`px-3.5 py-1.5 text-xs sm:text-sm font-semibold rounded-md transition-all cursor-pointer ${
              subTab === 'rules'
                ? 'bg-[#162D50] text-white shadow-xs'
                : 'bg-white text-gray-700 hover:bg-gray-100 border border-gray-200'
            }`}
          >
            自動入力ルール一覧
          </button>
        </div>

        <div className="flex items-center space-x-2">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="名称・コードで検索..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs sm:text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] bg-white"
            />
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            onClick={() => {
              const targetType = 
                subTab === 'advancers' ? 'AdvancerCategory' : 
                subTab === 'bearers' ? 'BearingParty' : 
                subTab === 'paymentTypes' ? 'PaymentType' : 'ExpenseType';
              openCreateModal(targetType, true);
            }}
            className="flex items-center space-x-1.5 px-3 py-1.5 text-xs sm:text-sm font-semibold text-white bg-[#162D50] hover:bg-[#0f1f38] rounded-md transition-colors shadow-xs shrink-0 cursor-pointer"
            title="手動で新しい選択肢を追加"
          >
            <Plus className="w-4 h-4" />
            <span>手動で項目を追加</span>
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="p-6 overflow-auto flex-1">
        {/* SUBTAB 1: 経費の種類 (Expense Types) */}
        {subTab === 'expenseTypes' && (
          <div className="border border-gray-200 rounded-lg overflow-hidden shadow-2xs">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 border-b border-gray-200 text-gray-700 text-xs uppercase font-semibold">
                <tr>
                  <th className="py-3 px-4">表示名（日本語）</th>
                  <th className="py-3 px-4">システムコード</th>
                  <th className="py-3 px-4">デフォルト立替者</th>
                  <th className="py-3 px-4">デフォルト負担先</th>
                  <th className="py-3 px-4">処理区分（自動判定）</th>
                  <th className="py-3 px-4 text-center">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {filteredExpenseTypes.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-gray-500 text-sm">
                      該当する経費の種類が見つかりません
                    </td>
                  </tr>
                ) : (
                  filteredExpenseTypes.map((item) => {
                    const staticRule = EXPENSE_RULES_MAPPING[item.value] || EXPENSE_RULES_MAPPING[item.label] || {};
                    const adv = item.defaultAdvancerCategory || staticRule.advancerCategory || '';
                    const bear = item.defaultBearingParty || staticRule.bearingParty || '';
                    const payMethod = (adv && bear) ? determineProcessType(adv, bear, customPaymentTypes) : null;
                    const payMethodConfig = getPaymentMethodDisplay(payMethod);

                    return (
                      <tr key={item._id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4">
                          <div className="flex items-center space-x-2">
                            <span className="font-semibold text-gray-900">{toJP(item.label)}</span>
                            {item.isActive === false && (
                              <span className="text-[10px] bg-gray-200 text-gray-600 font-bold px-1.5 py-0.5 rounded">無効</span>
                            )}
                            {item.label !== toJP(item.label) && (
                              <span className="text-xs text-gray-400">({item.label})</span>
                            )}
                            {isOthers(item) && (
                              <span className="text-[10px] bg-amber-100 text-amber-800 font-bold px-1.5 py-0.5 rounded">
                                システム保護
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-gray-600">
                          {item.value}
                        </td>
                        <td className="py-3 px-4">
                          {adv ? (
                            <span className="inline-flex items-center px-2 py-0.5 text-xs font-medium rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                              {toJP(adv)}
                            </span>
                          ) : (
                            <span className="text-xs text-gray-400">未設定</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {bear ? (
                            <span className="inline-flex items-center px-2 py-0.5 text-xs font-medium rounded bg-blue-50 text-blue-800 border border-blue-200">
                              {toJP(bear)}
                            </span>
                          ) : (
                            <span className="text-xs text-gray-400">未設定</span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {payMethodConfig ? (
                            <span className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded border ${payMethodConfig.color}`}>
                              {payMethodConfig.label}
                            </span>
                          ) : (
                            <span className="text-xs text-gray-400">-</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <div className="flex items-center justify-center space-x-2">
                            <button
                              onClick={() => openEditModal(item)}
                              className="p-1.5 text-gray-600 hover:text-[#162D50] hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                              title="編集"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            {!isOthers(item) && (
                              <button
                                onClick={() => handleDelete(item)}
                                className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                                title="削除"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>

            {/* Quick Add footer button for manual category option */}
            <div className="bg-gray-50/80 px-4 py-2.5 border-t border-gray-200 flex items-center justify-between">
              <span className="text-xs text-gray-500">
                全 {filteredExpenseTypes.length} 項目
              </span>
              <button
                type="button"
                onClick={() => openCreateModal('ExpenseType', true)}
                className="text-xs font-semibold text-blue-600 hover:text-blue-800 flex items-center space-x-1 cursor-pointer transition-colors px-2.5 py-1 hover:bg-blue-50 rounded"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>「表示名（日本語）」を手動で追加</span>
              </button>
            </div>
          </div>
        )}

        {/* SUBTAB 2: 立替者カテゴリ (Advancers) */}
        {subTab === 'advancers' && (
          <div className="border border-gray-200 rounded-lg overflow-hidden shadow-2xs">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 border-b border-gray-200 text-gray-700 text-xs uppercase font-semibold">
                <tr>
                  <th className="py-3 px-4">カテゴリ表示名（日本語）</th>
                  <th className="py-3 px-4">システムコード（Value）</th>
                  <th className="py-3 px-4 text-center">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {filteredAdvancers.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-8 text-center text-gray-500 text-sm">
                      該当する立替者カテゴリが見つかりません
                    </td>
                  </tr>
                ) : (
                  filteredAdvancers.map((item) => (
                    <tr key={item._id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center space-x-2">
                          <span className="font-semibold text-gray-900">{toJP(item.label)}</span>
                          {item.label !== toJP(item.label) && (
                            <span className="text-xs text-gray-400">({item.label})</span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-gray-600">
                        {item.value}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <div className="flex items-center justify-center space-x-2">
                          <button
                            onClick={() => openEditModal(item)}
                            className="p-1.5 text-gray-600 hover:text-[#162D50] hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                            title="編集"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDelete(item)}
                            className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                            title="削除"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* SUBTAB 3: 負担先 (Bearing Parties) */}
        {subTab === 'bearers' && (
          <div className="border border-gray-200 rounded-lg overflow-hidden shadow-2xs">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 border-b border-gray-200 text-gray-700 text-xs uppercase font-semibold">
                <tr>
                  <th className="py-3 px-4">負担先表示名（日本語）</th>
                  <th className="py-3 px-4">システムコード（Value）</th>
                  <th className="py-3 px-4 text-center">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {filteredBearers.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="py-8 text-center text-gray-500 text-sm">
                      該当する負担先が見つかりません
                    </td>
                  </tr>
                ) : (
                  filteredBearers.map((item) => (
                    <tr key={item._id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center space-x-2">
                          <span className="font-semibold text-gray-900">{toJP(item.label)}</span>
                          {item.label !== toJP(item.label) && (
                            <span className="text-xs text-gray-400">({item.label})</span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-gray-600">
                        {item.value}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <div className="flex items-center justify-center space-x-2">
                          <button
                            onClick={() => openEditModal(item)}
                            className="p-1.5 text-gray-600 hover:text-[#162D50] hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                            title="編集"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDelete(item)}
                            className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                            title="削除"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* SUBTAB 4: 処理区分 (Payment Processing Types) */}
        {subTab === 'paymentTypes' && (
          <div className="space-y-4">
            <div className="border border-gray-200 rounded-lg overflow-hidden shadow-2xs">
              <table className="w-full text-left text-sm">
                <thead className="bg-gray-50 border-b border-gray-200 text-gray-700 text-xs uppercase font-semibold">
                  <tr>
                    <th className="py-3 px-4">表示名（日本語）</th>
                    <th className="py-3 px-4">立替者</th>
                    <th className="py-3 px-4">負担先</th>
                    <th className="py-3 px-4">システムコード（Value）</th>
                    <th className="py-3 px-4">区分</th>
                    <th className="py-3 px-4 text-center">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {filteredPaymentTypes.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-gray-500 text-sm">
                        該当する処理区分が見つかりません
                      </td>
                    </tr>
                  ) : (
                    filteredPaymentTypes.map((item, idx) => {
                      return (
                        <tr key={item._id || item.value || idx} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 px-4">
                            <div className="flex items-center space-x-2">
                              <span className="font-semibold text-gray-900">{toJP(item.label)}</span>
                              {item.label !== toJP(item.label) && (
                                <span className="text-xs text-gray-400">({item.label})</span>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-gray-800">
                            {item.defaultAdvancerCategory ? toJP(item.defaultAdvancerCategory) : <span className="text-xs text-gray-400">未設定</span>}
                          </td>
                          <td className="py-3 px-4 text-gray-800">
                            {item.defaultBearingParty ? toJP(item.defaultBearingParty) : <span className="text-xs text-gray-400">未設定</span>}
                          </td>
                          <td className="py-3 px-4 font-mono text-xs text-gray-600">
                            {item.value}
                          </td>
                          <td className="py-3 px-4">
                            {item.isStandard ? (
                              <span className="inline-flex items-center px-2 py-0.5 text-xs font-medium rounded bg-gray-100 text-gray-700 border border-gray-200">
                                標準システム項目
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 text-xs font-medium rounded bg-blue-50 text-blue-700 border border-blue-200">
                                手動追加項目
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-center">
                            <div className="flex items-center justify-center space-x-2">
                              <button
                                onClick={() => openEditModal(item)}
                                className="p-1.5 text-gray-600 hover:text-[#162D50] hover:bg-gray-100 rounded-md transition-colors cursor-pointer"
                                title="編集"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              {!item.isStandard && (
                                <button
                                  onClick={() => handleDelete(item)}
                                  className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                                  title="削除"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* SUBTAB 5: 自動入力ルール一覧 (Rule Matrix) */}
        {subTab === 'rules' && (
          <div className="space-y-6">
            <div className="bg-blue-50/60 border border-blue-200 rounded-lg p-4 text-xs sm:text-sm text-blue-900 flex items-start space-x-3">
              <ShieldCheck className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">自動連動の仕組み</p>
                <p className="mt-1 text-blue-800 leading-relaxed">
                  案件作成時にスタッフが「経費の種類」を選択すると、ここで定義された「立替者カテゴリ」と「負担先」が瞬時にフォームに自動反映され、それらに基づいて「処理区分（給与加算/控除/振込/手動指定等）」が自動決定されます。
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {expenseTypes.map((item) => {
                const staticRule = EXPENSE_RULES_MAPPING[item.value] || EXPENSE_RULES_MAPPING[item.label] || {};
                const adv = item.defaultAdvancerCategory || staticRule.advancerCategory || '';
                const bear = item.defaultBearingParty || staticRule.bearingParty || '';
                const payMethod = (adv && bear) ? determineProcessType(adv, bear, customPaymentTypes) : null;
                const payMethodConfig = getPaymentMethodDisplay(payMethod);

                return (
                  <div key={item._id} className="bg-white border border-gray-200 rounded-lg p-4 shadow-2xs hover:shadow-xs transition-shadow flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between mb-3 border-b border-gray-100 pb-2">
                        <span className="font-bold text-[#162D50] text-sm">{toJP(item.label)}{item.isActive === false && <span className="ml-1.5 text-[10px] bg-gray-200 text-gray-600 font-bold px-1.5 py-0.5 rounded align-middle">無効</span>}</span>
                        <button
                          onClick={() => openEditModal(item)}
                          className="text-xs text-blue-600 hover:text-blue-800 font-medium flex items-center space-x-1"
                        >
                          <Edit2 className="w-3 h-3" />
                          <span>ルール編集</span>
                        </button>
                      </div>

                      <div className="space-y-2 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="text-gray-500">立替者:</span>
                          <span className="font-semibold text-gray-800">{adv ? toJP(adv) : '未設定'}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-gray-500">負担先:</span>
                          <span className="font-semibold text-gray-800">{bear ? toJP(bear) : '未設定'}</span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between">
                      <span className="text-[11px] text-gray-400">処理区分:</span>
                      {payMethodConfig ? (
                        <div className="flex items-center space-x-1">
                          <span className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${payMethodConfig.color}`}>
                            {payMethodConfig.label}
                          </span>
                        </div>
                      ) : (
                        <span className="text-[11px] text-gray-400">未連動</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Redesigned modal for ExpenseType Create / Edit matching the format design */}
      {isModalOpen && formType === 'ExpenseType' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl border border-gray-200 overflow-hidden flex flex-col max-h-[92vh] animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="px-6 sm:px-8 py-5 border-b border-gray-100 flex items-start justify-between bg-white shrink-0">
              <div>
                <h2 className="text-xl sm:text-2xl font-bold text-gray-900 tracking-tight">
                  {modalMode === 'create' ? '費用種別を追加' : '費用種別を編集'}
                </h2>
                <p className="text-xs text-gray-500 font-medium mt-0.5">
                  {modalMode === 'create' ? 'Add Expense Type' : 'Edit Expense Type'}
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                className="flex items-center space-x-1.5 px-3.5 py-1.5 text-xs text-gray-700 hover:text-gray-900 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors shadow-2xs font-medium cursor-pointer"
              >
                <X className="w-3.5 h-3.5 text-gray-500" />
                <span>閉じる</span>
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 sm:p-8 space-y-4 sm:space-y-5 overflow-y-auto flex-1 text-sm bg-white">
              {/* SECTION 1: 基本情報 Basic Information */}
              <div className="bg-[#f0f6ff]/70 border border-blue-100 rounded-xl p-4 sm:p-5 space-y-3">
                <div className="flex items-center space-x-2">
                  <span className="w-5 h-5 rounded-full bg-[#1e40af] text-white text-xs font-bold flex items-center justify-center shrink-0">
                    1
                  </span>
                  <h3 className="font-bold text-gray-900 text-sm sm:text-base">基本情報</h3>
                  <span className="text-xs text-gray-500 font-medium">Basic Information</span>
                </div>

                {/* 管理コード is not shown (修正依頼 11/11): the code is set from the name on create and kept on edit */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
                  {/* 費用種別名 */}
                  <div>
                    <div className="flex items-center space-x-1.5 mb-1">
                      <label className="text-xs font-bold text-gray-800">費用種別名</label>
                      <span className="bg-red-50 text-red-600 text-[10px] font-bold px-1.5 py-0.2 rounded border border-red-200">
                        必須
                      </span>
                    </div>
                    <p className="text-[11px] text-gray-400 mb-1.5">Expense Type Name</p>
                    <input
                      type="text"
                      required
                      value={formLabel}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFormLabel(val);
                        if (modalMode === 'create' && (!formValue || formValue === formLabel)) setFormValue(val);
                      }}
                      placeholder="VISA申請代"
                      className="w-full px-3.5 py-2.5 bg-white border border-gray-300 rounded-lg text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    />
                  </div>

                  {/* 説明・補足 */}
                  <div>
                    <div className="flex items-center space-x-1.5 mb-1">
                      <label className="text-xs font-bold text-gray-800">説明・補足</label>
                    </div>
                    <p className="text-[11px] text-gray-400 mb-1.5">Description</p>
                    <textarea
                      rows={2}
                      value={formDescription}
                      onChange={(e) => setFormDescription(e.target.value)}
                      placeholder="VISA申請にかかる費用。ログインユーザーが立て替え、サービススタッフへ給与天引き。"
                      className="w-full px-3.5 py-2 bg-white border border-gray-300 rounded-lg text-xs sm:text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 resize-none"
                    />
                  </div>

                  {/* 有効・無効 */}
                  <div className="flex items-start space-x-2.5">
                    <input
                      type="checkbox"
                      id="expenseTypeIsActive"
                      checked={formIsActive}
                      onChange={(e) => setFormIsActive(e.target.checked)}
                      className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 mt-0.5 shrink-0"
                    />
                    <div>
                      <label htmlFor="expenseTypeIsActive" className="text-xs font-bold text-gray-800 cursor-pointer block">
                        有効（登録画面に表示する）
                      </label>
                      <p className="text-[11px] text-gray-400">Active</p>
                      <p className="text-[11px] text-gray-500 mt-1 leading-relaxed">
                        チェックを外すと、新規案件・スタッフ経費精算の種類の選択肢に出なくなります。登録済みの案件はそのまま残ります。
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* SECTION 2: 立替・負担設定 Payer and Cost Bearer Settings */}
              <div className="bg-[#f0f6ff]/70 border border-blue-100 rounded-xl p-4 sm:p-5 space-y-3">
                <div className="flex items-center space-x-2">
                  <span className="w-5 h-5 rounded-full bg-[#1e40af] text-white text-xs font-bold flex items-center justify-center shrink-0">
                    2
                  </span>
                  <h3 className="font-bold text-gray-900 text-sm sm:text-base">立替・負担設定</h3>
                  <span className="text-xs text-gray-500 font-medium">Payer and Cost Bearer Settings</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
                  {/* 立替者の決め方 */}
                  <div>
                    <div className="flex items-center space-x-1.5 mb-1">
                      <label className="text-xs font-bold text-gray-800">立替者の決め方</label>
                      <span className="bg-red-50 text-red-600 text-[10px] font-bold px-1.5 py-0.2 rounded border border-red-200">
                        必須
                      </span>
                    </div>
                    <p className="text-[11px] text-gray-400 mb-1.5">Initial Payer Rule</p>
                    <select
                      value={formPayerRule}
                      onChange={(e) => {
                        const r = e.target.value;
                        setFormPayerRule(r);
                        if (r !== '案件ごとに選択') setFormPayerSource(r);
                        setFormDefaultAdvancer(PAYER_RULE_TO_ADVANCER[r] ?? '');
                      }}
                      className="w-full px-3 py-2.5 bg-white border border-gray-300 rounded-lg text-xs sm:text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    >
                      <option value="ログインユーザー">ログインユーザー（VC側の立替）</option>
                      <option value="社内ユーザー">社内ユーザー（本人の立替）</option>
                      <option value="サービススタッフ">サービススタッフ</option>
                      <option value="農家">農家</option>
                      <option value="VC">法人（VC）</option>
                      <option value="案件ごとに選択">案件ごとに選択</option>
                    </select>
                  </div>

                  {/* 立替者の選択元 */}
                  <div>
                    <div className="flex items-center space-x-1.5 mb-1">
                      <label className="text-xs font-bold text-gray-800">立替者の選択元</label>
                    </div>
                    <p className="text-[11px] text-gray-400 mb-1.5">Initial Payer Source</p>
                    <select
                      value={formPayerSource}
                      onChange={(e) => setFormPayerSource(e.target.value)}
                      className="w-full px-3 py-2.5 bg-white border border-gray-300 rounded-lg text-xs sm:text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    >
                      <option value="ログインユーザー">ログインユーザー</option>
                      <option value="社内ユーザー">社内ユーザー</option>
                      <option value="サービススタッフ">サービススタッフ</option>
                      <option value="農家">農家</option>
                      <option value="VC">法人（VC）</option>
                    </select>
                  </div>

                  {/* 最終負担先の決め方 */}
                  <div>
                    <div className="flex items-center space-x-1.5 mb-1">
                      <label className="text-xs font-bold text-gray-800">最終負担先の決め方</label>
                      <span className="bg-red-50 text-red-600 text-[10px] font-bold px-1.5 py-0.2 rounded border border-red-200">
                        必須
                      </span>
                    </div>
                    <p className="text-[11px] text-gray-400 mb-1.5">Final Cost Bearer Rule</p>
                    <select
                      value={formBearerRule}
                      onChange={(e) => setFormBearerRule(e.target.value)}
                      className="w-full px-3 py-2.5 bg-white border border-gray-300 rounded-lg text-xs sm:text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    >
                      <option value="選択">選択</option>
                      <option value="固定">固定</option>
                      <option value="自動判定">自動判定</option>
                    </select>
                  </div>

                  {/* 最終負担先として選べる区分 */}
                  <div>
                    <div className="flex items-center space-x-1.5 mb-1">
                      <label className="text-xs font-bold text-gray-800">最終負担先として選べる区分</label>
                      <span className="bg-red-50 text-red-600 text-[10px] font-bold px-1.5 py-0.2 rounded border border-red-200">
                        必須
                      </span>
                    </div>
                    <p className="text-[11px] text-gray-400 mb-2">Eligible Final Cost Bearer Types</p>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                      <label className="flex items-center space-x-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={formEligibleBearerTypes.includes('VC')}
                          onChange={(e) => toggleBearerType('VC', e.target.checked)}
                          className="w-3.5 h-3.5 rounded text-blue-600 focus:ring-blue-500"
                        />
                        <span className="text-gray-700">法人（VC）</span>
                        <span className="text-[10px] text-gray-400">VC Company</span>
                      </label>

                      <label className="flex items-center space-x-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={formEligibleBearerTypes.includes('Internal')}
                          onChange={(e) => toggleBearerType('Internal', e.target.checked)}
                          className="w-3.5 h-3.5 rounded text-blue-600 focus:ring-blue-500"
                        />
                        <span className="text-gray-700">社内ユーザー</span>
                        <span className="text-[10px] text-gray-400">Internal User</span>
                      </label>

                      <label className="flex items-center space-x-1 cursor-pointer font-medium">
                        <input
                          type="checkbox"
                          checked={formEligibleBearerTypes.includes('Staff')}
                          onChange={(e) => toggleBearerType('Staff', e.target.checked)}
                          className="w-3.5 h-3.5 rounded text-blue-600 focus:ring-blue-500"
                        />
                        <span className="text-gray-800">スタッフ</span>
                        <span className="text-[10px] text-gray-400">Service Staff</span>
                      </label>

                      <label className="flex items-center space-x-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={formEligibleBearerTypes.includes('Farm')}
                          onChange={(e) => toggleBearerType('Farm', e.target.checked)}
                          className="w-3.5 h-3.5 rounded text-blue-600 focus:ring-blue-500"
                        />
                        <span className="text-gray-700">農家</span>
                        <span className="text-[10px] text-gray-400">Farm</span>
                      </label>

                      <label className="flex items-center space-x-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={formEligibleBearerTypes.includes('Other')}
                          onChange={(e) => toggleBearerType('Other', e.target.checked)}
                          className="w-3.5 h-3.5 rounded text-blue-600 focus:ring-blue-500"
                        />
                        <span className="text-gray-700">その他</span>
                        <span className="text-[10px] text-gray-400">Other</span>
                      </label>
                    </div>
                  </div>
                </div>
              </div>

              {/* SECTION 3: 登録条件 Registration Conditions */}
              <div className="bg-[#f0f6ff]/70 border border-blue-100 rounded-xl p-4 sm:p-5 space-y-3">
                <div className="flex items-center space-x-2">
                  <span className="w-5 h-5 rounded-full bg-[#1e40af] text-white text-xs font-bold flex items-center justify-center shrink-0">
                    3
                  </span>
                  <h3 className="font-bold text-gray-900 text-sm sm:text-base">登録条件</h3>
                  <span className="text-xs text-gray-500 font-medium">Registration Conditions</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
                  {/* 金額を必須にする */}
                  <div className="flex items-start space-x-2.5">
                    <input
                      type="checkbox"
                      id="amountRequired"
                      checked={formAmountRequired}
                      onChange={(e) => setFormAmountRequired(e.target.checked)}
                      className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 mt-0.5 shrink-0"
                    />
                    <div>
                      <label htmlFor="amountRequired" className="text-xs font-bold text-gray-800 cursor-pointer block">
                        金額を必須にする
                      </label>
                      <p className="text-[11px] text-gray-400">Amount Required</p>
                      <p className="text-[11px] text-gray-500 mt-1 leading-relaxed">
                        登録時に金額の入力を必須にします。
                      </p>
                    </div>
                  </div>

                  {/* 領収書・添付書類を必須にする */}
                  <div className="flex items-start space-x-2.5">
                    <input
                      type="checkbox"
                      id="requireReceipts"
                      checked={formRequireReceipts}
                      onChange={(e) => setFormRequireReceipts(e.target.checked)}
                      className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 mt-0.5 shrink-0"
                    />
                    <div>
                      <label htmlFor="requireReceipts" className="text-xs font-bold text-gray-800 cursor-pointer block">
                        領収書・添付書類を必須にする
                      </label>
                      <p className="text-[11px] text-gray-400">Require Supporting Documents</p>
                      <p className="text-[11px] text-gray-500 mt-1 leading-relaxed">
                        登録時に領収書・請求書・画像等の添付を必須にします。
                      </p>
                    </div>
                  </div>

                  {/* 郵送費上限を適用する */}
                  <div className="flex items-start space-x-2.5">
                    <input
                      type="checkbox"
                      id="applyPostageLimit"
                      checked={formApplyPostageLimit}
                      onChange={(e) => setFormApplyPostageLimit(e.target.checked)}
                      className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 mt-0.5 shrink-0"
                    />
                    <div>
                      <label htmlFor="applyPostageLimit" className="text-xs font-bold text-gray-800 cursor-pointer block">
                        郵送費上限を適用する
                      </label>
                      <p className="text-[11px] text-gray-400">Apply Postage Limit</p>
                      <p className="text-[11px] text-gray-500 mt-1 leading-relaxed">
                        区間別の上限を適用します。処理金額は「実費」と「上限」の低いほうになります（上限を超えても登録は止めません）。
                      </p>
                    </div>
                  </div>

                  {/* 費用名を自由入力できるようにする */}
                  <div className="flex items-start space-x-2.5">
                    <input
                      type="checkbox"
                      id="allowFreeEntry"
                      checked={formAllowFreeEntry}
                      onChange={(e) => setFormAllowFreeEntry(e.target.checked)}
                      className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 mt-0.5 shrink-0"
                    />
                    <div>
                      <label htmlFor="allowFreeEntry" className="text-xs font-bold text-gray-800 cursor-pointer block">
                        費用名を自由入力できるようにする
                      </label>
                      <p className="text-[11px] text-gray-400">Allow Free Entry for Expense Name</p>
                      <p className="text-[11px] text-gray-500 mt-1 leading-relaxed">
                        「その他」等で費用名を自由に入力できるようにします。
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* SECTION 4: 追加入力項目 Additional Fields */}
              <div className="bg-[#f0f6ff]/70 border border-blue-100 rounded-xl p-4 sm:p-5 space-y-3">
                <div className="flex items-center space-x-2">
                  <span className="w-5 h-5 rounded-full bg-[#1e40af] text-white text-xs font-bold flex items-center justify-center shrink-0">
                    4
                  </span>
                  <h3 className="font-bold text-gray-900 text-sm sm:text-base">追加入力項目</h3>
                  <span className="text-xs text-gray-500 font-medium">Additional Fields</span>
                </div>

                <div className="space-y-2">
                  {/* Header row */}
                  <div className="grid grid-cols-12 gap-3 text-[11px] font-bold text-gray-700 px-2 pb-1 border-b border-blue-100">
                    <div className="col-span-1"></div>
                    <div className="col-span-5">
                      <span>項目名</span> <span className="text-gray-400 font-normal">Field Name</span>
                    </div>
                    <div className="col-span-3">
                      <span>入力形式</span> <span className="text-gray-400 font-normal">Input Type</span>
                    </div>
                    <div className="col-span-2 text-center">
                      <span>必須</span> <span className="text-gray-400 font-normal">Required</span>
                    </div>
                    <div className="col-span-1 text-center">
                      <span>操作</span> <span className="text-gray-400 font-normal">Actions</span>
                    </div>
                  </div>

                  {formAdditionalFields.map((field, idx) => (
                    <div key={field.id || idx} className="grid grid-cols-12 gap-3 items-center bg-white p-2 rounded-lg border border-gray-200">
                      <div className="col-span-1 flex items-center justify-center text-gray-400 cursor-grab">
                        <GripVertical className="w-4 h-4" />
                      </div>
                      <div className="col-span-5">
                        <input
                          type="text"
                          value={field.name}
                          onChange={(e) => updateAdditionalField(idx, 'name', e.target.value)}
                          placeholder="例: 訪問先、用途"
                          className="w-full px-3 py-1.5 bg-white border border-gray-300 rounded-md text-xs sm:text-sm text-gray-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                        />
                      </div>
                      <div className="col-span-3">
                        <select
                          value={field.type}
                          onChange={(e) => updateAdditionalField(idx, 'type', e.target.value)}
                          className="w-full px-2.5 py-1.5 bg-white border border-gray-300 rounded-md text-xs sm:text-sm text-gray-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                        >
                          <option value="テキスト">テキスト</option>
                          <option value="数値">数値</option>
                          <option value="日付">日付</option>
                          <option value="選択肢">選択肢</option>
                        </select>
                        {field.type === '選択肢' && (
                          <input
                            type="text"
                            value={Array.isArray(field.choices) ? field.choices.join(', ') : (field.choices || '')}
                            onChange={(e) => updateAdditionalField(idx, 'choices', e.target.value)}
                            placeholder="選択肢をカンマ区切りで入力"
                            aria-label={`${field.name || '項目'} の選択肢`}
                            className="mt-1.5 w-full px-2.5 py-1.5 bg-white border border-gray-300 rounded-md text-xs text-gray-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                          />
                        )}
                      </div>
                      <div className="col-span-2 flex items-center justify-center">
                        <input
                          type="checkbox"
                          checked={field.required}
                          onChange={(e) => updateAdditionalField(idx, 'required', e.target.checked)}
                          className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500"
                        />
                      </div>
                      <div className="col-span-1 flex items-center justify-center">
                        <button
                          type="button"
                          onClick={() => removeAdditionalField(idx)}
                          className="p-1 text-red-500 hover:text-red-700 hover:bg-red-50 rounded transition-colors cursor-pointer"
                          title="削除"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-3">
                  <button
                    type="button"
                    onClick={addAdditionalField}
                    className="flex items-center space-x-1.5 px-3 py-1.5 text-xs font-bold text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors shadow-2xs cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-gray-600" />
                    <span>項目を追加</span>
                    <span className="text-[10px] text-gray-400 font-normal">Add Field</span>
                  </button>
                </div>
              </div>

              {/* FOOTER */}
              <div className="flex items-center justify-end space-x-3 pt-3">
                <button
                  type="button"
                  onClick={closeModal}
                  className="px-5 py-2.5 text-xs sm:text-sm font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors cursor-pointer text-center"
                >
                  <div>キャンセル</div>
                  <div className="text-[10px] text-gray-400">Cancel</div>
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 text-xs sm:text-sm font-bold text-white bg-[#059669] hover:bg-[#047857] rounded-lg transition-colors shadow-xs cursor-pointer text-center"
                >
                  <div>{modalMode === 'create' ? '登録する' : '変更を保存'}</div>
                  <div className="text-[10px] text-emerald-100 font-normal">{modalMode === 'create' ? 'Register' : 'Save Changes'}</div>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal for Add / Edit (non-ExpenseType items) */}
      {isModalOpen && formType !== 'ExpenseType' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-lg shadow-xl w-full max-w-lg border border-gray-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between bg-slate-50">
              <div className="flex items-center space-x-2">
                <Box className="w-5 h-5 text-[#162D50]" />
                <h3 className="text-base font-bold text-[#162D50]">
                  {modalMode === 'create' ? '新規カテゴリ項目を追加' : 'カテゴリ項目の編集'}
                </h3>
              </div>
              <button onClick={closeModal} className="text-gray-400 hover:text-gray-600 p-1 rounded-md transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4 text-sm">
              <div>
                <label className="block font-bold text-gray-700 mb-1">
                  項目種別 <span className="text-red-500">*</span>
                </label>
                <select
                  value={formType}
                  disabled={modalMode === 'edit' && isOthers(editingItem)}
                  onChange={(e) => setFormType(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 bg-white rounded-md text-gray-700 text-xs font-medium focus:outline-none focus:ring-1 focus:ring-[#162D50] disabled:bg-gray-100 disabled:text-gray-500"
                >
                  <option value="AdvancerCategory">立替者カテゴリ (AdvancerCategory)</option>
                  <option value="BearingParty">負担先 (BearingParty)</option>
                  <option value="PaymentType">処理区分 (PaymentType)</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-gray-700 mb-1">
                  表示名（日本語） <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="例: 現金手渡し、農場への直接回収 など"
                  value={formLabel}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFormLabel(val);
                    if (modalMode === 'create' && (!formValue || formValue === formLabel)) setFormValue(val);
                  }}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] text-sm"
                />
              </div>

              <div>
                <label className="block font-bold text-gray-700 mb-1">
                  識別コード（半角英数またはキー）
                  <span className="text-gray-400 font-normal text-xs ml-1">（空欄の場合は表示名から自動設定）</span>
                </label>
                <input
                  type="text"
                  disabled={modalMode === 'edit' && (isOthers(editingItem) || editingItem?.isStandard)}
                  placeholder="例: Parking Fee, CashHandover（空欄でも可）"
                  value={formValue}
                  onChange={(e) => setFormValue(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] disabled:bg-gray-100 font-mono text-xs"
                />
                <p className="text-[11px] text-gray-400 mt-1">システム内部や集計で使用される識別子です。空欄の場合は表示名が自動適用されます。</p>
              </div>

              {formType === 'PaymentType' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">立替者</label>
                    <select
                      value={formDefaultAdvancer}
                      onChange={(e) => setFormDefaultAdvancer(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 bg-white rounded-md text-gray-700 text-sm focus:outline-none focus:ring-1 focus:ring-[#162D50]"
                    >
                      <option value="">未設定</option>
                      {advancers.map(a => (
                        <option key={a._id || a.value} value={a.value}>{toJP(a.label) || a.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-gray-700 mb-1">負担先</label>
                    <select
                      value={formDefaultBearer}
                      onChange={(e) => setFormDefaultBearer(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 bg-white rounded-md text-gray-700 text-sm focus:outline-none focus:ring-1 focus:ring-[#162D50]"
                    >
                      <option value="">未設定</option>
                      {bearers.map(b => (
                        <option key={b._id || b.value} value={b.value}>{toJP(b.label) || b.label}</option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-gray-200">
                <button type="button" onClick={closeModal} className="px-4 py-2 text-xs sm:text-sm font-medium text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-md transition-colors cursor-pointer">
                  キャンセル
                </button>
                <button type="submit" className="px-5 py-2 text-xs sm:text-sm font-bold text-white bg-[#162D50] hover:bg-[#0f1f38] rounded-md transition-colors shadow-xs cursor-pointer">
                  {modalMode === 'create' ? '登録する' : '変更を保存'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}