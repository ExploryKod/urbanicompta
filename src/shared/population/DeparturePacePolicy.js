import { DISTRESS_SPEEDS, MAX_RELIEF_PERCENT, PATIENCE_BY_DIFFICULTY } from './DepartureCauseCatalog.js';

/**
 * How fast people lose patience (RunDepartures.js, and `housing.rs` on the server). Alone, a distress wears their patience one day a day. Several at once wear it faster, from the day they
 * are together: what has already passed is not counted again. An unemployment benefit slows it. Whole numbers, in percent of a day, so that both sides find the same figures.
 */

/** The percent of a day a day of distress counts for. @param {number} active how many distresses the house is in @param {number} relief what the benefits spare, in percent */
export function distressRate(active, relief) {
  if (!Number.isInteger(active) || active < 1) throw new Error(`[departure] a house in distress is in one distress at least, got ${active}`);
  if (!Number.isInteger(relief) || relief < 0) throw new Error(`[departure] what the benefits spare is a whole percent, got ${relief}`);
  const speed = DISTRESS_SPEEDS[Math.min(active, DISTRESS_SPEEDS.length) - 1];
  return Math.floor((speed * (100 - Math.min(relief, MAX_RELIEF_PERCENT))) / 100);
}

/**
 * What a distress counts for beyond its days, after one more day at `rate`: never more than if the house had been at that rate from the start, so that a distress that ends gives time back.
 * @param {number} extra before that day, in percent of a day @param {number} count the days it has lasted @param {number} rate @returns {number}
 */
export function strainAfter(extra, count, rate) {
  const step = rate - 100;
  return step >= 0 ? Math.min(extra + step, count * step) : Math.max(extra + step, count * step);
}

/** The days left before people leave, 0 when they do. @param {{ count: number, extra: number, limit: number, rate: number }} distress `limit`: in percent of a day */
export const daysBeforeLeaving = ({ count, extra, limit, rate }) => Math.max(0, Math.ceil((limit - count * 100 - extra) / rate));

/** How patient people are, in percent. @param {string} difficulty an id of difficulty.js */
export function patienceOf(difficulty) {
  if (!Object.hasOwn(PATIENCE_BY_DIFFICULTY, difficulty)) throw new Error(`[departure] the difficulty "${difficulty}" does not say how patient people are (PATIENCE_BY_DIFFICULTY)`);
  return PATIENCE_BY_DIFFICULTY[difficulty];
}
