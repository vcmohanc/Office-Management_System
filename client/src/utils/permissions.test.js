import test from 'node:test';
import assert from 'node:assert/strict';
import { PERMISSIONS, DUTIES, can, dutiesOf } from './permissions.js';
import * as server from '../../../server/utils/permissions.js';

test('画面の権限表はサーバーと同じ', () => {
  assert.deepEqual(PERMISSIONS, server.PERMISSIONS);
  assert.deepEqual(DUTIES, server.DUTIES);
});

const account = (duties) => ({ role: 'account', duties });

test('account の担当：未設定は両方あり', () => {
  assert.deepEqual(dutiesOf(account(undefined)), ['reviewer', 'payroll']);
  assert.deepEqual(dutiesOf(account({ payroll: false })), ['reviewer']);
  assert.deepEqual(dutiesOf({ role: 'admin' }), []);
});

test('内容確認だけの人・給与処理だけの人', () => {
  const reviewer = account({ payroll: false });
  const payroll = account({ reviewer: false });
  assert.equal(can(reviewer, 'REVIEW_RECORD'), true);
  assert.equal(can(reviewer, 'UPDATE_PROCESSING'), false);
  assert.equal(can(payroll, 'REVIEW_RECORD'), false);
  assert.equal(can(payroll, 'UPDATE_PROCESSING'), true);
  assert.equal(can(payroll, 'EDIT_RECORD'), false);
  for (const u of [reviewer, payroll]) {
    assert.equal(can(u, 'VIEW_PROCESSING'), true);
    assert.equal(can(u, 'EXPORT_CSV'), true);
    assert.equal(can(u, 'HOLD_RECORD'), true);
  }
  const none = account({ reviewer: false, payroll: false });
  assert.equal(can(none, 'VIEW_RECORDS'), false);
});

test('ロールごと（今までの動きを変えない）', () => {
  const both = account({});
  for (const action of Object.keys(PERMISSIONS)) {
    if (action === 'DELETE_RECORD' || action === 'CREATE_STAFF_CLAIM') continue;
    assert.equal(can(both, action), true, `account は ${action} ができる`);
    // 管理者は案件の登録をしない（登録は申請者と内容確認者）。下で別に確認する
    if (action !== 'CREATE_RECORD') assert.equal(can({ role: 'admin' }, action), true);
  }
  assert.equal(can({ role: 'admin' }, 'CREATE_RECORD'), false);
  assert.equal(can({ role: 'admin' }, 'CREATE_STAFF_CLAIM'), false);
  assert.equal(can({ role: 'support' }, 'CREATE_RECORD'), true);
  assert.equal(can({ role: 'support' }, 'CREATE_STAFF_CLAIM'), true);
  assert.equal(can({ role: 'admin' }, 'DELETE_RECORD'), true);
  assert.equal(can(both, 'DELETE_RECORD'), false);
  assert.equal(can({ role: 'support' }, 'REVIEW_RECORD'), false);
  assert.equal(can({ role: 'support' }, 'UPDATE_PROCESSING'), false);
  assert.equal(can({ role: 'hr' }, 'EDIT_RESIGNATION'), true);
  assert.equal(can({ role: 'hr' }, 'UPDATE_PROCESSING'), false);
  assert.equal(can(null, 'VIEW_RECORDS'), false);
  assert.equal(can({ role: 'admin' }, 'NO_SUCH_ACTION'), false);
});
