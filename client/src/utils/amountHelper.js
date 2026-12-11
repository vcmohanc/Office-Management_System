export const validateExpenseAmount = (enteredAmount, suggestedAmount) => {
  // If suggestedAmount is not present or <= 0, no validation needed against it
  const suggestedNum = Number(String(suggestedAmount).replace(/,/g, ''));
  if (isNaN(suggestedNum) || suggestedNum <= 0) {
    return { isValid: true, message: '' };
  }

  // Allow empty or zero amount (handled by other validation logic like "required")
  if (enteredAmount === '' || enteredAmount === null || enteredAmount === undefined) {
    return { isValid: true, message: '' };
  }

  const enteredNum = Number(String(enteredAmount).replace(/,/g, ''));
  
  if (isNaN(enteredNum)) {
    return { isValid: false, message: '金額が正しくありません。' };
  }

  if (enteredNum > suggestedNum) {
    return { 
      isValid: false, 
      message: `入力金額が目安金額（¥${suggestedNum.toLocaleString()}）を超えています` 
    };
  }

  return { isValid: true, message: '' };
};
