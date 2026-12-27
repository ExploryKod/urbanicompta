import { FORAGER_DAILY_PORTIONS, FORAGING_MIN_WORK_PERCENT, PORTIONS_PER_MEAL } from './MealCatalog.js';
import { portionsIn, workPercentOf } from './HouseMealPolicy.js';

/**
 * How the gathering and the hunting of a house go, as the player reads it:
 * - `status`: `nobody` gathers, `nothing` is left to take in reach in this season, too few (`short`) or `enough` of them for the people to feed;
 * - `perDay`: the meals they can bring back in a day, their hunger counted; `brought`: those of the last day;
 * - `needed`: how many gatherers in the same shape would feed everybody.
 * @param {{ table: import('./HouseMealPolicy.js').MealTable | null, foragers: number, toFeed: number, inReach: Record<string, number> }} house `inReach`: the baskets around it, by kind
 */
export function gatheringOf({ table, foragers, toFeed, inReach }) {
  const each = (FORAGER_DAILY_PORTIONS * Math.max(FORAGING_MIN_WORK_PERCENT, workPercentOf(table))) / 100;
  const perDay = Math.floor(each * foragers) / PORTIONS_PER_MEAL;
  const none = portionsIn(inReach) === 0 && portionsIn(table?.onTheWay ?? {}) === 0;
  const status = foragers === 0 ? 'nobody' : none ? 'nothing' : perDay < toFeed ? 'short' : 'enough';
  return { status, foragers, toFeed, perDay, brought: portionsIn(table?.brought ?? {}) / PORTIONS_PER_MEAL, needed: Math.ceil((toFeed * PORTIONS_PER_MEAL) / each) };
}
