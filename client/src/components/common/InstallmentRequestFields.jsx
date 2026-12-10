/**
 * 分割希望 (シート1: 「分割希望かどうかだけを聞き、詳細は事務職が申請者と話し合う。メモ欄に自由に残せるだけ」).
 * The registrant only says whether they want to pay in instalments; the plan is set later by 経理.
 */
export default function InstallmentRequestFields({ requested, memo, onRequestedChange, onMemoChange }) {
  return (
    <div className="bg-white border border-gray-200 rounded-lg shadow-xs mt-6">
      <div className="p-4 sm:p-6 space-y-4">
        <div className="text-[#162D50] font-bold text-sm sm:text-base">分割の希望</div>
        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={requested}
            onChange={(e) => onRequestedChange(e.target.checked)}
            className="mt-0.5 w-4 h-4 rounded border-gray-300 text-[#162D50] focus:ring-[#162D50]"
          />
          <span className="text-sm text-gray-700">
            分割での精算・回収を希望する
            <span className="block text-xs text-gray-500 mt-0.5">回数や開始月は、登録後に担当者が申請者と相談して決めます。</span>
          </span>
        </label>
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
