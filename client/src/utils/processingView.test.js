import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { processingTabOf, resignationWarnings, defaultInvoiceText } from './processingView.js';

describe('processingTabOf (処理一覧のタブ)', () => {
  it('相手がスタッフならスタッフ、農家ならクライアント、それ以外はその他', () => {
    assert.equal(processingTabOf({ partyType: 'STAFF' }), 'staff');
    assert.equal(processingTabOf({ partyType: 'FARM' }), 'farm');
    assert.equal(processingTabOf({ partyType: 'VC' }), 'other');
    assert.equal(processingTabOf({}), 'other');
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
