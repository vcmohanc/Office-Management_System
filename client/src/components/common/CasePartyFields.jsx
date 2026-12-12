import { TARGET_CATEGORIES, resolveCaseParties } from '../../utils/caseParties.js';
import ClientPicker from './ClientPicker.jsx';

const inputClass =
  'w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] text-sm bg-white';

/** スタッフ情報・クライアント情報から自動で入る値（入力欄にはしない） */
function AutoValue({ id, value, hint }) {
  return (
    <div id={id} className="w-full px-3 sm:px-4 py-2 border border-gray-200 rounded-md text-sm bg-gray-50 min-h-[38px] flex items-center">
      {value ? <span className="text-gray-800">{value}</span> : <span className="text-gray-400">{hint}</span>}
    </div>
  );
}

const autoHint = () => '下の「スタッフ情報」欄で選ぶと入ります';

/**
 * Rows ② 立替者 and ③ 対象区分・対象 of the case card (spec input order).
 * クライアントが立替者・対象のときは、その欄でクライアントを選ぶ（client = { value, autoFilled, workplace, onSelect }）。
 */
export default function CasePartyFields({ caseItem, index, onChange, ctx, partners = [], advancerSelect, client }) {
  const parties = resolveCaseParties(caseItem, ctx);
  const listId = `party-names-${index}`;
  const names = [ctx.staffName, ctx.userName, 'VC', ...partners.map((p) => p.partner_name)]
    .filter((n, i, all) => n && all.indexOf(n) === i);

  return (
    <>
      <datalist id={listId}>
        {names.map((n) => <option key={n} value={n} />)}
      </datalist>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 mb-4 sm:mb-6">
        {advancerSelect}
        <div>
          <label htmlFor={`payer-name-${index}`} className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">立替者</label>
          {parties.payerAuto && parties.payerKind === 'FARM' && client ? (
            <ClientPicker id={`payer-name-${index}`} partners={partners} {...client} />
          ) : parties.payerAuto ? (
            <AutoValue id={`payer-name-${index}`} value={parties.payerName} hint={autoHint(parties.payerKind)} />
          ) : (
            <input
              id={`payer-name-${index}`}
              type="text"
              list={listId}
              value={parties.payerName}
              onChange={(e) => onChange(index, 'payerName', e.target.value)}
              placeholder="立て替えた人の名前"
              className={inputClass}
            />
          )}
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 mb-4 sm:mb-6">
        <div>
          <label htmlFor={`target-category-${index}`} className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">対象区分</label>
          <select
            id={`target-category-${index}`}
            value={parties.targetCategory}
            onChange={(e) => onChange(index, 'targetCategory', e.target.value)}
            className={`${inputClass} text-gray-700`}
          >
            {TARGET_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor={`target-name-${index}`} className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">対象</label>
          {parties.targetAuto && parties.targetCategory === 'farm' && client ? (
            <ClientPicker id={`target-name-${index}`} partners={partners} {...client} />
          ) : parties.targetAuto ? (
            <AutoValue id={`target-name-${index}`} value={parties.targetName} hint={autoHint(parties.targetCategory)} />
          ) : (
            <input
              id={`target-name-${index}`}
              type="text"
              list={listId}
              value={parties.targetName}
              onChange={(e) => onChange(index, 'targetName', e.target.value)}
              placeholder="対象の名前"
              className={inputClass}
            />
          )}
        </div>
      </div>
    </>
  );
}
