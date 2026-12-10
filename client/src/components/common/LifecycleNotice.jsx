import { CANCELLED, ON_HOLD } from '../../utils/recordActions.js';

const formatDateTime = (d) => {
  if (!d) return '';
  const date = new Date(d);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('ja-JP', { dateStyle: 'short', timeStyle: 'short' });
};

/** 差戻し・保留・取消の理由を案件詳細に出すための帯 */
export default function LifecycleNotice({ record }) {
  if (!record) return null;
  if (record.status === CANCELLED) {
    return (
      <div className="mb-4 rounded-md border border-gray-300 bg-gray-100 px-4 py-3 text-sm text-gray-700">
        <span className="font-bold">取消済み</span>
        <span className="ml-2">理由：{record.cancelReason || '—'}</span>
        <span className="ml-2 text-gray-500">（{record.cancelledBy || '—'}・{formatDateTime(record.cancelledAt)}）</span>
      </div>
    );
  }
  if (record.status === ON_HOLD) {
    return (
      <div className="mb-4 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        <span className="font-bold">保留中</span>
        <span className="ml-2">理由：{record.holdReason || '—'}</span>
        <span className="ml-2 text-amber-600">（{record.heldBy || '—'}・{formatDateTime(record.heldAt)}）</span>
      </div>
    );
  }
  if (record.status === 'RETURNED_FOR_CORRECTION' && record.returnReason) {
    return (
      <div className="mb-4 rounded-md border border-orange-300 bg-orange-50 px-4 py-3 text-sm text-orange-800">
        <span className="font-bold">差戻し</span>
        <span className="ml-2">理由：{record.returnReason}</span>
        <span className="ml-2 text-orange-600">（{record.returnedBy || '—'}・{formatDateTime(record.returnedAt)}）</span>
      </div>
    );
  }
  return null;
}
