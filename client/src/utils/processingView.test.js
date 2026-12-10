import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { processingTabOf, splitEvenly, addMonths, resignationWarnings, defaultInvoiceText } from './processingView.js';

describe('processingTabOf (処理一覧のタブ)', () => {
  it('相手がスタッフならスタッフ、農家ならクライアント、それ以外はその他', () => {
    assert.equal(processingTabOf({ partyType: 'STAFF' }), 'staff');
    assert.equal(processingTabOf({ partyType: 'FARM' }), 'farm');
    assert.equal(processingTabOf({ partyType: 'VC' }), 'other');
    assert.equal(processingTabOf({}), 'other');
  });
});

describe('splitEvenly (分割を均等に)', () => {
  it('合計は元の金額と一致し、端数は1回目に寄せる', () => {
    const rows = splitEvenly(10000, 3, '2026-11');
    assert.deepEqual(rows.map(r => r.month), ['2026-11', '2026-12', '2027-01']);
    assert.deepEqual(rows.map(r => r.amount), [3334, 3333, 3333]);
    assert.equal(rows.reduce((s, r) => s + r.amount, 0), 10000);
  });
  it('回数が 0 や不正なら1回', () => {
    assert.equal(splitEvenly(5000, 0, '2027-01').length, 1);
  });
  it('addMonths は年をまたぐ', () => {
    assert.equal(addMonths('2026-12', 1), '2027-01');
  });
});

describe('resignationWarnings (退職時の天引き)', () => {
  it('誓約書・同意日・確認者が無ければ警告', () => {
    assert.equal(resignationWarnings({}).length, 3);
    assert.deepEqual(resignationWarnings({ pledgeFile: 'a.pdf', consentDate: '2026-12-01', confirmedBy: '経理' }), []);
  });
});

describe('defaultInvoiceText (請求書の文言)', () => {
  it('種別・スタッフ名・発生日をつなぐ', () => {
    assert.equal(defaultInvoiceText('病院代', 'テスト 太郎', '2026-12-05'), '病院代 テスト 太郎 12/5');
    assert.equal(defaultInvoiceText('WIFI', '', null), 'WIFI');
  });
});
