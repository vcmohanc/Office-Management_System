import { describe, it, expect } from 'vitest';
import { deriveSourceStatus, plannedMethods } from '../utils/processing.js';

describe('案件のステータス（処理の状態から）', () => {
  it('一部処理済みの処理を保留にしても「処理中」のまま', () => {
    const items = [{ status: 'ON_HOLD', doneAmount: 3000, plannedAmount: 8000 }];
    expect(deriveSourceStatus(items)).toBe('Processing');
  });
  it('まだ何も処理していない処理の保留は「支払承認」のまま', () => {
    const items = [{ status: 'ON_HOLD', doneAmount: 0, plannedAmount: 8000 }];
    expect(deriveSourceStatus(items)).toBe('APPROVED_FOR_PAYMENT');
  });
  it('自動で完了した処理だけなら進んだとは数えない', () => {
    const items = [
      { status: 'DONE', autoCompleted: true, doneAmount: 1000 },
      { status: 'PENDING', doneAmount: 0 }
    ];
    expect(deriveSourceStatus(items)).toBe('APPROVED_FOR_PAYMENT');
  });
});

describe('保存する精算方法・回収方法', () => {
  it('立替者×負担先から決まる（設計 §1-2）', () => {
    expect(plannedMethods('Staff', 'VC')).toEqual({ settlement_method: 'salary_addition', collection_method: 'vc_burden' });
    expect(plannedMethods('Farm', 'Staff')).toEqual({ settlement_method: 'invoice_deduction', collection_method: 'salary_deduction' });
    expect(plannedMethods('VC', 'Farm')).toEqual({ settlement_method: 'none', collection_method: 'client_invoice' });
  });
});
