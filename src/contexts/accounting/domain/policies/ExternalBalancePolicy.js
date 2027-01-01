/**
 * What comes into the city and what leaves it for good: the State, the inhabitants and the companies together (docs/gameplay/PLAN_CITY_ECONOMY.plan.md). An aid, a wage or a tax only moves money
 * from one account of the city to another; what tells whether the city can live is this balance, not the Treasury's.
 *
 * It is READ from the journal, a sum of what each type of écriture moved of the cash of every account (LegsFold.cashByType), and written nowhere. A payment inside the city has two sides that cancel
 * out, so a group may hold both: what is left of it is what went to nobody of the city (a road paid to craftsmen from outside, the upkeep the construction yards had no hands for).
 */

import { JOURNAL_PREFIXES, JOURNAL_TYPES, hasCounterpart, isOperationDiverse } from '../../../../shared/accounting-catalog/PcgJournalCatalog.js';

/** @type {ReadonlyArray<{ id: string, types?: ReadonlyArray<string>, prefixes?: ReadonlyArray<string> }>} */
const GROUPS = Object.freeze([
  { id: 'exports', prefixes: ['abroad_sale_'] },
  { id: 'imports', prefixes: ['import_', 'freight_'] },
  // Who bears an upkeep, the State's share of it, and what the construction yards were paid to do it.
  { id: 'upkeep', types: ['maintenance', 'subsidy_housing', 'subsidy_housing_received', 'upkeep_revenue', 'exceptional_expenses'] },
  // What is bought and sold in the city cancels out, a site's works and goods included: what is left is what was built by nobody of the city.
  {
    id: 'construction',
    types: [
      'construction', 'construction_refund', 'construction_subsidy', 'house_works', 'works_revenue',
      'producer_purchase', 'material_purchase', 'consumer_purchase', 'producer_revenue', 'service_purchase', 'service_sales', 'vat',
    ],
  },
  { id: 'people', types: ['immigration_fortune', 'immigration_nest_egg', 'emigration_transfer'] },
  // A bank of the city receives what its customers pay it: what is left went to a partner city.
  { id: 'interest', types: ['loan_interest', 'loan_arrears_interest_paid', 'loan_interest_received'] },
  { id: 'others', types: ['benefactor_gift', 'diplomatic_gift', 'diplomatic_mission', 'commercial_route', 'contribution', 'liquidation_stock_sale'] },
]);

/** What a partner city lent and got back: money that comes in or leaves, and neither a gain nor a loss. */
const LOAN_TYPES = Object.freeze(['loan_capital', 'loan_repayment', 'loan_capital_lent', 'loan_repayment_received']);

/** Money with no other side that is no exchange with the outside: the founding endowment, created by the city's own central bank. */
const NOT_EXTERNAL = Object.freeze(['capital_funds']);

export const EXTERNAL_GROUPS = Object.freeze(GROUPS.map(({ id }) => id));

const groupOf = (type) => GROUPS.find(({ types = [], prefixes = [] }) => types.includes(type) || prefixes.some((prefix) => type.startsWith(prefix)))?.id ?? null;

// A type no account of the city books the other side of is money from outside or for it: left out of the groups, the balance would be wrong. The module does not load.
const missing = [...JOURNAL_TYPES, ...JOURNAL_PREFIXES].filter((type) => !isOperationDiverse(type) && !hasCounterpart(type) && !NOT_EXTERNAL.includes(type) && groupOf(type) === null);
if (missing.length > 0) throw new Error(`[external-balance] types with no other side that are in no group: ${missing.join(', ')}`);

/**
 * @param {Map<string, number>} cashByType what each type moved of the cash of every account of the city, in centimes (below nothing: paid out)
 * @returns {{ groups: Record<string, number>, received: number, spent: number, net: number, borrowed: number }} centimes. `groups`: signed; `received` and `spent`: the groups that brought money
 *   and those that cost some, both above nothing; `borrowed`: what partner cities lent, less what was given back, apart from `net`
 */
export function externalBalanceOf(cashByType) {
  const groups = Object.fromEntries(EXTERNAL_GROUPS.map((id) => [id, 0]));
  let borrowed = 0;
  for (const [type, centimes] of cashByType) {
    const group = groupOf(type);
    if (group) groups[group] += centimes;
    else if (LOAN_TYPES.includes(type)) borrowed += centimes;
  }
  const amounts = Object.values(groups);
  const received = amounts.filter((amount) => amount > 0).reduce((sum, amount) => sum + amount, 0);
  const spent = -amounts.filter((amount) => amount < 0).reduce((sum, amount) => sum + amount, 0);
  return { groups, received, spent, net: received - spent, borrowed };
}
