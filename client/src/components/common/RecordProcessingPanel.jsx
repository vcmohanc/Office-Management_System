import { Fragment, useEffect, useState } from 'react';
import { apiFetch } from '../../utils/apiFetch.js';
import { toJP } from '../../utils/expenseRules.js';
import { getStatusLabel, getAuditActionLabel, getAuditFieldLabel, PROCESSING_STATUS_LABELS } from '../../utils/recordStatus.js';
import { UNCOLLECTED_ACTIONS, resignationWarnings } from '../../utils/processingView.js';
import { METHOD_LABELS } from '../../utils/processingPlan.js';

// 案件詳細（要件定義 1-17）の「立替者への精算処理」「費用負担先からの回収処理」「処理履歴・更新履歴」。
// 処理の更新は処理一覧の画面（段階C）で行う。ここは確認用の表示だけ。

const yen = (n) => (typeof n === 'number' ? `¥${n.toLocaleString()}` : '—');
const dateTime = (d) => (d ? new Date(d).toLocaleString('ja-JP', { dateStyle: 'short', timeStyle: 'short' }) : '');

const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const statusText = (v) => PROCESSING_STATUS_LABELS[v] || getStatusLabel(v);
const methodText = (v) => METHOD_LABELS.settlement[v] || METHOD_LABELS.collection[v] || toJP(v) || v;

/** 操作履歴の値を画面の言葉にする（英語の値・ISO日時・内部の形をそのまま出さない） */
const formatValue = (key, value) => {
  if (value === null || value === undefined || value === '') return '—';
  if (key === 'status' || key.endsWith('・状態')) return statusText(value);
  if (['method', 'settlement_method', 'collection_method'].includes(key)) return methodText(value);
  if (['expense_type', 'payment_process_type', 'payment_process_types', 'advancer_category', 'bearing_party', 'transport_method'].includes(key)) return toJP(value) || value;
  if (typeof value === 'number') return value.toLocaleString();
  if (typeof value === 'boolean') return value ? 'はい' : 'いいえ';
  if (typeof value === 'string' && ISO_DATE.test(value)) return dateTime(value);
  if (Array.isArray(value)) {
    return value.map(v => {
      if (v && typeof v === 'object') {
        if (v.file) return v.file;
        if (v.month !== undefined) return `${v.month} ${yen(v.amount)}（${statusText(v.status)}）`; // 分割明細
        if (v.name !== undefined) return `${v.name}：${v.value ?? '—'}`; // 追加項目
        return JSON.stringify(v);
      }
      return String(v);
    }).join('、');
  }
  if (typeof value === 'object') {
    return Object.entries(value).map(([k, v]) => `${getAuditFieldLabel(k)}：${formatValue(k, v)}`).join('、');
  }
  return String(value);
};

// 通知・既読などの画面用の値（server/utils/audit.js の NOT_AUDITED_KEYS と同じ）。古い履歴に残っていても出さない
const HIDDEN_AUDIT_KEYS = ['hasAccountNotification', 'hasSupportNotification', 'supportUpdatedFields', 'clearSupportUpdatedFields', 'messages', 'updatedAt'];
const withoutHiddenKeys = (obj) => {
  if (!obj) return obj;
  const copy = { ...obj };
  for (const k of HIDDEN_AUDIT_KEYS) delete copy[k];
  return copy;
};
/** 画面用の値だけが変わった「編集」の履歴は出さない */
const isVisibleEntry = (entry) => {
  if (entry.action !== 'UPDATE') return true;
  const keys = [...Object.keys(withoutHiddenKeys(entry.before) || {}), ...Object.keys(withoutHiddenKeys(entry.after) || {})];
  return keys.length > 0 || Boolean(entry.comment);
};

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** 派遣先請求・控除や退職時の天引きのような入れ子の項目は、変わった中身だけを1行ずつにする */
function expandNested(entry) {
  const before = withoutHiddenKeys(entry.before || {});
  const after = withoutHiddenKeys(entry.after || {});
  for (const key of [...new Set([...Object.keys(before), ...Object.keys(after)])]) {
    const b = before[key];
    const a = after[key];
    if (!isPlainObject(a) && !isPlainObject(b)) continue;
    delete before[key];
    delete after[key];
    const inner = { ...(isPlainObject(b) ? b : {}), ...(isPlainObject(a) ? a : {}) };
    for (const sub of Object.keys(inner)) {
      const bv = isPlainObject(b) ? b[sub] : undefined;
      const av = isPlainObject(a) ? a[sub] : undefined;
      if (JSON.stringify(bv ?? '') === JSON.stringify(av ?? '')) continue;
      const label = `${getAuditFieldLabel(key)}・${getAuditFieldLabel(sub)}`;
      if (bv !== undefined && bv !== '') before[label] = bv;
      after[label] = av;
    }
  }
  return { before, after };
}

function ChangeSummary({ entry: rawEntry }) {
  const entry = expandNested(rawEntry);
  const keys = [...new Set([...Object.keys(entry.before || {}), ...Object.keys(entry.after || {})])];
  if (!keys.length) return null;
  return (
    <ul className="mt-1 space-y-0.5">
      {keys.map(k => (
        <li key={k} className="text-xs text-gray-600">
          <span className="font-medium text-gray-700">{getAuditFieldLabel(k)}</span>：
          {entry.before && k in entry.before && <span className="line-through text-gray-400 mr-1">{formatValue(k, entry.before[k])}</span>}
          {entry.after && k in entry.after && <span>→ {formatValue(k, entry.after[k])}</span>}
        </li>
      ))}
    </ul>
  );
}

const INSTALLMENT_STATUS = { PENDING: '未処理', DONE: '処理済み', SKIPPED: 'スキップ' };
const collectibleLabel = (v) => (v === true ? 'できる' : v === false ? 'できない' : '未確認');
const day = (d) => (d ? new Date(d).toLocaleDateString('ja-JP') : '—');

/** 処理ごとの明細：分割明細・派遣先請求と控除（1-12）・退職時の天引き（1-11） */
function ItemExtras({ item }) {
  const inst = item.installments || [];
  const fi = item.farmInvoice;
  const r = item.resignation;
  if (!inst.length && !fi && !r) return null;
  const warnings = resignationWarnings(r);
  return (
    <div className="space-y-2 text-xs text-gray-700">
      {inst.length > 0 && (
        <div>
          <span className="font-bold text-gray-600">分割明細：</span>
          {inst.map(i => `${i.month} ${yen(i.amount)}（${INSTALLMENT_STATUS[i.status] || i.status}）`).join('、')}
        </div>
      )}
      {fi && (
        <div>
          <span className="font-bold text-gray-600">{item.method === 'invoice_deduction' ? '派遣先請求額からの控除' : '派遣先への請求'}：</span>
          {[fi.partnerName, fi.invoiceMonth && `請求月 ${fi.invoiceMonth}`, typeof fi.amount === 'number' && yen(fi.amount), fi.staffName && fi.staffName !== 'N/A' && `スタッフ ${fi.staffName}`, fi.deductionReason && `理由 ${fi.deductionReason}`, fi.invoiceText && `請求書表示「${fi.invoiceText}」`].filter(Boolean).join(' ／ ')}
        </div>
      )}
      {r && (
        <div>
          <span className="font-bold text-gray-600">退職時の天引き：</span>
          {[`本人同意日 ${day(r.consentDate)}`, `確認者 ${r.confirmedBy || '—'}`, `最終給与で回収 ${collectibleLabel(r.collectibleInFinalPay)}`,
            r.collectibleInFinalPay === false && `回収できない金額 ${yen(r.uncollectibleAmount)}（${UNCOLLECTED_ACTIONS[r.uncollectedAction] || '対応未定'}）`].filter(Boolean).join(' ／ ')}
          {warnings.length > 0 && <div className="text-amber-700 mt-0.5">⚠ {warnings.join('・')}</div>}
        </div>
      )}
    </div>
  );
}

export default function RecordProcessingPanel({ record, isClaim, refreshKey }) {
  const [items, setItems] = useState([]);
  const [labels, setLabels] = useState({ settlement: {}, collection: {} });
  const [history, setHistory] = useState([]);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    if (!record?._id) return undefined;
    let ignore = false;
    const base = `${isClaim ? '/api/claims' : '/api/cases'}/${record._id}`;
    Promise.all([
      apiFetch(`${base}/processing`).then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))),
      apiFetch(`${base}/history`).then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
    ])
      .then(([proc, hist]) => {
        if (ignore) return;
        setItems(proc.items || []);
        setLabels(proc.methodLabels || { settlement: {}, collection: {} });
        setHistory(Array.isArray(hist) ? hist.filter(isVisibleEntry) : []);
        setLoadError('');
      })
      .catch(() => { if (!ignore) setLoadError('処理・履歴を読み込めませんでした'); });
    return () => { ignore = true; };
  }, [record?._id, record?.status, isClaim, refreshKey]);

  return (
    <div className="mt-6 space-y-6">
      <section>
        <h4 className="text-sm font-bold text-gray-700 mb-2">精算・回収の処理</h4>
        {loadError && <p className="text-sm text-red-600">{loadError}</p>}
        {!loadError && !items.length && (
          <p className="text-sm text-gray-500">承認すると、立替者への精算と費用負担先からの回収の処理がここに作られます。</p>
        )}
        {items.length > 0 && (
          <div className="overflow-x-auto border border-gray-200 rounded-md">
            <table className="min-w-full text-sm">
              <thead className="bg-gray-50 text-xs text-gray-500 whitespace-nowrap">
                <tr>
                  <th className="px-3 py-2 text-left">処理</th>
                  <th className="px-3 py-2 text-left">方法</th>
                  <th className="px-3 py-2 text-left">相手</th>
                  <th className="px-3 py-2 text-right">予定額</th>
                  <th className="px-3 py-2 text-right">済み額</th>
                  <th className="px-3 py-2 text-right">残額</th>
                  <th className="px-3 py-2 text-left">対象月</th>
                  <th className="px-3 py-2 text-left">状態</th>
                  <th className="px-3 py-2 text-left">担当</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {items.map(item => (
                  <Fragment key={item._id}>
                  <tr>
                    <td className="px-3 py-2 whitespace-nowrap">{item.kind === 'settlement' ? '立替者への精算' : '費用負担先からの回収'}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{labels[item.kind]?.[item.method] || item.method}</td>
                    <td className="px-3 py-2">{item.partyName || '—'}</td>
                    <td className="px-3 py-2 text-right">{yen(item.plannedAmount)}</td>
                    <td className="px-3 py-2 text-right">{yen(item.doneAmount)}</td>
                    <td className="px-3 py-2 text-right">{yen(item.remainingAmount)}</td>
                    <td className="px-3 py-2">{item.targetMonth || '—'}</td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      {PROCESSING_STATUS_LABELS[item.status] || item.status}
                      {item.autoCompleted && <span className="ml-1 text-xs text-gray-400">（自動）</span>}
                    </td>
                    <td className="px-3 py-2">{item.handler || '—'}</td>
                  </tr>
                  {(item.installments?.length || item.farmInvoice || item.resignation) && (
                    <tr className="bg-gray-50/60">
                      <td colSpan={9} className="px-3 pb-2 pt-0"><ItemExtras item={item} /></td>
                    </tr>
                  )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <h4 className="text-sm font-bold text-gray-700 mb-2">操作履歴</h4>
        {!loadError && !history.length && <p className="text-sm text-gray-500">履歴はまだありません。</p>}
        {history.length > 0 && (
          <ol className="border-l-2 border-gray-200 pl-4 space-y-3 max-h-72 overflow-y-auto">
            {history.map(entry => (
              <li key={entry._id} className="text-sm">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-bold text-gray-800">{getAuditActionLabel(entry.action)}</span>
                  <span className="text-xs text-gray-500">{dateTime(entry.at)}</span>
                  <span className="text-xs text-gray-500">{entry.actor?.username || '—'}</span>
                </div>
                {entry.comment && <p className="text-xs text-gray-700 mt-0.5">理由・メモ：{entry.comment}</p>}
                <ChangeSummary entry={entry} />
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
