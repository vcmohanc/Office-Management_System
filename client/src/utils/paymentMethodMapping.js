export const PAYMENT_METHODS = [
  { value: '銀行振込', label: '銀行振込' },
  { value: '給与控除', label: '給与控除' },
  { value: '給与加算', label: '給与加算' },
  { value: '小口現金', label: '小口現金' },
  { value: '小切手', label: '小切手' },
  { value: '法人カード', label: '法人カード' },
  { value: 'Cash', label: '現金' },
  { value: '給与振込', label: '給与控除（給与振込）' },
  { value: '給与に加算', label: '給与加算' },
  { value: '本人へ振込', label: '銀行振込' },
  { value: '本人へ振込・銀行振込', label: '銀行振込' },
  { value: '顧客へ請求', label: '派遣先へ請求' },
  { value: '請求書発行・顧客へ請求', label: '派遣先へ請求' },
  { value: '顧客請求', label: '派遣先へ請求' },
];

export const getPaymentMethodLabel = (val) => {
  const method = PAYMENT_METHODS.find(m => m.value === val);
  return method ? method.label : val;
};
