import { FORAGER_PORTIONS_BY_DIFFICULTY, FORAGING_MIN_WORK_PERCENT, PORTIONS_PER_MEAL } from './MealCatalog.js';
import { portionsIn, workPercentOf } from './HouseMealPolicy.js';

/** What a well-fed gatherer brings back in a day, in portions. @param {string} difficulty the level of the game (difficulty.js) @returns {number} */
export function foragerPortionsOf(difficulty) {
  if (!Object.hasOwn(FORAGER_PORTIONS_BY_DIFFICULTY, difficulty)) throw new Error(`[meals] the difficulty "${difficulty}" does not say what a gatherer brings back`);
  return FORAGER_PORTIONS_BY_DIFFICULTY[difficulty];
}

/** How many well-fed gatherers it takes to feed so many people. @param {number} people @param {number} foragerPortions `foragerPortionsOf` */
export const gatherersFor = (people, foragerPortions) => Math.ceil((people * PORTIONS_PER_MEAL) / foragerPortions);

/** How many it takes to bring back more than the day's meals, which goes to the common reserve; it may be more than there are people. @param {number} people @param {number} foragerPortions */
export const gatherersForSurplus = (people, foragerPortions) => Math.floor((people * PORTIONS_PER_MEAL) / foragerPortions) + 1;

/**
 * How the gathering and the hunting of a house go, as the player reads it:
 * - `status`: `nobody` gathers, `nothing` is left to take in reach in this season, too few (`short`) or `enough` of them for the people to feed;
 * - `perDay`: the meals they can bring back in a day, their hunger counted; `brought`: those of the last day;
 * - `needed`: how many gatherers in the same shape would feed everybody.
 * @param {{ table: import('./HouseMealPolicy.js').MealTable | null, foragers: number, toFeed: number, inReach: Record<string, number>, foragerPortions: number }} house `inReach`: the baskets around it, by kind; `foragerPortions`: `foragerPortionsOf`
 */
export function gatheringOf({ table, foragers, toFeed, inReach, foragerPortions }) {
  const each = (foragerPortions * Math.max(FORAGING_MIN_WORK_PERCENT, workPercentOf(table))) / 100;
  const perDay = Math.floor(each * foragers) / PORTIONS_PER_MEAL;
  const none = portionsIn(inReach) === 0 && portionsIn(table?.onTheWay ?? {}) === 0;
  const status = foragers === 0 ? 'nobody' : none ? 'nothing' : perDay < toFeed ? 'short' : 'enough';
  return { status, foragers, toFeed, perDay, brought: portionsIn(table?.brought ?? {}) / PORTIONS_PER_MEAL, needed: Math.ceil((toFeed * PORTIONS_PER_MEAL) / each) };
}
