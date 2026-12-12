import { useState } from 'react';
import { X } from 'lucide-react';
import { workPlaceLabel, industryLabel } from '../../constants.js';

/**
 * 立替者・対象の欄で、その場でクライアントを選ぶ検索リスト（2026-12-13 決定：画面下のクライアント欄はなくした）。
 * 配属先に合うクライアントを上に出す。詳しい情報（業種・担当者・連絡先）は確認画面に出す。
 * @param {{ partners: Array, workplace?: string, value: { partnerId?: string, partnerName?: string }, autoFilled?: boolean,
 *   onSelect: (partner: object | null) => void, id?: string }} props
 */
export default function ClientPicker({ partners = [], workplace = '', value = {}, autoFilled = false, onSelect, id }) {
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);

  const matched = workplace
    ? partners.filter(p => Array.isArray(p.workplaceCategories) && p.workplaceCategories.includes(workplace))
    : [];
  const matchedIds = new Set(matched.map(p => p._id));
  const q = search.trim().toLowerCase();
  const hit = (p) => !q || String(p.partner_name || '').toLowerCase().includes(q) || industryLabel(p.industry).toLowerCase().includes(q) || String(p.industry || '').toLowerCase().includes(q);
  const list = [...matched.filter(hit), ...partners.filter(p => !matchedIds.has(p._id) && hit(p))];

  if (value.partnerId) {
    return (
      <div>
        <div id={id} className={`w-full px-3 sm:px-4 py-2 border rounded-md text-sm min-h-[38px] flex items-center justify-between gap-2 ${autoFilled ? 'bg-blue-50 border-blue-200' : 'bg-gray-50 border-gray-300'}`}>
          <span className="text-gray-800 truncate">{value.partnerName}</span>
          <button
            type="button"
            onClick={() => { onSelect(null); setSearch(''); setOpen(true); }}
            className="shrink-0 p-0.5 text-gray-400 hover:text-gray-700 rounded"
            title="選び直す"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {autoFilled && <p className="text-xs text-blue-600 mt-1">配属先「{workPlaceLabel(workplace)}」から自動で選びました。違うときは × で選び直してください。</p>}
      </div>
    );
  }

  return (
    <div className="relative">
      <input
        id={id}
        type="text"
        value={search}
        placeholder="クライアントを検索して選ぶ"
        onFocus={() => setOpen(true)}
        onChange={(e) => { setSearch(e.target.value); setOpen(true); }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        className="w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] text-sm bg-white"
      />
      {open && (
        <div className="absolute z-20 w-full bg-white border border-gray-200 rounded-md shadow-lg mt-1 max-h-60 overflow-y-auto">
          {matched.length > 0 && !q && (
            <div className="px-3 py-1.5 bg-blue-50 border-b border-blue-100 text-xs text-blue-600 font-semibold">
              配属先「{workPlaceLabel(workplace)}」に合うクライアント（{matched.length}社）
            </div>
          )}
          {list.length === 0 ? (
            <div className="px-4 py-3 text-sm text-gray-400">クライアントが見つかりません</div>
          ) : list.map(p => (
            <button
              key={p._id}
              type="button"
              onMouseDown={() => { onSelect(p); setSearch(''); setOpen(false); }}
              className={`w-full text-left px-4 py-2.5 border-b border-gray-100 last:border-0 ${matchedIds.has(p._id) ? 'bg-blue-50/40 hover:bg-blue-50' : 'hover:bg-gray-50'}`}
            >
              <p className="text-sm font-medium text-gray-800">{p.partner_name}</p>
              {p.industry && <p className="text-xs text-gray-400 mt-0.5">{industryLabel(p.industry)}</p>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
