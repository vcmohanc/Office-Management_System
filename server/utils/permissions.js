// 権限（要件定義 1-20）を1か所にまとめる。設計：docs/処理側_設計案.md §6
// 画面側は client/src/utils/permissions.js に同じ表を持つ（テストで一致を確認している）。
//
// 仕様の権限区分と今のロールの対応：
//   申請者                → support
//   内容確認者            → account（担当「内容確認」）
//   経理・給与処理担当者  → account（担当「給与処理」）
//   システム管理者        → admin
// account のユーザーは最初は両方の担当を持ち、管理者がユーザーごとに外せる（User.duties）。
// hr は退職時の天引き欄だけを扱える。

/**
 * 一時的に使用を止めているロール（2026-12-12 決定：人事部門は一旦非表示）。
 * ログインできず、今あるログインも次の操作で切れる。戻すときはここから外す。
 */
export const PAUSED_ROLES = ['hr'];
export const PAUSED_ROLE_MESSAGE = '人事部門のアカウントは現在使用を停止しています';

/** account が持てる担当 */
export const DUTIES = {
  reviewer: '内容確認',
  payroll: '給与処理'
};

/**
 * 操作ごとに、できるロール・担当。
 * roles：そのロールなら誰でもできる / duties：account のうち、どれかの担当を持つ人ができる
 */
export const PERMISSIONS = {
  VIEW_RECORDS: { label: '案件の閲覧', roles: ['admin', 'support'], duties: ['reviewer', 'payroll'] }, // support は自分の分だけ（各ルートで絞る）
  CREATE_RECORD: { label: '新規登録', roles: ['support'], duties: ['reviewer'] },
  CREATE_STAFF_CLAIM: { label: 'スタッフ経費精算の申請', roles: ['support'], duties: [] },
  EDIT_RECORD: { label: '案件の編集', roles: ['admin', 'support'], duties: ['reviewer'] }, // support は自分の承認前の分だけ
  REVIEW_RECORD: { label: '差戻し・却下・承認', roles: ['admin'], duties: ['reviewer'] },
  HOLD_RECORD: { label: '保留・保留解除', roles: ['admin'], duties: ['reviewer', 'payroll'] },
  CANCEL_RECORD: { label: '取消', roles: ['admin', 'support'], duties: ['reviewer'] }, // support は自分の承認前の分だけ
  DELETE_RECORD: { label: '削除（申請中のみ）', roles: ['admin'], duties: [] },
  VIEW_PROCESSING: { label: '処理一覧・立替一覧の閲覧', roles: ['admin'], duties: ['reviewer', 'payroll'] },
  UPDATE_PROCESSING: { label: '精算・回収の処理の更新', roles: ['admin'], duties: ['payroll'] },
  EDIT_RESIGNATION: { label: '退職時の天引き', roles: ['admin', 'hr'], duties: ['payroll'] },
  EXPORT_CSV: { label: 'CSV出力', roles: ['admin'], duties: ['reviewer', 'payroll'] }
};

/** ユーザーが持つ担当。account 以外は空。未設定の担当は「持っている」とみなす（今までの動きを変えない） */
export function dutiesOf(user) {
  if (user?.role !== 'account') return [];
  const d = user.duties || {};
  return Object.keys(DUTIES).filter(key => d[key] !== false);
}

/** その操作ができるか */
export function can(user, action) {
  const rule = PERMISSIONS[action];
  if (!rule || !user?.role) return false;
  if (rule.roles.includes(user.role)) return true;
  const duties = dutiesOf(user);
  return rule.duties.some(d => duties.includes(d));
}

/** ルートの入口で使う。verifyToken の後に置く（req.user.duties は verifyToken が DB から入れる） */
export const requirePermission = (action) => (req, res, next) => {
  if (!can(req.user, action)) {
    const label = PERMISSIONS[action]?.label || action;
    return res.status(403).json({ error: 'この操作の権限がありません', message: `「${label}」の権限がありません` });
  }
  next();
};

/** 担当の入力（管理画面から）を正しい形にする */
export function normalizeDuties(input) {
  if (!input || typeof input !== 'object') return undefined;
  const out = {};
  for (const key of Object.keys(DUTIES)) if (typeof input[key] === 'boolean') out[key] = input[key];
  return Object.keys(out).length ? out : undefined;
}
