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
  getPaymentMethod, 
  EXPENSE_RULES_MAPPING, 
  sortExpenseTypes,
  optionLabelJP,
  PAYMENT_PROCESSING_OPTIONS,
  getMergedPaymentOptions
} from '../../utils/expenseRules.js';

const STANDARD_PAYMENT_TYPES = [
  { value: 'salary_addition', label: '給与加算', desc: 'salary_addition' },
  { value: 'salary_deduction', label: '給与控除', desc: 'salary_deduction' },
  { value: 'client_invoice', label: '顧客請求', desc: 'client_invoice' },
  { value: 'direct_transfer', label: '銀行振込', desc: 'direct_transfer' }
];

export const PRESET_EXPENSE_SUGGESTIONS = [
  { label: '駐車場代', code: 'Parking Fee', adv: 'Service staff', bear: 'VC', pay: 'salary_addition' },
  { label: 'ガソリン代・燃料費', code: 'Gasoline Fee', adv: 'Service staff', bear: 'VC', pay: 'salary_addition' },
  { label: '通信費・Wi-Fi通信費', code: 'Communication Expense', adv: 'Service staff', bear: 'VC', pay: 'salary_addition' },
  { label: '消耗品費・文房具代', code: 'Consumables Expense', adv: 'VC', bear: 'Dispatch destination: Farm', pay: 'direct_transfer' },
  { label: '宿泊手当・宿泊費', code: 'Accommodation Allowance', adv: 'VC', bear: 'Service staff', pay: 'salary_deduction' },
  { label: '研修費・講習受講料', code: 'Training Course Fee', adv: 'VC', bear: 'Service staff', pay: 'salary_deduction' },
  { label: '制服代・作業着代', code: 'Uniform Fee', adv: 'VC', bear: 'Service staff', pay: 'salary_deduction' },
  { label: '飲食費・交際費', code: 'Entertainment Food Expense', adv: 'Service staff', bear: 'VC', pay: 'salary_addition' },
  { label: '事務手数料・送金手数料', code: 'Administrative Fee', adv: 'VC', bear: 'Service staff', pay: 'salary_deduction' },
  { label: '工具・器具代', code: 'Tools Equipment Expense', adv: 'VC', bear: 'Dispatch destination: Farm', pay: 'direct_transfer' },
  { label: '荷物運送費・配送費', code: 'Shipping Delivery Fee', adv: 'Service staff', bear: 'VC', pay: 'salary_addition' },
  { label: 'その他雑費', code: 'Miscellaneous Expense', adv: '', bear: '', pay: '' }
];

const PAYMENT_METHOD_LABELS = {
  'salary_addition': { label: '給与加算', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  'salary_deduction': { label: '給与控除', color: 'bg-rose-50 text-rose-700 border-rose-200' },
  'client_invoice': { label: '顧客請求', color: 'bg-blue-50 text-blue-700 border-blue-200' },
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
    const list = STANDARD_PAYMENT_TYPES.map(s => ({ ...s, isStandard: true }));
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
          _id: c._id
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
    setFormDefaultAdvancer('');
    setFormDefaultBearer('');
    setFormDefaultPaymentMethod('');
    setIsCustomPaymentInput(false);
    setCustomPaymentText('');
    setFormDescription('');
    setFormPayerRule('');
    setFormPayerSource('');
    setFormBearerRule('');
    setFormEligibleBearerTypes([]);
    setFormRequireReceipts(false);
    setFormApplyPostageLimit(false);
    setFormAllowFreeEntry(false);
    setFormAdditionalFields([]);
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
    setFormPayerRule(item.payerRule || '');
    setFormPayerSource(item.payerSource || '');
    setFormBearerRule(item.bearerRule || '');
    setFormEligibleBearerTypes(Array.isArray(item.eligibleBearerTypes) ? item.eligibleBearerTypes : []);
    setFormRequireReceipts(!!item.requireReceipts);
    setFormApplyPostageLimit(!!item.applyPostageLimit);
    setFormAllowFreeEntry(!!item.allowFreeEntry);
    setFormAdditionalFields(Array.isArray(item.additionalFields) ? item.additionalFields : []);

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
    setFormPayerRule('');
    setFormPayerSource('');
    setFormBearerRule('');
    setFormEligibleBearerTypes([]);
    setFormRequireReceipts(false);
    setFormApplyPostageLimit(false);
    setFormAllowFreeEntry(false);
    setFormAdditionalFields([]);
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

    // Determine target payment method
    let finalPaymentMethod = formDefaultPaymentMethod;
    if (formType === 'ExpenseType' && isCustomPaymentInput && customPaymentText.trim()) {
      finalPaymentMethod = customPaymentText.trim();

      // If custom option doesn't exist yet, automatically persist it as a PaymentType option!
      const exists = allPaymentOptions.some(p => p.value === finalPaymentMethod || p.label === finalPaymentMethod);
      if (!exists) {
        try {
          const res = await apiFetch('/api/options', {
            method: 'POST',
            body: JSON.stringify({
              type: 'PaymentType',
              label: finalPaymentMethod,
              value: finalPaymentMethod
            })
          });
          if (res.ok) {
            const newOpt = await res.json();
            setOptions(prev => [...prev, newOpt]);
          }
        } catch (err) {
          console.warn('Could not register new custom payment type:', err);
        }
      }
    }

    try {
      if (modalMode === 'create') {
        const payload = {
          type: formType,
          label,
          value,
          description: formDescription,
          defaultAdvancerCategory: formType === 'ExpenseType' ? (formPayerSource || formDefaultAdvancer) : '',
          defaultBearingParty: formType === 'ExpenseType' ? (formBearerRule || formDefaultBearer) : '',
          defaultPaymentMethod: formType === 'ExpenseType' ? finalPaymentMethod : '',
          payerRule: formType === 'ExpenseType' ? formPayerRule : '',
          payerSource: formType === 'ExpenseType' ? formPayerSource : '',
          bearerRule: formType === 'ExpenseType' ? formBearerRule : '',
          eligibleBearerTypes: formType === 'ExpenseType' ? formEligibleBearerTypes : [],
          requireReceipts: formType === 'ExpenseType' ? formRequireReceipts : false,
          applyPostageLimit: formType === 'ExpenseType' ? formApplyPostageLimit : false,
          allowFreeEntry: formType === 'ExpenseType' ? formAllowFreeEntry : false,
          additionalFields: formType === 'ExpenseType' ? formAdditionalFields : []
        };

        const res = await apiFetch('/api/options', {
          method: 'POST',
          body: JSON.stringify(payload)
        });

        if (res.ok) {
          const created = await res.json();
          setOptions(prev => [...prev, created]);
          toast.success(`「${toJP(label)}」を追加しました`);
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
          defaultAdvancerCategory: targetType === 'ExpenseType' ? (formPayerSource || formDefaultAdvancer) : '',
          defaultBearingParty: targetType === 'ExpenseType' ? (formBearerRule || formDefaultBearer) : '',
          defaultPaymentMethod: targetType === 'ExpenseType' ? finalPaymentMethod : '',
          payerRule: targetType === 'ExpenseType' ? formPayerRule : '',
          payerSource: targetType === 'ExpenseType' ? formPayerSource : '',
          bearerRule: targetType === 'ExpenseType' ? formBearerRule : '',
          eligibleBearerTypes: targetType === 'ExpenseType' ? formEligibleBearerTypes : [],
          requireReceipts: targetType === 'ExpenseType' ? formRequireReceipts : false,
          applyPostageLimit: targetType === 'ExpenseType' ? formApplyPostageLimit : false,
          allowFreeEntry: targetType === 'ExpenseType' ? formAllowFreeEntry : false,
          additionalFields: targetType === 'ExpenseType' ? formAdditionalFields : []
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

  // Effective payment method in modal (explicit selection or auto-calculated from advancer + bearer)
  const effectivePaymentMethod = useMemo(() => {
    const target = isCustomPaymentInput ? customPaymentText.trim() : formDefaultPaymentMethod;
    if (target) {
      return {
        ...getPaymentMethodDisplay(target),
        isExplicit: true
      };
    }
    if (formDefaultAdvancer && formDefaultBearer) {
      const method = getPaymentMethod(formDefaultAdvancer, formDefaultBearer);
      return {
        ...getPaymentMethodDisplay(method),
        isExplicit: false
      };
    }
    return null;
  }, [isCustomPaymentInput, customPaymentText, formDefaultPaymentMethod, formDefaultAdvancer, formDefaultBearer]);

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
              案件登録や経費申請で利用される「経費の種類」「立替者カテゴリ」「負担先」「支払処理タイプ」および連動ルールを管理します。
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
              <p className="text-xs text-gray-500 font-medium">支払処理タイプ</p>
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
            支払処理タイプ ({allPaymentOptions.length})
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
                  <th className="py-3 px-4">支払区分（自動判定）</th>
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
                    const payMethod = item.defaultPaymentMethod || ((adv && bear) ? getPaymentMethod(adv, bear) : null);
                    const payMethodConfig = getPaymentMethodDisplay(payMethod);

                    return (
                      <tr key={item._id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4">
                          <div className="flex items-center space-x-2">
                            <span className="font-semibold text-gray-900">{toJP(item.label)}</span>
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
                              {item.defaultPaymentMethod && (
                                <span className="ml-1 text-[10px] opacity-75">★</span>
                              )}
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

        {/* SUBTAB 4: 支払処理タイプ (Payment Processing Types) */}
        {subTab === 'paymentTypes' && (
          <div className="space-y-4">
            <div className="border border-gray-200 rounded-lg overflow-hidden shadow-2xs">
              <table className="w-full text-left text-sm">
                <thead className="bg-gray-50 border-b border-gray-200 text-gray-700 text-xs uppercase font-semibold">
                  <tr>
                    <th className="py-3 px-4">表示名（日本語）</th>
                    <th className="py-3 px-4">システムコード（Value）</th>
                    <th className="py-3 px-4">区分</th>
                    <th className="py-3 px-4 text-center">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {filteredPaymentTypes.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-gray-500 text-sm">
                        該当する支払処理タイプが見つかりません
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
                            {item.isStandard ? (
                              <span className="text-xs text-gray-400">システム既定</span>
                            ) : (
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
                            )}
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
                  案件作成時にスタッフが「経費の種類」を選択すると、ここで定義された「立替者カテゴリ」と「負担先」が瞬時にフォームに自動反映され、それらに基づいて「支払処理タイプ（給与加算/控除/振込/手動指定等）」が自動決定されます。
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {expenseTypes.map((item) => {
                const staticRule = EXPENSE_RULES_MAPPING[item.value] || EXPENSE_RULES_MAPPING[item.label] || {};
                const adv = item.defaultAdvancerCategory || staticRule.advancerCategory || '';
                const bear = item.defaultBearingParty || staticRule.bearingParty || '';
                const payMethod = item.defaultPaymentMethod || ((adv && bear) ? getPaymentMethod(adv, bear) : null);
                const payMethodConfig = getPaymentMethodDisplay(payMethod);

                return (
                  <div key={item._id} className="bg-white border border-gray-200 rounded-lg p-4 shadow-2xs hover:shadow-xs transition-shadow flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between mb-3 border-b border-gray-100 pb-2">
                        <span className="font-bold text-[#162D50] text-sm">{toJP(item.label)}</span>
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
                      <span className="text-[11px] text-gray-400">支払処理:</span>
                      {payMethodConfig ? (
                        <div className="flex items-center space-x-1">
                          <span className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${payMethodConfig.color}`}>
                            {payMethodConfig.label}
                          </span>
                          {item.defaultPaymentMethod && (
                            <span className="text-[10px] text-gray-400">（指定）</span>
                          )}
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

      {/* Full-page ExpenseType Create / Edit Form */}
      {isModalOpen && formType === 'ExpenseType' && (
        <div className="fixed inset-0 z-50 bg-[#F3F4F6] flex flex-col overflow-hidden">
          {/* Top tab navigation */}
          <div className="bg-white border-b border-gray-200">
            <div className="flex items-end px-6 space-x-0">
              {[
                { label: '費用種別', sub: 'Expense Types', active: true },
                { label: '処理ルール', sub: 'Processing Rules', active: false },
                { label: '郵便上限', sub: 'Postage Limits', active: false },
              ].map((tab) => (
                <div
                  key={tab.label}
                  className={`px-5 py-3 text-center select-none border-b-2 transition-colors ${
                    tab.active
                      ? 'border-[#162D50] text-[#162D50]'
                      : 'border-transparent text-gray-400'
                  }`}
                >
                  <div className="text-sm font-bold">{tab.label}</div>
                  <div className="text-[11px] text-gray-400">{tab.sub}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Page header */}
          <div className="bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between shadow-xs">
            <div>
              <h2 className="text-xl font-bold text-gray-900">
                {modalMode === 'create' ? '費用種別を新規作成' : '費用種別を編集'}
              </h2>
              <p className="text-xs text-gray-400 mt-0.5">
                {modalMode === 'create' ? 'Create Expense Type' : 'Edit Expense Type'}
              </p>
            </div>
            <button
              type="button"
              onClick={closeModal}
              className="flex items-center space-x-1.5 px-3 py-1.5 text-sm font-medium text-gray-600 border border-gray-300 rounded-md hover:bg-gray-50 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
              <span>閉じる</span>
            </button>
          </div>

          {/* Scrollable form */}
          <form onSubmit={handleSave} className="flex-1 overflow-y-auto">
            <div className="max-w-5xl mx-auto px-6 py-6 space-y-5">

              {/* Section 1: 基本情報 */}
              <div className="bg-white border border-gray-200 rounded-lg shadow-xs overflow-hidden">
                <div className="px-5 py-3.5 border-b border-gray-100 flex items-center space-x-3">
                  <span className="w-6 h-6 bg-[#162D50] text-white text-xs font-bold rounded-full flex items-center justify-center shrink-0">1</span>
                  <div className="flex items-center space-x-2">
                    <span className="text-sm font-bold text-[#162D50]">基本情報</span>
                    <span className="text-xs text-gray-400">Basic Information</span>
                  </div>
                </div>
                <div className="p-5 grid grid-cols-1 md:grid-cols-3 gap-5">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1.5">
                      費用種別名{' '}
                      <span className="text-red-500 text-[10px] font-bold bg-red-50 border border-red-200 px-1.5 py-0.5 rounded ml-1">必須</span>
                      <span className="block text-[11px] text-gray-400 font-normal mt-0.5">Expense Type Name</span>
                    </label>
                    {isCustomLabelInput ? (
                      <input
                        type="text"
                        required
                        value={formLabel}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFormLabel(val);
                          if (modalMode === 'create' && (!formValue || formValue === formLabel)) setFormValue(val);
                        }}
                        placeholder="例: VISA申請代"
                        className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] text-sm"
                      />
                    ) : (
                      <select
                        value={formLabel}
                        onChange={(e) => {
                          const sel = e.target.value;
                          if (sel === '__CUSTOM_MANUAL__') { setIsCustomLabelInput(true); setFormLabel(''); }
                          else {
                            setFormLabel(sel);
                            const preset = PRESET_EXPENSE_SUGGESTIONS.find(p => p.label === sel);
                            if (preset) {
                              if (!formValue || modalMode === 'create') setFormValue(preset.code);
                              if (preset.adv && !formDefaultAdvancer) setFormDefaultAdvancer(preset.adv);
                              if (preset.bear && !formDefaultBearer) setFormDefaultBearer(preset.bear);
                              if (preset.pay && !formDefaultPaymentMethod) setFormDefaultPaymentMethod(preset.pay);
                            }
                          }
                        }}
                        className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] bg-white text-sm"
                      >
                        <option value="">定型候補から選択...</option>
                        {PRESET_EXPENSE_SUGGESTIONS.map(p => (
                          <option key={p.label} value={p.label}>{p.label} ({p.code})</option>
                        ))}
                        <option value="__CUSTOM_MANUAL__">+ 手動で直接入力する...</option>
                      </select>
                    )}
                    {modalMode === 'create' && (
                      <button type="button" onClick={() => setIsCustomLabelInput(!isCustomLabelInput)} className="text-[11px] text-blue-600 hover:underline mt-1 cursor-pointer">
                        {isCustomLabelInput ? '定型候補から選ぶ' : '手動で直接入力する'}
                      </button>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1.5">
                      管理コード
                      <span className="block text-[11px] text-gray-400 font-normal mt-0.5">Code</span>
                    </label>
                    <input
                      type="text"
                      disabled={modalMode === 'edit' && isOthers(editingItem)}
                      value={formValue}
                      onChange={(e) => setFormValue(e.target.value)}
                      placeholder="例: VISA、LOCAL_TRAVEL など"
                      className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] font-mono text-sm disabled:bg-gray-100 disabled:text-gray-500"
                    />
                    <p className="text-[11px] text-gray-400 mt-1">例: VISA、LOCAL_TRAVEL など</p>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1.5">
                      説明・補足
                      <span className="block text-[11px] text-gray-400 font-normal mt-0.5">Description</span>
                    </label>
                    <textarea
                      value={formDescription}
                      onChange={(e) => setFormDescription(e.target.value)}
                      rows={3}
                      placeholder="この費用種別の説明を入力..."
                      className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] text-sm resize-none"
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: 立替・負担設定 */}
              <div className="bg-white border border-gray-200 rounded-lg shadow-xs overflow-hidden">
                <div className="px-5 py-3.5 border-b border-gray-100 flex items-center space-x-3">
                  <span className="w-6 h-6 bg-[#162D50] text-white text-xs font-bold rounded-full flex items-center justify-center shrink-0">2</span>
                  <div className="flex items-center space-x-2">
                    <span className="text-sm font-bold text-[#162D50]">立替・負担設定</span>
                    <span className="text-xs text-gray-400">Payer and Cost Bearer Settings</span>
                  </div>
                </div>
                <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1.5">
                      立替者の決め方{' '}
                      <span className="text-red-500 text-[10px] font-bold bg-red-50 border border-red-200 px-1.5 py-0.5 rounded ml-1">必須</span>
                      <span className="block text-[11px] text-gray-400 font-normal mt-0.5">Initial Payer Rule</span>
                    </label>
                    <select
                      value={formPayerRule}
                      onChange={(e) => {
                        setFormPayerRule(e.target.value);
                        if (e.target.value === 'login_user') setFormPayerSource('login_user');
                        else setFormPayerSource('');
                      }}
                      className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] bg-white text-sm"
                    >
                      <option value="">選択</option>
                      <option value="login_user">ログインユーザー</option>
                      <option value="select">手動選択</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1.5">
                      立替者の選択元
                      <span className="block text-[11px] text-gray-400 font-normal mt-0.5">Initial Payer Source</span>
                    </label>
                    <select
                      value={formPayerSource}
                      disabled={formPayerRule === 'login_user' || !formPayerRule}
                      onChange={(e) => setFormPayerSource(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] bg-white text-sm disabled:bg-gray-50 disabled:text-gray-400"
                    >
                      <option value="login_user">ログインユーザー</option>
                      {advancers.map(adv => (
                        <option key={adv._id} value={adv.value}>{toJP(adv.label)}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1.5">
                      最終負担先の決め方{' '}
                      <span className="text-red-500 text-[10px] font-bold bg-red-50 border border-red-200 px-1.5 py-0.5 rounded ml-1">必須</span>
                      <span className="block text-[11px] text-gray-400 font-normal mt-0.5">Final Cost Bearer Rule</span>
                    </label>
                    <select
                      value={formBearerRule}
                      onChange={(e) => setFormBearerRule(e.target.value)}
                      className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] bg-white text-sm"
                    >
                      <option value="">選択</option>
                      <option value="login_user">ログインユーザー</option>
                      <option value="select">選択</option>
                      {bearers.map(bear => (
                        <option key={bear._id} value={bear.value}>{toJP(bear.label)}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1.5">
                      最終負担先として選べる区分{' '}
                      <span className="text-red-500 text-[10px] font-bold bg-red-50 border border-red-200 px-1.5 py-0.5 rounded ml-1">必須</span>
                      <span className="block text-[11px] text-gray-400 font-normal mt-0.5">Eligible Final Cost Bearer Types</span>
                    </label>
                    <div className="flex flex-wrap gap-x-4 gap-y-2">
                      {[
                        { value: 'vc', label: '法人 (VC)', sub: 'VC Company' },
                        { value: 'internal_user', label: '社内ユーザー', sub: 'Internal User' },
                        { value: 'service_staff', label: 'スタッフ', sub: 'Service Staff' },
                        { value: 'farm', label: '農家', sub: 'Farm' },
                        { value: 'other', label: 'その他', sub: 'Other' },
                      ].map((opt) => (
                        <label key={opt.value} className="flex items-start space-x-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={formEligibleBearerTypes.includes(opt.value)}
                            onChange={(e) => {
                              if (e.target.checked) setFormEligibleBearerTypes(prev => [...prev, opt.value]);
                              else setFormEligibleBearerTypes(prev => prev.filter(v => v !== opt.value));
                            }}
                            className="mt-0.5 accent-[#162D50]"
                          />
                          <div>
                            <div className="text-xs font-medium text-gray-800">{opt.label}</div>
                            <div className="text-[10px] text-gray-400">{opt.sub}</div>
                          </div>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Section 3: 登録条件 */}
              <div className="bg-white border border-gray-200 rounded-lg shadow-xs overflow-hidden">
                <div className="px-5 py-3.5 border-b border-gray-100 flex items-center space-x-3">
                  <span className="w-6 h-6 bg-[#162D50] text-white text-xs font-bold rounded-full flex items-center justify-center shrink-0">3</span>
                  <div className="flex items-center space-x-2">
                    <span className="text-sm font-bold text-[#162D50]">登録条件</span>
                    <span className="text-xs text-gray-400">Registration Conditions</span>
                  </div>
                </div>
                <div className="p-5 grid grid-cols-1 md:grid-cols-3 gap-3">
                  {[
                    {
                      state: formRequireReceipts,
                      setter: setFormRequireReceipts,
                      title: '領収書・添付書類を必須にする',
                      sub: 'Require Supporting Documents',
                      desc: '登録時に領収書・請求書・画像等の添付を必須にします。'
                    },
                    {
                      state: formApplyPostageLimit,
                      setter: setFormApplyPostageLimit,
                      title: '郵送費上限を適用する',
                      sub: 'Apply Postage Limit',
                      desc: '荷物郵送費の区間別上限マスターを適用します。'
                    },
                    {
                      state: formAllowFreeEntry,
                      setter: setFormAllowFreeEntry,
                      title: '費用名を自由入力できるようにする',
                      sub: 'Allow Free Entry for Expense Name',
                      desc: '「その他」等で費用名を自由に入力できるようにします。'
                    }
                  ].map((cond, i) => (
                    <label key={i} className="flex items-start space-x-3 cursor-pointer p-3 rounded-md hover:bg-gray-50 transition-colors border border-gray-100 hover:border-gray-200">
                      <input
                        type="checkbox"
                        checked={cond.state}
                        onChange={(e) => cond.setter(e.target.checked)}
                        className="mt-0.5 w-4 h-4 accent-[#162D50] shrink-0"
                      />
                      <div>
                        <div className="text-sm font-bold text-gray-800">{cond.title}</div>
                        <div className="text-[11px] text-gray-400 mb-1">{cond.sub}</div>
                        <div className="text-xs text-gray-500">{cond.desc}</div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              {/* Section 4: 追加入力項目 */}
              <div className="bg-white border border-gray-200 rounded-lg shadow-xs overflow-hidden">
                <div className="px-5 py-3.5 border-b border-gray-100 flex items-center space-x-3">
                  <span className="w-6 h-6 bg-[#162D50] text-white text-xs font-bold rounded-full flex items-center justify-center shrink-0">4</span>
                  <div className="flex items-center space-x-2">
                    <span className="text-sm font-bold text-[#162D50]">追加入力項目</span>
                    <span className="text-xs text-gray-400">Additional Fields</span>
                  </div>
                </div>
                <div className="p-5">
                  {formAdditionalFields.length > 0 && (
                    <div className="mb-3">
                      <div className="grid grid-cols-[24px_1fr_160px_72px_48px] gap-2 text-xs font-bold text-gray-500 uppercase tracking-wide pb-2 border-b border-gray-200 mb-1 px-1">
                        <div />
                        <div>項目名 <span className="font-normal text-gray-400 normal-case">Field Name</span></div>
                        <div>入力形式 <span className="font-normal text-gray-400 normal-case">Input Type</span></div>
                        <div className="text-center">必須 <span className="font-normal text-gray-400 normal-case">Required</span></div>
                        <div className="text-center">操作 <span className="font-normal text-gray-400 normal-case">Actions</span></div>
                      </div>
                      {formAdditionalFields.map((field, idx) => (
                        <div key={field.id} className="grid grid-cols-[24px_1fr_160px_72px_48px] gap-2 items-center py-1.5">
                          <div className="text-gray-300 hover:text-gray-400 flex justify-center">
                            <GripVertical className="w-4 h-4" />
                          </div>
                          <input
                            type="text"
                            value={field.name}
                            onChange={(e) => {
                              const updated = [...formAdditionalFields];
                              updated[idx] = { ...field, name: e.target.value };
                              setFormAdditionalFields(updated);
                            }}
                            placeholder="例: 訪問先、用途"
                            className="w-full px-3 py-1.5 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50]"
                          />
                          <select
                            value={field.inputType}
                            onChange={(e) => {
                              const updated = [...formAdditionalFields];
                              updated[idx] = { ...field, inputType: e.target.value };
                              setFormAdditionalFields(updated);
                            }}
                            className="w-full px-3 py-1.5 text-sm border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] bg-white"
                          >
                            <option value="text">テキスト</option>
                            <option value="number">数値</option>
                            <option value="date">日付</option>
                            <option value="select">選択肢</option>
                          </select>
                          <div className="flex justify-center">
                            <input
                              type="checkbox"
                              checked={field.required}
                              onChange={(e) => {
                                const updated = [...formAdditionalFields];
                                updated[idx] = { ...field, required: e.target.checked };
                                setFormAdditionalFields(updated);
                              }}
                              className="w-4 h-4 accent-[#162D50]"
                            />
                          </div>
                          <div className="flex justify-center">
                            <button
                              type="button"
                              onClick={() => setFormAdditionalFields(prev => prev.filter((_, i) => i !== idx))}
                              className="p-1.5 text-gray-300 hover:text-red-500 hover:bg-red-50 rounded-md transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => setFormAdditionalFields(prev => [...prev, { id: Date.now(), name: '', inputType: 'text', required: false }])}
                    className="flex items-center space-x-1.5 text-sm font-medium text-[#162D50] hover:text-blue-700 py-1 cursor-pointer transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    <span>項目を追加</span>
                    <span className="text-xs text-gray-400 font-normal">Add Field</span>
                  </button>
                </div>
              </div>

              {/* Footer buttons */}
              <div className="flex items-center justify-end space-x-3 pt-2 pb-6">
                <button
                  type="button"
                  onClick={closeModal}
                  className="px-5 py-2.5 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 transition-colors cursor-pointer"
                >
                  キャンセル
                  <span className="ml-1 text-gray-400 text-xs font-normal">Cancel</span>
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 text-sm font-bold text-white bg-[#162D50] hover:bg-[#0f1f38] rounded-md transition-colors shadow-xs cursor-pointer"
                >
                  {modalMode === 'create' ? '登録する' : '変更を保存'}
                  {modalMode !== 'create' && <span className="ml-1 text-blue-200 text-xs font-normal">Save Changes</span>}
                </button>
              </div>
            </div>
          </form>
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
                  <option value="PaymentType">支払処理タイプ (PaymentType)</option>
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
                  disabled={modalMode === 'edit' && isOthers(editingItem)}
                  placeholder="例: Parking Fee, CashHandover（空欄でも可）"
                  value={formValue}
                  onChange={(e) => setFormValue(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] disabled:bg-gray-100 font-mono text-xs"
                />
                <p className="text-[11px] text-gray-400 mt-1">システム内部や集計で使用される識別子です。空欄の場合は表示名が自動適用されます。</p>
              </div>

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