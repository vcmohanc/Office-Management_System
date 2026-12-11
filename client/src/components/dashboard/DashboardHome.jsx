import React from 'react';
import { PlusCircle, Settings, List, ChevronRight } from 'lucide-react';

// 管理者のホーム画面。資料にない集計・ダミー表示は置かず、アカウント管理への入口だけを出す。
export default function DashboardHome({ setActiveTab }) {
  return (
    <div className="max-w-2xl space-y-6">
      <h2 className="text-2xl font-bold text-[#162D50]">管理操作</h2>

      <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="divide-y divide-gray-50">
          <button
            onClick={() => setActiveTab('Admin New Registration')}
            className="w-full flex items-center gap-4 px-5 py-4 hover:bg-blue-50 transition-colors group text-left"
          >
            <div className="w-10 h-10 rounded-xl bg-[#162D50] flex items-center justify-center flex-shrink-0 shadow-sm">
              <PlusCircle className="w-5 h-5 text-white" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-gray-800">新規ユーザー登録</p>
              <p className="text-xs text-gray-400 mt-0.5">スタッフアカウントを新規作成</p>
            </div>
            <ChevronRight className="w-4 h-4 text-gray-300 flex-shrink-0" />
          </button>

          <button
            onClick={() => setActiveTab('Admin User List')}
            className="w-full flex items-center gap-4 px-5 py-4 hover:bg-indigo-50 transition-colors group text-left"
          >
            <div className="w-10 h-10 rounded-xl bg-indigo-100 flex items-center justify-center flex-shrink-0">
              <List className="w-5 h-5 text-indigo-600" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-gray-800">ユーザーアカウント管理</p>
              <p className="text-xs text-gray-400 mt-0.5">ログインアカウントの確認・編集（担当の付け外しを含む）</p>
            </div>
            <ChevronRight className="w-4 h-4 text-gray-300 flex-shrink-0" />
          </button>

          <button
            onClick={() => setActiveTab('Settings')}
            className="w-full flex items-center gap-4 px-5 py-4 hover:bg-slate-50 transition-colors group text-left"
          >
            <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center flex-shrink-0">
              <Settings className="w-5 h-5 text-slate-500" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-gray-800">アカウント設定</p>
              <p className="text-xs text-gray-400 mt-0.5">パスワードの変更</p>
            </div>
            <ChevronRight className="w-4 h-4 text-gray-300 flex-shrink-0" />
          </button>
        </div>
      </div>
    </div>
  );
}
