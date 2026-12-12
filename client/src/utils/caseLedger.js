// 立替一覧（要件定義 1-15・1-16）と CSV 3種類（1-19）のヘルパー。設計：docs/処理側_設計案.md §3-2, §3-4
// 行データはサーバーの GET /api/processing/ledger が返す形（案件・請求ごとに処理 items を持つ）。

import { toJP } from './expenseRules.js';
import { getStatusLabel, PROCESSING_STATUS_LABELS } from './recordStatus.js';
import { plannedMethodLabels } from './processingPlan.js';

export const FARM_INVOICE_METHODS = ['client_invoice', 'invoice_deduction'];
const isOpen = (item) => !['DONE', 'CANCELLED'].includes(item?.status);

/** 日付を YYYY-MM-DD（ローカル時刻）にする。無効なら '' */
export function dateKey(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const methodLabel = (labels, item) => labels?.[item.kind]?.[item.method] || item.method || '';

/** 立替者の表示：個人・農家名があればそれ、無ければ立替者区分 */
export const payerLabel = (row) => row.payerName || toJP(row.advancerCategory) || '';

/** 対象の表示 */
export const targetLabel = (row) => row.targetName || row.staffName || row.partnerName || '';

/** 農家側（partyType FARM）・スタッフ側（STAFF）の処理を「方法：状態」でまとめる。無ければ '—' */
export function sideSummary(row, partyType, labels) {
  const items = (row.items || []).filter(i => i.partyType === partyType && i.status !== 'CANCELLED');
  if (!items.length) return '—';
  return items.map(i => `${methodLabel(labels, i)}：${PROCESSING_STATUS_LABELS[i.status] || i.status}`).join('、');
}

export const waitingSalaryDeduction = (row) => (row.items || []).some(i => i.method === 'salary_deduction' && isOpen(i));
export const waitingFarmInvoice = (row) => (row.items || []).some(i => FARM_INVOICE_METHODS.includes(i.method) && isOpen(i));

/** 添付不足：添付必須の種別なのに添付が無い、または退職時の天引きで誓約書が無い */
export function missingAttachment(row) {
  if (row.receiptRequired && !row.attachmentCount) return true;
  return (row.items || []).some(i => i.method === 'salary_deduction' && i.resignation && !i.resignation.pledgeFile && i.status !== 'CANCELLED');
}

export const EMPTY_LEDGER_FILTER = {
  from: '', to: '', code: '', expenseType: '', payer: '', staff: '', farm: '', bearer: '', status: '',
  waitingSalary: false, waitingFarm: false, missingAttachment: false
};

const has = (text, q) => String(text || '').toLowerCase().includes(q);

/** 絞り込み（仕様 1-16 の項目） */
export function filterLedger(rows, f = EMPTY_LEDGER_FILTER) {
  const q = (s) => String(s || '').trim().toLowerCase();
  const code = q(f.code), payer = q(f.payer), staff = q(f.staff), farm = q(f.farm);
  return rows.filter(row => {
    const day = dateKey(row.occurrenceDate || row.createdAt);
    if (f.from && (!day || day < f.from)) return false;
    if (f.to && (!day || day > f.to)) return false;
    if (code && !has(row.code, code)) return false;
    if (f.expenseType && row.expenseType !== f.expenseType && toJP(row.expenseType) !== toJP(f.expenseType)) return false;
    if (payer && !has(row.payerName, payer) && !has(toJP(row.advancerCategory), payer)) return false;
    if (staff && !has(row.staffName, staff) && !has(row.staffId, staff)) return false;
    if (farm) {
      const farmNames = [row.partnerName, row.targetCategory === 'farm' ? row.targetName : '', ...(row.items || []).map(i => i.farmInvoice?.partnerName)];
      if (!farmNames.some(n => has(n, farm))) return false;
    }
    if (f.bearer && row.bearer !== f.bearer) return false;
    if (f.status && getStatusLabel(row.status) !== f.status) return false;
    if (f.waitingSalary && !waitingSalaryDeduction(row)) return false;
    if (f.waitingFarm && !waitingFarmInvoice(row)) return false;
    if (f.missingAttachment && !missingAttachment(row)) return false;
    return true;
  });
}

// ── CSV ──

const csvCell = (value) => {
  if (value === null || value === undefined) return '';
  let text = String(value);
  // Excel で数式として実行されないようにする
  if (typeof value === 'string' && /^[=+@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** Excel で文字化けしないよう BOM 付き UTF-8 の CSV 文字列にする */
export function toCsv(headers, lines) {
  return '﻿' + [headers, ...lines].map(line => line.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

const findItem = (row, kind) => (row.items || []).find(i => i.kind === kind && i.status !== 'CANCELLED');

/** 立替案件一覧 CSV */
export function caseListCsv(rows, labels) {
  const headers = ['案件ID', '発生日', '種別', '立替者', '対象', '費用負担先', '金額', '精算方法', '回収方法', '処理状態'];
  const lines = rows.map(row => {
    const settlement = findItem(row, 'settlement');
    const collection = findItem(row, 'collection');
    // 承認前は処理がまだ無いので、承認時に作る方法を出す
    const planned = plannedMethodLabels(row.advancerCategory, row.bearer);
    return [
      row.code,
      dateKey(row.occurrenceDate || row.createdAt),
      toJP(row.expenseType),
      payerLabel(row),
      targetLabel(row),
      toJP(row.bearer),
      row.expenseAmount ?? '',
      settlement ? methodLabel(labels, settlement) : (planned.settlement || toJP(row.settlementMethod)),
      collection ? methodLabel(labels, collection) : (planned.collection || toJP(row.collectionMethod)),
      getStatusLabel(row.status)
    ];
  });
  return toCsv(headers, lines);
}

/** 給与天引き用 CSV。分割明細があれば月ごとに1行 */
export function payrollCsv(rows) {
  const headers = ['対象給与月', 'スタッフID', 'スタッフ名', '案件ID', '種別', '天引き予定額', '天引き済み額', '残額', '備考'];
  const lines = [];
  for (const row of rows) {
    for (const item of row.items || []) {
      if (item.method !== 'salary_deduction' || item.status === 'CANCELLED') continue;
      const tags = [item.resignation ? '退職時天引き' : '', item.note || ''].filter(Boolean);
      const base = [row.staffId, row.staffName || item.partyName, row.code, toJP(row.expenseType)];
      if (item.installments?.length) {
        for (const inst of item.installments) {
          const done = inst.doneAmount || 0;
          const remaining = inst.status === 'DONE' ? 0 : Math.max((inst.amount || 0) - done, 0);
          const note = [inst.status === 'SKIPPED' ? 'スキップ' : '', inst.note || '', ...tags].filter(Boolean).join(' / ');
          lines.push([inst.month, ...base, inst.amount ?? 0, done, remaining, note]);
        }
      } else {
        lines.push([item.targetMonth || '', ...base, item.plannedAmount ?? 0, item.doneAmount ?? 0, item.remainingAmount ?? 0, tags.join(' / ')]);
      }
    }
  }
  lines.sort((a, b) => String(a[0]).localeCompare(String(b[0])) || String(a[2]).localeCompare(String(b[2]), 'ja'));
  return toCsv(headers, lines);
}

/** 派遣先請求・控除用 CSV */
export function farmInvoiceCsv(rows) {
  const headers = ['対象請求月', '派遣先ID', '派遣先名', '案件ID', '対象スタッフ', '種別', '請求額', '控除額', '処理状態', '備考'];
  const lines = [];
  for (const row of rows) {
    for (const item of row.items || []) {
      if (!FARM_INVOICE_METHODS.includes(item.method) || item.status === 'CANCELLED') continue;
      const fi = item.farmInvoice || {};
      const amount = fi.amount ?? item.plannedAmount ?? 0;
      const isDeduction = item.method === 'invoice_deduction';
      const note = [fi.deductionReason, fi.invoiceText ? `請求書表示：${fi.invoiceText}` : '', item.note].filter(Boolean).join(' / ');
      lines.push([
        fi.invoiceMonth || item.targetMonth || '',
        fi.partnerId || row.partnerId || '',
        fi.partnerName || item.partyName || row.partnerName || '',
        row.code,
        fi.staffName || row.staffName || '',
        toJP(row.expenseType),
        isDeduction ? '' : amount,
        isDeduction ? amount : '',
        PROCESSING_STATUS_LABELS[item.status] || item.status,
        note
      ]);
    }
  }
  lines.sort((a, b) => String(a[0]).localeCompare(String(b[0])) || String(a[2]).localeCompare(String(b[2]), 'ja'));
  return toCsv(headers, lines);
}
