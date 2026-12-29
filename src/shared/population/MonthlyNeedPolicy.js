/**
 * What a house uses up of a need in a month, when a month's need is not a whole number of units: units are opened whole, and what is left of the last one serves the next months. Six people
 * who burn 0.6 candle a month open one in three months out of five, never none. The same rule in Rust: `demand_of` and `consume` in distribute.rs.
 */

/** Under this a difference is the noise of decimals, not a need. */
const NOISE = 1e-9;
const PRECISION = 1e6;

/** What some people ask for in a month, without the noise of decimals (three times 0.15 is 0.45). @param {number} people @param {number} amount what each uses up @returns {number} */
export const monthlyDemandOf = (people, amount) => Math.round(people * amount * PRECISION) / PRECISION;

/**
 * What is left of a unit already opened, as the last record of the need says it; nothing before the first one.
 * @param {{ ahead?: number } | null | undefined} outcome @param {string} where
 */
export function aheadOf(outcome, where) {
  if (outcome === null || outcome === undefined) return 0;
  if (!Number.isFinite(outcome.ahead) || outcome.ahead < 0) throw new Error(`[needs] ${where} does not say what is left of the unit opened (ahead), got ${outcome.ahead}`);
  return outcome.ahead;
}

/** The whole units to open this month. @param {{ demand: number, ahead: number }} need @returns {number} */
export const unitsToOpen = ({ demand, ahead }) => Math.max(0, Math.ceil(demand - ahead - NOISE));

/** What is left of the last unit once the month is served: always less than one; nothing when units were missing. @param {{ demand: number, ahead: number, taken: number }} month @returns {number} */
export const aheadAfter = ({ demand, ahead, taken }) => Math.max(0, Math.round((ahead + taken - demand) * PRECISION) / PRECISION);

/** What the month really used up, against its `demand`: all of it when no unit was missing. @param {{ demand: number, taken: number, totalUnfed: number }} outcome @returns {number} */
export const usedUpOf = ({ demand, taken, totalUnfed }) => (totalUnfed === 0 ? demand : Math.min(demand, taken));
