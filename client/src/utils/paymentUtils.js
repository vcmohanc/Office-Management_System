// 'Farm' is the actual DB option value; 'Dispatch destination: Farm' is the legacy mapping label
export const COMPANY_BEARERS = ['VC', 'Office', 'Host Company', 'Dispatch destination: Farm', 'Farm'];

// 処理区分 that pay the service staff through payroll, or collect from them
const PAYROLL_ADD_TYPES = ['salary_addition'];
const PAYROLL_DEDUCT_TYPES = ['salary_deduction', 'farm_deduction_salary_deduction'];

/**
 * Payroll direction of a 処理区分 (as decided by determineProcessType).
 * 'ADD' = paid to the staff (給与上乗せ), 'DEDUCT' = collected from the staff (給与天引き),
 * 'NONE' = no payroll step (農家へ請求, 農家控除, 社内立替精算, VC経費, …).
 * @param {string} processType - The 処理区分 value.
 * @returns {'ADD' | 'DEDUCT' | 'NONE'}
 */
export const getDirection = (processType) => {
  if (PAYROLL_ADD_TYPES.includes(processType)) return 'ADD';
  if (PAYROLL_DEDUCT_TYPES.includes(processType)) return 'DEDUCT';
  return 'NONE';
};

/**
 * Calculates installment schedule.
 * Any remainder goes to the first installment.
 * @param {number} totalAmount 
 * @param {number} count - number of installments
 * @param {string} startMonth - 'YYYY-MM'
 * @returns {Array} Array of installment objects
 */
export const calculateInstallments = (totalAmount, count, startMonth) => {
  if (!totalAmount || count <= 0) return [];
  if (count === 1) {
    return [{
      no: 1,
      month: startMonth,
      amount: totalAmount,
      remaining: 0,
      status: 'SCHEDULED'
    }];
  }

  const baseAmount = Math.floor(totalAmount / count);
  
  const schedule = [];
  let remaining = totalAmount;
  
  const [yearStr, monthStr] = startMonth.split('-');
  let currentYear = parseInt(yearStr, 10);
  let currentMonth = parseInt(monthStr, 10);

  for (let i = 1; i <= count; i++) {
    const isFinal = (i === count);
    const amount = isFinal 
      ? totalAmount - (baseAmount * (count - 1)) 
      : baseAmount;
      
    // Handle floating point precision errors by strictly enforcing 0 on the last step
    remaining = isFinal ? 0 : remaining - amount;
    
    const formattedMonth = `${currentYear}-${currentMonth.toString().padStart(2, '0')}`;
    
    schedule.push({
      no: i,
      month: formattedMonth,
      amount: amount,
      remaining: remaining,
      status: 'SCHEDULED'
    });

    currentMonth++;
    if (currentMonth > 12) {
      currentMonth = 1;
      currentYear++;
    }
  }

  return schedule;
};

/**
 * Check if a case or claim has received payment approval (支払承認).
 * Cases without "支払承認" must not be displayed in 支払申請一覧 (PaymentStatus) or 支払済請求書一覧 (PaymentEntry).
 * @param {Object} c - The case or claim object.
 * @returns {boolean}
 */
export const isApprovedForPayment = (c) => {
  if (!c || c.isDeleted) return false;
  const rawStatus = typeof c.status === 'string' ? c.status.trim() : '';
  if (!rawStatus || rawStatus === 'CANCELLED') return false;
  // 保留中は保留前のステータスで判定する（承認後に保留した案件は支払画面に残す）
  const status = rawStatus === 'ON_HOLD' ? String(c.statusBeforeHold || '').trim() : rawStatus;
  if (!status) return false;

  // Unapproved statuses (explicit blacklist safeguard)
  const unapprovedStatuses = [
    'Pending', 'pending',
    '保留中',
    'Payment 保留中',
    'New', 'new', 'Registered', '新た',
    'REJECTED', 'rejected', '拒否', '却下',
    'RETURNED_FOR_CORRECTION', '保留中 Correction', '修正依頼',
    'RESUBMITTED', 'resubmitted', '再提出済み'
  ];
  if (unapprovedStatuses.includes(status)) return false;

  // Approved payment statuses
  const approvedStatuses = [
    'APPROVED_FOR_PAYMENT',
    'Approve for Payment',
    '承認済 for Payment',
    '支払承認',
    '支払承認済',
    '処理中',
    'Processing',
    'processing',
    '完了',
    'Completed',
    'completed',
    '期限切れ',
    'Overdue',
    'overdue'
  ];

  if (approvedStatuses.includes(status)) return true;
  if (status.includes('支払承認') || status.includes('承認済')) return true;
  return false;
};
