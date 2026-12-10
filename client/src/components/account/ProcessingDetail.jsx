import { useState } from 'react';
import toast from 'react-hot-toast';
import { X } from 'lucide-react';
import { apiFetch } from '../../utils/apiFetch.js';
import { toJP } from '../../utils/expenseRules.js';
import { getStatusLabel, PROCESSING_STATUS_LABELS } from '../../utils/recordStatus.js';
import { KIND_LABELS, yen, splitEvenly, currentMonth } from '../../utils/processingView.js';
import { ResignationSection, FarmInvoiceSection } from './ProcessingExtraSections.jsx';
import { canDo } from '../../utils/permissions.js';

// 処理一覧の右側パネル：1件の処理を更新する（状態・済み額・対象月・処理日・備考・分割明細）

async function send(path, method, body) {
  const res = await apiFetch(path, { method, body: JSON.stringify(body) });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    toast.error(data?.message || '更新できませんでした');
    return null;
  }
  return data;
}

const inputClass = 'w-full px-2 py-1.5 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-[#162D50]';

function InstallmentEditor({ item, onSaved }) {
  // 親が key={更新日時} で作り直すので、初期値は props から取るだけでよい
  const [rows, setRows] = useState(() => (item.installments || []).map(i => ({ ...i })));
  const [count, setCount] = useState(3);
  const [startMonth, setStartMonth] = useState(item.targetMonth || currentMonth());
  const [editing, setEditing] = useState(false);

  const total = rows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const diff = (item.plannedAmount || 0) - total;
  const isDone = (r) => r.status && r.status !== 'PENDING';

  const save = async () => {
    const data = await send(`/api/processing/${item._id}/installments`, 'PUT', {
      rows: rows.map(r => ({ ...(r._id ? { _id: r._id } : {}), month: r.month, amount: Number(r.amount) || 0, note: r.note || '' }))
    });
    if (data) {
      toast.success(rows.length ? '分割明細を保存しました' : '分割を解除しました');
      onSaved(data);
    }
  };

  const updateRow = (idx, key, value) => setRows(prev => prev.map((r, i) => (i === idx ? { ...r, [key]: value } : r)));

  const setInstallment = async (inst, status) => {
    const data = await send(`/api/processing/${item._id}/installments/${inst._id}`, 'PATCH', { status });
    if (data) onSaved(data);
  };

  if (!editing) {
    return (
      <div>
        {!rows.length && <p className="text-sm text-gray-500 mb-2">分割はありません（一括で処理します）。</p>}
        {rows.length > 0 && (
          <table className="w-full text-sm mb-2">
            <thead className="text-xs text-gray-500">
              <tr><th className="text-left py-1">対象月</th><th className="text-right py-1">金額</th><th className="text-left py-1 pl-3">状態</th><th /></tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {rows.map(r => (
                <tr key={r._id}>
                  <td className="py-1.5">{r.month}</td>
                  <td className="py-1.5 text-right">{yen(r.amount)}</td>
                  <td className="py-1.5 pl-3">{r.status === 'DONE' ? '処理済み' : r.status === 'SKIPPED' ? 'スキップ' : '未処理'}</td>
                  <td className="py-1.5 text-right whitespace-nowrap">
                    {r.status === 'PENDING' ? (
                      <>
                        <button type="button" onClick={() => setInstallment(r, 'DONE')} className="text-xs font-bold text-white bg-[#162D50] px-2 py-1 rounded mr-1">処理済み</button>
                        <button type="button" onClick={() => setInstallment(r, 'SKIPPED')} className="text-xs text-gray-600 border border-gray-300 px-2 py-1 rounded">スキップ</button>
                      </>
                    ) : (
                      <button type="button" onClick={() => setInstallment(r, 'PENDING')} className="text-xs text-gray-600 hover:underline">未処理に戻す</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <button type="button" onClick={() => setEditing(true)} disabled={!rows.length && item.doneAmount !== 0}
          className="text-sm font-bold text-[#162D50] border border-[#162D50] px-3 py-1.5 rounded-md hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed">
          {rows.length ? '分割明細を編集' : '分割を組む'}
        </button>
        {!rows.length && item.doneAmount !== 0 && <p className="text-xs text-gray-500 mt-1">処理済みの金額があるため分割を組めません。</p>}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2 bg-gray-50 p-2 rounded-md">
        <label className="text-xs text-gray-600">開始月
          <input type="month" value={startMonth} onChange={e => setStartMonth(e.target.value)} className={inputClass} />
        </label>
        <label className="text-xs text-gray-600 w-20">回数
          <input type="number" min="1" max="60" value={count} onChange={e => setCount(e.target.value)} className={inputClass} />
        </label>
        <button type="button" disabled={rows.some(isDone)}
          onClick={() => setRows(splitEvenly(item.plannedAmount, count, startMonth))}
          className="text-xs font-bold text-white bg-gray-600 px-3 py-2 rounded-md disabled:opacity-40">均等に分ける</button>
      </div>
      <table className="w-full text-sm">
        <thead className="text-xs text-gray-500"><tr><th className="text-left">対象月</th><th className="text-left">金額</th><th /></tr></thead>
        <tbody>
          {rows.map((r, idx) => (
            <tr key={r._id || idx}>
              <td className="py-1 pr-2"><input type="month" value={r.month} disabled={isDone(r)} onChange={e => updateRow(idx, 'month', e.target.value)} className={inputClass} /></td>
              <td className="py-1 pr-2"><input type="number" min="1" value={r.amount} disabled={isDone(r)} onChange={e => updateRow(idx, 'amount', e.target.value)} className={inputClass} /></td>
              <td className="py-1 text-right">
                {isDone(r)
                  ? <span className="text-xs text-gray-400">処理済み</span>
                  : <button type="button" onClick={() => setRows(prev => prev.filter((_, i) => i !== idx))} className="text-xs text-red-500 hover:underline">削除</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button type="button" onClick={() => setRows(prev => [...prev, { month: prev.length ? prev[prev.length - 1].month : startMonth, amount: diff > 0 ? diff : '' }])}
        className="text-xs text-[#162D50] hover:underline">＋ 月を追加</button>
      <div className={`text-sm rounded-md px-3 py-2 ${!rows.length ? 'bg-gray-50 text-gray-600' : Math.abs(diff) > 0 ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'}`}>
        合計 {yen(total)} ／ 処理予定額 {yen(item.plannedAmount)}
        {rows.length > 0 && Math.abs(diff) > 0 && <span className="ml-2 font-bold">差額 {yen(diff)}</span>}
        {rows.length > 0 && Math.abs(diff) === 0 && <span className="ml-2 font-bold">一致しています</span>}
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => { setRows((item.installments || []).map(i => ({ ...i }))); setEditing(false); }} className="text-sm px-3 py-1.5 border border-gray-300 rounded-md">キャンセル</button>
        <button type="button" onClick={save} disabled={(rows.length > 0 && Math.abs(diff) > 0) || (!rows.length && !(item.installments || []).length)}
          className="text-sm font-bold text-white bg-[#0A192F] px-4 py-1.5 rounded-md disabled:opacity-40 disabled:cursor-not-allowed">保存</button>
      </div>
    </div>
  );
}

export default function ProcessingDetail({ item, methodLabels, processTypeLabel, onUpdated, onClose }) {
  // 親が key={_id と更新日時} で作り直すので、初期値は props から取るだけでよい
  const [form, setForm] = useState(() => ({
    method: item.method,
    targetMonth: item.targetMonth || '',
    processedDate: item.processedDate ? String(item.processedDate).slice(0, 10) : '',
    note: item.note || '',
    handler: item.handler || ''
  }));
  const [partialAmount, setPartialAmount] = useState('');

  const src = item.sourceInfo || {};
  const locked = item.status === 'CANCELLED' || ['ON_HOLD', 'CANCELLED'].includes(src.status);
  const hasInstallments = (item.installments || []).length > 0;
  // 権限（要件定義 1-20）：処理の更新は「給与処理」の担当、退職時の天引きは給与処理・人事。サーバーでも同じ制限
  const canUpdate = canDo('UPDATE_PROCESSING');
  const canResign = canDo('EDIT_RESIGNATION');

  const patch = async (body, message) => {
    const data = await send(`/api/processing/${item._id}`, 'PATCH', body);
    if (data) {
      if (message) toast.success(message);
      onUpdated(data);
    }
  };

  const saveForm = () => patch({
    method: form.method,
    targetMonth: form.targetMonth,
    processedDate: form.processedDate || null,
    note: form.note,
    handler: form.handler
  }, '保存しました');

  return (
    <div className="bg-white border border-gray-200 rounded-md shadow-sm">
      <div className="flex items-start justify-between p-4 border-b border-gray-200">
        <div>
          <p className="text-xs text-gray-500">{src.code || item.sourceCode} ・ {KIND_LABELS[item.kind]}</p>
          <h3 className="text-base font-bold text-[#162D50]">{methodLabels?.[item.kind]?.[item.method] || item.method}</h3>
          <p className="text-sm text-gray-600">{item.partyName || '—'}</p>
        </div>
        <button type="button" onClick={onClose} title="閉じる" className="p-1 text-gray-400 hover:text-gray-700"><X className="w-5 h-5" /></button>
      </div>

      <div className="p-4 space-y-5 text-sm">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
          <dt className="text-gray-500">処理区分</dt><dd>{processTypeLabel || '—'}</dd>
          <dt className="text-gray-500">種別</dt><dd>{toJP(src.expenseType) || '—'}</dd>
          <dt className="text-gray-500">対象</dt><dd>{src.targetName || src.staffName || '—'}</dd>
          <dt className="text-gray-500">実費</dt><dd>{yen(src.actualAmount)}{src.limitAmount ? <span className="text-xs text-gray-500">（上限 {yen(src.limitAmount)}）</span> : null}</dd>
          <dt className="text-gray-500">処理予定額</dt><dd className="font-bold">{yen(item.plannedAmount)}</dd>
          <dt className="text-gray-500">処理済み額</dt><dd>{yen(item.doneAmount)}</dd>
          <dt className="text-gray-500">残額</dt><dd className={item.remainingAmount > 0 ? 'text-orange-600 font-bold' : ''}>{yen(item.remainingAmount)}</dd>
          <dt className="text-gray-500">処理の状態</dt><dd>{PROCESSING_STATUS_LABELS[item.status] || item.status}</dd>
          <dt className="text-gray-500">案件の状態</dt><dd>{getStatusLabel(src.status)}</dd>
        </dl>

        {src.installmentRequested && (
          <div className="rounded-md bg-blue-50 text-blue-800 px-3 py-2">
            <span className="font-bold">分割希望あり</span>
            {src.installmentMemo && <span className="ml-2">メモ：{src.installmentMemo}</span>}
          </div>
        )}

        {locked && (
          <p className="rounded-md bg-gray-100 text-gray-700 px-3 py-2">案件が取消・保留中のため、処理は更新できません。</p>
        )}

        {!locked && !canUpdate && (
          <p className="rounded-md bg-gray-100 text-gray-700 px-3 py-2">「給与処理」の担当ではないため、閲覧だけできます。</p>
        )}

        {!locked && (
          <>
            <fieldset disabled={!canUpdate} className="space-y-5 border-0 p-0 min-w-0 disabled:[&_button]:opacity-40 disabled:[&_button]:cursor-not-allowed disabled:[&_input]:bg-gray-50 disabled:[&_select]:bg-gray-50 disabled:[&_textarea]:bg-gray-50">
            <section>
              <h4 className="text-xs font-bold text-gray-500 mb-2">処理の実行</h4>
              {item.status === 'ON_HOLD' ? (
                <button type="button" onClick={() => patch({ status: 'PENDING' }, '保留を解除しました')} className="font-bold text-white bg-amber-500 px-4 py-2 rounded-md">保留を解除</button>
              ) : hasInstallments ? (
                <p className="text-gray-600">分割の処理は、下の「分割明細」で月ごとに済みにしてください。</p>
              ) : (
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-2">
                    {item.status !== 'DONE' && (
                      <button type="button" onClick={() => patch({ status: 'DONE' }, '処理済みにしました')} className="font-bold text-white bg-[#0A192F] px-4 py-2 rounded-md">全額 処理済みにする</button>
                    )}
                    {item.doneAmount !== 0 && (
                      <button type="button" onClick={() => patch({ status: 'PENDING' }, '未処理に戻しました')} className="text-gray-700 border border-gray-300 px-4 py-2 rounded-md">未処理に戻す</button>
                    )}
                    <button type="button" onClick={() => patch({ status: 'ON_HOLD' }, '処理を保留にしました')} className="text-amber-700 border border-amber-300 px-4 py-2 rounded-md">保留</button>
                  </div>
                  {item.status !== 'DONE' && (
                    <div className="flex items-end gap-2">
                      <label className="text-xs text-gray-600 w-40">一部だけ処理（済み額の合計）
                        <input type="number" min="0" value={partialAmount} onChange={e => setPartialAmount(e.target.value)} placeholder={String(item.doneAmount || 0)} className={inputClass} />
                      </label>
                      <button type="button" disabled={partialAmount === ''}
                        onClick={() => patch({ doneAmount: Number(partialAmount) }, '済み額を更新しました')}
                        className="text-sm font-bold text-[#162D50] border border-[#162D50] px-3 py-1.5 rounded-md disabled:opacity-40">更新</button>
                    </div>
                  )}
                </div>
              )}
            </section>

            <section>
              <h4 className="text-xs font-bold text-gray-500 mb-2">分割明細（要件定義 1-10）</h4>
              <InstallmentEditor item={item} onSaved={onUpdated} />
            </section>

            </fieldset>

            {item.method === 'salary_deduction' && (
              <fieldset disabled={!canResign} className="border-0 p-0 min-w-0 disabled:[&_button]:opacity-40 disabled:[&_button]:cursor-not-allowed disabled:[&_input]:bg-gray-50 disabled:[&_select]:bg-gray-50 disabled:[&_textarea]:bg-gray-50">
                <ResignationSection item={item} onSaved={onUpdated} />
              </fieldset>
            )}

            <fieldset disabled={!canUpdate} className="space-y-5 border-0 p-0 min-w-0 disabled:[&_button]:opacity-40 disabled:[&_button]:cursor-not-allowed disabled:[&_input]:bg-gray-50 disabled:[&_select]:bg-gray-50 disabled:[&_textarea]:bg-gray-50">
            {['client_invoice', 'invoice_deduction'].includes(item.method) && <FarmInvoiceSection item={item} onSaved={onUpdated} />}

            <section className="space-y-2">
              <h4 className="text-xs font-bold text-gray-500">処理の内容</h4>
              <label className="block text-xs text-gray-600">方法
                <select value={form.method || ''} onChange={e => setForm(f => ({ ...f, method: e.target.value }))} className={inputClass}>
                  {Object.entries(methodLabels?.[item.kind] || {}).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block text-xs text-gray-600">対象月
                  <input type="month" value={form.targetMonth || ''} onChange={e => setForm(f => ({ ...f, targetMonth: e.target.value }))} className={inputClass} />
                </label>
                <label className="block text-xs text-gray-600">処理日
                  <input type="date" value={form.processedDate || ''} onChange={e => setForm(f => ({ ...f, processedDate: e.target.value }))} className={inputClass} />
                </label>
              </div>
              <label className="block text-xs text-gray-600">担当者
                <input type="text" value={form.handler || ''} onChange={e => setForm(f => ({ ...f, handler: e.target.value }))} className={inputClass} />
              </label>
              <label className="block text-xs text-gray-600">備考
                <textarea value={form.note || ''} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} className={`${inputClass} min-h-[60px]`} />
              </label>
              <div className="flex justify-end">
                <button type="button" onClick={saveForm} className="font-bold text-white bg-[#162D50] px-4 py-1.5 rounded-md disabled:opacity-40">保存</button>
              </div>
            </section>
            </fieldset>
          </>
        )}
      </div>
    </div>
  );
}
