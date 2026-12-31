/**
 * The domestic product per inhabitant month after month, nominal and in purchasing power parity (HamletEconomyPolicy.js says what the product is).
 *
 * The product is read from the journal's legs, and from the digest of the years a purge closed (`closing.product`): it is never stored as a reading. What the journal cannot say of a
 * past month, how many people lived there and how the prices compared, is written on the month's last day (an EconomyReading): a month with no reading has no point, never a guess.
 *
 * A point is the product of the twelve months that end with its month, so the harvest's month does not make a jump of its own. In the first year, the months there are, brought to a year.
 */
import { MONTHS_PER_YEAR } from '../../../../shared/time/TimeCalendar.js';
import { MINIMUM_MEASURED_MONTHS, domesticProductOf } from './HamletEconomyPolicy.js';

/** @typedef {{ hamletId: string, year: number, monthIndex: number, population: number, parity: number | null, policyRate: number }} EconomyReading `parity`: the reference basket's price over its price here, null with no market;
 *   `policyRate`: the federation's rate as the hamlet lived it, which another hamlet may have lived otherwise */

/** The full months of accounts the first point needs: the economy is measured in the month that follows them, which counts as one of its own (MINIMUM_MEASURED_MONTHS). */
export const MONTHS_BEFORE_FIRST_POINT = MINIMUM_MEASURED_MONTHS - 1;

/** @param {{ year: number, monthIndex: number }} date @returns {number} the month as the fold numbers it, 0 for the game's first */
export const monthKeyOf = ({ year, monthIndex }) => year * MONTHS_PER_YEAR + monthIndex;

/**
 * @param {import('./LegsFold.js').LegsFold} fold @param {string} hamletId
 * @returns {Map<number, number>} the product of each month in centimes, by month key; the years closed by a purge included
 */
export function monthlyProductOf(fold, hamletId) {
  const products = new Map(fold.closedProductsOf(hamletId));
  fold.forEachMonthOf(hamletId, (accountKey, key, totals) => {
    products.set(key, (products.get(key) ?? 0) + domesticProductOf(new Map([[accountKey, totals]])).gdp);
  });
  return products;
}

/**
 * @param {object} params
 * @param {Map<number, number>} params.products `monthlyProductOf`
 * @param {EconomyReading[]} params.readings
 * @param {number} params.nowKey the running month: it has no point, its accounts are not in yet
 * @returns {Array<{ key: number, year: number, monthIndex: number, months: number, nominal: number | null, ppp: number | null, policyRate: number }>} the oldest first, in euros a year per inhabitant;
 *   null when nobody lived there, and for `ppp` when no market sold anything
 */
export function productHistoryOf({ products, readings, nowKey }) {
  return readings
    .map((reading) => ({ ...reading, key: monthKeyOf(reading) }))
    .filter(({ key }) => key < nowKey && key + 1 >= MONTHS_BEFORE_FIRST_POINT)
    .sort((a, b) => a.key - b.key)
    .map(({ key, year, monthIndex, population, parity, policyRate }) => {
      const months = Math.min(MONTHS_PER_YEAR, key + 1);
      let centimes = 0;
      for (let month = key - months + 1; month <= key; month += 1) centimes += products.get(month) ?? 0;
      const perInhabitant = (scale) => (population > 0 ? Math.round((centimes * MONTHS_PER_YEAR * scale) / (months * population)) / 100 : null);
      return { key, year, monthIndex, months, nominal: perInhabitant(1), ppp: parity === null ? null : perInhabitant(parity), policyRate };
    });
}
