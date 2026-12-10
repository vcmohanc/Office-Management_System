import { parseFieldChoices } from '../../utils/expenseRules.js';

const OTHERS_TYPES = ['others', 'Others', 'その他'];

const inputClass =
  'w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] text-sm bg-white';

/**
 * Inputs an expense type asks for in 経費設定 (費用種別マスタ):
 * a free-text expense name (「費用名を自由入力できるようにする」) and the 追加入力項目.
 * Values are kept on the case item as otherExpenseDetail and additionalValues[fieldName].
 */
export default function ExpenseTypeExtraFields({ settings, caseItem, index, onChange }) {
  // 「その他」 already shows its own free-text field
  const showFreeName = settings.allowFreeExpenseName && !OTHERS_TYPES.includes(caseItem.expenseType);
  const fields = settings.additionalFields;
  if (!showFreeName && fields.length === 0) return null;

  const values = caseItem.additionalValues || {};
  const setValue = (name, value) => onChange(index, 'additionalValues', { ...values, [name]: value });

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 mb-6 sm:mb-8 bg-blue-50/70 p-4 sm:p-6 rounded-lg border border-blue-100">
      {showFreeName && (
        <div className="sm:col-span-2">
          <label htmlFor={`free-name-${index}`} className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">
            費用名（自由入力）
          </label>
          <input
            id={`free-name-${index}`}
            type="text"
            value={caseItem.otherExpenseDetail || ''}
            onChange={(e) => onChange(index, 'otherExpenseDetail', e.target.value)}
            placeholder="費用の名称・内容を入力"
            className={inputClass}
          />
        </div>
      )}
      {fields.map((field, fieldIndex) => {
        const id = `extra-${index}-${fieldIndex}`;
        const value = values[field.name] ?? '';
        const choices = parseFieldChoices(field.choices);
        return (
          <div key={field.id || field.name}>
            <label htmlFor={id} className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">
              {field.name} {field.required && <span className="text-red-500">*</span>}
            </label>
            {field.type === '日付' ? (
              <input id={id} type="date" value={value} required={field.required} onChange={(e) => setValue(field.name, e.target.value)} className={`${inputClass} text-gray-600`} />
            ) : field.type === '数値' ? (
              <input id={id} type="number" inputMode="decimal" value={value} required={field.required} onChange={(e) => setValue(field.name, e.target.value)} className={inputClass} />
            ) : field.type === '選択肢' && choices.length > 0 ? (
              <select id={id} value={value} required={field.required} onChange={(e) => setValue(field.name, e.target.value)} className={`${inputClass} text-gray-700`}>
                <option value="">選択してください</option>
                {choices.map((choice) => (
                  <option key={choice} value={choice}>{choice}</option>
                ))}
              </select>
            ) : (
              <input id={id} type="text" value={value} required={field.required} onChange={(e) => setValue(field.name, e.target.value)} className={inputClass} />
            )}
          </div>
        );
      })}
    </div>
  );
}
