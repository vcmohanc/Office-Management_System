import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { apiFetch } from '../../utils/apiFetch.js';
import { fileUrl } from '../../utils/fileUrl.js';
import { toJP } from '../../utils/expenseRules.js';
import { resignationWarnings, defaultInvoiceText, UNCOLLECTED_ACTIONS } from '../../utils/processingView.js';

// 処理パネルの追加欄：退職時の天引き（要件定義 1-11）と派遣先請求・控除（要件定義 1-12）
// 親（ProcessingDetail）が key={更新日時} で作り直すので、初期値は props から取るだけでよい

const inputClass = 'w-full px-2 py-1.5 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-[#162D50]';
const dateOnly = (d) => (d ? String(d).slice(0, 10) : '');
const jaDate = (d) => (d ? new Date(d).toLocaleDateString('ja-JP') : '—');

async function patchJson(path, body) {
  const res = await apiFetch(path, { method: 'PATCH', body: JSON.stringify(body) });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    toast.error(data?.message || '保存できませんでした');
    return null;
  }
  return data;
}

export function ResignationSection({ item, onSaved }) {
  const saved = item.resignation || {};
  const [open, setOpen] = useState(Boolean(item.resignation));
  const [candidates, setCandidates] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [form, setForm] = useState(() => ({
    resignationId: saved.resignationId || '',
    consentDate: dateOnly(saved.consentDate),
    pledgeFile: saved.pledgeFile || '',
    confirmedBy: saved.confirmedBy || '',
    collectibleInFinalPay: saved.collectibleInFinalPay ?? null,
    uncollectibleAmount: saved.uncollectibleAmount || '',
    uncollectedAction: saved.uncollectedAction || '',
    uncollectedNote: saved.uncollectedNote || '',
    note: saved.note || ''
  }));

  // このスタッフの退職データを探す（あれば「退職予定」として知らせる）
  useEffect(() => {
    let ignore = false;
    apiFetch(`/api/processing/${item._id}/resignations`)
      .then(r => (r.ok ? r.json() : []))
      .then(list => { if (!ignore) setCandidates(Array.isArray(list) ? list : []); })
      .catch(() => {});
    return () => { ignore = true; };
  }, [item._id]);

  const set = (key, value) => setForm(f => ({ ...f, [key]: value }));
  const selected = candidates.find(c => c._id === form.resignationId);
  const warnings = resignationWarnings(form);

  const upload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast.error('ファイルは 2MB までです');
      return;
    }
    const fd = new FormData();
    fd.append('files', file);
    setUploading(true);
    try {
      const res = await apiFetch('/api/upload', { method: 'POST', body: fd });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.fileNames?.[0]) throw new Error(data?.message || 'upload failed');
      set('pledgeFile', data.fileNames[0]);
    } catch (err) {
      console.error('Pledge upload failed', err);
      toast.error('誓約書をアップロードできませんでした');
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    const data = await patchJson(`/api/processing/${item._id}/resignation`, {
      ...form,
      uncollectibleAmount: Number(form.uncollectibleAmount) || 0
    });
    if (!data) return;
    if (data.warnings?.length) toast(`保存しました（注意：${data.warnings.join('・')}）`, { icon: '⚠️', duration: 6000 });
    else toast.success('退職時の天引きを保存しました');
    onSaved(data);
  };

  return (
    <section>
      <h4 className="text-xs font-bold text-gray-500 mb-2">退職時の天引き（要件定義 1-11）</h4>
      {candidates.length > 0 && !open && (
        <div className="rounded-md bg-red-50 text-red-800 px-3 py-2 mb-2">
          このスタッフには退職データがあります（最終給与日：{jaDate(candidates[0].finalPayDate)}）。最終給与で回収できるか確認してください。
        </div>
      )}
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="text-sm font-bold text-[#162D50] border border-[#162D50] px-3 py-1.5 rounded-md hover:bg-gray-50">
          退職時の天引きを登録
        </button>
      ) : (
        <div className="space-y-2">
          {warnings.length > 0 && (
            <ul className="rounded-md bg-amber-50 text-amber-800 px-3 py-2 text-xs list-disc list-inside">
              {warnings.map(w => <li key={w}>{w}</li>)}
            </ul>
          )}
          <label className="block text-xs text-gray-600">退職データ
            <select value={form.resignationId} onChange={e => set('resignationId', e.target.value)} className={inputClass}>
              <option value="">（選ばない）</option>
              {candidates.map(c => (
                <option key={c._id} value={c._id}>{c.name}・退職日 {jaDate(c.resignationDate)}・{c.status}</option>
              ))}
            </select>
          </label>
          {selected && <p className="text-xs text-gray-600">最終給与日：{jaDate(selected.finalPayDate)}</p>}
          {!candidates.length && <p className="text-xs text-gray-500">このスタッフの退職データは見つかりませんでした（人事部門の「退職」で登録します）。</p>}
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-xs text-gray-600">本人同意日
              <input type="date" value={form.consentDate} onChange={e => set('consentDate', e.target.value)} className={inputClass} />
            </label>
            <label className="block text-xs text-gray-600">確認者
              <input type="text" value={form.confirmedBy} onChange={e => set('confirmedBy', e.target.value)} className={inputClass} />
            </label>
          </div>
          <div className="text-xs text-gray-600">
            天引き誓約書
            <div className="flex items-center gap-2 mt-1">
              {form.pledgeFile ? (
                <>
                  <a href={fileUrl(form.pledgeFile)} target="_blank" rel="noreferrer" className="text-[#162D50] underline truncate max-w-[200px]">{form.pledgeFile}</a>
                  <button type="button" onClick={() => set('pledgeFile', '')} className="text-red-500 hover:underline">外す</button>
                </>
              ) : (
                <label className="cursor-pointer text-[#162D50] border border-gray-300 px-2 py-1 rounded-md hover:bg-gray-50">
                  {uploading ? 'アップロード中...' : 'ファイルを選ぶ'}
                  <input type="file" accept="image/*,application/pdf" className="hidden" disabled={uploading} onChange={upload} />
                </label>
              )}
            </div>
          </div>
          <fieldset className="text-xs text-gray-600">
            <legend>最終給与で回収できるか</legend>
            <div className="flex gap-4 mt-1">
              {[[true, 'できる'], [false, 'できない'], [null, '未確認']].map(([value, label]) => (
                <label key={label} className="flex items-center gap-1">
                  <input type="radio" name={`collectible-${item._id}`} checked={form.collectibleInFinalPay === value} onChange={() => set('collectibleInFinalPay', value)} />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          {form.collectibleInFinalPay === false && (
            <div className="space-y-2 border-l-2 border-red-200 pl-3">
              <label className="block text-xs text-gray-600">最終給与で回収できない金額
                <input type="number" min="0" value={form.uncollectibleAmount} onChange={e => set('uncollectibleAmount', e.target.value)} className={inputClass} />
              </label>
              <label className="block text-xs text-gray-600">未回収のときの対応
                <select value={form.uncollectedAction} onChange={e => set('uncollectedAction', e.target.value)} className={inputClass}>
                  <option value="">選んでください</option>
                  {Object.entries(UNCOLLECTED_ACTIONS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </label>
              <label className="block text-xs text-gray-600">対応のメモ
                <input type="text" value={form.uncollectedNote} onChange={e => set('uncollectedNote', e.target.value)} className={inputClass} />
              </label>
            </div>
          )}
          <label className="block text-xs text-gray-600">備考
            <textarea value={form.note} onChange={e => set('note', e.target.value)} className={`${inputClass} min-h-[50px]`} />
          </label>
          <div className="flex justify-end">
            <button type="button" onClick={save} disabled={uploading} className="font-bold text-white bg-[#162D50] px-4 py-1.5 rounded-md disabled:opacity-40">退職時の天引きを保存</button>
          </div>
        </div>
      )}
    </section>
  );
}

export function FarmInvoiceSection({ item, onSaved }) {
  const src = item.sourceInfo || {};
  const saved = item.farmInvoice || {};
  const isDeduction = item.method === 'invoice_deduction';
  const autoText = defaultInvoiceText(toJP(src.expenseType), saved.staffName || src.staffName, src.occurrenceDate);
  const [partners, setPartners] = useState([]);
  const [form, setForm] = useState(() => ({
    partnerId: saved.partnerId || '',
    partnerName: saved.partnerName || src.partnerName || '',
    invoiceMonth: saved.invoiceMonth || item.targetMonth || '',
    staffId: saved.staffId || src.staffId || '',
    staffName: saved.staffName || src.staffName || '',
    amount: saved.amount ?? item.plannedAmount ?? 0,
    deductionReason: saved.deductionReason || '',
    invoiceText: saved.invoiceText || autoText
  }));

  useEffect(() => {
    let ignore = false;
    apiFetch('/api/b2b/partners')
      .then(r => (r.ok ? r.json() : []))
      .then(list => { if (!ignore) setPartners(Array.isArray(list) ? list : []); })
      .catch(() => {});
    return () => { ignore = true; };
  }, []);

  const set = (key, value) => setForm(f => ({ ...f, [key]: value }));
  const pickPartner = (name) => {
    const p = partners.find(x => x.partner_name === name);
    setForm(f => ({ ...f, partnerName: name, partnerId: p ? String(p._id) : f.partnerId }));
  };

  const save = async () => {
    const data = await patchJson(`/api/processing/${item._id}/farm-invoice`, { ...form, amount: Number(form.amount) || 0 });
    if (data) {
      toast.success('派遣先請求・控除を保存しました');
      onSaved(data);
    }
  };

  return (
    <section className="space-y-2">
      <h4 className="text-xs font-bold text-gray-500">{isDeduction ? '派遣先請求額からの控除' : '派遣先への請求'}（要件定義 1-12）</h4>
      {!item.farmInvoice?.deductionReason && !item.farmInvoice?.invoiceText && (
        <p className="text-xs text-gray-500">案件の内容から初期値を入れています。確認して保存してください。</p>
      )}
      <label className="block text-xs text-gray-600">対象派遣先・農家
        <input type="text" list={`partners-${item._id}`} value={form.partnerName} onChange={e => pickPartner(e.target.value)} className={inputClass} />
        <datalist id={`partners-${item._id}`}>
          {partners.map(p => <option key={p._id} value={p.partner_name} />)}
        </datalist>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-xs text-gray-600">対象請求月
          <input type="month" value={form.invoiceMonth} onChange={e => set('invoiceMonth', e.target.value)} className={inputClass} />
        </label>
        <label className="block text-xs text-gray-600">{isDeduction ? '控除額' : '請求額'}
          <input type="number" min="0" value={form.amount} onChange={e => set('amount', e.target.value)} className={inputClass} />
        </label>
      </div>
      <label className="block text-xs text-gray-600">対象スタッフ
        <input type="text" value={form.staffName} onChange={e => set('staffName', e.target.value)} className={inputClass} />
      </label>
      {isDeduction && (
        <label className="block text-xs text-gray-600">控除理由（必須）
          <input type="text" value={form.deductionReason} onChange={e => set('deductionReason', e.target.value)} placeholder="例：農家が立て替えた病院代" className={inputClass} />
        </label>
      )}
      <label className="block text-xs text-gray-600">請求書への表示内容
        <input type="text" value={form.invoiceText} onChange={e => set('invoiceText', e.target.value)} className={inputClass} />
      </label>
      <div className="flex justify-end">
        <button type="button" onClick={save} className="font-bold text-white bg-[#162D50] px-4 py-1.5 rounded-md">{isDeduction ? '控除の内容を保存' : '請求の内容を保存'}</button>
      </div>
    </section>
  );
}
