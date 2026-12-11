import { TARGET_CATEGORIES, resolveCaseParties } from '../../utils/caseParties.js';

const inputClass =
  'w-full px-3 sm:px-4 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-[#162D50] text-sm bg-white';

/** Rows ② 立替者 and ③ 対象区分・対象 of the case card (spec input order). */
export default function CasePartyFields({ caseItem, index, onChange, ctx, partners = [], advancerSelect }) {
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
          <label htmlFor={`payer-name-${index}`} className="block text-sm font-bold text-gray-700 mb-1.5 sm:mb-2">立替者（個人・農家）</label>
          <input
            id={`payer-name-${index}`}
            type="text"
            list={listId}
            value={parties.payerName}
            onChange={(e) => onChange(index, 'payerName', e.target.value)}
            placeholder="立て替えた人・農家の名前"
            className={inputClass}
          />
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
          <input
            id={`target-name-${index}`}
            type="text"
            list={listId}
            value={parties.targetName}
            onChange={(e) => onChange(index, 'targetName', e.target.value)}
            placeholder={parties.targetCategory === 'farm' ? 'クライアント（農家）の名前' : parties.targetCategory === 'staff' ? 'スタッフの名前' : '対象の名前'}
            className={inputClass}
          />
        </div>
      </div>
    </>
  );
}
