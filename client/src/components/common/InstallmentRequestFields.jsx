import { useEffect, useState } from 'react';
import { apiFetch } from '../../utils/apiFetch.js';

export const DEFAULT_INSTALLMENT_THRESHOLD = 50000;

/** 分割を選べる金額（経費設定で変更。サーバー：GET /api/expenses/installment-threshold） */
export function useInstallmentThreshold() {
  const [threshold, setThreshold] = useState(DEFAULT_INSTALLMENT_THRESHOLD);
  useEffect(() => {
    let alive = true;
    apiFetch('/api/expenses/installment-threshold')
      .then(res => (res.ok ? res.json() : null))
      .then(data => { if (alive && typeof data?.amount === 'number') setThreshold(data.amount); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  return threshold;
}

/**
 * 精算・回収の分け方（シート1：「分割希望かどうかだけを聞き、詳細は事務職が申請者と話し合う。メモ欄に自由に残せるだけ」）。
 * 今回の申請の経費合計（前回の未精算残高は含めない）が「分割を選べる金額」を超えたときだけ、一括／分割を選ぶ欄を出す。それ以下は欄ごと出さず、一括にする。
 */
export default function InstallmentRequestFields({ total, requested, memo, onRequestedChange, onMemoChange }) {
  const threshold = useInstallmentThreshold();
  const selectable = Number(total) > threshold;

  // 金額が下がって選べなくなったら一括に戻す
  useEffect(() => {
    if (!selectable && requested) onRequestedChange(false);
  }, [selectable, requested, onRequestedChange]);

  if (!selectable) return null;

  const option = (value, label, note) => (
    <label className={`flex-1 flex items-start gap-3 cursor-pointer border rounded-md p-3 ${requested === value ? 'border-[#162D50] bg-[#162D50]/5' : 'border-gray-200'}`}>
      <input
        type="radio"
        name="installment-choice"
        checked={requested === value}
        onChange={() => onRequestedChange(value)}
        className="mt-0.5 w-4 h-4 border-gray-300 text-[#162D50] focus:ring-[#162D50]"
      />
      <span className="text-sm text-gray-700">
        {label}
        <span className="block text-xs text-gray-500 mt-0.5">{note}</span>
      </span>
    </label>
  );

  return (
    <div className="bg-white border border-gray-200 rounded-lg shadow-xs mt-6">
      <div className="p-4 sm:p-6 space-y-4">
        <div>
          <div className="text-[#162D50] font-bold text-sm sm:text-base">一括・分割</div>
          <p className="text-xs text-gray-500 mt-0.5">今回の経費合計が ¥{threshold.toLocaleString()} を超えるため、一括か分割かを選べます。</p>
        </div>
        <div className="flex flex-col sm:flex-row gap-3">
          {option(false, '一括', '1回で精算・回収します')}
          {option(true, '分割を希望する', '回数や開始月は、登録後に担当者が申請者と相談して決めます')}
        </div>
        {requested && (
          <div>
            <label htmlFor="installment-memo" className="block text-sm font-bold text-gray-700 mb-1.5">メモ</label>
            <textarea
              id="installment-memo"
              value={memo}
              onChange={(e) => onMemoChange(e.target.value)}
              placeholder="希望の回数・時期など（自由入力）"
              className="w-full h-20 px-3 sm:px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] resize-none text-sm"
            />
          </div>
        )}
      </div>
    </div>
  );
}
