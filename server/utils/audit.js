import AuditLog from '../models/AuditLog.js';

// 操作履歴の書き込みはここ1か所から行う（docs/処理側_設計案.md §4）。

const normalize = (v) => {
  if (v === undefined) return null;
  if (v instanceof Date) return v.toISOString();
  if (v && typeof v === 'object' && typeof v.toObject === 'function') return v.toObject();
  return v;
};

const same = (a, b) => JSON.stringify(normalize(a)) === JSON.stringify(normalize(b));

/**
 * Returns only the keys whose value changed between two documents.
 * @param {object} beforeDoc
 * @param {object} afterDoc
 * @param {string[]} keys
 * @returns {{ before: object, after: object, keys: string[] }}
 */
export function diffFields(beforeDoc, afterDoc, keys) {
  const before = {};
  const after = {};
  const changed = [];
  for (const k of keys) {
    const b = beforeDoc?.[k];
    const a = afterDoc?.[k];
    if (!same(b, a)) {
      before[k] = normalize(b);
      after[k] = normalize(a);
      changed.push(k);
    }
  }
  return { before, after, keys: changed };
}

export const actorFrom = (req) => ({
  id: String(req?.user?.id || ''),
  username: req?.user?.username || '',
  role: req?.user?.role || ''
});

/**
 * Appends one entry to the 操作履歴. Never throws: a failed history write must not break the operation itself.
 */
export async function writeAudit({ kind, id, code = '', sourceId, action, req, actor, before, after, comment = '' }) {
  try {
    await AuditLog.create({
      target: { kind, id: String(id), code },
      sourceId: String(sourceId ?? id),
      action,
      actor: actor || actorFrom(req),
      at: new Date(),
      before,
      after,
      comment
    });
  } catch (err) {
    console.error('Failed to write audit log:', err.message);
  }
}

const AMOUNT_KEYS = ['expense_amount', 'actual_amount', 'limit_amount', 'total_expense', 'total_expense_amount', 'final_total_amount', 'monthly_deduction'];
const ATTACHMENT_KEYS = ['receipts', 'bill_receipt_url', 'attachments'];
// 通知・既読などの画面用の値は操作履歴に残さない（詳細を開くだけで「編集」が増えないように）
const NOT_AUDITED_KEYS = ['hasAccountNotification', 'hasSupportNotification', 'supportUpdatedFields', 'clearSupportUpdatedFields', 'messages', 'updatedAt'];

const fileList = (doc) => {
  const files = new Set();
  for (const f of doc?.receipts || []) files.add(String(f));
  for (const f of doc?.bill_receipt_url || []) files.add(String(f));
  for (const a of doc?.attachments || []) if (a?.file) files.add(String(a.file));
  return files;
};

/**
 * Writes the 編集 / 金額変更 / 添付追加・削除 entries for an edit of a Case or Claim.
 */
export async function auditRecordEdit({ kind, beforeDoc, afterDoc, changedKeys, req, code }) {
  const id = String(afterDoc._id);
  const amountDiff = diffFields(beforeDoc, afterDoc, changedKeys.filter(k => AMOUNT_KEYS.includes(k)));
  if (amountDiff.keys.length) {
    await writeAudit({ kind, id, code, action: 'AMOUNT_CHANGE', req, before: amountDiff.before, after: amountDiff.after });
  }

  const beforeFiles = fileList(beforeDoc);
  const afterFiles = fileList(afterDoc);
  const added = [...afterFiles].filter(f => !beforeFiles.has(f));
  const removed = [...beforeFiles].filter(f => !afterFiles.has(f));
  if (added.length) await writeAudit({ kind, id, code, action: 'ATTACHMENT_ADD', req, after: { files: added } });
  if (removed.length) await writeAudit({ kind, id, code, action: 'ATTACHMENT_REMOVE', req, before: { files: removed } });

  const otherKeys = changedKeys.filter(k => !AMOUNT_KEYS.includes(k) && !ATTACHMENT_KEYS.includes(k) && !NOT_AUDITED_KEYS.includes(k));
  const otherDiff = diffFields(beforeDoc, afterDoc, otherKeys);
  if (otherDiff.keys.length) {
    await writeAudit({ kind, id, code, action: 'UPDATE', req, before: otherDiff.before, after: otherDiff.after });
  }
}
