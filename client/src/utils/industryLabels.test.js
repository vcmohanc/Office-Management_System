import test from 'node:test';
import assert from 'node:assert/strict';
import { INDUSTRY_LABELS, industryLabel } from '../constants.js';
import * as server from '../../../server/utils/industryLabels.js';

test('業種の表示名は画面とサーバーで同じ', () => {
  assert.deepEqual(INDUSTRY_LABELS, server.INDUSTRY_LABELS);
});

test('英語の業種は日本語で表示し、表にない値はそのまま', () => {
  assert.equal(industryLabel('Cleaning & Facility Management'), '清掃・施設管理');
  assert.equal(industryLabel('製造業'), '製造業');
  assert.equal(industryLabel(''), '');
});

test('日本語の業種名で検索すると英語の保存値が返る', () => {
  assert.deepEqual(server.industriesMatchingLabel('清掃'), ['Cleaning & Facility Management']);
  assert.deepEqual(server.industriesMatchingLabel('倉庫').sort(), ['Warehousing & Packaging', 'Warehousing & Storage']);
  assert.deepEqual(server.industriesMatchingLabel(''), []);
});
