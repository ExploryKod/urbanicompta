/**
 * What each building brings the city and costs it (docs/gameplay/CITY_BUILDINGS.md), read from the city's own lines of the journal: only the money that moved. Nothing is stored.
 */
import { pcgOfJournalType } from '../../../../shared/accounting-catalog/PcgJournalCatalog.js';
import { cashChangeOfLegs, cashFlowsOfLegs, isEcriture } from './EntryLegsPolicy.js';

/** The city books the housing tax in one line for all the houses: what each one paid is on the house's own account. */
const HOUSING_TAX_OF_A_HOUSE = 'housing_tax_paid';

/** The types the chart of accounts names by their account only, or from the city's side when the building is what the screen is about. */
const LABELS = Object.freeze({
  [HOUSING_TAX_OF_A_HOUSE]: 'Taxe d’habitation',
  vat: 'TVA sur ses ventes',
  payroll_tax: 'Impôt sur le revenu',
  social_contribution: 'Cotisations sociales',
  corporate_tax_revenue: 'Impôt sur les bénéfices',
  company_capital_paid: 'Capital versé',
  shareholder_capital_paid: 'Capital versé en tant qu’actionnaire',
  operating_aid: 'Aide mensuelle',
  salary: 'Traitements des administrateurs',
  construction: 'Travaux payés par la ville',
  construction_refund: 'Travaux remboursés',
  loan_interest: 'Intérêts d’un prêt fait à la ville',
  loan_repayment: 'Prêt fait à la ville, remboursé',
});

/** @param {string} type a type of line the city books @returns {string} */
export function dealingLabelOf(type) {
  const label = LABELS[type] ?? pcgOfJournalType(type)?.plans.m57?.detail;
  if (!label) throw new Error(`[city-buildings] the city's line "${type}" has no wording for the player`);
  return label;
}

/** Money put into something that lasts (works, capital, loans) or got back from it, against what the city lives on: a building just built is not one that costs every month. */
const isInvestment = (legs) => cashFlowsOfLegs(legs).some(({ account }) => /^[12]/.test(account) || account === '775');

/**
 * @param {{ entries: ReadonlyArray<object>, turn: number, days: number, year: number }} params `days`: the turns of a month: the last `days` turns always hold one settlement and one month of trade
 * @returns {Map<string, Map<string, { type: string, investment: boolean, month: number, year: number, total: number }>>} by building then by type, in centimes, above nothing when the city is paid;
 *   `month`: the last `days` turns, `year`: the fiscal year `year`, `total`: all the journal keeps
 */
export function cityDealingsOf({ entries, turn, days, year }) {
  const byBuilding = new Map();
  for (const entry of entries) {
    if (!isEcriture(entry.type)) continue;
    const ofHouse = entry.type === HOUSING_TAX_OF_A_HOUSE;
    if (!ofHouse && (entry.accountBuildingId ?? null) !== null) continue;
    const buildingId = ofHouse ? entry.accountBuildingId : entry.buildingInstanceId ?? entry.counterpartyBuildingId;
    const change = cashChangeOfLegs(entry.legs);
    if (!buildingId || change === 0) continue;
    if (!byBuilding.has(buildingId)) byBuilding.set(buildingId, new Map());
    const types = byBuilding.get(buildingId);
    if (!types.has(entry.type)) types.set(entry.type, { type: entry.type, investment: !ofHouse && isInvestment(entry.legs), month: 0, year: 0, total: 0 });
    const dealing = types.get(entry.type);
    const received = ofHouse ? -change : change;
    dealing.total += received;
    if (entry.year === year) dealing.year += received;
    if (entry.turn > turn - days && entry.turn <= turn) dealing.month += received;
  }
  return byBuilding;
}

/** The first year the journal still holds line by line, null when no year was closed by a purge. @param {ReadonlyArray<object>} entries @returns {number | null} */
export function firstYearKept(entries) {
  const closed = entries.filter(({ type }) => type === 'year_closing').map(({ year }) => year);
  return closed.length > 0 ? Math.max(...closed) + 1 : null;
}
