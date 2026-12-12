import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { RefreshCw, Download, X, FileText } from 'lucide-react';
import { apiFetch } from '../../utils/apiFetch.js';
import { fileUrl } from '../../utils/fileUrl.js';
import { toJP, getProcessTypeLabel } from '../../utils/expenseRules.js';
import { getStatusLabel } from '../../utils/recordStatus.js';
import { targetCategoryLabel } from '../../utils/caseParties.js';
import { yen } from '../../utils/processingView.js';
import {
  EMPTY_LEDGER_FILTER, filterLedger, dateKey, payerLabel, targetLabel, sideSummary, missingAttachment,
  caseListCsv, payrollCsv, farmInvoiceCsv
} from '../../utils/caseLedger.js';
import RecordProcessingPanel from '../common/RecordProcessingPanel.jsx';
import { workPlaceLabel } from '../../constants.js';
import { cancelRecord, CANCELLED } from '../../utils/recordActions.js';
import { canDo } from '../../utils/permissions.js';

// 立替一覧（要件定義 1-15・1-16）・案件詳細（1-17）・CSV 3種類（1-19）。設計：docs/処理側_設計案.md §3-2〜3-4
// 申請の確認・承認は「内容確認」、承認後の処理の更新は「処理一覧」で行う。ここは全件を見渡して出力する画面。

const inputCls = 'w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-[#162D50]';
const labelCls = 'block text-xs font-bold text-gray-600 mb-1';

function downloadCsv(text, name) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8;' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name}_${dateKey(new Date())}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function Field({ label, children }) {
  return (
    <div className="flex justify-between gap-4 py-1">
      <span className="text-gray-500 shrink-0">{label}</span>
      <span className="text-gray-800 text-right break-all">{children || '—'}</span>
    </div>
  );
}

/** 案件詳細（1-17）：基本情報 → 立替者・対象・費用負担先 → 金額 → 添付 → 精算・回収の処理 → 履歴 */
function LedgerDetail({ row, onClose, onChanged }) {
  const limited = row.limitAmount != null && row.actualAmount != null;
  // 承認後の案件の取消（要件 1-14）。処理済みの分がある案件はサーバーが断る
  const cancel = async () => {
    const done = await cancelRecord({ _id: row.id, isClaim: row.isClaim, displayId: row.code });
    if (done) onChanged();
  };
  return (
    <div className="bg-white border border-gray-200 rounded-md shadow-sm">
      <div className="flex items-center justify-between px-5 py-3 border-b border-gray-200">
        <div>
          <div className="text-xs text-gray-500">{row.isClaim ? 'スタッフ経費精算' : '案件'}</div>
          <h3 className="text-lg font-bold text-[#162D50]">{row.code}</h3>
        </div>
        <div className="flex items-center gap-3">
          {canDo('CANCEL_RECORD') && row.status !== CANCELLED && (
            <button onClick={cancel} className="text-red-500 font-bold text-sm hover:underline">取消</button>
          )}
          <button onClick={onClose} className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-md" title="閉じる"><X className="w-5 h-5" /></button>
        </div>
      </div>
      <div className="p-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6 text-sm">
        <section>
          <h4 className="text-xs font-bold text-gray-500 mb-2">基本情報</h4>
          <Field label="状態">{getStatusLabel(row.status)}</Field>
          <Field label="登録者">{row.registeredBy}</Field>
          <Field label="発生日">{dateKey(row.occurrenceDate)}</Field>
          <Field label="種別">{toJP(row.expenseType)}</Field>
          <Field label="処理区分">{getProcessTypeLabel(row.processType) || toJP(row.processType)}</Field>
          <Field label="更新日">{dateKey(row.updatedAt)}</Field>
        </section>
        <section>
          <h4 className="text-xs font-bold text-gray-500 mb-2">立替者・対象・費用負担先</h4>
          <Field label="立替者区分">{toJP(row.advancerCategory)}</Field>
          <Field label="立替者">{payerLabel(row)}</Field>
          <Field label="対象区分">{row.targetCategory ? targetCategoryLabel(row.targetCategory) : ''}</Field>
          <Field label="対象">{targetLabel(row)}</Field>
          <Field label="スタッフ">{row.staffName && row.staffId ? `${row.staffName}（${row.staffId}）` : (row.staffName || row.staffId)}</Field>
          <Field label="クライアント">{workPlaceLabel(row.partnerName)}</Field>
          <Field label="費用負担先">{toJP(row.bearer)}</Field>
        </section>
        <section>
          <h4 className="text-xs font-bold text-gray-500 mb-2">金額</h4>
          <Field label="実費">{yen(row.actualAmount)}</Field>
          {limited && <Field label="上限">{yen(row.limitAmount)}</Field>}
          <Field label="処理金額"><span className="font-bold">{yen(row.expenseAmount)}</span></Field>
          {row.installmentRequested && <Field label="分割希望">あり{row.installmentMemo ? `（${row.installmentMemo}）` : ''}</Field>}
        </section>
        <section>
          <h4 className="text-xs font-bold text-gray-500 mb-2">添付（{row.attachmentCount}件）</h4>
          {missingAttachment(row) && <p className="text-xs text-red-600 mb-2">添付が不足しています（必須の添付、または退職時の天引き誓約書）</p>}
          {row.attachments?.length ? (
            <ul className="space-y-1">
              {row.attachments.map(a => (
                <li key={a.file}>
                  <a href={fileUrl(a.file)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-blue-600 hover:underline break-all">
                    <FileText className="w-3.5 h-3.5 shrink-0" />{a.docType ? `${a.docType}：` : ''}{a.file}
                  </a>
                </li>
              ))}
            </ul>
          ) : <p className="text-gray-500">添付はありません</p>}
        </section>
      </div>
      <div className="px-5 pb-5">
        <RecordProcessingPanel record={{ _id: row.id, status: row.status, updatedAt: row.updatedAt }} isClaim={row.isClaim} />
        <p className="text-xs text-gray-500 mt-3">
          申請内容の確認・承認・差戻しは「内容確認」、承認後の精算・回収の更新は「処理一覧」で行います。
        </p>
      </div>
    </div>
  );
}

export default function CaseLedger() {
  const [rows, setRows] = useState([]);
  const [labels, setLabels] = useState({ settlement: {}, collection: {} });
  const [expenseTypes, setExpenseTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [filter, setFilter] = useState(EMPTY_LEDGER_FILTER);
  const [selectedId, setSelectedId] = useState(null);

  const load = useCallback(async () => {
    try {
      const [ledgerRes, optRes] = await Promise.all([
        apiFetch('/api/processing/ledger?includeCancelled=true'),
        apiFetch('/api/options')
      ]);
      if (!ledgerRes.ok) throw new Error(String(ledgerRes.status));
      const data = await ledgerRes.json();
      setRows(data.rows || []);
      setLabels(data.methodLabels || { settlement: {}, collection: {} });
      if (optRes.ok) {
        const opts = await optRes.json();
        setExpenseTypes((opts || []).filter(o => o.type === 'ExpenseType'));
      }
      setLoadError('');
    } catch (err) {
      console.error('Failed to load case ledger', err);
      setLoadError('立替一覧を読み込めませんでした');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const visible = useMemo(() => {
    const list = filterLedger(rows, filter);
    return list.sort((a, b) => String(b.occurrenceDate || b.createdAt || '').localeCompare(String(a.occurrenceDate || a.createdAt || '')));
  }, [rows, filter]);

  const statusOptions = useMemo(() => [...new Set(rows.map(r => getStatusLabel(r.status)))].sort((a, b) => a.localeCompare(b, 'ja')), [rows]);
  const bearerOptions = useMemo(() => [...new Set(rows.map(r => r.bearer).filter(Boolean))], [rows]);
  const selected = rows.find(r => r.id === selectedId) || null;
  const filtered = JSON.stringify(filter) !== JSON.stringify(EMPTY_LEDGER_FILTER);
  const set = (key) => (e) => setFilter(f => ({ ...f, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));

  const exportCsv = (kind) => {
    const builders = {
      cases: [() => caseListCsv(visible, labels), '立替案件一覧'],
      payroll: [() => payrollCsv(visible), '給与天引き'],
      farm: [() => farmInvoiceCsv(visible), '派遣先請求控除']
    };
    const [build, name] = builders[kind];
    const text = build();
    // 見出し行しか無い（BOM＋見出し＋改行）ときは出さない
    if (text.trim().split('\r\n').length <= 1) {
      toast.error('出力する行がありません（今の絞り込み条件に該当する処理がありません）');
      return;
    }
    downloadCsv(text, name);
  };

  return (
    <div className="w-full px-4 sm:px-6 lg:px-8 xl:px-12 space-y-4 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold text-[#162D50]">立替一覧</h2>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => exportCsv('cases')} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-gray-300 bg-white text-sm font-medium hover:bg-gray-50"><Download className="w-4 h-4" />立替案件一覧CSV</button>
          <button onClick={() => exportCsv('payroll')} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-gray-300 bg-white text-sm font-medium hover:bg-gray-50"><Download className="w-4 h-4" />給与天引き用CSV</button>
          <button onClick={() => exportCsv('farm')} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-gray-300 bg-white text-sm font-medium hover:bg-gray-50"><Download className="w-4 h-4" />派遣先請求・控除用CSV</button>
          <button onClick={() => { setLoading(true); load(); }} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-gray-300 bg-white text-sm font-medium hover:bg-gray-50"><RefreshCw className="w-4 h-4" />再読み込み</button>
        </div>
      </div>

      <div className="bg-[#F8F9FA] border border-gray-200 rounded-md p-4 space-y-3">
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 gap-3">
          <div><label className={labelCls}>発生日（から）</label><input type="date" value={filter.from} onChange={set('from')} className={inputCls} /></div>
          <div><label className={labelCls}>発生日（まで）</label><input type="date" value={filter.to} onChange={set('to')} className={inputCls} /></div>
          <div><label className={labelCls}>案件ID</label><input value={filter.code} onChange={set('code')} placeholder="CAS-…" className={inputCls} /></div>
          <div>
            <label className={labelCls}>費用種別</label>
            <select value={filter.expenseType} onChange={set('expenseType')} className={inputCls}>
              <option value="">すべて</option>
              {expenseTypes.map(t => <option key={t._id || t.value} value={t.value}>{toJP(t.label)}</option>)}
            </select>
          </div>
          <div><label className={labelCls}>立替者</label><input value={filter.payer} onChange={set('payer')} className={inputCls} /></div>
          <div><label className={labelCls}>対象スタッフ</label><input value={filter.staff} onChange={set('staff')} placeholder="名前・ID" className={inputCls} /></div>
          <div><label className={labelCls}>対象クライアント</label><input value={filter.farm} onChange={set('farm')} className={inputCls} /></div>
          <div>
            <label className={labelCls}>費用負担先</label>
            <select value={filter.bearer} onChange={set('bearer')} className={inputCls}>
              <option value="">すべて</option>
              {bearerOptions.map(b => <option key={b} value={b}>{toJP(b)}</option>)}
            </select>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          <div className="flex items-center gap-2">
            <label className="text-xs font-bold text-gray-600">状態</label>
            <select value={filter.status} onChange={set('status')} className="px-3 py-1.5 border border-gray-300 rounded-md text-sm">
              <option value="">すべて</option>
              {statusOptions.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <label className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={filter.waitingSalary} onChange={set('waitingSalary')} className="w-4 h-4" />給与天引き待ち</label>
          <label className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={filter.waitingFarm} onChange={set('waitingFarm')} className="w-4 h-4" />派遣先請求控除待ち</label>
          <label className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={filter.missingAttachment} onChange={set('missingAttachment')} className="w-4 h-4" />添付不足</label>
          {filtered && (
            <button onClick={() => setFilter(EMPTY_LEDGER_FILTER)} className="ml-auto px-3 py-1.5 rounded-md bg-gray-100 text-gray-700 text-sm font-bold hover:bg-gray-200">条件をクリア</button>
          )}
        </div>
      </div>

      <div className="text-sm text-gray-600">{visible.length} 件{filtered ? `（全 ${rows.length} 件中）` : ''}　※ CSV は今の絞り込み結果から出力します</div>

      <div className="bg-white border border-gray-200 rounded-md overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="whitespace-nowrap">
            <tr className="bg-[#F8F9FA] border-b border-gray-200 text-xs font-bold text-gray-600 whitespace-nowrap">
              <th className="py-2.5 px-3">案件ID</th>
              <th className="py-2.5 px-3">登録者</th>
              <th className="py-2.5 px-3">発生日</th>
              <th className="py-2.5 px-3">種別</th>
              <th className="py-2.5 px-3">立替者</th>
              <th className="py-2.5 px-3">対象</th>
              <th className="py-2.5 px-3">費用負担先</th>
              <th className="py-2.5 px-3 text-right">金額</th>
              <th className="py-2.5 px-3">農家処理</th>
              <th className="py-2.5 px-3">スタッフ処理</th>
              <th className="py-2.5 px-3">添付</th>
              <th className="py-2.5 px-3">状態</th>
              <th className="py-2.5 px-3">更新日</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={13} className="py-6 text-center text-gray-500">読み込み中...</td></tr>
            ) : loadError ? (
              <tr><td colSpan={13} className="py-6 text-center text-red-600">{loadError}</td></tr>
            ) : visible.length === 0 ? (
              <tr><td colSpan={13} className="py-6 text-center text-gray-500">該当する案件がありません</td></tr>
            ) : visible.map(row => {
              const lacking = missingAttachment(row);
              return (
                <tr key={`${row.isClaim ? 'claim' : 'case'}:${row.id}`} onClick={() => setSelectedId(row.id)}
                  className={`border-b border-gray-100 cursor-pointer hover:bg-gray-50 ${selectedId === row.id ? 'bg-blue-50/60' : ''}`}>
                  <td className="py-2.5 px-3 font-semibold text-[#162D50] whitespace-nowrap">{row.code}</td>
                  <td className="py-2.5 px-3 text-gray-600">{row.registeredBy || '—'}</td>
                  <td className="py-2.5 px-3 whitespace-nowrap">{dateKey(row.occurrenceDate || row.createdAt)}</td>
                  <td className="py-2.5 px-3">{toJP(row.expenseType)}</td>
                  <td className="py-2.5 px-3">{payerLabel(row) || '—'}</td>
                  <td className="py-2.5 px-3">{targetLabel(row) || '—'}</td>
                  <td className="py-2.5 px-3">{toJP(row.bearer) || '—'}</td>
                  <td className="py-2.5 px-3 text-right font-bold whitespace-nowrap">{yen(row.expenseAmount)}</td>
                  <td className="py-2.5 px-3 text-xs">{sideSummary(row, 'FARM', labels)}</td>
                  <td className="py-2.5 px-3 text-xs">{sideSummary(row, 'STAFF', labels)}</td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    {row.attachmentCount ? `あり（${row.attachmentCount}）` : 'なし'}
                    {lacking && <span className="ml-1 text-[10px] px-1.5 py-0.5 rounded bg-red-100 text-red-700 border border-red-200">不足</span>}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">{getStatusLabel(row.status)}</td>
                  <td className="py-2.5 px-3 whitespace-nowrap text-gray-600">{dateKey(row.updatedAt)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {selected && <LedgerDetail key={selected.id} row={selected} onClose={() => setSelectedId(null)} onChanged={load} />}
    </div>
  );
}
