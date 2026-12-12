// 権限（要件定義 1-20）。サーバーの server/utils/permissions.js と同じ表（permissions.test.js で一致を確認）。
// 画面ではボタンの出し分けだけに使う。実際の制限はサーバーが行う。

/**
 * 一旦非表示にしている画面（2026-12-12 決定：人事部門は一部だけ非表示）。
 * スタッフ登録・スタッフ一覧・配属先は、タイムカード CSV の取込ができるまで残す。戻すときはここから外す。
 * hr ロールのログインはサーバー（server/utils/permissions.js の PAUSED_ROLES）で止めている。
 */
export const HIDDEN_TABS = ['人事部門', 'Visa Management', 'Resignation'];

export const DUTIES = {
  reviewer: '内容確認',
  payroll: '給与処理'
};

export const PERMISSIONS = {
  VIEW_RECORDS: { label: '案件の閲覧', roles: ['admin', 'support'], duties: ['reviewer', 'payroll'] },
  CREATE_RECORD: { label: '新規登録', roles: ['support'], duties: ['reviewer'] },
  CREATE_STAFF_CLAIM: { label: 'スタッフ経費精算の申請', roles: ['support'], duties: [] },
  EDIT_RECORD: { label: '案件の編集', roles: ['admin', 'support'], duties: ['reviewer'] },
  REVIEW_RECORD: { label: '差戻し・却下・承認', roles: ['admin'], duties: ['reviewer'] },
  HOLD_RECORD: { label: '保留・保留解除', roles: ['admin'], duties: ['reviewer', 'payroll'] },
  CANCEL_RECORD: { label: '取消', roles: ['admin', 'support'], duties: ['reviewer'] },
  DELETE_RECORD: { label: '削除（申請中のみ）', roles: ['admin'], duties: [] },
  VIEW_PROCESSING: { label: '処理一覧・立替一覧の閲覧', roles: ['admin'], duties: ['reviewer', 'payroll'] },
  UPDATE_PROCESSING: { label: '精算・回収の処理の更新', roles: ['admin'], duties: ['payroll'] },
  EDIT_RESIGNATION: { label: '退職時の天引き', roles: ['admin', 'hr'], duties: ['payroll'] },
  EXPORT_CSV: { label: 'CSV出力', roles: ['admin'], duties: ['reviewer', 'payroll'] }
};

/** account の担当。未設定の担当は「持っている」とみなす */
export function dutiesOf(user) {
  if (user?.role !== 'account') return [];
  const d = user.duties || {};
  return Object.keys(DUTIES).filter(key => d[key] !== false);
}

export function can(user, action) {
  const rule = PERMISSIONS[action];
  if (!rule || !user?.role) return false;
  if (rule.roles.includes(user.role)) return true;
  const duties = dutiesOf(user);
  return rule.duties.some(d => duties.includes(d));
}

/** ログイン中のユーザー（localStorage） */
export function currentUser() {
  try {
    return JSON.parse(localStorage.getItem('user')) || null;
  } catch {
    return null;
  }
}

/** ログイン中のユーザーがその操作をできるか */
export const canDo = (action) => can(currentUser(), action);
