import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dateKey, sideSummary, waitingSalaryDeduction, waitingFarmInvoice, missingAttachment,
  filterLedger, EMPTY_LEDGER_FILTER, toCsv, caseListCsv, payrollCsv, farmInvoiceCsv
} from './caseLedger.js';

const labels = {
  settlement: { bank_transfer: '銀行振込', invoice_deduction: '派遣先請求額から控除', none: '処理不要' },
  collection: { salary_deduction: '給与天引き', client_invoice: '農家へ請求', vc_burden: 'VC負担' }
};

const farmStaffRow = {
  id: '1', isClaim: false, code: 'CAS-2026-0002', staffName: '山田 太郎', staffId: 'ID-ABC123',
  expenseType: 'others', expenseAmount: 12000, status: 'APPROVED_FOR_PAYMENT', bearer: 'Staff',
  payerName: 'テスト農園', advancerCategory: 'Farm', partnerName: 'テスト農園', partnerId: 'P-1',
  occurrenceDate: '2026-12-05T00:00:00', attachmentCount: 1, receiptRequired: true,
  items: [
    { kind: 'settlement', method: 'invoice_deduction', partyType: 'FARM', partyName: 'テスト農園', status: 'PENDING', plannedAmount: 12000, doneAmount: 0, remainingAmount: 12000, targetMonth: '2027-01',
      farmInvoice: { partnerId: 'P-1', partnerName: 'テスト農園', invoiceMonth: '2027-01', staffName: '山田 太郎', amount: 12000, deductionReason: '病院代', invoiceText: 'その他 山田 12/5' } },
    { kind: 'collection', method: 'salary_deduction', partyType: 'STAFF', partyName: '山田 太郎', status: 'IN_PROGRESS', plannedAmount: 12000, doneAmount: 6000, remainingAmount: 6000, targetMonth: '2027-01',
      installments: [
        { month: '2027-01', amount: 6000, doneAmount: 6000, status: 'DONE' },
        { month: '2027-02', amount: 6000, doneAmount: 0, status: 'PENDING', note: '2回目' }
      ] }
  ]
};

const pendingRow = {
  id: '2', isClaim: true, code: 'CLM-2026-0001', staffName: '佐藤 花子', staffId: 'ID-XYZ999',
  expenseType: 'postage', expenseAmount: 500, status: 'Pending', bearer: 'VC', payerName: '', advancerCategory: 'Staff',
  occurrenceDate: '2026-11-20T00:00:00', attachmentCount: 0, receiptRequired: true, items: []
};

test('dateKey: ローカル日付・無効値', () => {
  assert.equal(dateKey('2026-12-05T00:00:00'), '2026-12-05');
  assert.equal(dateKey(''), '');
  assert.equal(dateKey('not a date'), '');
});

test('農家処理・スタッフ処理の列', () => {
  assert.equal(sideSummary(farmStaffRow, 'FARM', labels), '派遣先請求額から控除：未処理');
  assert.equal(sideSummary(farmStaffRow, 'STAFF', labels), '給与天引き：処理中');
  assert.equal(sideSummary(pendingRow, 'FARM', labels), '—');
});

test('待ち・添付不足の判定', () => {
  assert.equal(waitingSalaryDeduction(farmStaffRow), true);
  assert.equal(waitingFarmInvoice(farmStaffRow), true);
  assert.equal(missingAttachment(farmStaffRow), false);
  assert.equal(missingAttachment(pendingRow), true, '添付必須で添付なし');
  const resigned = { ...farmStaffRow, items: [{ ...farmStaffRow.items[1], resignation: { consentDate: '2026-12-01' } }] };
  assert.equal(missingAttachment(resigned), true, '退職天引きで誓約書なし');
  const pledged = { ...farmStaffRow, items: [{ ...farmStaffRow.items[1], resignation: { pledgeFile: 'a.pdf' } }] };
  assert.equal(missingAttachment(pledged), false);
  const done = { ...farmStaffRow, items: farmStaffRow.items.map(i => ({ ...i, status: 'DONE' })) };
  assert.equal(waitingSalaryDeduction(done), false);
  assert.equal(waitingFarmInvoice(done), false);
});

test('絞り込み', () => {
  const rows = [farmStaffRow, pendingRow];
  const run = (f) => filterLedger(rows, { ...EMPTY_LEDGER_FILTER, ...f }).map(r => r.id);
  assert.deepEqual(run({}), ['1', '2']);
  assert.deepEqual(run({ from: '2026-12-01' }), ['1']);
  assert.deepEqual(run({ to: '2026-11-30' }), ['2']);
  assert.deepEqual(run({ code: 'clm' }), ['2']);
  assert.deepEqual(run({ expenseType: 'postage' }), ['2']);
  assert.deepEqual(run({ payer: 'テスト農園' }), ['1']);
  assert.deepEqual(run({ payer: 'スタッフ' }), ['2'], '立替者区分の表示名でも探せる');
  assert.deepEqual(run({ staff: 'xyz' }), ['2'], 'スタッフIDでも探せる');
  assert.deepEqual(run({ farm: '農園' }), ['1']);
  assert.deepEqual(run({ bearer: 'VC' }), ['2']);
  assert.deepEqual(run({ status: '申請中' }), ['2']);
  assert.deepEqual(run({ waitingSalary: true }), ['1']);
  assert.deepEqual(run({ waitingFarm: true }), ['1']);
  assert.deepEqual(run({ missingAttachment: true }), ['2']);
});

test('toCsv: BOM・引用符・数式対策', () => {
  const csv = toCsv(['a', 'b'], [['x,y', 'say "hi"'], ['=1+1', -500]]);
  assert.ok(csv.startsWith('﻿'));
  const lines = csv.slice(1).trim().split('\r\n');
  assert.equal(lines[1], '"x,y","say ""hi"""');
  assert.equal(lines[2], "'=1+1,-500");
});

test('立替案件一覧 CSV', () => {
  const lines = caseListCsv([farmStaffRow, pendingRow], labels).slice(1).trim().split('\r\n');
  assert.equal(lines[0], 'ケースID,発生日,種別,立替者,対象,費用負担先,金額,精算方法,回収方法,処理状態');
  assert.equal(lines[1], 'CAS-2026-0002,2026-12-05,その他,テスト農園,山田 太郎,スタッフ,12000,派遣先請求額から控除,給与天引き,未処理');
  assert.ok(lines[2].startsWith('CLM-2026-0001,2026-11-20,'));
  assert.ok(lines[2].includes(',スタッフ,佐藤 花子,VC,500,'), '立替者名が無ければ区分を出す');
});

test('給与天引き用 CSV は分割明細の月ごとに1行', () => {
  const plain = { ...pendingRow, code: 'CAS-2026-0009', status: 'APPROVED_FOR_PAYMENT', items: [
    { kind: 'collection', method: 'salary_deduction', partyType: 'STAFF', status: 'PENDING', plannedAmount: 3000, doneAmount: 0, remainingAmount: 3000, targetMonth: '2026-12', resignation: {} }
  ] };
  const lines = payrollCsv([farmStaffRow, plain]).slice(1).trim().split('\r\n');
  assert.equal(lines[0], '対象給与月,スタッフID,スタッフ名,ケースID,種別,天引き予定額,天引き済み額,残額,備考');
  assert.equal(lines.length, 4);
  assert.equal(lines[1], '2026-12,ID-XYZ999,佐藤 花子,CAS-2026-0009,postage,3000,0,3000,退職時天引き');
  assert.equal(lines[2], '2027-01,ID-ABC123,山田 太郎,CAS-2026-0002,その他,6000,6000,0,');
  assert.equal(lines[3], '2027-02,ID-ABC123,山田 太郎,CAS-2026-0002,その他,6000,0,6000,2回目');
});

test('派遣先請求・控除用 CSV', () => {
  const lines = farmInvoiceCsv([farmStaffRow, pendingRow]).slice(1).trim().split('\r\n');
  assert.equal(lines.length, 2);
  assert.equal(lines[0], '対象請求月,派遣先ID,派遣先名,ケースID,対象スタッフ,種別,請求額,控除額,処理状態,備考');
  assert.equal(lines[1], '2027-01,P-1,テスト農園,CAS-2026-0002,山田 太郎,その他,,12000,未処理,病院代 / 請求書表示：その他 山田 12/5');
});
