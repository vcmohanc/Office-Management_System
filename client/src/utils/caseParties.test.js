import test from 'node:test';
import assert from 'node:assert/strict';
import { clientPickerPlace } from './caseParties.js';

// クライアントを選ぶ欄の場所（2026-12-13：画面下のクライアント欄をなくした代わり）
test('立替者がクライアントなら立替者の欄で選ぶ', () => {
  assert.equal(clientPickerPlace({ advancerCategory: 'Farm', bearingParty: 'Service Staff' }), 'party');
});

test('VC が立て替えクライアントが負担：対象（クライアント）の欄で選ぶ', () => {
  assert.equal(clientPickerPlace({ advancerCategory: 'VC', bearingParty: 'Farm' }), 'party');
});

test('費用負担先だけがクライアント（対象を「その他」に変えた）：費用負担先の隣で選ぶ', () => {
  assert.equal(clientPickerPlace({ advancerCategory: 'VC', bearingParty: 'Farm', targetCategory: 'other' }), 'bearer');
  assert.equal(clientPickerPlace({ advancerCategory: 'VC', bearingParty: 'Farm', targetCategory: 'staff' }), 'bearer');
});

test('クライアントが関わらなければ出さない', () => {
  assert.equal(clientPickerPlace({ advancerCategory: 'VC', bearingParty: 'Service Staff' }), null);
  assert.equal(clientPickerPlace({ advancerCategory: 'Service Staff', bearingParty: 'VC' }), null);
});
