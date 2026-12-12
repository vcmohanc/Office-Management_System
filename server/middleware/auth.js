import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { PAUSED_ROLES, PAUSED_ROLE_MESSAGE } from '../utils/permissions.js';

if (!process.env.JWT_SECRET) {
  throw new Error('FATAL: JWT_SECRET environment variable is not set. Server will not start.');
}

export const verifyToken = async (req, res, next) => {
  const token = req.header('Authorization');

  if (!token) return res.status(401).json({ error: 'ログインが必要です' });

  try {
    const verified = jwt.verify(token.replace('Bearer ', ''), process.env.JWT_SECRET);
    const user = await User.findById(verified.id).select('tokenVersion duties role').lean();
    if (!user || (user.tokenVersion ?? 0) !== (verified.tokenVersion ?? 0)) {
      return res.status(401).json({ error: 'セッションが無効になりました。再度ログインしてください' });
    }
    if (PAUSED_ROLES.includes(user.role)) {
      return res.status(401).json({ error: PAUSED_ROLE_MESSAGE });
    }
    // 担当（内容確認・給与処理）は DB の今の値を使う。管理者が変えたら次の操作から効く
    req.user = { ...verified, duties: user.duties || {} };
    next();
  } catch (error) {
    res.status(401).json({ error: 'ログインの有効期限が切れました。再度ログインしてください' });
  }
};

/**
 * Middleware factory — restricts access to users whose role is in `allowedRoles`.
 * Must be used AFTER verifyToken.
 * @param {...string} allowedRoles
 */
export const requireRole = (...allowedRoles) => (req, res, next) => {
  if (!req.user || !allowedRoles.includes(req.user.role)) {
    return res.status(403).json({ error: 'この操作の権限がありません' });
  }
  next();
};

/**
 * Like verifyToken but also accepts a ?token= query parameter.
 * Use this for file-serving routes where browser <a href> and <img src>
 * links cannot set an Authorization header.
 */
export const verifyFileToken = async (req, res, next) => {
  let token = (req.header('Authorization') || '').replace('Bearer ', '').trim();
  if (!token && req.query.token) token = String(req.query.token).trim();

  if (!token) return res.status(401).json({ error: 'ログインが必要です' });

  try {
    const verified = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(verified.id).select('tokenVersion role').lean();
    if (!user || (user.tokenVersion ?? 0) !== (verified.tokenVersion ?? 0)) {
      return res.status(401).json({ error: 'セッションが無効になりました。再度ログインしてください' });
    }
    if (PAUSED_ROLES.includes(user.role)) {
      return res.status(401).json({ error: PAUSED_ROLE_MESSAGE });
    }
    req.user = verified;
    next();
  } catch {
    res.status(401).json({ error: 'ログインの有効期限が切れました。再度ログインしてください' });
  }
};
