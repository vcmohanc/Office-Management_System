import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

const expect = (actual) => ({
  toBe: (expected) => assert.strictEqual(actual, expected),
  not: {
    toBeNull: () => assert.notStrictEqual(actual, null)
  }
});
import { 
  toJP, 
  normalizeOptionValue, 
  getAutoFill, 
  getPaymentMethod, 
  calculateSuggestedExpenseCost,
  getAvailableCollectionMethods,
  isHostCompanyPairing,
  isFarmParty,
  getMergedPaymentOptions,
  determineProcessType,
  classifyParty,
  getProcessTypeLabel,
  getProcessTypeGroup,
  isExpenseLimitApplied,
  applyExpenseLimit,
  buildTypeDetails,
  buildAttachments
} from './expenseRules.js';
import { resolveCaseParties } from './caseParties.js';

describe('expenseRules utils', () => {
  describe('toJP translation helper', () => {
    it('translates known expense types to Japanese', () => {
      expect(toJP('Postage')).toBe('郵送費');
      expect(toJP('Transportation Expenses / Flight Fare')).toBe('交通費・フライト代');
      expect(toJP('Waiting Dormitory Fee')).toBe('待機寮費');
      expect(toJP('Hospital/ Drugs Expenses')).toBe('病院代');
      expect(toJP('Equipment / Consumable Items')).toBe('備品');
      expect(toJP('Visa Application Fee')).toBe('ビザ申請代');
    });

    it('translates known advancer / bearing parties to Japanese', () => {
      expect(toJP('Service Staff')).toBe('サービススタッフ');
      expect(toJP('Support Staff')).toBe('サポートスタッフ');
      expect(toJP('Farm')).toBe('クライアント');
      expect(toJP('Dispatch destination: Farm')).toBe('クライアント');
      expect(toJP('Select for each project')).toBe('プロジェクト毎に選択');
    });

    it('falls back to raw label if not in map or returns empty string for nullish', () => {
      expect(toJP('UnknownCustomLabel')).toBe('UnknownCustomLabel');
      expect(toJP('')).toBe('');
      expect(toJP(null)).toBe('');
    });
  });

  describe('normalizeOptionValue helper', () => {
    const mockOptions = [
      { label: 'サービススタッフ', value: 'Service Staff' },
      { label: 'VC', value: 'VC' },
      { label: 'ファーム', value: 'Farm' },
      { label: 'サポートスタッフ', value: 'Support Staff' }
    ];

    it('finds exact value match', () => {
      expect(normalizeOptionValue(mockOptions, 'VC')).toBe('VC');
      expect(normalizeOptionValue(mockOptions, 'Farm')).toBe('Farm');
    });

    it('finds case-insensitive value match', () => {
      expect(normalizeOptionValue(mockOptions, 'service staff')).toBe('Service Staff');
      expect(normalizeOptionValue(mockOptions, 'support staff')).toBe('Support Staff');
    });

    it('matches label to value', () => {
      expect(normalizeOptionValue(mockOptions, 'サービススタッフ')).toBe('Service Staff');
      expect(normalizeOptionValue(mockOptions, 'ファーム')).toBe('Farm');
    });

    it('matches fallback keyword', () => {
      expect(normalizeOptionValue(mockOptions, 'Staff', 'staff')).toBe('Service Staff');
      expect(normalizeOptionValue(mockOptions, 'Dispatch destination: Farm', 'farm')).toBe('Farm');
    });

    it('handles empty or unlisted values safely', () => {
      expect(normalizeOptionValue(mockOptions, '')).toBe('');
      expect(normalizeOptionValue([], 'Service Staff')).toBe('Service Staff');
      expect(normalizeOptionValue(mockOptions, 'NonExistent')).toBe('NonExistent');
    });
  });

  describe('getPaymentMethod helper', () => {
    it('returns client_invoice (農家へ請求) for VC to Farm', () => {
      expect(getPaymentMethod('VC', 'Farm')).toBe('client_invoice');
      expect(getPaymentMethod('VC', 'ファーム')).toBe('client_invoice');
      expect(getPaymentMethod('VC', 'Host Company')).toBe('client_invoice');
    });

    it('returns salary_deduction when VC advances for staff', () => {
      expect(getPaymentMethod('VC', 'Service Staff')).toBe('salary_deduction');
    });

    it('returns farm_deduction_salary_deduction when a farm advances for staff', () => {
      expect(getPaymentMethod('Farm', 'サービススタッフ')).toBe('farm_deduction_salary_deduction');
    });

    it('returns salary_addition when staff advances for VC', () => {
      expect(getPaymentMethod('Service Staff', 'VC')).toBe('salary_addition');
      expect(getPaymentMethod('サービススタッフ', 'VC')).toBe('salary_addition');
    });

    it('returns empty when the pair has no rule', () => {
      expect(getPaymentMethod('Service Staff', 'Farm')).toBe('');
      expect(getPaymentMethod('Select for each project', 'VC')).toBe('');
      expect(getPaymentMethod('', '')).toBe('');
    });
  });

  describe('classifyParty helper', () => {
    it('maps option values and Japanese labels to spec parties', () => {
      expect(classifyParty('Service Staff')).toBe('STAFF');
      expect(classifyParty('サービススタッフ')).toBe('STAFF');
      expect(classifyParty('Support Staff')).toBe('SUPPORT');
      expect(classifyParty('サポートスタッフ')).toBe('SUPPORT');
      expect(classifyParty('VC')).toBe('VC');
      expect(classifyParty('Farm')).toBe('FARM');
      expect(classifyParty('Dispatch destination: Farm')).toBe('FARM');
      expect(classifyParty('クライアント')).toBe('FARM');
      expect(classifyParty('カテゴリを選択')).toBe('');
    });
  });

  describe('determineProcessType helper', () => {
    it('follows the spec table for every pair', () => {
      expect(determineProcessType('VC', 'Service Staff')).toBe('salary_deduction');
      expect(determineProcessType('Service Staff', 'VC')).toBe('salary_addition');
      expect(determineProcessType('VC', 'Farm')).toBe('client_invoice');
      expect(determineProcessType('Farm', 'VC')).toBe('farm_deduction');
      expect(determineProcessType('Farm', 'Service Staff')).toBe('farm_deduction_salary_deduction');
      expect(determineProcessType('Support Staff', 'VC')).toBe('internal_reimbursement');
      expect(determineProcessType('VC', 'VC')).toBe('vc_expense');
    });

    it('uses a rule saved in 経費設定 before the built-in table', () => {
      const saved = [{ value: 'staff_farm_invoice', label: 'スタッフ立替・農家請求', defaultAdvancerCategory: 'Service Staff', defaultBearingParty: 'Farm' }];
      expect(determineProcessType('Service Staff', 'Farm', saved)).toBe('staff_farm_invoice');
      expect(determineProcessType('VC', 'Farm', saved)).toBe('client_invoice');
    });

    it('lets a saved standard value replace its built-in pair', () => {
      const saved = [{ value: 'salary_addition', label: '給与上乗せ', defaultAdvancerCategory: 'Support Staff', defaultBearingParty: 'VC' }];
      expect(determineProcessType('Support Staff', 'VC', saved)).toBe('salary_addition');
      expect(determineProcessType('Service Staff', 'VC', saved)).toBe('');
    });

    it('ignores saved rules that are disabled or missing a party', () => {
      const saved = [
        { value: 'off', label: 'off', defaultAdvancerCategory: 'VC', defaultBearingParty: 'Farm', isActive: false },
        { value: 'half', label: 'half', defaultAdvancerCategory: 'VC', defaultBearingParty: '' }
      ];
      expect(determineProcessType('VC', 'Farm', saved)).toBe('client_invoice');
    });
  });

  describe('getProcessTypeLabel / getProcessTypeGroup helpers', () => {
    it('prefers the label edited in 経費設定', () => {
      expect(getProcessTypeLabel('salary_deduction')).toBe('給与天引き');
      expect(getProcessTypeLabel('salary_deduction', [{ value: 'salary_deduction', label: '天引き（給与）' }])).toBe('天引き（給与）');
      expect(getProcessTypeLabel('')).toBe('');
    });

    it('groups types for the processing tabs', () => {
      expect(getProcessTypeGroup('salary_addition')).toBe('staff');
      expect(getProcessTypeGroup('farm_deduction')).toBe('farm');
      expect(getProcessTypeGroup('vc_expense')).toBe('other');
    });
  });

  describe('getAutoFill helper', () => {
    it('returns default rules for Postage', () => {
      const fill = getAutoFill('Postage');
      expect(fill).not.toBeNull();
      expect(fill.bearingParty).toBe('VC');
      expect(fill.advancerName).toBe('salary_addition');
    });

    it('aligns with available DB options', () => {
      const dbAdvancers = [{ label: 'サービススタッフ', value: 'Service Staff' }];
      const dbBearers = [{ label: 'VC', value: 'VC' }];
      const fill = getAutoFill('Postage', dbAdvancers, dbBearers);
      expect(fill.advancerCategory).toBe('Service Staff');
      expect(fill.bearingParty).toBe('VC');
    });

    it('uses dynamic defaults configured on the expense type option', () => {
      const dynamicExpenseTypes = [
        {
          value: 'CustomParking',
          label: '駐車場代',
          defaultAdvancerCategory: 'Farm',
          defaultBearingParty: 'Service Staff'
        }
      ];
      const fill = getAutoFill('CustomParking', [], [], dynamicExpenseTypes);
      expect(fill).not.toBeNull();
      expect(fill.advancerCategory).toBe('Farm');
      expect(fill.bearingParty).toBe('Service Staff');
      expect(fill.advancerName).toBe('farm_deduction_salary_deduction');
    });

    it('decides 処理区分 from the pair, ignoring a stored defaultPaymentMethod', () => {
      const dynamicExpenseTypes = [
        {
          value: 'CustomTravel',
          label: '特別出張費',
          defaultAdvancerCategory: 'VC',
          defaultBearingParty: 'Farm',
          defaultPaymentMethod: 'salary_addition'
        }
      ];
      const fill = getAutoFill('CustomTravel', [], [], dynamicExpenseTypes);
      expect(fill).not.toBeNull();
      expect(fill.advancerCategory).toBe('VC');
      expect(fill.bearingParty).toBe('Farm');
      expect(fill.advancerName).toBe('client_invoice');
    });

    it('fills 待機寮費 as VC advance, staff bears (給与天引き)', () => {
      const fill = getAutoFill('Waiting Dormitory Fee');
      expect(fill.advancerName).toBe('salary_deduction');
    });
  });

  describe('calculateSuggestedExpenseCost helper', () => {
    const mockRegions = [
      { _id: 'reg1', name1: 'Tokyo', name2: 'Tokyo' },
      { _id: 'reg2', name1: 'Osaka', name2: 'Osaka' }
    ];

    it('calculates postal cost from postalMatrix with name1 / name2 match', () => {
      const postalMatrix = {
        'reg1': { 'reg2': '500' }
      };
      const cost = calculateSuggestedExpenseCost({
        expenseType: 'Postage',
        sender: 'Tokyo',
        recipient: 'Osaka',
        regions: mockRegions,
        postalMatrix
      });
      expect(cost).toBe(500);
    });

    it('handles なし in postalMatrix as 0', () => {
      const postalMatrix = {
        'reg1': { 'reg2': 'なし' }
      };
      const cost = calculateSuggestedExpenseCost({
        expenseType: 'Postage',
        sender: 'Tokyo',
        recipient: 'Osaka',
        regions: mockRegions,
        postalMatrix
      });
      expect(cost).toBe(0);
    });

    it('calculates travel cost with bus method', () => {
      const travelMatrix = {
        'reg1': { 'reg2': { bus: '3,000', flight: '10,000' } }
      };
      const cost = calculateSuggestedExpenseCost({
        expenseType: 'Transportation Expenses / Flight Fare',
        departure: 'Tokyo',
        destination: 'Osaka',
        transportMethod: 'バス',
        regions: mockRegions,
        travelMatrix
      });
      expect(cost).toBe(3000);
    });

    it('calculates travel cost with flight method', () => {
      const travelMatrix = {
        'reg1': { 'reg2': { bus: '3,000', flight: '10,000' } }
      };
      const cost = calculateSuggestedExpenseCost({
        expenseType: 'Transportation Expenses / Flight Fare',
        departure: 'Tokyo',
        destination: 'Osaka',
        transportMethod: '飛行機',
        regions: mockRegions,
        travelMatrix
      });
      expect(cost).toBe(10000);
    });

    it('returns 0 for unselected or missing endpoints', () => {
      expect(calculateSuggestedExpenseCost({
        expenseType: 'Postage',
        sender: '',
        recipient: ''
      })).toBe(0);
      expect(calculateSuggestedExpenseCost({
        expenseType: 'other',
        sender: 'Tokyo',
        recipient: 'Osaka'
      })).toBe(0);
    });
  });

  describe('getAvailableCollectionMethods helper', () => {
    it('returns salary deduction options when payment type is salary_deduction', () => {
      const methods = getAvailableCollectionMethods('salary_deduction');
      assert.ok(methods.some(m => m.value === '給与控除'));
      assert.ok(methods.some(m => m.value === '自動引落'));
      assert.ok(!methods.some(m => m.value === '直接集金'));
    });

    it('returns invoice options when payment type is client_invoice', () => {
      const methods = getAvailableCollectionMethods('client_invoice');
      assert.ok(methods.some(m => m.value === '請求書発行'));
      assert.ok(methods.some(m => m.value === '相殺処理'));
    });

    it('returns direct transfer options when payment type is direct_transfer', () => {
      const methods = getAvailableCollectionMethods('direct_transfer');
      assert.ok(methods.some(m => m.value === '直接集金'));
      assert.ok(methods.some(m => m.value === '銀行振込'));
    });

    it('restricts options directly to 銀行振込 and 農場への直接回収 when pairing is VC <-> Farm', () => {
      const vcToFarm = getAvailableCollectionMethods('salary_deduction', 'VC', 'Farm');
      assert.strictEqual(vcToFarm.length, 2);
      assert.strictEqual(vcToFarm[0].value, '銀行振込');
      assert.strictEqual(vcToFarm[1].value, '農場への直接回収');

      const farmToVc = getAvailableCollectionMethods('client_invoice', 'Farm', 'VC');
      assert.strictEqual(farmToVc.length, 2);
      assert.strictEqual(farmToVc[0].value, '銀行振込');
      assert.strictEqual(farmToVc[1].value, '農場への直接回収');
      assert.ok(!farmToVc.some(m => m.value === '給与控除'));
      assert.ok(!farmToVc.some(m => m.value === '請求書発行'));
    });

    it('returns empty array when payment type is empty and not host company pairing', () => {
      assert.deepStrictEqual(getAvailableCollectionMethods(''), []);
    });
  });

  describe('isFarmParty helper', () => {
    it('returns true for Farm keywords and variations', () => {
      assert.strictEqual(isFarmParty('Farm'), true);
      assert.strictEqual(isFarmParty('farm'), true);
      assert.strictEqual(isFarmParty('ファーム'), true);
      assert.strictEqual(isFarmParty('クライアント'), true);
      assert.strictEqual(isFarmParty('Dispatch destination: Farm'), true);
      assert.strictEqual(isFarmParty('派遣先: ファーム'), true);
      assert.strictEqual(isFarmParty('派遣先: クライアント'), true);
      assert.strictEqual(isFarmParty('Host Company'), true);
      assert.strictEqual(isFarmParty('ホスト企業'), true);
    });

    it('returns false for non-farm parties', () => {
      assert.strictEqual(isFarmParty('VC'), false);
      assert.strictEqual(isFarmParty('Service Staff'), false);
      assert.strictEqual(isFarmParty('Support Staff'), false);
      assert.strictEqual(isFarmParty(''), false);
      assert.strictEqual(isFarmParty(null), false);
      assert.strictEqual(isFarmParty(undefined), false);
    });
  });

  describe('isHostCompanyPairing helper', () => {
    it('returns true for VC -> Farm', () => {
      assert.strictEqual(isHostCompanyPairing('VC', 'Farm'), true);
      assert.strictEqual(isHostCompanyPairing('VC', 'ファーム'), true);
      assert.strictEqual(isHostCompanyPairing('VC', 'クライアント'), true);
      assert.strictEqual(isHostCompanyPairing('VC', 'Dispatch destination: Farm'), true);
    });

    it('returns true for Farm -> VC', () => {
      assert.strictEqual(isHostCompanyPairing('Farm', 'VC'), true);
      assert.strictEqual(isHostCompanyPairing('ファーム', 'VC'), true);
      assert.strictEqual(isHostCompanyPairing('クライアント', 'VC'), true);
      assert.strictEqual(isHostCompanyPairing('Dispatch destination: Farm', 'VC'), true);
    });

    it('returns false for other combinations', () => {
      assert.strictEqual(isHostCompanyPairing('Service Staff', 'VC'), false);
      assert.strictEqual(isHostCompanyPairing('VC', 'Service Staff'), false);
      assert.strictEqual(isHostCompanyPairing('Support Staff', 'Farm'), false);
    });
  });

  describe('postage limit (上限は目安。処理金額は実費のまま)', () => {
    it('keeps the entered amount and reports the excess when over the limit', () => {
      const r = applyExpenseLimit(12000, 10000, true);
      assert.deepStrictEqual(r, { actual: 12000, limit: 10000, processing: 12000, excess: 2000 });
    });

    it('keeps the actual cost when under the limit', () => {
      const r = applyExpenseLimit('8,000', '10,000', true);
      assert.deepStrictEqual(r, { actual: 8000, limit: 10000, processing: 8000, excess: 0 });
    });

    it('does not limit when the type is not limited or no limit is known', () => {
      assert.deepStrictEqual(applyExpenseLimit(12000, 10000, false), { actual: 12000, limit: null, processing: 12000, excess: 0 });
      assert.deepStrictEqual(applyExpenseLimit(12000, 0, true), { actual: 12000, limit: null, processing: 12000, excess: 0 });
    });

    it('follows the expense type setting, defaulting to Postage only', () => {
      expect(isExpenseLimitApplied('Postage')).toBe(true);
      expect(isExpenseLimitApplied('Transportation Expenses / Flight Fare')).toBe(false);
      expect(isExpenseLimitApplied('Postage', [{ value: 'Postage', applyPostageLimit: false }])).toBe(false);
      expect(isExpenseLimitApplied('Transportation Expenses / Flight Fare', [{ value: 'Transportation Expenses / Flight Fare', applyPostageLimit: true }])).toBe(true);
    });
  });

  describe('getMergedPaymentOptions helper', () => {
    it('returns standard options when no custom options provided', () => {
      const merged = getMergedPaymentOptions();
      assert.strictEqual(merged.length, 8);
    });

    it('merges custom payment options without duplicates', () => {
      const custom = [
        { label: '現金を直接手渡し', value: 'Cash Handover' },
        { label: '給与控除', value: 'salary_deduction' } // Duplicate
      ];
      const merged = getMergedPaymentOptions(custom);
      assert.strictEqual(merged.length, 9);
      assert.strictEqual(merged.some(m => m.value === 'Cash Handover'), true);
    });
  });

  describe('registration details (group 5)', () => {
    const ctx = { staffName: 'Staff A', partnerName: 'XX Farm', userName: 'office1' };

    // 比べるのは値だけ（自動かどうかは別のテストで見る）
    const pick = ({ payerName, targetCategory, targetName }) => ({ payerName, targetCategory, targetName });

    it('defaults 立替者 and 対象 from the case', () => {
      assert.deepStrictEqual(pick(resolveCaseParties({ advancerCategory: 'VC', bearingParty: 'Service Staff' }, ctx)),
        { payerName: 'VC', targetCategory: 'staff', targetName: 'Staff A' });
      assert.deepStrictEqual(pick(resolveCaseParties({ advancerCategory: 'VC', bearingParty: 'Farm' }, ctx)),
        { payerName: 'VC', targetCategory: 'farm', targetName: 'XX Farm' });
      assert.deepStrictEqual(pick(resolveCaseParties({ advancerCategory: 'Farm', bearingParty: 'Service Staff' }, ctx)),
        { payerName: 'XX Farm', targetCategory: 'staff', targetName: 'Staff A' });
      assert.deepStrictEqual(pick(resolveCaseParties({ advancerCategory: 'Support Staff', bearingParty: 'VC' }, ctx)),
        { payerName: 'office1', targetCategory: 'other', targetName: '' });
    });

    it('takes スタッフ・クライアント・VC from the staff / client info, not from typing', () => {
      const r = resolveCaseParties({ advancerCategory: 'VC', bearingParty: 'Service Staff', payerName: 'x', targetName: 'y' }, ctx);
      assert.deepStrictEqual(r, { payerName: 'VC', payerAuto: true, payerKind: 'VC', targetCategory: 'staff', targetName: 'Staff A', targetAuto: true });
    });

    it('keeps what the registrant typed for サポートスタッフ and その他, even an empty value', () => {
      const r = resolveCaseParties({ advancerCategory: 'Support Staff', bearingParty: 'VC', payerName: '', targetCategory: 'other', targetName: 'B社' }, ctx);
      assert.deepStrictEqual(pick(r), { payerName: '', targetCategory: 'other', targetName: 'B社' });
      assert.equal(r.payerAuto, false);
      assert.equal(r.targetAuto, false);
    });

    it('does not fill 対象 automatically when that party is not in the case', () => {
      const r = resolveCaseParties({ advancerCategory: 'VC', bearingParty: 'VC', targetCategory: 'staff', targetName: 'Z' }, ctx);
      assert.equal(r.targetAuto, false);
      assert.equal(r.targetName, 'Z');
    });

    it('collects filled per-type fields only', () => {
      assert.deepStrictEqual(buildTypeDetails({ dormitoryName: 'A寮', quantity: '', hostCompany: 'XX Farm', expenseType: 'Wifi' }),
        { dormitoryName: 'A寮', hostCompany: 'XX Farm' });
    });

    it('pairs each receipt with its document type', () => {
      assert.deepStrictEqual(buildAttachments(['a.pdf', 'b.jpg'], { 'b.jpg': '配送伝票' }),
        [{ file: 'a.pdf', docType: '領収書' }, { file: 'b.jpg', docType: '配送伝票' }]);
    });
  });
});
