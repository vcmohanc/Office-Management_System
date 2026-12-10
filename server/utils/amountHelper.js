import Region from '../models/Region.js';
import PostalCharge from '../models/PostalCharge.js';
import TravelCharge from '../models/TravelCharge.js';
import Option from '../models/Option.js';

const toNumber = (raw) => (typeof raw === 'string' ? Number(raw.replace(/,/g, '')) : Number(raw)) || 0;

/**
 * Route-based 上限 / 目安 for postage and travel, from the region charge tables (0 when unknown).
 */
export const getBackendExpenseLimit = async (expenseType, locations = {}) => {
  if (expenseType === 'Postage' && locations.sender && locations.recipient) {
    const sender = await Region.findOne({ name1: locations.sender });
    const recipient = await Region.findOne({ name2: locations.recipient });
    if (sender && recipient) {
      const charge = await PostalCharge.findOne({ departure: sender._id });
      if (charge && charge.charges && charge.charges.has(recipient._id.toString())) {
        return toNumber(charge.charges.get(recipient._id.toString()));
      }
    }
  }

  if ((expenseType === 'Transportation' || expenseType === 'Transportation Expenses / Flight Fare') && locations.departure && locations.destination) {
    const departure = await Region.findOne({ name1: locations.departure });
    const destination = await Region.findOne({ name2: locations.destination });
    if (departure && destination) {
      const charge = await TravelCharge.findOne({ departure: departure._id });
      if (charge && charge.charges && charge.charges.has(destination._id.toString())) {
        const rawCost = charge.charges.get(destination._id.toString());
        if (typeof rawCost === 'string' || typeof rawCost === 'number') {
          return toNumber(rawCost);
        }
        if (rawCost && typeof rawCost === 'object') {
          // The registration screens send Japanese labels (バス / 飛行機); accept English too.
          const rawMethod = locations.transport_method ? String(locations.transport_method).trim().toLowerCase() : '';
          const method = ['バス', 'bus'].includes(rawMethod) ? 'bus'
            : ['飛行機', 'flight', 'airplane', 'plane'].includes(rawMethod) ? 'flight'
            : rawMethod;
          const busRate = rawCost.bus ? toNumber(String(rawCost.bus)) : 0;
          const flightRate = rawCost.flight ? toNumber(String(rawCost.flight)) : 0;
          if (method === 'bus') return busRate;
          if (method === 'flight') return flightRate;
          return Math.max(busRate, flightRate);
        }
      }
    }
  }

  return 0;
};

/**
 * Kept for older callers: reports whether the amount is above the route-based amount.
 */
export const validateBackendExpenseAmount = async (expenseType, expenseAmount, locations) => {
  if (expenseAmount <= 0) return { isValid: true };
  const expected = await getBackendExpenseLimit(expenseType, locations);
  if (expected > 0 && expenseAmount > expected) return { isValid: false, expected };
  return { isValid: true };
};

/**
 * Whether 処理金額 = MIN(実費, 上限) applies to an expense type: the type's 「郵送費上限を適用する」 setting.
 * When the setting was never saved, only 郵便料金 (Postage) is limited.
 * Keep in sync with isExpenseLimitApplied in client/src/utils/expenseRules.js.
 */
export const isExpenseLimitApplied = async (expenseType) => {
  const opt = await Option.findOne({ type: 'ExpenseType', value: expenseType }).lean();
  if (opt && typeof opt.applyPostageLimit === 'boolean') return opt.applyPostageLimit;
  return expenseType === 'Postage';
};

/**
 * 処理金額 = MIN(実費, 上限) when the limit applies (EN spec 5); otherwise the actual cost.
 */
export const applyExpenseLimit = (actualAmount, limitAmount, applies = true) => {
  const actual = toNumber(actualAmount ?? 0);
  const limit = toNumber(limitAmount ?? 0);
  if (!applies || limit <= 0) return { actual, limit: null, processing: actual, excess: 0 };
  return { actual, limit, processing: Math.min(actual, limit), excess: Math.max(0, actual - limit) };
};

/**
 * Sets actual_amount / limit_amount / expense_amount (= 処理金額) on a validated registration,
 * lowering the total fields by the same difference. The lower of the server's and the screen's
 * limit is used (the screen also knows the prefecture rate table).
 * @param {object} data - validated request body (mutated)
 * @param {string[]} totalFields - fields that carry the case total (e.g. total_expense, final_total_amount)
 */
export const applyLimitToRegistration = async (data, totalFields) => {
  const actual = data.actual_amount != null && data.actual_amount !== '' ? Number(data.actual_amount) : Number(data.expense_amount) || 0;
  const applies = await isExpenseLimitApplied(data.expense_type);
  const serverLimit = await getBackendExpenseLimit(data.expense_type, {
    sender: data.sender,
    recipient: data.recipient,
    departure: data.departure,
    destination: data.destination,
    transport_method: data.transport_method
  });
  const clientLimit = Number(data.limit_amount) || 0;
  const limits = [serverLimit, clientLimit].filter(v => v > 0);
  const result = applyExpenseLimit(actual, limits.length ? Math.min(...limits) : 0, applies);

  const reduction = (Number(data.expense_amount) || 0) - result.processing;
  data.actual_amount = result.actual;
  data.limit_amount = result.limit;
  data.expense_amount = result.processing;
  if (reduction > 0) {
    for (const field of totalFields) {
      if (typeof data[field] === 'number') data[field] = Math.max(0, data[field] - reduction);
    }
  }
  return result;
};
