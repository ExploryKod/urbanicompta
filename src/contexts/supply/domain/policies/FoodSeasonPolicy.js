import { MONTHS_PER_SEASON, SEASON_IDS, monthNumberOf } from '../../../../shared/time/TimeCalendar.js';

/**
 * What the hamlet took from nature and from its fields, season by season: the history the « Cycles » screen reads. A season is counted from the first one of the game, so that a winter that
 * straddles two years is one season.
 *
 * @typedef {object} FoodSeason
 * @property {string} hamletId
 * @property {number} seasonNumber
 * @property {number} lastTurn the last day counted
 * @property {number} days how many days it counts
 * @property {Record<string, number>} brought the portions brought back, by wild food
 * @property {Record<string, number>} troubles how many days each trouble lasted (GATHERING_TROUBLES)
 * @property {number} missing the meals people went without
 * @property {Record<string, { year: number, count: number, gave: number, days: number, full: number }>} fields the harvests brought in, by type of field: `count` fields gave `gave` baskets,
 *   with `days` days of work over the `full` ones of a whole crew
 */

/** What can go wrong with the gathering of a day, the gravest first: only the first that holds is counted, but the illness, which adds to the others. */
export const GATHERING_TROUBLES = Object.freeze(['nobody', 'nothing', 'short', 'sick']);

/** @param {{ year: number, monthIndex: number }} date @returns {number} 0 for the winter the game opens in */
export const seasonNumberOf = (date) => Math.floor(monthNumberOf(date) / MONTHS_PER_SEASON);

/** @param {number} seasonNumber @returns {{ season: string, year: number }} the season's id, and the year it began in (the winter the game opens in began the year 0) */
export function seasonOfNumber(seasonNumber) {
  const season = SEASON_IDS[(seasonNumber + SEASON_IDS.length - 1) % SEASON_IDS.length];
  return { season, year: season === 'winter' ? Math.max(0, seasonNumber / SEASON_IDS.length - 1) : Math.floor(seasonNumber / SEASON_IDS.length) };
}

/** @param {{ brought: Record<string, number>, foragers: number, idle: number, missing: number, sick: number }} day @returns {string[]} */
export function troublesOf({ brought, foragers, idle, missing, sick }) {
  const none = Object.values(brought).every((portions) => portions === 0);
  const found = foragers === 0 ? 'nobody' : none && idle === foragers ? 'nothing' : missing > 0 ? 'short' : null;
  return [...(found ? [found] : []), ...(sick > 0 ? ['sick'] : [])];
}

const added = (sums, more) => Object.entries(more).reduce((all, [key, count]) => ({ ...all, [key]: (all[key] ?? 0) + count }), { ...sums });

/**
 * A day more in its season. A day already counted is not counted twice.
 * @param {FoodSeason | null} season
 * @param {{ hamletId: string, turn: number, year: number, monthIndex: number, brought: Record<string, number>, foragers: number, idle: number, missing: number, sick: number, harvests: FoodSeason['fields'] }} day
 * @returns {FoodSeason | null} null when there is nothing to write
 */
export function withDay(season, { hamletId, turn, year, monthIndex, harvests, ...day }) {
  if (season && season.lastTurn >= turn) return null;
  const before = season ?? { hamletId, seasonNumber: seasonNumberOf({ year, monthIndex }), days: 0, brought: {}, troubles: {}, missing: 0, fields: {} };
  return {
    ...before,
    lastTurn: turn,
    days: before.days + 1,
    brought: added(before.brought, day.brought),
    troubles: added(before.troubles, Object.fromEntries(troublesOf(day).map((trouble) => [trouble, 1]))),
    missing: before.missing + day.missing,
    fields: { ...before.fields, ...harvests },
  };
}
