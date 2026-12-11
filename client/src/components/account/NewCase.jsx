import { useState, useEffect } from 'react';
import { apiFetch } from '../../utils/apiFetch.js';
import { 
  toJP, 
  optionLabelJP, 
  getAutoFill, 
  determineProcessType, 
  getProcessTypeLabel, 
  isExpenseLimitApplied, 
  applyExpenseLimit, 
  getExpenseTypeSettings, 
  buildAdditionalFieldValues, 
  buildAttachments, 
  buildTypeDetails, 
  ATTACHMENT_DOC_TYPES, 
  findMissingRequiredField, 
  classifyParty, 
  normalizeOptionValue, 
  calculateSuggestedExpenseCost,
  sortExpenseTypes,
  getAvailableCollectionMethods,
  isHostCompanyPairing,
  isFarmParty,
} from '../../utils/expenseRules.js';
import { getDirection, calculateInstallments } from '../../utils/paymentUtils.js';
import { User, ChevronDown, Box, Calendar, UploadCloud, ArrowRight, Wallet, Landmark, FileText, ArrowLeft, Image, AlertTriangle, Building2 } from 'lucide-react';
import toast from 'react-hot-toast';
import ExpenseTypeExtraFields from '../common/ExpenseTypeExtraFields.jsx';
import CasePartyFields from '../common/CasePartyFields.jsx';
import { resolveCaseParties, targetCategoryLabel } from '../../utils/caseParties.js';
import InstallmentRequestFields from '../common/InstallmentRequestFields.jsx';
import { PAYMENT_METHODS } from '../../utils/paymentMethodMapping.js';
import { 
  lookupPostalRate, 
  lookupTravelRate, 
  flattenPrefectures, 
  loadRegions, 
  loadPostalRateMatrix, 
  loadTravelRateMatrix 
} from '../../utils/regionHelper.js';
import SearchableRegionSelect from '../common/SearchableRegionSelect.jsx';




// Local YYYY-MM-DD for today (used as the default 発生日)
const todayLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function NewCase() {
  const [newCaseStep, setNewCaseStep] = useState(1);
  const [options, setOptions] = useState({
    拠点: [],
    ExpenseType: [],
    AdvancerCategory: [],
    BearingParty: []
  });
  const [cases, setCases] = useState([{
    id: 1,
    expenseType: '',
    advancerCategory: '',
    bearingParty: '',
    expense金額: '',
    suggested金額: 0,
    advancerName: '',
    occurrenceDate: todayLocal()
  }]);
  
  const [staffInfo, setStaffInfo] = useState({ fullName: '', id: '', location: '', branchAndFarmName: '', visaステータス: '', visaAvailableTime: '', availableWorkPlaces: [] });
  const [partners, setPartners] = useState([]);
  const [partnerInfo, setPartnerInfo] = useState({ partnerId: '', partnerName: '', industry: '', status: '', contactName: '', contactEmail: '', contactPhone: '', website: '' });
  const [partnerSearch, setPartnerSearch] = useState('');
  const [showPartnerDropdown, setShowPartnerDropdown] = useState(false);
  const [partnerAutoFilled, setPartnerAutoFilled] = useState(false);
  const [employees, setEmployees] = useState([]);
  const [regions, setRegions] = useState([]);
  const [postalMatrix, setPostalMatrix] = useState({});
  const [travelMatrix, setTravelMatrix] = useState({});
  const [japaneseRegions, setJapaneseRegions] = useState(() => loadRegions());
  const [prefPostalRates, setPrefPostalRates] = useState(() => loadPostalRateMatrix());
  const [prefTravelRates, setPrefTravelRates] = useState(() => loadTravelRateMatrix());
  const [unsettledBalance, setUnsettledBalance] = useState(0);
  const [includeBalance, setIncludeBalance] = useState(false);
  const [installmentRequested, setInstallmentRequested] = useState(false);
  const [installmentMemo, setInstallmentMemo] = useState('');
  const [settlementMethod, setSettlementMethod] = useState('給与加算');
  const [recoveryPlan, setRecoveryPlan] = useState('給与控除（3ヶ月）');
  const [expectedSettlementDate, setExpectedSettlementDate] = useState('');
  const [collectionMethod, setCollectionMethod] = useState('方法を選択');
  const [collectionStartMonth, setCollectionStartMonth] = useState('');
  
  // New payment states
  const [payrollMonth, setPayrollMonth] = useState('');
  const [settlementNote, setSettlementNote] = useState('');
  const [installmentCount, setInstallmentCount] = useState(1);
  const [laborConsent, setLaborConsent] = useState(false);
  useEffect(() => {
    const fetchOptions = async () => {
      try {
        const response = await apiFetch('/api/options');
        const data = await response.json();
        
        const groupedOptions = data.reduce((acc, opt) => {
          if (!acc[opt.type]) acc[opt.type] = [];
          acc[opt.type].push(opt);
          return acc;
        }, { 拠点: [], ExpenseType: [], AdvancerCategory: [], BearingParty: [] });

        groupedOptions.ExpenseType = sortExpenseTypes(groupedOptions.ExpenseType);
        setOptions(groupedOptions);

        const empResponse = await apiFetch('/api/employees');
        const empData = await empResponse.json();
        setEmployees(empData);

        const regionsResponse = await apiFetch('/api/regions');
        const regionsData = await regionsResponse.json();
        setRegions(regionsData);

        const postalResponse = await apiFetch('/api/expenses/postal');
        const postalData = await postalResponse.json();
        setPostalMatrix(postalData);

        const travelResponse = await apiFetch('/api/expenses/travel');
        const travelData = await travelResponse.json();
        setTravelMatrix(travelData);

        try {
          const prefPostalRes = await apiFetch('/api/expenses/postal-rates');
          if (prefPostalRes.ok) {
            const data = await prefPostalRes.json();
            if (data && Object.keys(data).length > 0) setPrefPostalRates(data);
          }
        } catch (_) {}

        try {
          const prefTravelRes = await apiFetch('/api/expenses/travel-rates');
          if (prefTravelRes.ok) {
            const data = await prefTravelRes.json();
            if (data && Object.keys(data).length > 0) setPrefTravelRates(data);
          }
        } catch (_) {}

        try {
          const jpRegRes = await apiFetch('/api/expenses/japanese-regions');
          if (jpRegRes.ok) {
            const data = await jpRegRes.json();
            if (Array.isArray(data) && data.length > 0) setJapaneseRegions(data);
          }
        } catch (_) {}
      } catch (error) {
        console.error('Error fetching options:', error);
      }
    };
    fetchOptions();
  }, []);

  useEffect(() => {
    apiFetch('/api/b2b/engagements?limit=100')
      .then(r => r.json())
      .then(d => { if (d.data) setPartners(d.data); })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const hasFarm = cases.some(c => isFarmParty(c.advancerCategory) || isFarmParty(c.bearingParty));
    if (!hasFarm) {
      setPartnerInfo({ partnerId: '', partnerName: '', industry: '', status: '', contactName: '', contactEmail: '', contactPhone: '', website: '' });
      setPartnerSearch('');
      setPartnerAutoFilled(false);
    }
  }, [cases]);

  useEffect(() => {
    const branchName = staffInfo.branchAndFarmName;
    const hasFarm = cases.some(c => isFarmParty(c.advancerCategory) || isFarmParty(c.bearingParty));
    if (!hasFarm || !branchName || branchName === '配属先を選択' || partners.length === 0) return;
    const matched = partners
      .filter(p => Array.isArray(p.workplaceCategories) && p.workplaceCategories.includes(branchName))
      .sort((a, b) => {
        const statusScore = (s) => s === 'Active' ? 0 : s === 'Expiring Soon' ? 1 : 2;
        const priScore = (p) => p === 'High' ? 0 : p === 'Medium' ? 1 : 2;
        return statusScore(a.status) - statusScore(b.status) || priScore(a.priority) - priScore(b.priority);
      });
    const match = matched[0];
    if (match) {
      setPartnerInfo({ partnerId: match._id, partnerName: match.partner_name, industry: match.industry || '', status: match.status || '', contactName: match.contact_name || '', contactEmail: match.contact_email || '', contactPhone: match.contact_phone || '', website: match.website || '', workplaceCategories: match.workplaceCategories || [], matchedCount: matched.length });
      setPartnerSearch('');
      setPartnerAutoFilled(true);
    }
  }, [staffInfo.branchAndFarmName, partners, cases]);

  useEffect(() => {
    if (!staffInfo.id) {
      setUnsettledBalance(0);
      setIncludeBalance(false);
      return;
    }
    const calcRemaining = (c, amtField) => {
      const totalTerms = c.installment_count || (c.installment_plan ? (parseInt((c.installment_plan.match(/\d+/) || ['1'])[0], 10) || 1) : 1);
      const paid = c.paidTerms || 0;
      const total = c[amtField] || 0;
      if (total === 0) return 0;
      const base = Math.round(total / totalTerms);
      const totalPaid = (base * Math.min(paid, totalTerms - 1)) + (paid >= totalTerms ? (total - base * (totalTerms - 1)) : 0);
      return Math.max(0, total - totalPaid);
    };
    const excluded = new Set(['Pending', 'Completed']);
    Promise.all([
      apiFetch('/api/cases').then(r => r.json()).catch(() => []),
      apiFetch('/api/claims').then(r => r.json()).catch(() => [])
    ]).then(([casesData, claimsData]) => {
      const caseBalance = (Array.isArray(casesData) ? casesData : [])
        .filter(c => c.staff_id === staffInfo.id && !excluded.has(c.status))
        .reduce((sum, c) => sum + calcRemaining(c, 'final_total_amount'), 0);
      const claimBalance = (Array.isArray(claimsData) ? claimsData : [])
        .filter(c => c.staff_id === staffInfo.id && !excluded.has(c.status))
        .reduce((sum, c) => sum + calcRemaining(c, 'total_expense_amount'), 0);
      const total = caseBalance + claimBalance;
      setUnsettledBalance(total);
      if (total > 0) setIncludeBalance(true);
    });
  }, [staffInfo.id]);

  // Auto-Update Dependency: 処理区分 / 立替者・費用負担先ペアリング → 回収方法 *
  useEffect(() => {
    const paymentType = cases[0]?.advancerName || '';
    const advancer = cases[0]?.advancerCategory || '';
    const bearer = cases[0]?.bearingParty || '';
    const available = getAvailableCollectionMethods(paymentType, advancer, bearer);
    if (available.length > 0) {
      const isValid = available.some(opt => opt.value === collectionMethod);
      if (!isValid) {
        setCollectionMethod(available[0].value);
      }
    } else {
      setCollectionMethod('');
    }

    // Restrict to single payment (一括払い) for Host Company (VC <-> Farm) transactions
    if (isHostCompanyPairing(advancer, bearer) && installmentCount !== 1) {
      setInstallmentCount(1);
    }
  }, [cases[0]?.advancerName, cases[0]?.advancerCategory, cases[0]?.bearingParty]);



  const updateCase = (index, field, value) => {
    const newCases = [...cases];
    newCases[index][field] = value;

    // 立替者・対象 follow the categories again until the registrant edits them
    if (field === 'expenseType' || field === 'advancerCategory') delete newCases[index].payerName;
    if (field === 'expenseType' || field === 'advancerCategory' || field === 'bearingParty') {
      delete newCases[index].targetCategory;
      delete newCases[index].targetName;
    }
    if (field === 'targetCategory') delete newCases[index].targetName;

    if (field === 'expenseType') {
      // Clear previous type-specific fields so the category fields refresh cleanly
      delete newCases[index].sender;
      delete newCases[index].recipient;
      delete newCases[index].departure;
      delete newCases[index].destination;
      delete newCases[index].dateUsed;
      delete newCases[index].transportMethod;
      delete newCases[index].dormitoryName;
      delete newCases[index].dormitoryStartDate;
      delete newCases[index].dormitoryEndDate;
      delete newCases[index].consultationDate;
      delete newCases[index].consultationFee;
      delete newCases[index].medicineCost;
      delete newCases[index].itemName;
      delete newCases[index].quantity;
      delete newCases[index].purchaseDate;
      delete newCases[index].damageReason;
      delete newCases[index].hostCompany;
      delete newCases[index].wifiStartDate;
      delete newCases[index].remark;
      delete newCases[index].otherExpenseDetail;
      delete newCases[index].additionalValues;
      newCases[index].expense金額 = '';
      newCases[index].suggested金額 = 0;

      const autoFill = getAutoFill(value, options.AdvancerCategory, options.BearingParty, options.ExpenseType, options.PaymentType);
      if (autoFill) {
        Object.assign(newCases[index], autoFill);
      } else if (value === 'others') {
        // その他: the registrant picks 立替者 and 費用負担先 (no 'Select for each project' placeholder value)
        newCases[index].advancerCategory = '';
        newCases[index].bearingParty = '';
        newCases[index].advancerName = '';
      } else {
        // No auto-fill rule: reset to placeholders so stale values from a previous type don't carry over
        newCases[index].advancerCategory = 'カテゴリを選択';
        newCases[index].bearingParty = '負担先を選択';
        newCases[index].advancerName = '';
      }
    }

    if (field === 'advancerCategory' || field === 'bearingParty') {
      newCases[index].advancerName = determineProcessType(newCases[index].advancerCategory, newCases[index].bearingParty, options.PaymentType);
    }

    const currentExpenseType = field === 'expenseType' ? value : newCases[index].expenseType;

    if (currentExpenseType === 'Postage' && (field === 'sender' || field === 'recipient' || field === 'expenseType')) {
      const senderName = field === 'sender' ? value : newCases[index].sender;
      const recipientName = field === 'recipient' ? value : newCases[index].recipient;
      const numericCost = calculateSuggestedExpenseCost({
        expenseType: 'Postage',
        sender: senderName,
        recipient: recipientName,
        regions,
        postalMatrix,
        japaneseRegions,
        prefPostalRates
      });
      newCases[index].suggested金額 = numericCost;
      if (!newCases[index].expense金額 || Number(newCases[index].expense金額) === 0) {
        if (numericCost > 0) {
          newCases[index].expense金額 = numericCost;
        }
      }
    }

    if (currentExpenseType === 'Transportation Expenses / Flight Fare' && (field === 'departure' || field === 'destination' || field === 'expenseType' || field === 'transportMethod')) {
      const departureName = field === 'departure' ? value : newCases[index].departure;
      const destinationName = field === 'destination' ? value : newCases[index].destination;
      const method = field === 'transportMethod' ? value : newCases[index].transportMethod;
      const numericCost = calculateSuggestedExpenseCost({
        expenseType: 'Transportation Expenses / Flight Fare',
        departure: departureName,
        destination: destinationName,
        transportMethod: method,
        regions,
        travelMatrix,
        japaneseRegions,
        prefTravelRates
      });
      newCases[index].suggested金額 = numericCost;
      if (!newCases[index].expense金額 || Number(newCases[index].expense金額) === 0) {
        if (numericCost > 0) {
          newCases[index].expense金額 = numericCost;
        }
      }
    }

    setCases(newCases);
  };

  const handleAddAnotherCase = () => {
    setCases([...cases, {
      id: Date.now(),
      expenseType: '種類を選択',
      advancerCategory: 'カテゴリを選択',
      bearingParty: '負担先を選択',
      expense金額: '',
      suggested金額: 0,
      advancerName: '',
      occurrenceDate: todayLocal(),
      receipts: [],
      remark: ''
    }]);
  };

  const removeCase = (index) => {
    if (cases.length > 1) {
      const newCases = [...cases];
      newCases.splice(index, 1);
      setCases(newCases);
    }
  };

  const handleFileUpload = async (e, index) => {
    const files = Array.from(e.target.files);
    if (files.length === 0) return;

    const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'application/pdf'];
    const MAX_SIZE = 2 * 1024 * 1024; // 2 MB

    const validFiles = [];
    for (const file of files) {
      if (!ALLOWED_TYPES.includes(file.type)) {
        toast.error(`ファイル形式が無効です: ${file.name}。JPG、PNG、PDFファイルのみアップロード可能です。`);
        // クリア the input so the user can try again
        e.target.value = '';
        return;
      }
      if (file.size > MAX_SIZE) {
        toast.error(`ファイルサイズが大きすぎます: ${file.name}。1ファイルの最大サイズは2MBです。`);
        e.target.value = '';
        return;
      }
      validFiles.push(file);
    }

    const formData = new FormData();
    validFiles.forEach(file => {
      formData.append('files', file);
    });

    try {
      const response = await apiFetch('/api/upload', {
        method: 'POST',
        body: formData,
      });

      if (response.ok) {
        const data = await response.json();
        const newCases = [...cases];
        newCases[index].receipts = [...(newCases[index].receipts || []), ...data.fileNames];
        setCases(newCases);
      } else {
        const errorData = await response.json().catch(() => ({}));
        const msg = errorData.message || 'ファイルのアップロードに失敗しました。';
        console.error('Failed to upload files:', response.status, msg);
        toast.error(msg);
      }
    } catch (error) {
      console.error('Error uploading files:', error);
      toast.error('ファイルのアップロード中にエラーが発生しました。');
    }
  };

  // Defaults for 立替者（個人・農家）and 対象: staff and client chosen below, and the logged-in user
  const loggedInUser = (() => {
    try { return JSON.parse(localStorage.getItem('user') || '{}') || {}; } catch { return {}; }
  })();
  const partyCtx = {
    staffName: staffInfo.fullName || '',
    partnerName: partnerInfo.partnerName || '',
    userName: loggedInUser.fullName || loggedInUser.name || loggedInUser.username || '',
    paymentTypes: options.PaymentType
  };

  // 案件の実費・上限・処理金額（上限は目安。処理金額は実費のまま）
  const amountsFor = (c) => applyExpenseLimit(c.expense金額, c.suggested金額, isExpenseLimitApplied(c.expenseType, options.ExpenseType));

  const totalExpense金額 = cases.reduce((sum, c) => sum + amountsFor(c).processing, 0);
  const finalTotal金額 = totalExpense金額 + (includeBalance ? unsettledBalance : 0);

  // 処理区分 per case, decided from 立替者 × 費用負担先 (the server decides it again on save)
  const caseProcessTypes = cases.map(c => determineProcessType(c.advancerCategory, c.bearingParty, options.PaymentType) || c.advancerName || '');
  const caseDirections = caseProcessTypes.map(getDirection);
  // Payroll section shown if any case pays the staff (ADD); collection plan if any case collects from the staff (DEDUCT)
  const direction = caseDirections.includes('ADD') ? 'ADD' : caseDirections.includes('DEDUCT') ? 'DEDUCT' : 'NONE';

  // Calculate installments for preview
  const maxDeduction = 50000; // Mock setting
  const installmentSchedule = direction === 'DEDUCT' ? calculateInstallments(finalTotal金額, installmentCount, collectionStartMonth || new Date().toISOString().slice(0, 7)) : [];
  const exceedsMax = installmentSchedule.some(inst => inst.amount > maxDeduction);
  const minInstallments = Math.ceil(finalTotal金額 / maxDeduction);

  const handle送信 = async () => {
    try {
      // Each case is sent one at a time: the server auto-numbers IDs, and parallel
      // requests could race for the same number.
      const submissions = cases.map((caseItem, caseIndex) => () => {
        // Each case carries only its own amount; the previous unsettled balance is added to the first case only
        const amounts = amountsFor(caseItem);
        const caseAmount = amounts.processing;
        const parties = resolveCaseParties(caseItem, partyCtx);
        const balanceForCase = caseIndex === 0 && includeBalance ? unsettledBalance : 0;
        const isHost = isHostCompanyPairing(caseItem.advancerCategory, caseItem.bearingParty);
        // Provisional 回収方法 (経理部 sets the real one later); the model requires a value
        const resolvedCollectionMethod = getAvailableCollectionMethods(caseProcessTypes[caseIndex], caseItem.advancerCategory, caseItem.bearingParty)[0]?.value
          || (caseDirections[caseIndex] === 'DEDUCT' ? '給与控除' : '銀行振込');
        const payload = {
          case_type: isHost ? 'Host Company Case' : 'Office Case',
          isHostCompanyCase: isHost,
          staff_name: staffInfo.fullName || "N/A",
          staff_id: staffInfo.id || "N/A",
          location: staffInfo.location || "N/A",
          branch_farm_name: staffInfo.branchAndFarmName || "",
          partner_id: partnerInfo.partnerId || '',
          partner_name: partnerInfo.partnerName || '',
          partner_industry: partnerInfo.industry || '',
          visa_status: staffInfo.visaステータス || "",
          visa_available_time: staffInfo.visaAvailableTime || null,
          expense_type: caseItem.expenseType,
          advancer_category: caseItem.advancerCategory,
          payment_process_type: caseProcessTypes[caseIndex],
          bearing_party: caseItem.bearingParty,
          expense_amount: caseAmount,
          actual_amount: amounts.actual,
          limit_amount: amounts.limit,
          payer_name: parties.payerName,
          installment_requested: installmentRequested,
          attachments: buildAttachments(caseItem.receipts, caseItem.receiptTypes),
          type_details: buildTypeDetails(caseItem),
          installment_memo: installmentRequested ? installmentMemo : '',
          target_category: parties.targetCategory,
          target_name: parties.targetName,
          additional_fields: buildAdditionalFieldValues(getExpenseTypeSettings(caseItem.expenseType, options.ExpenseType).additionalFields, caseItem.additionalValues),
          occurrence_date: caseItem.occurrenceDate || null,
          expense_period_start: caseItem.expense期間Start || caseItem.dateUsed || caseItem.dormitoryStartDate || caseItem.consultationDate || caseItem.purchaseDate || caseItem.wifiStartDate || new Date().toISOString(),
          expense_period_end: caseItem.expense期間End || caseItem.dormitoryEndDate || caseItem.expense期間Start || caseItem.dateUsed || caseItem.dormitoryStartDate || caseItem.consultationDate || caseItem.purchaseDate || caseItem.wifiStartDate || new Date().toISOString(),
          sender: caseItem.sender || "",
          recipient: caseItem.recipient || caseItem.postageTo || '',
          departure: caseItem.departure || '',
          destination: caseItem.destination || '',
          transport_method: caseItem.transportMethod || '',
          receipts: caseItem.receipts || [],
          remark: [
            caseItem.otherExpenseDetail ? `【経費内容】${caseItem.otherExpenseDetail}` : '',
            caseItem.remark || caseItem.damageReason || ''
          ].filter(Boolean).join('\n'),
          total_expense: caseAmount,
          currency: 'JPY',
          previous_unsettled_balance: caseIndex === 0 ? unsettledBalance : 0,
          includeBalance: caseIndex === 0 && includeBalance,
          final_total_amount: caseAmount + balanceForCase,
          direction: caseDirections[caseIndex],
          settlement_method: settlementMethod,
          expected_settlement_date: expectedSettlementDate || new Date().toISOString(),
          payroll_month: payrollMonth,
          settlement_note: settlementNote,
          collection_method: resolvedCollectionMethod,
          installment_plan: installmentCount === 1 ? '一括払い' : `${installmentCount}回払い`,
          installment_count: installmentCount,
          monthly_deduction: 0,
          collection_start_month: collectionStartMonth || payrollMonth || (expectedSettlementDate ? expectedSettlementDate.slice(0, 7) : new Date().toISOString().slice(0, 7)),
          installment_schedule: installmentSchedule,
          labor_consent: laborConsent,
          status: '保留中',
          registered_by: (JSON.parse(localStorage.getItem('user')) || {}).username || 'account_user',
          registered_by_role: (JSON.parse(localStorage.getItem('user')) || {}).role || 'account'
        };

        return apiFetch('/api/cases', {
          method: 'POST',
          body: JSON.stringify(payload),
        }).then(async res => {
          if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.message || '案件の送信に失敗しました');
          }
          return res;
        });
      });

      let savedCount = 0;
      try {
        for (const submit of submissions) {
          await submit();
          savedCount++;
        }
      } catch (err) {
        if (savedCount > 0) err.message = `${savedCount}件は登録済みです。残りの送信に失敗しました: ${err.message}`;
        throw err;
      }
      toast.success(`${cases.length}件の案件をデータベースに送信しました！`);
      
      // Reset form
      setNewCaseStep(1);
      setCases([{
        id: Date.now(),
        expenseType: '種類を選択',
        advancerCategory: 'カテゴリを選択',
        bearingParty: '負担先を選択',
        expense金額: '',
        suggested金額: 0,
        advancerName: '',
        occurrenceDate: todayLocal(),
        receipts: [],
        remark: ''
      }]);
      setStaffInfo({ fullName: '', id: '', location: '' });
      setPartnerInfo({ partnerId: '', partnerName: '', industry: '', status: '', contactName: '', contactEmail: '', contactPhone: '', website: '' });
      setPartnerSearch('');
      setPartnerAutoFilled(false);
      setUnsettledBalance(0);
      setExpectedSettlementDate('');
      setCollectionStartMonth('');
    } catch (error) {
      console.error("Error submitting cases:", error);
      toast.error("案件の送信に失敗しました。詳細はコンソールを確認してください。: " + (error.message || error));
    }
  };

  const renderDynamicFields = (type, index, caseItem) => {
    switch (type) {
      case 'Postage':
        return (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 mb-6 sm:mb-8 bg-blue-50/70 p-4 sm:p-6 rounded-lg border border-blue-100">
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">差出人</label>
              <SearchableRegionSelect
                id={`sender-select-${index}`}
                value={caseItem.sender || ''}
                onChange={(val) => updateCase(index, 'sender', val)}
                placeholder="差出人を選択・入力"
                regions={regions}
                japaneseRegions={japaneseRegions}
                nameField="name1"
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">受取人</label>
              <SearchableRegionSelect
                id={`recipient-select-${index}`}
                value={caseItem.recipient || ''}
                onChange={(val) => updateCase(index, 'recipient', val)}
                placeholder="受取人を選択・入力"
                regions={regions}
                japaneseRegions={japaneseRegions}
                nameField="name2"
              />
            </div>
          </div>
        );
      case 'Transportation Expenses / Flight Fare':
        return (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 mb-6 sm:mb-8 bg-blue-50/70 p-4 sm:p-6 rounded-lg border border-blue-100">
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">出発拠点</label>
              <SearchableRegionSelect
                id={`departure-select-${index}`}
                value={caseItem.departure || ''}
                onChange={(val) => updateCase(index, 'departure', val)}
                placeholder="出発地を選択・入力"
                regions={regions}
                japaneseRegions={japaneseRegions}
                nameField="name1"
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">目的地</label>
              <SearchableRegionSelect
                id={`destination-select-${index}`}
                value={caseItem.destination || ''}
                onChange={(val) => updateCase(index, 'destination', val)}
                placeholder="目的地を選択・入力"
                regions={regions}
                japaneseRegions={japaneseRegions}
                nameField="name2"
              />
            </div>
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">利用日</label>
              <div className="relative">
                <input type="date" value={caseItem.dateUsed || ''} onChange={(e) => updateCase(index, 'dateUsed', e.target.value)} className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] text-gray-600 text-sm" />
              </div>
            </div>
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">交通手段</label>
              <select value={caseItem.transportMethod || ''} onChange={(e) => updateCase(index, 'transportMethod', e.target.value)} className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] text-sm text-gray-600">
                <option value="">手段を選択...</option>
                <option value="バス">バス</option>
                <option value="飛行機">飛行機</option>
              </select>
            </div>
          </div>
        );
      case 'Waiting Dormitory Fee':
        return (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 sm:gap-6 mb-6 sm:mb-8 bg-blue-50/70 p-4 sm:p-6 rounded-lg border border-blue-100">
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">寮名</label>
              <input type="text" value={caseItem.dormitoryName || ''} onChange={(e) => updateCase(index, 'dormitoryName', e.target.value)} placeholder="名前を入力" className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] text-sm" />
            </div>
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">利用開始日</label>
              <div className="relative">
                <input type="date" value={caseItem.dormitoryStartDate || ''} onChange={(e) => updateCase(index, 'dormitoryStartDate', e.target.value)} className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] text-gray-600 text-sm" />
              </div>
            </div>
            <div className="sm:col-span-2 md:col-span-1">
              <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">利用終了日</label>
              <div className="relative">
                <input type="date" value={caseItem.dormitoryEndDate || ''} onChange={(e) => updateCase(index, 'dormitoryEndDate', e.target.value)} className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] text-gray-600 text-sm" />
              </div>
            </div>
          </div>
        );
      case 'Hospital/ Drugs Expenses':
        return (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 sm:gap-6 mb-6 sm:mb-8 bg-blue-50/70 p-4 sm:p-6 rounded-lg border border-blue-100">
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">受診日</label>
              <div className="relative">
                <input type="date" value={caseItem.consultationDate || ''} onChange={(e) => updateCase(index, 'consultationDate', e.target.value)} className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] text-gray-600 text-sm" />
              </div>
            </div>
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">診察料</label>
              <input type="number" value={caseItem.consultationFee || 0} onChange={(e) => updateCase(index, 'consultationFee', e.target.value)} className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] text-gray-600 text-sm" />
            </div>
            <div className="sm:col-span-2 md:col-span-1">
              <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">薬代</label>
              <input type="number" value={caseItem.medicineCost || 0} onChange={(e) => updateCase(index, 'medicineCost', e.target.value)} className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] text-gray-600 text-sm" />
            </div>
          </div>
        );
      case 'Equipment / Consumable Items':
        return (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 sm:gap-6 mb-6 sm:mb-8 bg-blue-50/70 p-4 sm:p-6 rounded-lg border border-blue-100">
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">品名</label>
              <input type="text" value={caseItem.itemName || ''} onChange={(e) => updateCase(index, 'itemName', e.target.value)} placeholder="品名を入力" className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] text-sm" />
            </div>
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">数量</label>
              <input type="number" value={caseItem.quantity || 1} onChange={(e) => updateCase(index, 'quantity', e.target.value)} className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] text-gray-600 text-sm" />
            </div>
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">購入日</label>
              <div className="relative">
                <input type="date" value={caseItem.purchaseDate || ''} onChange={(e) => updateCase(index, 'purchaseDate', e.target.value)} className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] text-gray-600 text-sm" />
              </div>
            </div>
            <div className="col-span-1 sm:col-span-2 md:col-span-3">
              <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">破損、故障、不足などの理由</label>
              <textarea value={caseItem.damageReason || ''} onChange={(e) => updateCase(index, 'damageReason', e.target.value)} placeholder="理由を入力" rows="3" className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] text-sm"></textarea>
            </div>
          </div>
        );
      case 'Wifi':
        return (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 mb-6 sm:mb-8 bg-blue-50/70 p-4 sm:p-6 rounded-lg border border-blue-100">
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">クライアント</label>
              <select value={caseItem.hostCompany || ''} onChange={(e) => updateCase(index, 'hostCompany', e.target.value)} className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] text-sm bg-white text-gray-700">
                <option value="">クライアントを選択（取引先）</option>
                {caseItem.hostCompany && !partners.some(p => p.partner_name === caseItem.hostCompany) && (
                  <option value={caseItem.hostCompany}>{caseItem.hostCompany}</option>
                )}
                {partners.map((p) => (
                  <option key={p._id} value={p.partner_name}>{p.partner_name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">利用開始日</label>
              <div className="relative">
                <input type="date" value={caseItem.wifiStartDate || ''} onChange={(e) => updateCase(index, 'wifiStartDate', e.target.value)} className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] text-gray-600 text-sm" />
              </div>
            </div>
          </div>
        );
      case 'others':
      case 'Others':
      case 'その他':
        return (
          <div className="grid grid-cols-1 gap-4 sm:gap-6 mb-6 sm:mb-8 bg-blue-50/70 p-4 sm:p-6 rounded-lg border border-blue-100">
            <div>
              <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">
                具体的な経費内容 / 表示名（手動入力）
              </label>
              <input
                type="text"
                value={caseItem.otherExpenseDetail || ''}
                onChange={(e) => updateCase(index, 'otherExpenseDetail', e.target.value)}
                placeholder="手動で経費の名称・内容を入力してください"
                className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] text-sm bg-white"
              />
            </div>
          </div>
        );
      default:
        return null;
    }
  };

  return (
    <div className="w-full max-w-7xl mx-auto px-1 sm:px-4 md:px-6 lg:px-8 space-y-6 sm:space-y-8 pb-10">
      {/* Header and Stepper */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 pt-1 sm:pt-2">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-[#162D50] mb-1">新規案件登録</h2>
          <p className="text-gray-500 text-xs sm:text-sm">財務詳細を含む新しい立替・精算案件を登録します。</p>
        </div>
        <div className="flex items-center justify-between sm:justify-start space-x-1.5 sm:space-x-3 md:space-x-4 text-xs sm:text-sm font-medium bg-white sm:bg-transparent p-2.5 sm:p-0 rounded-lg sm:rounded-none border border-gray-200 sm:border-0 shadow-xs sm:shadow-none overflow-x-auto">
          <div className="flex items-center text-[#162D50] shrink-0">
            <div className="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-[#162D50] text-white flex items-center justify-center text-xs mr-1.5 sm:mr-2 shrink-0 font-bold">1</div>
            <span className="whitespace-nowrap font-semibold">案件詳細</span>
          </div>
          <div className={`w-4 sm:w-8 md:w-16 h-px shrink-0 ${newCaseStep >= 2 ? 'bg-[#162D50]' : 'bg-gray-300'}`}></div>
          <div className={`flex items-center shrink-0 ${newCaseStep >= 2 ? 'text-[#162D50] font-semibold' : 'text-gray-400'}`}>
            <div className={`w-5 h-5 sm:w-6 sm:h-6 rounded-full flex items-center justify-center text-xs mr-1.5 sm:mr-2 shrink-0 ${newCaseStep >= 2 ? 'bg-[#162D50] text-white font-bold' : 'border border-gray-300 text-gray-400'}`}>2</div>
            <span className="whitespace-nowrap">経費詳細</span>
          </div>
          <div className={`w-4 sm:w-8 md:w-16 h-px shrink-0 ${newCaseStep >= 3 ? 'bg-[#162D50]' : 'bg-gray-300'}`}></div>
          <div className={`flex items-center shrink-0 ${newCaseStep >= 3 ? 'text-[#162D50] font-semibold' : 'text-gray-400'}`}>
            <div className={`w-5 h-5 sm:w-6 sm:h-6 rounded-full flex items-center justify-center text-xs mr-1.5 sm:mr-2 shrink-0 ${newCaseStep >= 3 ? 'bg-[#162D50] text-white font-bold' : 'border border-gray-300 text-gray-400'}`}>3</div>
            <span className="whitespace-nowrap">確認</span>
          </div>
        </div>
      </div>

      {newCaseStep === 1 && (
        <>
          {/* 案件カテゴリ Section */}
          {cases.map((caseItem, index) => (
            <div key={index} className="bg-white border border-gray-200 rounded-lg mb-6 shadow-xs">
              <div className="p-4 sm:p-6">
                <div className="flex flex-wrap justify-between items-center gap-2 mb-4">
                  <div className="flex items-center text-[#162D50] font-bold text-base sm:text-lg">
                    <Box className="w-4 h-4 sm:w-5 sm:h-5 mr-2 shrink-0" />
                    <span>案件カテゴリ {cases.length > 1 && `#${index + 1}`}</span>
                  </div>
                  {cases.length > 1 && (
                    <button 
                      onClick={() => removeCase(index)}
                      className="text-red-500 hover:text-red-700 text-xs sm:text-sm font-medium flex items-center transition-colors cursor-pointer">
                      案件カテゴリを削除
                    </button>
                  )}
                </div>
                
                {/* ① 種別 */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 mb-4 sm:mb-6">
                  <div>
                    <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">費用種別 <span className="text-red-500">*</span></label>
                    <div className="relative">
                      <select 
                        value={caseItem.expenseType}
                        onChange={(e) => updateCase(index, 'expenseType', e.target.value)}
                        className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-md appearance-none focus:outline-none focus:ring-1 focus:ring-[#162D50] text-gray-700 text-sm">
                        <option value="">費用種別を選択</option>
                        {sortExpenseTypes(options.ExpenseType.filter(opt => opt.isActive !== false && !['Drugs'].includes(opt.value))).map((opt) => (
                          <option key={opt._id} value={opt.value}>{toJP(opt.label)}</option>
                        ))}
                      </select>
                      <ChevronDown className="w-4 h-4 absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-500 pointer-events-none" />
                    </div>
                  </div>
                </div>

                {/* ② 立替者区分・立替者 ③ 対象区分・対象 */}
                <CasePartyFields
                  caseItem={caseItem}
                  index={index}
                  onChange={updateCase}
                  ctx={partyCtx}
                  partners={partners}
                  advancerSelect={(
                    <div>
                      <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">立替者区分 <span className="text-red-500">*</span></label>
                      <div className="relative">
                        <select 
                          value={normalizeOptionValue(options.AdvancerCategory, caseItem.advancerCategory, 'staff')}
                          onChange={(e) => updateCase(index, 'advancerCategory', e.target.value)}
                          className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-md appearance-none focus:outline-none focus:ring-1 focus:ring-[#162D50] text-gray-700 text-sm">
                          <option value="">立替者区分を選択</option>
                          {options.AdvancerCategory.map((opt) => (
                            <option key={opt._id} value={opt.value}>{toJP(opt.label)}</option>
                          ))}
                        </select>
                        <ChevronDown className="w-4 h-4 absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-500 pointer-events-none" />
                      </div>
                    </div>
                  )}
                />

                {/* ④ 費用負担先 */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 mb-4 sm:mb-6">
                  <div>
                    <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">費用負担先 <span className="text-red-500">*</span></label>
                    <div className="relative">
                      <select 
                        value={normalizeOptionValue(options.BearingParty, caseItem.bearingParty, 'farm')}
                        onChange={(e) => updateCase(index, 'bearingParty', e.target.value)}
                        className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-md appearance-none focus:outline-none focus:ring-1 focus:ring-[#162D50] text-gray-700 text-sm">
                        <option value="">費用負担先を選択</option>
                        {options.BearingParty.map((opt) => (
                          <option key={opt._id} value={opt.value}>{toJP(opt.label)}</option>
                        ))}
                      </select>
                      <ChevronDown className="w-4 h-4 absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-500 pointer-events-none" />
                    </div>
                  </div>
                </div>

                {/* ⑤ 金額・発生日・種別ごとの項目 */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 mb-4 sm:mb-6">
                  <div>
                    <div className="flex items-center justify-between mb-1.5 sm:mb-2">
                      <label className="block text-sm font-bold text-gray-700">金額 (¥) {getExpenseTypeSettings(caseItem.expenseType, options.ExpenseType).amountRequired && <span className="text-red-500">*</span>}</label>
                      {caseItem.suggested金額 > 0 && (
                        <span className="text-xs text-blue-600 bg-blue-50 px-2 py-0.5 rounded font-medium border border-blue-200">
                          {isExpenseLimitApplied(caseItem.expenseType, options.ExpenseType) ? '上限' : '目安'}: ¥{Number(caseItem.suggested金額).toLocaleString()}
                        </span>
                      )}
                    </div>
                    <input 
                      type="number" 
                      value={caseItem.expense金額 === 0 ? '' : caseItem.expense金額} 
                      onChange={(e) => updateCase(index, 'expense金額', e.target.value)} 
                      placeholder="金額を入力"
                      className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] text-gray-900 font-medium text-sm" 
                    />
                    {(() => {
                      const amounts = amountsFor(caseItem);
                      const suggested = Number(caseItem.suggested金額) || 0;
                      if (amounts.excess > 0) {
                        return (
                          <p role="status" className="mt-2 text-xs text-amber-800 font-medium bg-amber-50 px-3 py-1.5 rounded border border-amber-200">
                            上限 ¥{amounts.limit.toLocaleString()} を ¥{amounts.excess.toLocaleString()} 超えています。金額は入力した ¥{amounts.processing.toLocaleString()} のまま保存されます。
                          </p>
                        );
                      }
                      if (amounts.limit === null && suggested > 0 && amounts.actual > suggested) {
                        return (
                          <p role="status" className="mt-2 text-xs text-amber-800 font-medium bg-amber-50 px-3 py-1.5 rounded border border-amber-200">
                            目安 ¥{suggested.toLocaleString()} を超えています。処理金額は入力した金額のままです。
                          </p>
                        );
                      }
                      return null;
                    })()}
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">発生日 <span className="text-red-500">*</span></label>
                    <input
                      type="date"
                      value={caseItem.occurrenceDate || ''}
                      onChange={(e) => updateCase(index, 'occurrenceDate', e.target.value)}
                      className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] text-gray-600 text-sm"
                    />
                    <p className="mt-1 text-xs text-gray-400">経費が発生した日（月次処理の基準日）</p>
                  </div>
                </div>

                <div key={`${caseItem.expenseType || 'none'}-${index}`}>
                  {renderDynamicFields(caseItem.expenseType, index, caseItem)}
                  <ExpenseTypeExtraFields
                    settings={getExpenseTypeSettings(caseItem.expenseType, options.ExpenseType)}
                    caseItem={caseItem}
                    index={index}
                    onChange={updateCase}
                  />
                </div>

                {/* ⑥ 処理区分（自動判定） */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 mb-6 sm:mb-8">
                  <div>
                    <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">処理区分 <span className="ml-1 text-xs font-normal text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200">自動判定</span></label>
                    <div className="w-full min-h-[38px] px-3 sm:px-4 py-2 border border-gray-200 bg-gray-50 rounded-md text-sm flex items-center" aria-live="polite">
                      {caseItem.advancerName ? (
                        <span className="font-medium text-gray-800">{getProcessTypeLabel(caseItem.advancerName, options.PaymentType)}</span>
                      ) : (
                        <span className="text-gray-400">
                          {classifyParty(caseItem.advancerCategory) && classifyParty(caseItem.bearingParty)
                            ? 'この組み合わせの処理区分はありません'
                            : '立替者と費用負担先を選ぶと自動で決まります'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ))}

          {/* スタッフ情報 Section */}
          {cases.some(c => {
            const adv = (c.advancerCategory || '').toLowerCase();
            const bear = (c.bearingParty || '').toLowerCase();
            return adv.includes('staff') || adv.includes('スタッフ') || bear.includes('staff') || bear.includes('スタッフ');
          }) && (() => {
            const validEmployees = employees.filter(emp => {
              if (emp.status === 'Resigned' || emp.status === '退職') return false;
              return true;
            });
            return (
              <div className="bg-white border border-gray-200 rounded-lg mb-6 sm:mb-8 shadow-xs">
                <div className="p-4 sm:p-6">
                  <div className="flex items-center text-[#162D50] font-bold text-base sm:text-lg mb-4">
                    <User className="w-4 h-4 mr-2 shrink-0" />
                    スタッフ情報
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
                    <div className="relative">
                      <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">氏名 <span className="text-red-500">*</span></label>
                      <input type="text" placeholder="氏名を入力" list="employeeNames" value={staffInfo.fullName} onChange={e => {
                        const val = e.target.value;
                        setStaffInfo({...staffInfo, fullName: val});
                        const match = employees.find(emp => (emp.romajiName && emp.romajiName.toLowerCase() === val.toLowerCase()) || (emp.katakanaName && emp.katakanaName === val));
                        if (match) {
                          setStaffInfo({...staffInfo,
                            fullName: val,
                            id: 'ID-' + match._id.slice(-6).toUpperCase(),
                            location: match.location || staffInfo.location,
                            branchAndFarmName: Array.isArray(match.assignedWorkPlace) ? (match.assignedWorkPlace.length > 0 ? match.assignedWorkPlace[0] : '') : (match.assignedWorkPlace || ''),
                            availableWorkPlaces: Array.isArray(match.assignedWorkPlace) ? match.assignedWorkPlace : (match.assignedWorkPlace ? [match.assignedWorkPlace] : []),
                            visaステータス: match.visaStatus || '',
                            visaAvailableTime: match.visaEndDate ? new Date(match.visaEndDate).toISOString().split('T')[0] : ''
                          });
                        }
                      }} onBlur={() => {
                        if (staffInfo.fullName) {
                          const match = employees.find(emp => (emp.romajiName && emp.romajiName.toLowerCase() === staffInfo.fullName.toLowerCase()) || (emp.katakanaName && emp.katakanaName === staffInfo.fullName));
                          if (!match) {
                            setStaffInfo({...staffInfo, fullName: '', id: '', location: '', branchAndFarmName: '', visaステータス: '', visaAvailableTime: ''});
                            toast.error('リストから有効なスタッフを選択してください。');
                          }
                        }
                      }} className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] text-sm" />
                      <datalist id="employeeNames">
                        {validEmployees.map(emp => (
                          <option key={emp._id} value={emp.romajiName || emp.katakanaName} />
                        ))}
                      </datalist>
                    </div>
                    <div className="relative">
                      <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">スタッフID <span className="text-red-500">*</span></label>
                      <input type="text" placeholder="ID-00000" list="employeeIds" value={staffInfo.id} onChange={e => {
                        const val = e.target.value;
                        setStaffInfo({...staffInfo, id: val});
                        const searchId = val.replace('ID-', '').toLowerCase();
                        const match = employees.find(emp => emp._id.slice(-6) === searchId);
                        if (match) {
                          setStaffInfo({...staffInfo,
                            id: val,
                            fullName: match.romajiName || match.katakanaName || staffInfo.fullName,
                            location: match.location || staffInfo.location,
                            branchAndFarmName: Array.isArray(match.assignedWorkPlace) ? (match.assignedWorkPlace.length > 0 ? match.assignedWorkPlace[0] : '') : (match.assignedWorkPlace || ''),
                            availableWorkPlaces: Array.isArray(match.assignedWorkPlace) ? match.assignedWorkPlace : (match.assignedWorkPlace ? [match.assignedWorkPlace] : []),
                            visaステータス: match.visaStatus || '',
                            visaAvailableTime: match.visaEndDate ? new Date(match.visaEndDate).toISOString().split('T')[0] : ''
                          });
                        }
                      }} onBlur={() => {
                        if (staffInfo.id) {
                          const searchId = staffInfo.id.replace('ID-', '').toLowerCase();
                          const match = employees.find(emp => emp._id.slice(-6) === searchId);
                          if (!match) {
                            setStaffInfo({...staffInfo, fullName: '', id: '', location: '', branchAndFarmName: '', visaステータス: '', visaAvailableTime: ''});
                            toast.error('リストから有効なスタッフIDを選択してください。');
                          }
                        }
                      }} className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] text-sm" />
                      <datalist id="employeeIds">
                        {validEmployees.map(emp => (
                          <option key={emp._id} value={'ID-' + emp._id.slice(-6).toUpperCase()} />
                        ))}
                      </datalist>
                    </div>
                    <div className="sm:col-span-2 lg:col-span-1">
                      <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">配属先</label>
                      <div className="relative">
                        <select value={staffInfo.branchAndFarmName} onChange={e => setStaffInfo({...staffInfo, branchAndFarmName: e.target.value})} className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-md appearance-none focus:outline-none focus:ring-1 focus:ring-[#162D50] text-gray-700 text-sm">
                          <option value="">配属先を選択</option>
                          {staffInfo.availableWorkPlaces?.map((wp, idx) => (
                            <option key={idx} value={wp}>{wp}</option>
                          ))}
                        </select>
                        <ChevronDown className="w-4 h-4 absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-500 pointer-events-none" />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* クライアント Section */}
          {cases.some(c => isFarmParty(c.advancerCategory) || isFarmParty(c.bearingParty)) && (() => {
            const currentWorkplace = staffInfo.branchAndFarmName;
            const workplaceMatched = currentWorkplace
              ? partners.filter(p => Array.isArray(p.workplaceCategories) && p.workplaceCategories.includes(currentWorkplace))
              : [];
            const workplaceMatchedIds = new Set(workplaceMatched.map(p => p._id));
            const searchLower = partnerSearch.toLowerCase();
            const matchSearch = (p) => !partnerSearch || p.partner_name.toLowerCase().includes(searchLower) || (p.industry || '').toLowerCase().includes(searchLower);
            const filteredPartners = [
              ...workplaceMatched.filter(matchSearch),
              ...partners.filter(p => !workplaceMatchedIds.has(p._id) && matchSearch(p)),
            ];
            return (
            <div className="bg-white border border-gray-200 rounded-lg mb-6 sm:mb-8 shadow-xs">
              <div className="p-4 sm:p-6">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2 text-[#162D50] font-bold text-base sm:text-lg">
                    <Building2 className="w-4 h-4 shrink-0" />
                    クライアント
                    {partnerAutoFilled && (
                      <span className="text-xs font-normal bg-blue-100 text-blue-700 px-2 py-0.5 rounded-full">配属先より自動入力</span>
                    )}
                  </div>
                  {partnerInfo.partnerId && (
                    <button
                      type="button"
                      onClick={() => { setPartnerInfo({ partnerId: '', partnerName: '', industry: '', status: '', contactName: '', contactEmail: '', contactPhone: '', website: '' }); setPartnerSearch(''); setPartnerAutoFilled(false); }}
                      className="text-xs text-red-500 hover:text-red-700 font-medium transition-colors"
                    >
                      クリア
                    </button>
                  )}
                </div>
                {workplaceMatched.length > 0 && !partnerInfo.partnerId && (
                  <div className="flex items-center gap-2 mb-3 p-2.5 bg-blue-50 border border-blue-100 rounded-md">
                    <span className="text-blue-500 text-sm">🔗</span>
                    <p className="text-xs text-blue-700 font-medium">
                      「{currentWorkplace}」に対応するクライアントが{workplaceMatched.length}社見つかりました
                    </p>
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
                  <div>
                    <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">
                      クライアント<span className="text-gray-400 font-normal ml-1">（任意）</span>
                    </label>
                    <div className="relative">
                      <input
                        type="text"
                        value={partnerInfo.partnerName || partnerSearch}
                        placeholder="クライアントを検索・入力"
                        onFocus={() => { if (partnerInfo.partnerId) return; setShowPartnerDropdown(true); }}
                        onChange={e => {
                          setPartnerSearch(e.target.value);
                          setPartnerInfo({ partnerId: '', partnerName: '', industry: '', status: '', contactName: '', contactEmail: '', contactPhone: '', website: '' });
                          setPartnerAutoFilled(false);
                          setShowPartnerDropdown(true);
                        }}
                        onBlur={() => setTimeout(() => setShowPartnerDropdown(false), 150)}
                        readOnly={!!partnerInfo.partnerId}
                        className={`w-full px-3 sm:px-4 py-2 border rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] text-sm ${partnerInfo.partnerId ? (partnerAutoFilled ? 'bg-blue-50 border-blue-200 text-gray-700 cursor-default' : 'bg-gray-50 border-gray-300 text-gray-700 cursor-default') : 'border-gray-300 text-gray-700'}`}
                      />
                      {showPartnerDropdown && !partnerInfo.partnerId && (
                        <div className="absolute z-20 w-full bg-white border border-gray-200 rounded-md shadow-lg mt-1 max-h-60 overflow-y-auto">
                          {workplaceMatched.length > 0 && !partnerSearch && (
                            <div className="px-3 py-1.5 bg-blue-50 border-b border-blue-100 text-xs text-blue-600 font-semibold">配属先マッチ ({workplaceMatched.length}社)</div>
                          )}
                          {filteredPartners.length === 0 ? (
                            <div className="px-4 py-3 text-sm text-gray-400">クライアントが見つかりません</div>
                          ) : filteredPartners.map(p => {
                            const isMatch = workplaceMatchedIds.has(p._id);
                            return (
                              <button
                                key={p._id}
                                type="button"
                                onMouseDown={() => {
                                  setPartnerInfo({ partnerId: p._id, partnerName: p.partner_name, industry: p.industry || '', status: p.status || '', contactName: p.contact_name || '', contactEmail: p.contact_email || '', contactPhone: p.contact_phone || '', website: p.website || '', workplaceCategories: p.workplaceCategories || [], matchedCount: 1 });
                                  setPartnerSearch('');
                                  setPartnerAutoFilled(false);
                                  setShowPartnerDropdown(false);
                                }}
                                className={`w-full text-left px-4 py-2.5 border-b border-gray-100 last:border-0 transition-colors ${isMatch ? 'hover:bg-blue-50 bg-blue-50/40' : 'hover:bg-indigo-50'}`}
                              >
                                <div className="flex items-center justify-between">
                                  <p className="text-sm font-medium text-gray-800">{p.partner_name}</p>
                                  {isMatch && <span className="text-xs bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded font-semibold shrink-0 ml-2">配属先マッチ</span>}
                                </div>
                                <p className="text-xs text-gray-400 mt-0.5">{p.industry} · <span className={p.status === 'Active' ? 'text-green-600' : p.status === 'Expiring Soon' ? 'text-orange-600' : 'text-gray-400'}>{p.status}</span></p>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                  {partnerInfo.partnerId ? (
                    <div className={`border rounded-md p-3 sm:p-4 flex flex-col gap-2 ${partnerAutoFilled ? 'bg-blue-50 border-blue-100' : 'bg-indigo-50 border-indigo-100'}`}>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-xs font-bold text-[#162D50]">クライアント詳細</span>
                        <div className="flex items-center gap-1.5">
                          {partnerAutoFilled && partnerInfo.matchedCount > 1 && (
                            <span className="text-xs bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded font-semibold">{partnerInfo.matchedCount}社マッチ中</span>
                          )}
                          <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                            partnerInfo.status === 'Active' ? 'bg-green-100 text-green-700' :
                            partnerInfo.status === 'Pending' ? 'bg-yellow-100 text-yellow-700' :
                            partnerInfo.status === 'Expiring Soon' ? 'bg-orange-100 text-orange-700' :
                            'bg-gray-100 text-gray-600'
                          }`}>{({ Active: 'アクティブ', Pending: '保留中', 'Expiring Soon': '期限切れ間近', Terminated: '終了済み' })[partnerInfo.status] || partnerInfo.status}</span>
                        </div>
                      </div>
                      {partnerInfo.industry && <div className="flex items-center gap-2"><span className="text-xs text-gray-500 w-14 shrink-0">業種</span><span className="text-xs font-medium text-gray-700">{partnerInfo.industry}</span></div>}
                      {partnerInfo.contactName && <div className="flex items-center gap-2"><span className="text-xs text-gray-500 w-14 shrink-0">担当者</span><span className="text-xs font-medium text-gray-700">{partnerInfo.contactName}</span></div>}
                      {partnerInfo.contactEmail && <div className="flex items-center gap-2"><span className="text-xs text-gray-500 w-14 shrink-0">メール</span><a href={`mailto:${partnerInfo.contactEmail}`} className="text-xs text-blue-600 hover:underline truncate">{partnerInfo.contactEmail}</a></div>}
                      {partnerInfo.contactPhone && <div className="flex items-center gap-2"><span className="text-xs text-gray-500 w-14 shrink-0">電話</span><span className="text-xs font-medium text-gray-700">{partnerInfo.contactPhone}</span></div>}
                      {partnerInfo.website && <div className="flex items-center gap-2"><span className="text-xs text-gray-500 w-14 shrink-0">サイト</span><a href={partnerInfo.website} target="_blank" rel="noopener noreferrer" className="text-xs text-blue-600 hover:underline truncate">{partnerInfo.website}</a></div>}
                      {partnerAutoFilled && partnerInfo.matchedCount > 1 && (
                        <div className="mt-1 pt-2 border-t border-blue-100">
                          <p className="text-xs text-blue-600">他のクライアントを選ぶには「クリア」してドロップダウンを開いてください</p>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="hidden sm:flex flex-col items-center justify-center border border-dashed border-gray-200 rounded-md p-4 gap-2">
                      <span className="text-2xl">🏢</span>
                      <p className="text-sm text-gray-400 text-center">
                        {currentWorkplace && workplaceMatched.length === 0
                          ? 'この配属先に対応するクライアントがいません'
                          : 'クライアントを選択すると詳細が表示されます'}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
            );
          })()}

          {/* Summary Box & Add Case */}
          <div className="bg-white border border-gray-200 rounded-lg mb-6 sm:mb-8 shadow-xs">
            <div className="p-4 sm:p-6">
              <div className="bg-[#F8F9FA] border border-gray-200 rounded-lg p-4 sm:p-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 sm:gap-6 mb-4 sm:mb-6">
                <div>
                  <div className="font-bold text-sm text-gray-800 mb-1">複数案件の概要</div>
                  <div className="text-xs text-gray-500">上記すべての項目の合計</div>
                </div>
                <div className="sm:text-right">
                  <div className="font-bold text-xs text-gray-800 mb-1">経費合計金額</div>
                  <div className="text-xl sm:text-2xl font-bold text-[#162D50]">¥ {totalExpense金額.toLocaleString()}</div>
                </div>
              </div>

              {/* Add Another Case Button */}
              <button 
                onClick={handleAddAnotherCase}
                className="w-full sm:w-auto justify-center flex items-center px-5 py-2.5 border border-[#162D50] text-[#162D50] rounded-md font-bold text-sm hover:bg-gray-50 transition-colors cursor-pointer">
                + 案件を追加
              </button>
            </div>
          </div>

          {/* 請求書/領収書のアップロード & 備考 Section */}
          {cases.map((caseItem, index) => (
            <div key={index} className="bg-white border border-gray-200 rounded-lg mb-6 sm:mb-8 shadow-xs">
              <div className="p-4 sm:p-6">
                {cases.length > 1 && (
                  <div className="flex items-center text-[#162D50] font-bold text-base sm:text-lg mb-4">
                    <FileText className="w-4 h-4 mr-2 shrink-0" />
                    <span>案件カテゴリ #{index + 1} の請求書/領収書・備考</span>
                  </div>
                )}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
                  <div>
                    <label className="block text-sm font-bold text-gray-700 mb-2">請求書/領収書のアップロード {getExpenseTypeSettings(caseItem.expenseType, options.ExpenseType).requireReceipt ? <span className="text-red-500 ml-0.5">*</span> : <span className="text-xs text-gray-400 font-normal ml-1">（任意）</span>}</label>
                    <div className={`border-2 border-dashed ${caseItem.receipts && caseItem.receipts.length > 0 ? 'border-green-400 bg-green-50/20' : 'border-gray-300'} rounded-lg p-4 text-center hover:bg-gray-50 transition-colors cursor-pointer relative`}>
                      <input type="file" multiple accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf" className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" onChange={(e) => handleFileUpload(e, index)} />
                      <FileText className={`w-6 h-6 mx-auto mb-2 ${caseItem.receipts && caseItem.receipts.length > 0 ? 'text-green-500' : 'text-gray-400'}`} />
                      <p className="text-xs sm:text-sm text-gray-600">ファイルをドラッグ＆ドロップするか、クリックしてアップロード</p>
                      <p className="text-xs text-gray-400 mt-1">※ 請求書または領収書がある場合は添付してください</p>
                    </div>
                    {caseItem.receipts && caseItem.receipts.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {caseItem.receipts.map((file, i) => (
                          <div key={i} className="text-xs bg-gray-100 text-gray-700 px-2.5 py-1 rounded-md flex items-center max-w-full border border-gray-200">
                            <FileText className="w-3 h-3 mr-1 shrink-0 text-[#162D50]" /> 
                            <span className="truncate">{typeof file === 'string' ? (file.includes('-') ? file.split('-').slice(1).join('-') : file) : file.name}</span>
                            <select
                              value={caseItem.receiptTypes?.[file] || ATTACHMENT_DOC_TYPES[0]}
                              onChange={(e) => updateCase(index, 'receiptTypes', { ...(caseItem.receiptTypes || {}), [file]: e.target.value })}
                              aria-label="書類の種類"
                              className="ml-2 text-xs border border-gray-300 rounded px-1 py-0.5 bg-white text-gray-700"
                            >
                              {ATTACHMENT_DOC_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                            </select>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                const updated = [...cases];
                                updated[index].receipts = updated[index].receipts.filter((_, idx) => idx !== i);
                                setCases(updated);
                              }}
                              className="ml-2 text-gray-400 hover:text-red-500 font-bold text-sm cursor-pointer"
                              title="削除"
                            >×</button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-gray-700 mb-2">備考</label>
                    <textarea 
                      value={caseItem.remark || ''} 
                      onChange={(e) => updateCase(index, 'remark', e.target.value)}
                      placeholder="この案件に関する追加の詳細や備考を入力してください..." 
                      className="w-full h-[100px] sm:h-[120px] px-3 sm:px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] resize-none text-sm"
                    ></textarea>
                  </div>
                </div>
              </div>
            </div>
          ))}

          {/* Next Button */}
          <div className="flex justify-end pt-2 sm:pt-4">
            <button 
              onClick={() => {
                const isStaffCategory = (cat) => {
                  if (!cat) return false;
                  const l = cat.toLowerCase();
                  return l.includes('staff') || l.includes('スタッフ');
                };
                const showStaffInfo = cases.some(c => isStaffCategory(c.advancerCategory) || isStaffCategory(c.bearingParty));
                if (showStaffInfo && (!staffInfo.fullName || !staffInfo.id)) {
                  toast.error('必要なスタッフ情報をすべて入力してください。');
                  return;
                }
                if (showStaffInfo && staffInfo.availableWorkPlaces?.length > 0 && (!staffInfo.branchAndFarmName || staffInfo.branchAndFarmName === '配属先を選択')) {
                  toast.error('スタッフの配属先を選択してください。');
                  return;
                }
                for (let i = 0; i < cases.length; i++) {
                  const c = cases[i];
                  const typeSettings = getExpenseTypeSettings(c.expenseType, options.ExpenseType);
                  const amountMissing = c.expense金額 === '' || c.expense金額 === null || c.expense金額 === undefined || Number(c.expense金額) <= 0;
                  if (!c.expenseType || c.expenseType === '種類を選択' || !c.advancerCategory || c.advancerCategory === 'カテゴリを選択' || !c.bearingParty || c.bearingParty === '負担先を選択' || (typeSettings.amountRequired && amountMissing) || Number(c.expense金額) < 0) {
                    toast.error(`案件カテゴリ #${i+1} の必要な項目をすべて入力してください。`);
                    return;
                  }
                  if (!determineProcessType(c.advancerCategory, c.bearingParty, options.PaymentType)) {
                    toast.error(`案件カテゴリ #${i+1}：この立替者と費用負担先の組み合わせでは処理区分を判定できません。組み合わせを見直すか、経費設定の「処理区分」に登録してください。`);
                    return;
                  }
                  if (!c.occurrenceDate) {
                    toast.error(`案件カテゴリ #${i+1} の発生日を入力してください。`);
                    return;
                  }
                  const missingField = findMissingRequiredField(typeSettings.additionalFields, c.additionalValues);
                  if (missingField) {
                    toast.error(`案件カテゴリ #${i+1} の「${missingField}」を入力してください。`);
                    return;
                  }
                  if (typeSettings.requireReceipt && (!c.receipts || c.receipts.length === 0)) {
                    toast.error(`案件カテゴリ #${i+1} の請求書または領収書をアップロードしてください（この費用種別は添付が必須です）。`);
                    return;
                  }
                }
                setNewCaseStep(2);
              }}
              className="w-full sm:w-auto justify-center bg-[#0A192F] text-white px-8 py-3 rounded-md font-bold text-sm flex items-center hover:bg-[#162D50] transition-colors shadow-sm cursor-pointer">
              次へ <ArrowRight className="w-4 h-4 ml-2" />
            </button>
          </div>
        </>
      )}

      {newCaseStep === 2 && (
        <>
          {/* 金額詳細 Section */}
          <div className="bg-white border border-gray-200 rounded-lg shadow-xs">
            <div className="p-4 sm:p-6">
              <div className="flex items-center text-[#162D50] font-bold text-base sm:text-lg mb-4">
                <Wallet className="w-4 h-4 mr-2 shrink-0" />
                金額詳細
              </div>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 mb-6">
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">経費合計 (¥)</label>
                  <input type="number" value={totalExpense金額} readOnly className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] text-gray-600 bg-gray-50 text-sm" />
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">通貨</label>
                  <div className="relative">
                    <select className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-md appearance-none focus:outline-none focus:ring-1 focus:ring-[#162D50] text-gray-600 text-sm">
                      <option>JPY（日本円）</option>
                    </select>
                    <ChevronDown className="w-4 h-4 absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-500 pointer-events-none" />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">前回未精算残高 (¥) <span className="ml-1 text-xs font-normal text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200">自動</span></label>
                  <input type="number" value={unsettledBalance} onChange={e => setUnsettledBalance(Number(e.target.value))} className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] text-gray-600 text-sm" />
                </div>
                <div>
                  <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">未精算残高を合計に含めますか？</label>
                  <div className="flex items-center mt-3">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={includeBalance}
                      aria-label="残高を含める"
                      onClick={() => setIncludeBalance(v => !v)}
                      className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#162D50] ${includeBalance ? 'bg-[#162D50]' : 'bg-gray-300'}`}
                    >
                      <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform duration-200 ${includeBalance ? 'translate-x-6' : 'translate-x-1'}`} />
                    </button>
                    <span className="ml-3 text-gray-500 text-sm font-medium">残高を含める</span>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">最終合計金額 (¥)</label>
                <div className="w-full bg-[#162D50] text-white px-4 py-3 rounded-md font-bold text-lg sm:text-xl">
                  ¥ {finalTotal金額.toLocaleString()}
                </div>
              </div>
            </div>
          </div>

          <InstallmentRequestFields
            requested={installmentRequested}
            memo={installmentMemo}
            onRequestedChange={setInstallmentRequested}
            onMemoChange={setInstallmentMemo}
          />

          {/* Conditional Sections Based on Direction */}
          {direction === 'ADD' && (
            <div className="bg-white border border-gray-200 rounded-lg shadow-xs mt-6">
              <div className="p-4 sm:p-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                  <div className="flex items-center text-[#162D50] font-bold text-sm sm:text-base">
                    <Landmark className="w-4 h-4 mr-2 shrink-0" />
                    <span>立替者への精算</span>
                  </div>
                  <span className="self-start sm:self-auto bg-blue-100 text-blue-800 text-xs font-medium px-2.5 py-1 rounded border border-blue-400">
                    給与上乗せ（立替者へ給与で精算）
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
                  <div>
                    <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">精算方法 <span className="text-red-500">*</span></label>
                    <div className="relative">
                      <select value={settlementMethod} onChange={e => setSettlementMethod(e.target.value)} className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-md bg-white text-gray-600 appearance-none text-sm">
                        {PAYMENT_METHODS.map(m => (
                          <option key={m.value} value={m.value}>{m.label}</option>
                        ))}
                      </select>
                      <ChevronDown className="w-4 h-4 absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-500 pointer-events-none" />
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">給与反映月 <span className="text-red-500">*</span></label>
                    <div className="relative">
                      <input type="month" value={payrollMonth} onChange={e => setPayrollMonth(e.target.value)} min={new Date().toISOString().slice(0, 7)} className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] text-gray-600 text-sm" />
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">精算予定日 <span className="text-red-500">*</span></label>
                    <div className="relative">
                      <input type="date" value={expectedSettlementDate} onChange={e => setExpectedSettlementDate(e.target.value)} className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] text-gray-600 text-sm" />
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">備考</label>
                    <div className="relative">
                      <input type="text" value={settlementNote} onChange={e => setSettlementNote(e.target.value)} placeholder="任意のメモを入力" className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] text-gray-600 text-sm" />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}


          {/* Navigation Buttons for Step 2 */}
          <div className="flex flex-col-reverse sm:flex-row justify-end gap-3 sm:space-x-4 mt-6">
            <button 
              onClick={() => setNewCaseStep(1)}
              className="w-full sm:w-auto justify-center px-8 py-2.5 sm:py-2 border border-gray-300 text-gray-700 rounded-md font-bold text-sm flex items-center hover:bg-gray-50 transition-colors shadow-xs cursor-pointer">
              <ArrowLeft className="w-4 h-4 mr-2" /> 戻る
            </button>
            <button 
              onClick={() => {
                if (direction === 'ADD') {
                  if (!payrollMonth || !expectedSettlementDate) {
                    toast.error('必須項目をすべて入力してください。');
                    return;
                  }
                }
                // 回収方法・分割回数・回収開始月 (DEDUCT) are set later by 経理部, not at registration.

                if (staffInfo.visaAvailableTime) {
                  const visaDate = new Date(staffInfo.visaAvailableTime);
                  let isVisaInvalid = false;

                  if (direction === 'ADD') {
                    const expectedDate = new Date(expectedSettlementDate);
                    if (visaDate < expectedDate) isVisaInvalid = true;
                  } else if (collectionStartMonth) {
                    let finalPlanDate = new Date(collectionStartMonth + '-01');
                    if (installmentCount > 1) {
                      finalPlanDate.setMonth(finalPlanDate.getMonth() + installmentCount - 1);
                    }
                    finalPlanDate = new Date(finalPlanDate.getFullYear(), finalPlanDate.getMonth() + 1, 0);
                    if (visaDate < finalPlanDate) isVisaInvalid = true;
                  }

                  if (isVisaInvalid) {
                    toast.error('ビザの有効期限が精算予定日または分割払いの完了月より前です。期間を見直してください。');
                    return;
                  }
                }

                setNewCaseStep(3);
              }}
              className={`w-full sm:w-auto justify-center px-8 py-3 rounded-md font-bold text-sm flex items-center transition-colors shadow-xs cursor-pointer ${(direction === 'ADD' && (!payrollMonth || !expectedSettlementDate)) ?'bg-gray-300 text-gray-500 cursor-not-allowed' : 'bg-[#0A192F] text-white hover:bg-[#162D50]'}`}
            >
              次へ <ArrowRight className="w-4 h-4 ml-2" />
            </button>
          </div>
        </>
      )}

      {newCaseStep === 3 && (
        <div className="bg-[#F8F9FA] border border-gray-200 rounded-lg p-4 sm:p-6 lg:p-8">
          <h3 className="text-[#162D50] text-lg sm:text-xl font-bold mb-1 sm:mb-2">確認・送信</h3>
          <p className="text-gray-500 text-xs sm:text-sm mb-6 sm:mb-8">最終送信前に、すべての案件情報をご確認ください。</p>
          
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8 mb-6 sm:mb-8">
            {/* Left Column: 案件情報 & 経費詳細 */}
            <div className="space-y-4 sm:space-y-6">
              <div>
                <h4 className="text-[#162D50] font-bold text-sm sm:text-base mb-3">案件情報</h4>
                <div className="bg-white border border-gray-200 rounded-lg p-4 sm:p-6">
                  <div className="space-y-3 text-xs sm:text-sm">
                    <div className="flex justify-between items-center py-1 border-b border-gray-50 sm:border-0">
                      <span className="text-gray-500">スタッフ名</span>
                      <span className="font-bold text-[#162D50]">{staffInfo.fullName || "N/A"}</span>
                    </div>
                    <div className="flex justify-between items-center py-1">
                      <span className="text-gray-500">スタッフID</span>
                      <span className="font-bold text-[#162D50]">{staffInfo.id || "N/A"}</span>
                    </div>
                    {staffInfo.branchAndFarmName && (
                      <div className="flex justify-between items-center py-1 border-t border-gray-50 sm:border-0">
                        <span className="text-gray-500">配属先</span>
                        <span className="font-bold text-[#162D50]">{staffInfo.branchAndFarmName}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
              
              <div>
                <h4 className="text-[#162D50] font-bold text-sm sm:text-base mb-3">経費詳細</h4>
                <div className="space-y-3">
                  {cases.map((c, i) => (
                    <div key={i} className="bg-white border border-gray-200 rounded-lg p-3 sm:p-4">
                      <div className="space-y-2 text-xs sm:text-sm">
                        <div className="flex justify-between items-center">
                          <span className="text-gray-500">費用種別 #{i+1}</span>
                          <span className="font-bold text-[#162D50]">{c.expenseType}</span>
                        </div>
                        {(() => {
                          const amounts = amountsFor(c);
                          return amounts.limit !== null ? (
                            <>
                              <div className="flex justify-between items-center">
                                <span className="text-gray-500">実費</span>
                                <span className="font-medium text-gray-700">¥ {amounts.actual.toLocaleString()}</span>
                              </div>
                              <div className="flex justify-between items-center">
                                <span className="text-gray-500">上限</span>
                                <span className="font-medium text-gray-700">¥ {amounts.limit.toLocaleString()}</span>
                              </div>
                              <div className="flex justify-between items-center">
                                <span className="text-gray-500">処理金額</span>
                                <span className="font-bold text-[#162D50]">¥ {amounts.processing.toLocaleString()}</span>
                              </div>
                            </>
                          ) : (
                            <div className="flex justify-between items-center">
                              <span className="text-gray-500">金額</span>
                              <span className="font-bold text-[#162D50]">¥ {amounts.processing.toLocaleString()}</span>
                            </div>
                          );
                        })()}
                        {(() => {
                          const parties = resolveCaseParties(c, partyCtx);
                          return (
                            <>
                              {parties.payerName && (
                                <div className="flex justify-between items-center">
                                  <span className="text-gray-500">立替者</span>
                                  <span className="font-medium text-gray-700">{parties.payerName}</span>
                                </div>
                              )}
                              <div className="flex justify-between items-center">
                                <span className="text-gray-500">対象</span>
                                <span className="font-medium text-gray-700">{targetCategoryLabel(parties.targetCategory)}{parties.targetName ? `：${parties.targetName}` : ''}</span>
                              </div>
                            </>
                          );
                        })()}
                        <div className="flex justify-between items-center">
                          <span className="text-gray-500">発生日</span>
                          <span className="font-medium text-gray-700">{c.occurrenceDate || '-'}</span>
                        </div>
                        {c.advancerName && (
                          <div className="flex justify-between items-center">
                            <span className="text-gray-500">処理区分</span>
                            <span className="font-medium text-gray-700">{getProcessTypeLabel(c.advancerName, options.PaymentType)}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Right Column: 財務概要 */}
            <div>
              <h4 className="text-[#162D50] font-bold text-sm sm:text-base mb-3">財務概要</h4>
              <div className="bg-[#162D50] rounded-lg p-4 sm:p-6 text-white h-auto flex flex-col justify-between shadow-xs">
                <div className="flex justify-between items-center mb-6 pb-4 border-b border-blue-800/50">
                  <span className="text-blue-200 text-xs sm:text-sm font-medium">合計金額</span>
                  <span className="text-xl sm:text-2xl font-bold">¥ {finalTotal金額.toLocaleString()}</span>
                </div>
                <div className="space-y-3 sm:space-y-4 text-xs sm:text-sm">
                  <div className="flex justify-between items-center">
                    <span className="text-blue-200">支払い方向</span>
                    <span className="font-medium">{direction === 'ADD' ? '給与上乗せ' : direction === 'DEDUCT' ? '給与天引き' : '給与処理なし'}</span>
                  </div>
                  {direction === 'ADD' ? (
                    <>
                      <div className="flex justify-between items-center">
                        <span className="text-blue-200">給与反映月</span>
                        <span className="font-medium">{payrollMonth}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-blue-200">精算予定日</span>
                        <span className="font-medium">{expectedSettlementDate}</span>
                      </div>
                    </>
                  ) : (
                    <p className="text-blue-200 text-xs leading-relaxed">
                      回収方法・分割回数・回収開始月は、登録後に経理部で設定します。
                    </p>
                  )}
                  <div className="flex justify-between items-center">
                    <span className="text-blue-200">分割希望</span>
                    <span className="font-medium">{installmentRequested ? 'あり' : 'なし'}</span>
                  </div>
                  {installmentRequested && installmentMemo && (
                    <p className="text-blue-100 text-xs leading-relaxed whitespace-pre-wrap">{installmentMemo}</p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Navigation Buttons for Step 3 */}
          <div className="flex flex-col-reverse sm:flex-row justify-end gap-3 sm:space-x-4 pt-6 sm:pt-8 border-t border-gray-200 mt-6 sm:mt-8">
            <button 
              onClick={() => setNewCaseStep(2)}
              className="w-full sm:w-auto justify-center px-8 py-2.5 sm:py-2 border border-gray-300 text-gray-700 rounded-md font-bold text-sm flex items-center hover:bg-gray-50 transition-colors shadow-xs cursor-pointer">
              <ArrowLeft className="w-4 h-4 mr-2" /> 戻る
            </button>
            <button 
              onClick={handle送信}
              className="w-full sm:w-auto justify-center bg-[#0A192F] text-white px-10 py-3 rounded-md font-bold text-sm flex items-center hover:bg-[#162D50] transition-colors shadow-xs cursor-pointer">
              送信
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
