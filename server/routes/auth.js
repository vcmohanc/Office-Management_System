import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { rateLimit } from 'express-rate-limit';
import User from '../models/User.js';
import { verifyToken, requireRole } from '../middleware/auth.js';
import { normalizeDuties, PAUSED_ROLES, PAUSED_ROLE_MESSAGE } from '../utils/permissions.js';


const router = express.Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  limit: 15, // Max 15 attempts per IP per 15 mins
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'ログインの試行回数が上限を超えました。15分後に再度お試しください。' }
});

// Register (admin and hr — hr can only create non-admin roles like support)
router.post('/register', authLimiter, verifyToken, requireRole('admin', 'hr'), async (req, res) => {
  try {
    const { username, password, role, assignedPartners, assignedBranches, users } = req.body;

    // Security guard: HR users cannot create 'admin' accounts
    const targetRole = role || 'support';
    if (req.user.role === 'hr' && targetRole === 'admin') {
      return res.status(403).json({ error: '人事部門は管理者アカウントを作成できません' });
    }

    const cleanPartners = Array.isArray(assignedPartners) ? assignedPartners.filter(Boolean) : [];
    const cleanBranches = Array.isArray(assignedBranches) ? assignedBranches.filter(Boolean) : [];

    // Support batch multiple user registration
    if (Array.isArray(users) && users.length > 0) {
      if (users.length > 50) {
        return res.status(400).json({ error: '一度に登録できるユーザーは50名までです' });
      }

      // Validate each user entry
      const usernames = [];
      for (let i = 0; i < users.length; i++) {
        const u = users[i];
        if (!u.username || typeof u.username !== 'string' || u.username.trim().length < 3) {
          return res.status(400).json({ error: `${i + 1}人目: ユーザー名は3文字以上で入力してください` });
        }
        if (!u.password || typeof u.password !== 'string' || u.password.length < 8) {
          return res.status(400).json({ error: `${i + 1}人目（${u.username}）: パスワードは8文字以上で入力してください` });
        }
        const trimmed = u.username.trim();
        if (usernames.includes(trimmed)) {
          return res.status(400).json({ error: `リクエスト内でユーザー名が重複しています: 「${trimmed}」` });
        }
        usernames.push(trimmed);
      }

      // Check existing usernames in database
      const existingUsers = await User.find({ username: { $in: usernames } }).select('username').lean();
      if (existingUsers.length > 0) {
        return res.status(400).json({ 
          error: `既に使用されているユーザー名があります: ${existingUsers.map(u => u.username).join(', ')}` 
        });
      }

      const salt = await bcrypt.genSalt(10);
      const createdDocs = [];
      for (const u of users) {
        const hashedPassword = await bcrypt.hash(u.password, salt);
        createdDocs.push({
          username: u.username.trim(),
          password: hashedPassword,
          role: targetRole,
          assignedPartners: cleanPartners,
          assignedBranches: cleanBranches
        });
      }

      const inserted = await User.insertMany(createdDocs);
      console.info(`[SECURITY AUDIT] ${inserted.length} user(s) registered (role: ${targetRole}) by ${req.user.role} "${req.user?.username}"`);
      return res.status(201).json({ 
        message: `${inserted.length}名のアカウントを正常に一括登録しました！`, 
        count: inserted.length,
        users: inserted.map(u => ({ id: u._id, username: u.username, role: u.role }))
      });
    }

    // Single user registration
    if (!username || typeof username !== 'string' || username.trim().length < 3) {
      return res.status(400).json({ error: 'ユーザー名は3文字以上で入力してください' });
    }
    if (!password || typeof password !== 'string' || password.length < 8) {
      return res.status(400).json({ error: 'パスワードは8文字以上で入力してください' });
    }

    const existingUser = await User.findOne({ username: username.trim() });
    if (existingUser) {
      return res.status(400).json({ error: 'このユーザー名は既に使用されています' });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    const newUser = new User({ 
      username: username.trim(), 
      password: hashedPassword,
      role: targetRole,
      assignedPartners: cleanPartners,
      assignedBranches: cleanBranches
    });
    await newUser.save();

    console.info(`[SECURITY AUDIT] New user registered: "${username}" (role: ${newUser.role}) by ${req.user.role} "${req.user?.username}"`);
    res.status(201).json({ message: 'ユーザーを登録しました', user: newUser });
  } catch (error) {
    console.error('Server Error:', error);
    res.status(500).json({ error: 'サーバーエラーが発生しました' });
  }
});

// Login
router.post('/login', authLimiter, async (req, res) => {
  // Fail fast if MongoDB is not yet connected — avoids hanging the request
  // until serverSelectionTimeoutMS and causing proxy 504 errors
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({ error: 'データベースに接続中です。数秒後に再度お試しください。' });
  }

  try {
    const { username, password } = req.body;
    if (!username || typeof username !== 'string' || !password || typeof password !== 'string') {
      return res.status(400).json({ error: 'ユーザー名とパスワードを入力してください' });
    }

    const user = await User.findOne({ username });
    if (!user) {
      console.warn(`[SECURITY ALERT] Failed login attempt: unknown username "${username}" from IP: ${req.ip}`);
      return res.status(400).json({ error: 'ユーザー名またはパスワードが正しくありません' });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      console.warn(`[SECURITY ALERT] Failed login attempt: incorrect password for user "${username}" from IP: ${req.ip}`);
      return res.status(400).json({ error: 'ユーザー名またはパスワードが正しくありません' });
    }

    if (PAUSED_ROLES.includes(user.role)) {
      return res.status(403).json({ error: PAUSED_ROLE_MESSAGE });
    }

    const token = jwt.sign(
      { 
        id: user._id, 
        role: user.role, 
        username: user.username, 
        tokenVersion: user.tokenVersion,
        assignedPartners: user.assignedPartners || [],
        assignedBranches: user.assignedBranches || []
      },
      process.env.JWT_SECRET,
      { expiresIn: '1d' }
    );

    console.info(`[SECURITY AUDIT] Successful login: user "${user.username}" (role: ${user.role}) from IP: ${req.ip}`);
    res.json({ 
      token, 
      user: { 
        id: user._id,
        username: user.username, 
        role: user.role,
        duties: user.duties || {},
        assignedPartners: user.assignedPartners || [],
        assignedBranches: user.assignedBranches || []
      } 
    });
  } catch (error) {
    console.error('Server Error:', error);
    res.status(500).json({ error: 'サーバーエラーが発生しました' });
  }
});

// Get Current User (Token Validation)
router.get('/me', verifyToken, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('-password');
    if (!user) {
      return res.status(404).json({ error: 'ユーザーが見つかりません' });
    }
    res.json({ user });
  } catch (error) {
    console.error('Server Error:', error);
    res.status(500).json({ error: 'サーバーエラーが発生しました' });
  }
});

// Update Password
router.put('/update-password', verifyToken, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 8) {
      return res.status(400).json({ error: '新しいパスワードは8文字以上で入力してください' });
    }

    const user = await User.findById(req.user.id);

    if (!user) {
      return res.status(404).json({ error: 'ユーザーが見つかりません' });
    }

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) {
      return res.status(400).json({ error: '現在のパスワードが正しくありません' });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);

    user.password = hashedPassword;
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();

    res.json({ message: 'パスワードを更新しました' });
  } catch (error) {
    console.error('Server Error:', error);
    res.status(500).json({ error: 'サーバーエラーが発生しました' });
  }
});

// Get all users (admin gets all, HR gets support users only)
router.get('/users', verifyToken, requireRole('admin', 'hr'), async (req, res) => {
  try {
    const query = req.user.role === 'hr' ? { role: 'support' } : {};
    const users = await User.find(query, '-password').sort({ createdAt: -1 });
    res.json(users);
  } catch (error) {
    console.error('Server Error:', error);
    res.status(500).json({ error: 'サーバーエラーが発生しました' });
  }
});

// Update user details
// Rules:
//   - Admin  → can edit any user (username, role, password, assignedPartners, assignedBranches)
//   - HR     → can edit support users (username, password, assignedPartners, assignedBranches)
//   - Self   → can edit own username/password only (role change blocked)
//   - Other  → 403
router.put('/users/:id', verifyToken, async (req, res) => {
  try {
    const isAdmin = req.user.role === 'admin';
    const isHR    = req.user.role === 'hr';
    const isSelf  = req.user.id === req.params.id;

    const targetUser = await User.findById(req.params.id);
    if (!targetUser) {
      return res.status(404).json({ error: 'ユーザーが見つかりません' });
    }

    const canHREdit = isHR && targetUser.role === 'support';

    // Non-admins and non-HR (or HR touching non-support) can only touch their own account
    if (!isAdmin && !isSelf && !canHREdit) {
      return res.status(403).json({ error: 'この操作の権限がありません' });
    }

    const { username, role, password, assignedPartners, assignedBranches } = req.body;
    const duties = normalizeDuties(req.body.duties);
    if (req.body.duties !== undefined && !isAdmin) {
      return res.status(403).json({ error: '担当業務を変更できるのは管理者のみです' });
    }

    // Prevent role escalation by non-admins
    if (role && !isAdmin) {
      return res.status(403).json({ error: '権限区分を変更できるのは管理者のみです' });
    }

    // Username uniqueness check (exclude the target user)
    if (username) {
      const existingUser = await User.findOne({ username: username.trim(), _id: { $ne: req.params.id } });
      if (existingUser) {
        return res.status(400).json({ error: 'このユーザー名は既に使用されています' });
      }
    }

    const canManagePartners = isAdmin || canHREdit;

    // Build the update payload — only include fields that were actually sent
    const updateFields = {
      ...(username && { username: username.trim() }),
      ...(role && isAdmin && { role }),   // role only settable by admin
      ...(duties && isAdmin && Object.fromEntries(Object.entries(duties).map(([k, v]) => [`duties.${k}`, v]))), // 担当は admin だけ
      ...(assignedPartners !== undefined && canManagePartners && { 
        assignedPartners: Array.isArray(assignedPartners) ? assignedPartners.filter(Boolean) : [] 
      }),
      ...(assignedBranches !== undefined && canManagePartners && { 
        assignedBranches: Array.isArray(assignedBranches) ? assignedBranches.filter(Boolean) : [] 
      }),
    };

    let incFields = {};
    if (password) {
      if (!password || password.length < 8) {
        return res.status(400).json({ error: 'パスワードは8文字以上で入力してください' });
      }
      const salt = await bcrypt.genSalt(10);
      updateFields.password = await bcrypt.hash(password, salt);
      incFields.tokenVersion = 1;
    }

    if (Object.keys(updateFields).length === 0) {
      return res.status(400).json({ error: '更新する項目がありません' });
    }

    const updateOp = { $set: updateFields };
    if (Object.keys(incFields).length > 0) updateOp.$inc = incFields;

    const updatedUser = await User.findByIdAndUpdate(
      req.params.id,
      updateOp,
      { new: true, select: '-password' }
    );

    res.json(updatedUser);
  } catch (error) {
    console.error('Server Error:', error);
    res.status(500).json({ error: 'サーバーエラーが発生しました' });
  }
});

// Delete user (admin can delete any non-self, HR can only delete support users)
router.delete('/users/:id', verifyToken, requireRole('admin', 'hr'), async (req, res) => {
  try {
    const targetUser = await User.findById(req.params.id);
    if (!targetUser) {
      return res.status(404).json({ error: 'ユーザーが見つかりません' });
    }

    if (req.user.id === targetUser._id.toString()) {
      return res.status(400).json({ error: '自分のアカウントは削除できません' });
    }

    if (req.user.role === 'hr' && targetUser.role !== 'support') {
      return res.status(403).json({ error: '人事部門が削除できるのはサポート部門のユーザーのみです' });
    }

    await User.findByIdAndDelete(req.params.id);
    console.info(`[SECURITY AUDIT] User deleted: "${targetUser.username}" (role: ${targetUser.role}) by ${req.user.role} "${req.user.username}"`);
    res.json({ message: 'ユーザーを削除しました', id: req.params.id });
  } catch (error) {
    console.error('Server Error:', error);
    res.status(500).json({ error: 'サーバーエラーが発生しました' });
  }
});


export default router;
