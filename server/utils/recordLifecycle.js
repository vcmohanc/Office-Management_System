import ProcessingItem from '../models/ProcessingItem.js';
import AuditLog from '../models/AuditLog.js';
import SettlementLedger from '../models/SettlementLedger.js';
import User from '../models/User.js';
import { requirePermission, can } from './permissions.js';
import { writeAudit } from './audit.js';
import {
  CANCELLED, ON_HOLD, COMPLETED_STATUSES, METHOD_LABELS,
  isPostApproval, hasProcessedAmount, syncSourceStatus
} from './processing.js';

// 案件（Case）と請求（Claim）で共通の、保留・取消・処理・履歴の API。設計：docs/処理側_設計案.md §2, §4

export const cleanReason = (v) => (typeof v === 'string' ? v.trim().slice(0, 2000) : '');

/** support は自分が登録したものだけ */
export async function isOwnRecord(req, doc) {
  if (req.user.role !== 'support') return true;
  const currentUser = await User.findById(req.user.id).select('username').lean();
  const usernames = [req.user.username, currentUser?.username].filter(Boolean);
  return usernames.includes(doc.registered_by);
}

const PROCESSING_STATUSES = ['Processing', 'processing', 'Completed', 'completed'];

/**
 * 状態変更の権限（support 以外）。差戻し・却下・承認は「内容確認」の担当。
 * 処理中・完了への手動変更は「給与処理」の担当でもできる。同じ状態のまま（通知の既読など）は誰でもよい。
 */
export function checkStatusPermission(user, doc, status) {
  if (user.role === 'support' || status === doc.status) return null;
  if (can(user, 'REVIEW_RECORD')) return null;
  if (PROCESSING_STATUSES.includes(status) && can(user, 'UPDATE_PROCESSING')) return null;
  return { code: 403, message: '「差戻し・却下・承認」の権限がありません' };
}

/** support が編集できるのは、自分の承認前の案件だけ（承認後の変更は経理が行う） */
export function checkSupportEditable(user, doc) {
  if (user.role !== 'support') return null;
  const statusNow = doc.status === ON_HOLD ? doc.statusBeforeHold : doc.status;
  if (isPostApproval(statusNow) || COMPLETED_STATUSES.includes(statusNow)) {
    return { code: 403, message: '承認済みの案件は編集できません。経理部門に連絡してください。' };
  }
  return null;
}

/**
 * Adds GET /:id/processing, GET /:id/history, POST /:id/hold, /:id/resume, /:id/cancel to a router.
 * @param {import('express').Router} router
 * @param {{ Model: import('mongoose').Model, buildQuery: (id: string) => object, kind: 'case'|'claim', codeField: string, label: string }} cfg
 */
export function registerLifecycleRoutes(router, { Model, buildQuery, kind, codeField, label }) {
  const notFound = (res) => res.status(404).json({ message: `${label}が見つかりません` });

  // 精算・回収の処理
  router.get('/:id/processing', requirePermission('VIEW_RECORDS'), async (req, res) => {
    try {
      const doc = await Model.findOne(buildQuery(req.params.id));
      if (!doc) return notFound(res);
      if (!(await isOwnRecord(req, doc))) return res.status(403).json({ message: '権限がありません' });
      const items = await ProcessingItem.find({ 'source.kind': kind, 'source.id': String(doc._id) }).sort({ kind: -1, createdAt: 1 }).lean();
      res.json({ items, methodLabels: METHOD_LABELS });
    } catch (error) {
      console.error('Error fetching processing items:', error);
      res.status(500).json({ message: '処理の取得に失敗しました' });
    }
  });

  // 操作履歴（案件と、その処理の分をまとめて新しい順に）
  router.get('/:id/history', requirePermission('VIEW_RECORDS'), async (req, res) => {
    try {
      const doc = await Model.findOne(buildQuery(req.params.id));
      if (!doc) return notFound(res);
      if (!(await isOwnRecord(req, doc))) return res.status(403).json({ message: '権限がありません' });
      const logs = await AuditLog.find({ sourceId: String(doc._id) }).sort({ at: -1 }).limit(500).lean();
      res.json(logs);
    } catch (error) {
      console.error('Error fetching history:', error);
      res.status(500).json({ message: '操作履歴の取得に失敗しました' });
    }
  });

  // 保留（理由必須）
  router.post('/:id/hold', requirePermission('HOLD_RECORD'), async (req, res) => {
    try {
      const reason = cleanReason(req.body?.reason);
      if (!reason) return res.status(400).json({ message: '保留の理由を入力してください' });
      const doc = await Model.findOne(buildQuery(req.params.id));
      if (!doc) return notFound(res);
      if (doc.status === CANCELLED) return res.status(409).json({ message: '取消済みのため保留にできません' });
      if (doc.status === ON_HOLD) return res.status(409).json({ message: 'すでに保留中です' });
      if (COMPLETED_STATUSES.includes(doc.status)) return res.status(409).json({ message: '完了済みのため保留にできません' });

      const before = { status: doc.status };
      doc.statusBeforeHold = doc.status;
      doc.status = ON_HOLD;
      doc.holdReason = reason;
      doc.heldBy = req.user.username || '';
      doc.heldAt = new Date();
      await doc.save();
      await writeAudit({ kind, id: doc._id, code: doc[codeField], action: 'HOLD', req, before, after: { status: ON_HOLD }, comment: reason });
      res.json(doc);
    } catch (error) {
      console.error('Error putting record on hold:', error);
      res.status(500).json({ message: '保留にできませんでした' });
    }
  });

  // 保留解除：保留前の状態に戻し、承認後なら処理の状態から付け直す
  router.post('/:id/resume', requirePermission('HOLD_RECORD'), async (req, res) => {
    try {
      const reason = cleanReason(req.body?.reason ?? req.body?.comment);
      if (!reason) return res.status(400).json({ message: '保留解除の理由を入力してください' });
      const doc = await Model.findOne(buildQuery(req.params.id));
      if (!doc) return notFound(res);
      if (doc.status !== ON_HOLD) return res.status(409).json({ message: '保留中ではありません' });

      doc.status = doc.statusBeforeHold || 'Pending';
      doc.statusBeforeHold = '';
      await doc.save();
      await syncSourceStatus(doc, kind);
      await writeAudit({ kind, id: doc._id, code: doc[codeField], action: 'RESUME', req, before: { status: ON_HOLD }, after: { status: doc.status }, comment: reason });
      res.json(doc);
    } catch (error) {
      console.error('Error resuming record:', error);
      res.status(500).json({ message: '保留を解除できませんでした' });
    }
  });

  // 取消（理由必須・論理削除）。処理済みの分がある案件は取り消せない（逆処理が先）
  router.post('/:id/cancel', requirePermission('CANCEL_RECORD'), async (req, res) => {
    try {
      const reason = cleanReason(req.body?.reason);
      if (!reason) return res.status(400).json({ message: '取消の理由を入力してください' });
      const doc = await Model.findOne(buildQuery(req.params.id));
      if (!doc) return notFound(res);
      if (doc.status === CANCELLED) return res.status(409).json({ message: 'すでに取消済みです' });

      if (req.user.role === 'support') {
        if (!(await isOwnRecord(req, doc))) return res.status(403).json({ message: '権限がありません' });
        const statusNow = doc.status === ON_HOLD ? doc.statusBeforeHold : doc.status;
        if (isPostApproval(statusNow)) {
          return res.status(403).json({ message: '承認済みの案件は経理・管理者のみ取消できます' });
        }
      }

      const items = await ProcessingItem.find({ 'source.kind': kind, 'source.id': String(doc._id) });
      if (hasProcessedAmount(items) || (!items.length && COMPLETED_STATUSES.includes(doc.status))) {
        return res.status(409).json({ message: '処理済みの分があるため取消できません。先に逆処理（同じ金額を戻す処理）を登録してください。' });
      }

      const before = { status: doc.status };
      doc.statusBeforeCancel = doc.status;
      doc.status = CANCELLED;
      doc.cancelReason = reason;
      doc.cancelledBy = req.user.username || '';
      doc.cancelledAt = new Date();
      await doc.save();

      await ProcessingItem.updateMany({ 'source.kind': kind, 'source.id': String(doc._id) }, { $set: { status: CANCELLED } });
      await SettlementLedger.updateOne({ caseId: String(doc._id) }, { $set: { status: 'cancelled' } });
      await writeAudit({ kind, id: doc._id, code: doc[codeField], action: 'CANCEL', req, before, after: { status: CANCELLED }, comment: reason });
      res.json(doc);
    } catch (error) {
      console.error('Error cancelling record:', error);
      res.status(500).json({ message: '取消できませんでした' });
    }
  });
}

/**
 * PATCH /:id/status の共通チェック。問題があれば { code, message } を返す。
 * 差戻し・却下は理由必須。保留・取消は専用の操作を使う。取消済みは変更できない。
 */
export function checkStatusChange(doc, status, reason) {
  if (status === CANCELLED || status === ON_HOLD) {
    return { code: 400, message: '保留・取消は専用の操作から行ってください' };
  }
  if (doc.status === CANCELLED) {
    return { code: 409, message: '取消済みの案件の状態は変更できません' };
  }
  if (doc.status === ON_HOLD) {
    return { code: 409, message: '保留中です。保留を解除してから変更してください' };
  }
  if ((status === 'RETURNED_FOR_CORRECTION' || status === 'REJECTED') && !cleanReason(reason)) {
    return { code: 400, message: status === 'REJECTED' ? '却下の理由を入力してください' : '差戻しの理由を入力してください' };
  }
  return null;
}

export const STATUS_AUDIT_ACTION = {
  APPROVED_FOR_PAYMENT: 'APPROVE',
  RETURNED_FOR_CORRECTION: 'RETURN',
  REJECTED: 'REJECT'
};
