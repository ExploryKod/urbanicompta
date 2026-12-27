/**
 * Whether a company lives on its sales or on the city's money (docs/gameplay/FIRST_STAGES.md): over its last months, what its sales leave once the goods are paid, against what it costs to
 * run (wages, contributions, upkeep). What is missing comes out of the capital and the aids the city gave it, then of its debts. Read from the company's own lines, never stored.
 */
import { accountKeyOf } from './AccountKeyPolicy.js';
import { postingsOf } from './AccountLedgerPolicy.js';
import { isEcriture } from './EntryLegsPolicy.js';
import { COVERAGE_GOODS_ACCOUNTS, COVERAGE_MONTHS, OPERATING_AID_BOUNDS } from '../catalogs/CompanyAidCatalog.js';

/** From this share of its costs left to the city, the player is told. A first value, to tune by playing. */
export const COVERAGE_WARNING_PERCENT = 50;

/** The exceptional charges, and what is taken on a profit: they say nothing of what the company costs to run. */
const isOutsideRunning = (account) => account.startsWith('67') || account.startsWith('69');

/**
 * @param {{ entries: ReadonlyArray<object>, buildingIds: ReadonlyArray<string>, turn: number, days: number }} params `days`: the turns of a month. A month's wages are booked on the first day of
 *   the next one, so the months are counted in turns: each window of `days` turns holds one settlement and one month of trade
 * @returns {{ costs: number, margin: number, missing: number, cityPercent: number, aidBase: number } | null} euros a month, all the buildings together; `cityPercent`: the share of the costs the
 *   sales do not pay; `aidBase`: what is missing once the city's other subsidies are counted, in centimes over the `COVERAGE_MONTHS` months. Null while the company has not paid (or owed) a wage in
 *   each of the months
 */
export function companyCoverageOf({ entries, buildingIds, turn, days }) {
  const accounts = new Set(buildingIds.map((id) => accountKeyOf({ accountBuildingId: id })));
  const monthsPaid = new Set();
  let costs = 0;
  let margin = 0;
  let subsidies = 0;
  for (const entry of entries) {
    if (entry.turn > turn || entry.turn <= turn - COVERAGE_MONTHS * days || !isEcriture(entry.type) || !accounts.has(accountKeyOf(entry))) continue;
    for (const { account, debit, credit } of postingsOf(entry)) {
      if (account.startsWith('70')) margin += credit - debit;
      else if (COVERAGE_GOODS_ACCOUNTS.includes(account)) margin -= debit - credit;
      else if (account.startsWith('6') && !isOutsideRunning(account)) costs += debit - credit;
      else if (account.startsWith('74') && entry.type !== 'operating_aid_received') subsidies += credit - debit;
      if (account.startsWith('641') && debit > 0) monthsPaid.add(Math.floor((turn - entry.turn) / days));
    }
  }
  if (monthsPaid.size < COVERAGE_MONTHS) return null;
  // Goods bought and lost (food gone bad) can take the margin far below nothing: that loss is of its stock, not of what it costs to run.
  const missing = Math.min(costs, Math.max(0, costs - margin));
  const aidBase = Math.min(costs, Math.max(0, costs - margin - subsidies));
  const monthly = (centimes) => Math.round(centimes / COVERAGE_MONTHS) / 100;
  return { costs: monthly(costs), margin: monthly(margin), missing: monthly(missing), cityPercent: Math.round((missing * 100) / costs), aidBase };
}

/** @param {{ percent: number, monthlyCap: number }} aid @returns {{ percent: number, monthlyCap: number }} the same aid, once checked */
export function assertOperatingAid(aid) {
  for (const [field, { min, max }] of Object.entries(OPERATING_AID_BOUNDS)) {
    const value = aid?.[field];
    if (!Number.isInteger(value) || value < min || value > max) throw new Error(`[operating-aid] ${field} must be a whole number from ${min} to ${max}, got ${value}`);
  }
  return aid;
}

/** The month's aid, in centimes. @param {{ aidBase: number, percent: number, monthlyCap: number }} params `aidBase`: see companyCoverageOf */
export function operatingAidOf({ aidBase, percent, monthlyCap }) {
  return Math.min(monthlyCap * 100, Math.round((aidBase * percent) / (100 * COVERAGE_MONTHS)));
}

/** The inhabitants whose purchases would pay the company's costs, at what each brings it now; null when its sales leave too little to say. */
export function breakEvenPeopleOf({ costs, margin }, people) {
  if (!(margin * 10 >= costs) || !(people > 0)) return null;
  return Math.ceil((people * costs) / margin / 10) * 10;
}
