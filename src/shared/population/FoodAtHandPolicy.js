import { mealsOfLastDay } from './HouseMealPolicy.js';
import { FOOD_SAFE_DAYS, FORAGING_DAYS_AHEAD } from './MealCatalog.js';

/**
 * How long the food of the gathering and the hunting lasts if nothing more is brought back, the day under way included: what was eaten of it today and what is left. Counted over the houses
 * that live on it, since they do not share it with the others.
 * - `fullDays`: the most the gatherers set aside, the day under way included (FORAGING_DAYS_AHEAD).
 * @param {ReadonlyArray<import('./HouseMealPolicy.js').MealTable>} tables
 * @returns {{ meals: number, eaters: number, days: number, fullDays: number }}
 */
export function wildFoodOf(tables) {
  const houses = tables.map(mealsOfLastDay).filter(({ wild, kept }) => wild + kept > 0);
  const meals = houses.reduce((sum, { wild, kept }) => sum + wild + kept, 0);
  const eaters = houses.reduce((sum, { needed }) => sum + needed, 0);
  return { meals, eaters, days: eaters === 0 ? 0 : meals / eaters, fullDays: FORAGING_DAYS_AHEAD };
}

/**
 * Whether the city can feed its people now: the meals it holds and those it gathers in a day, against the inhabitants to feed.
 * - `held`: the meals in the houses, the markets and the warehouses; what the producers have not sold yet (`atProducers`) cannot be eaten: it is told apart, and not counted;
 * - `days`: how long the meals held last, the gathering helping; null when the gathering alone feeds everyone;
 * - `status`: `short` when somebody missed a meal on the last day or will on the next, `tight` when there are few days ahead, `safe` otherwise, `idle` when nobody lives here.
 * @param {{ toFeed: number, inHouses: number, inMarkets: number, inHubs: number, atProducers: number, gathered: number, missing: number }} food in meals; `gathered`: brought back on the last day; `missing`: missed that day
 */
export function foodAtHandOf(food) {
  const { toFeed, inHouses, inMarkets, inHubs, gathered, missing } = food;
  const held = inHouses + inMarkets + inHubs;
  const days = gathered >= toFeed ? null : Math.floor(held / (toFeed - gathered));
  const status = toFeed === 0 ? 'idle' : missing > 0 || held + gathered < toFeed ? 'short' : days !== null && days < FOOD_SAFE_DAYS ? 'tight' : 'safe';
  return { ...food, held, days, status };
}
