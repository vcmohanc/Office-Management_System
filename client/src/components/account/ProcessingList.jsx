import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Search, RefreshCw } from 'lucide-react';
import { apiFetch } from '../../utils/apiFetch.js';
import { toJP, getProcessTypeLabel } from '../../utils/expenseRules.js';
import { getStatusLabel, PROCESSING_STATUS_LABELS } from '../../utils/recordStatus.js';
import { PROCESSING_TABS, processingTabOf, KIND_LABELS, yen, currentMonth, resignationWarnings } from '../../utils/processingView.js';
import ProcessingDetail from './ProcessingDetail.jsx';
import { canDo } from '../../utils/permissions.js';

// 処理一覧（英語版仕様 4・要件定義 1-7〜1-10）。設計：docs/処理側_設計案.md §3-1

const STATUS_FILTERS = [
  { value: 'open', label: '未完了（未処理・処理中・保留）' },
  { value: 'PENDING', label: '未処理' },
  { value: 'IN_PROGRESS', label: '処理中' },
  { value: 'ON_HOLD', label: '保留' },
  { value: 'DONE', label: '完了' },
  { value: 'all', label: 'すべて' }
];

const STATUS_BADGE = {
  PENDING: 'bg-yellow-100 text-yellow-800 border-yellow-200',
  IN_PROGRESS: 'bg-blue-100 text-blue-700 border-blue-200',
  DONE: 'bg-green-100 text-green-700 border-green-200',
  ON_HOLD: 'bg-amber-100 text-amber-800 border-amber-200',
  CANCELLED: 'bg-gray-100 text-gray-600 border-gray-200'
};

export default function ProcessingList() {
  const [items, setItems] = useState([]);
  const [methodLabels, setMethodLabels] = useState({ settlement: {}, collection: {} });
  const [paymentTypes, setPaymentTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [tab, setTab] = useState('staff');
  const [statusFilter, setStatusFilter] = useState('open');
  const [monthFilter, setMonthFilter] = useState('');
  const [search, setSearch] = useState('');
  const [showAuto, setShowAuto] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [checked, setChecked] = useState(() => new Set());

  const load = useCallback(async () => {
    try {
      const [procRes, optRes] = await Promise.all([apiFetch('/api/processing'), apiFetch('/api/options')]);
      if (!procRes.ok) throw new Error(String(procRes.status));
      const data = await procRes.json();
      setItems(data.items || []);
      setMethodLabels(data.methodLabels || { settlement: {}, collection: {} });
      if (optRes.ok) {
        const opts = await optRes.json();
        setPaymentTypes((opts || []).filter(o => o.type === 'PaymentType'));
      }
      setLoadError('');
    } catch (err) {
      console.error('Failed to load processing items', err);
      setLoadError('処理一覧を読み込めませんでした');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // 更新したら一覧の1行と、同じ案件の他の行の案件ステータスを差し替える
  const applyUpdate = ({ item, sourceStatus }) => {
    setItems(prev => prev.map(i => {
      if (i._id === item._id) return { ...i, ...item, sourceInfo: { ...i.sourceInfo, status: sourceStatus ?? i.sourceInfo?.status } };
      if (sourceStatus && i.source?.id === item.source?.id) return { ...i, sourceInfo: { ...i.sourceInfo, status: sourceStatus } };
      return i;
    }));
  };

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter(i => {
      if (!showAuto && i.autoCompleted) return false;
      if (statusFilter === 'open' && !['PENDING', 'IN_PROGRESS', 'ON_HOLD'].includes(i.status)) return false;
      if (!['open', 'all'].includes(statusFilter) && i.status !== statusFilter) return false;
      if (monthFilter) {
        const months = (i.installments || []).length ? i.installments.map(x => x.month) : [i.targetMonth];
        if (!months.includes(monthFilter)) return false;
      }
      if (q) {
        const s = i.sourceInfo || {};
        const hay = [i.sourceCode, s.code, i.partyName, s.staffName, s.targetName, s.staffId].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, search, statusFilter, monthFilter, showAuto]);

  const counts = useMemo(() => {
    const c = { staff: 0, farm: 0, other: 0 };
    for (const i of visible) c[processingTabOf(i)]++;
    return c;
  }, [visible]);

  const rows = visible.filter(i => processingTabOf(i) === tab);
  const selected = items.find(i => i._id === selectedId) || null;
  const totals = rows.reduce((t, i) => ({ planned: t.planned + (i.plannedAmount || 0), remaining: t.remaining + Math.max(i.remainingAmount || 0, 0) }), { planned: 0, remaining: 0 });

  const toggleCheck = (id) => setChecked(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const checkable = rows.filter(i => ['PENDING', 'IN_PROGRESS'].includes(i.status));
  const allChecked = checkable.length > 0 && checkable.every(i => checked.has(i._id));

  const bulkDone = async () => {
    const ids = checkable.filter(i => checked.has(i._id)).map(i => i._id);
    if (!ids.length) return;
    const month = monthFilter || currentMonth();
    const res = await apiFetch('/api/processing/bulk-done', { method: 'POST', body: JSON.stringify({ ids, month }) });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      toast.error(data?.message || 'まとめて処理できませんでした');
      return;
    }
    toast.success(`${data.done} 件を処理済みにしました${data.skipped.length ? `（${data.skipped.length} 件は対象外）` : ''}`);
    if (data.skipped.length) {
      toast(data.skipped.slice(0, 5).map(s => `・${s.reason}`).join('\n'), { duration: 6000 });
    }
    setChecked(new Set());
    load();
  };

  return (
    <div className="p-4 sm:p-6">
      <div className="flex flex-wrap items-end gap-3 mb-4">
        <div className="w-full sm:w-64">
          <label className="block text-xs font-bold text-gray-600 mb-1">検索</label>
          <div className="relative">
            <input type="text" value={search} onChange={e => setSearch(e.target.value)} placeholder="ケースID・スタッフ名・対象..." className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-[#162D50]" />
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          </div>
        </div>
        <div className="w-full sm:w-56">
          <label className="block text-xs font-bold text-gray-600 mb-1">処理の状態</label>
          <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm">
            {STATUS_FILTERS.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
          </select>
        </div>
        <div className="w-full sm:w-44">
          <label className="block text-xs font-bold text-gray-600 mb-1">対象月</label>
          <input type="month" value={monthFilter} onChange={e => setMonthFilter(e.target.value)} className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm" />
        </div>
        <label className="flex items-center gap-2 text-sm text-gray-600 h-[38px] cursor-pointer select-none">
          <input type="checkbox" checked={showAuto} onChange={e => setShowAuto(e.target.checked)} className="w-4 h-4" />
          処理不要・VC負担も表示
        </label>
        <button type="button" onClick={load} className="ml-auto flex items-center gap-1 text-sm text-gray-600 border border-gray-300 px-3 py-2 rounded-md hover:bg-gray-50">
          <RefreshCw className="w-4 h-4" />再読み込み
        </button>
      </div>

      <div className="flex gap-1 border-b border-gray-200 mb-4">
        {PROCESSING_TABS.map(t => (
          <button key={t.key} type="button" onClick={() => { setTab(t.key); setChecked(new Set()); }} title={t.hint}
            className={`px-4 py-2 text-sm font-bold border-b-2 -mb-px ${tab === t.key ? 'border-[#162D50] text-[#162D50]' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>
            {t.label}
            <span className="ml-2 text-xs font-medium bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">{counts[t.key]}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-col xl:flex-row gap-4 items-start">
        <div className="flex-1 min-w-0 w-full">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-sm text-gray-600">
            <span>{rows.length} 件 ／ 予定額 {yen(totals.planned)} ／ 残額 <span className="font-bold text-orange-600">{yen(totals.remaining)}</span></span>
            <button type="button" onClick={bulkDone} disabled={!canDo('UPDATE_PROCESSING') || ![...checked].some(id => checkable.some(i => i._id === id))}
              title={canDo('UPDATE_PROCESSING') ? '' : '「給与処理」の担当だけが使えます'}
              className="font-bold text-white bg-[#0A192F] px-3 py-1.5 rounded-md disabled:opacity-40 disabled:cursor-not-allowed">
              選択した処理を処理済みにする{monthFilter ? `（${monthFilter} 分）` : ''}
            </button>
          </div>

          <div className="overflow-x-auto bg-white border border-gray-200 rounded-md">
            <table className="min-w-full text-sm">
              <thead className="bg-gray-50 text-xs text-gray-500">
                <tr>
                  <th className="px-3 py-2">
                    <input type="checkbox" checked={allChecked} disabled={!checkable.length} title="未処理・処理中をすべて選択"
                      onChange={() => setChecked(allChecked ? new Set() : new Set(checkable.map(i => i._id)))} />
                  </th>
                  <th className="px-3 py-2 text-left">ケースID</th>
                  <th className="px-3 py-2 text-left">対象</th>
                  <th className="px-3 py-2 text-left">処理</th>
                  <th className="px-3 py-2 text-left">処理区分</th>
                  <th className="px-3 py-2 text-left">種別</th>
                  <th className="px-3 py-2 text-right">実費</th>
                  <th className="px-3 py-2 text-right">処理金額</th>
                  <th className="px-3 py-2 text-right">残額</th>
                  <th className="px-3 py-2 text-left">対象月</th>
                  <th className="px-3 py-2 text-left">状態</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {loading && <tr><td colSpan={11} className="px-3 py-6 text-center text-gray-500">読み込み中...</td></tr>}
                {!loading && loadError && <tr><td colSpan={11} className="px-3 py-6 text-center text-red-600">{loadError}</td></tr>}
                {!loading && !loadError && !rows.length && (
                  <tr><td colSpan={11} className="px-3 py-6 text-center text-gray-500">該当する処理はありません。案件を支払承認すると、ここに処理が出ます。</td></tr>
                )}
                {rows.map(i => {
                  const s = i.sourceInfo || {};
                  const installments = i.installments || [];
                  return (
                    <tr key={i._id} onClick={() => setSelectedId(i._id)}
                      className={`cursor-pointer hover:bg-gray-50 ${selectedId === i._id ? 'bg-blue-50/60' : ''}`}>
                      <td className="px-3 py-2" onClick={e => e.stopPropagation()}>
                        <input type="checkbox" checked={checked.has(i._id)} disabled={!['PENDING', 'IN_PROGRESS'].includes(i.status)} onChange={() => toggleCheck(i._id)} />
                      </td>
                      <td className="px-3 py-2 font-medium text-[#162D50] whitespace-nowrap">{s.code || i.sourceCode}</td>
                      <td className="px-3 py-2">{i.partyName || s.staffName || '—'}</td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span className="text-xs text-gray-500 mr-1">{KIND_LABELS[i.kind]}</span>
                        {methodLabels[i.kind]?.[i.method] || i.method}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">{getProcessTypeLabel(s.processType || i.processType, paymentTypes) || '—'}</td>
                      <td className="px-3 py-2">{toJP(s.expenseType) || '—'}</td>
                      <td className="px-3 py-2 text-right">{yen(s.actualAmount)}</td>
                      <td className="px-3 py-2 text-right font-medium">{yen(i.plannedAmount)}</td>
                      <td className={`px-3 py-2 text-right ${i.remainingAmount > 0 ? 'text-orange-600 font-bold' : ''}`}>{yen(i.remainingAmount)}</td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {i.targetMonth || '—'}
                        {installments.length > 0 && <span className="ml-1 text-xs text-gray-500">（分割 {installments.filter(x => x.status === 'DONE').length}/{installments.length}）</span>}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span className={`text-xs px-2 py-0.5 rounded-full border ${STATUS_BADGE[i.status] || ''}`}>{PROCESSING_STATUS_LABELS[i.status] || i.status}</span>
                        {['ON_HOLD', 'CANCELLED'].includes(s.status) && <span className="ml-1 text-xs text-gray-500">案件：{getStatusLabel(s.status)}</span>}
                        {i.resignation && <span className="ml-1 text-xs px-1.5 py-0.5 rounded bg-red-50 text-red-700 border border-red-200" title={resignationWarnings(i.resignation).join('\n') || '退職時の天引き'}>退職{resignationWarnings(i.resignation).length ? '・不足あり' : ''}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {selected && (
          <div className="w-full xl:w-[420px] shrink-0">
            <ProcessingDetail
              key={`${selected._id}:${selected.updatedAt}`}
              item={selected}
              methodLabels={methodLabels}
              processTypeLabel={getProcessTypeLabel(selected.sourceInfo?.processType || selected.processType, paymentTypes)}
              onUpdated={applyUpdate}
              onClose={() => setSelectedId(null)}
            />
          </div>
        )}
      </div>
    </div>
  );
}
