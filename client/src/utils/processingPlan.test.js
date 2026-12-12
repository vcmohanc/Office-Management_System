import test from 'node:test';
import assert from 'node:assert/strict';
import { METHOD_LABELS, planProcessing, plannedMethodLabels } from './processingPlan.js';
import * as server from '../../../server/utils/processing.js';

test('処理の方法の表はサーバーと同じ', () => {
  assert.deepEqual(METHOD_LABELS, server.METHOD_LABELS);
  const parties = ['Staff', 'VC', 'Farm', 'Support', ''];
  for (const a of parties) {
    for (const b of parties) {
      const s = server.planProcessing(a, b);
      assert.deepEqual(planProcessing(a, b), { settlement: s.settlement, collection: s.collection }, `${a} × ${b}`);
    }
  }
});

test('処理区分ごとの方法（設計 §1-2）', () => {
  assert.deepEqual(plannedMethodLabels('VC', 'Staff'), { settlement: '処理不要', collection: '給与天引き' });
  assert.deepEqual(plannedMethodLabels('Staff', 'VC'), { settlement: '振込（給与上乗せ）', collection: 'VC負担' });
  assert.deepEqual(plannedMethodLabels('Farm', 'Staff'), { settlement: '派遣先請求額から控除', collection: '給与天引き' });
  assert.deepEqual(plannedMethodLabels('', 'Staff'), { settlement: '', collection: '' });
});
