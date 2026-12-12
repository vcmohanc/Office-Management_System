import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { apiFetch } from '../../utils/apiFetch.js';
import { putJson } from '../../utils/putJson.js';
import { DEFAULT_INSTALLMENT_THRESHOLD } from '../common/InstallmentRequestFields.jsx';

// 経費設定：分割を選べる金額（2026-12-13 決定。初期値 5万円）
export default function InstallmentThresholdSetting() {
  const [saved, setSaved] = useState(DEFAULT_INSTALLMENT_THRESHOLD);
  const [input, setInput] = useState(String(DEFAULT_INSTALLMENT_THRESHOLD));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiFetch('/api/expenses/installment-threshold')
      .then(res => (res.ok ? res.json() : null))
      .then(data => {
        if (typeof data?.amount === 'number') {
          setSaved(data.amount);
          setInput(String(data.amount));
        }
      })
      .catch(() => {});
  }, []);

  const amount = Number(input);
  const valid = input !== '' && Number.isInteger(amount) && amount >= 0;

  const save = async () => {
    if (!valid) return;
    setSaving(true);
    const result = await putJson('/api/expenses/installment-threshold', { amount });
    setSaving(false);
    if (result.ok) {
      setSaved(amount);
      toast.success('分割を選べる金額を保存しました');
    } else {
      toast.error(`保存できませんでした：${result.message}`);
    }
  };

  return (
    <div className="bg-white border border-gray-200 rounded-lg shadow-sm p-5 mb-6">
      <h3 className="text-base font-bold text-[#162D50]">分割を選べる金額</h3>
      <p className="text-xs text-gray-500 mt-1">
        登録画面で今回の経費合計（前回の未精算残高は含めない）がこの金額を超えたときだけ「一括／分割」を選べます。この金額以下のときは選ぶ欄を出さず、一括で登録します。
      </p>
      <div className="flex flex-wrap items-end gap-3 mt-3">
        <label className="text-sm text-gray-700">
          <span className="block text-xs font-bold text-gray-600 mb-1">金額（円）</span>
          <input
            type="number"
            min="0"
            step="1000"
            value={input}
            onChange={e => setInput(e.target.value)}
            className="w-40 px-3 py-2 border border-gray-300 rounded-md text-sm text-right focus:outline-none focus:ring-1 focus:ring-[#162D50]"
          />
        </label>
        <button
          type="button"
          onClick={save}
          disabled={!valid || saving || amount === saved}
          className="px-4 py-2 rounded-md bg-[#162D50] text-white text-sm font-bold disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {saving ? '保存中…' : '保存'}
        </button>
        <span className="text-xs text-gray-500">今の設定：¥{saved.toLocaleString()} を超えたら選べる</span>
      </div>
      {!valid && <p className="text-xs text-red-600 mt-2">0以上の整数で入力してください</p>}
    </div>
  );
}
