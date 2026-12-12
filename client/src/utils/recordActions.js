import toast from 'react-hot-toast';
import { apiFetch } from './apiFetch.js';
import { toastPrompt } from './toastPrompt.jsx';

// 案件（Case）・請求（Claim）の取消・保留・保留解除。設計：docs/処理側_設計案.md §2-2

export const ON_HOLD = 'ON_HOLD';
export const CANCELLED = 'CANCELLED';

const isClaimRecord = (record) => Boolean(record?._isClaim || record?.isClaim || record?.claim_id);
const baseUrl = (record) => `${isClaimRecord(record) ? '/api/claims' : '/api/cases'}/${record._id}`;
const labelOf = (record) => record?.displayId || record?.case_id || record?.claim_id || '';

/** 保留中なら保留前の状態を返す（承認前か後かの判定に使う） */
export const effectiveStatus = (record) =>
  record?.status === ON_HOLD ? (record.statusBeforeHold || 'Pending') : (record?.status || '');

async function postAction(record, action, body, successMessage) {
  try {
    const res = await apiFetch(`${baseUrl(record)}/${action}`, { method: 'POST', body: JSON.stringify(body || {}) });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      toast.error(data?.message || '操作に失敗しました');
      return null;
    }
    toast.success(successMessage);
    return data;
  } catch (err) {
    console.error(`Failed to ${action}`, err);
    toast.error('通信エラーで操作できませんでした');
    return null;
  }
}

/** 取消：理由を聞いてから取消する。成功したら更新後のデータ、やめた・失敗したら null */
export async function cancelRecord(record) {
  const reason = await toastPrompt(`${labelOf(record)} を取消します。取消の理由を入力してください。`, {
    placeholder: '例：二重登録のため', confirmLabel: '取消する'
  });
  if (!reason) return null;
  return postAction(record, 'cancel', { reason }, '取消しました');
}

/** 保留：理由を聞いてから保留にする */
export async function holdRecord(record) {
  const reason = await toastPrompt(`${labelOf(record)} を保留にします。保留の理由を入力してください。`, {
    placeholder: '例：本人確認待ち', confirmLabel: '保留にする'
  });
  if (!reason) return null;
  return postAction(record, 'hold', { reason }, '保留にしました');
}

/** 保留解除：理由を聞いてから保留前の状態に戻す */
export async function resumeRecord(record) {
  const reason = await toastPrompt(`${labelOf(record)} の保留を解除します。解除の理由を入力してください。`, {
    placeholder: '例：本人確認が取れたため', confirmLabel: '保留を解除する'
  });
  if (!reason) return null;
  return postAction(record, 'resume', { reason }, '保留を解除しました');
}
