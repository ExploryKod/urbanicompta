import { expect, test } from '@jest/globals';
import { PORTIONS_PER_MEAL } from '../../../src/shared/population/MealCatalog.js';
import { foodAtHandOf, wildFoodOf } from '../../../src/shared/population/FoodAtHandPolicy.js';

test('the food at hand is judged with what is gathered, never on the stocks alone', () => {
  const food = (changes) => foodAtHandOf({ toFeed: 6, inHouses: 0, inMarkets: 0, inHubs: 0, atProducers: 0, gathered: 0, missing: 0, ...changes });
  expect(food({})).toMatchObject({ status: 'short', days: 0 });
  // Empty stocks, but the gatherers feed everyone.
  expect(food({ gathered: 6 })).toMatchObject({ status: 'safe', days: null });
  expect(food({ inHouses: 4, gathered: 3 })).toMatchObject({ status: 'tight', held: 4, days: 1 });
  expect(food({ inHubs: 60 })).toMatchObject({ status: 'safe', days: 10 });
  // A city that lives on its farms alone, with nobody gathering; a harvest still in the farms feeds nobody yet.
  expect(food({ inHouses: 6, inMarkets: 12, inHubs: 12 })).toMatchObject({ status: 'safe', held: 30, days: 5 });
  expect(food({ atProducers: 60 })).toMatchObject({ status: 'short', held: 0 });
  // Full stocks that do not reach a house are no comfort to it.
  expect(food({ inHubs: 60, missing: 2 }).status).toBe('short');
  expect(food({ toFeed: 0 }).status).toBe('idle');
});

test('the gathering lasts as long as what was brought back, for the houses that live on it alone', () => {
  const six = Object.fromEntries(['a', 'b', 'c', 'd', 'e', 'f'].map((id) => [id, 0]));
  const meals = (count) => count * PORTIONS_PER_MEAL;
  const table = (eaten, kept) => ({ hunger: six, eaten: eaten ? { fish: meals(eaten) } : {}, fresh: kept ? { fish: [meals(kept), 0] } : {} });
  // Enough gatherers: the day under way and the next one, the most they set aside. Nobody goes any more: a day is left, then nothing.
  expect(wildFoodOf([table(6, 6)])).toEqual({ meals: 12, eaters: 6, days: 2, fullDays: 2 });
  expect(wildFoodOf([table(6, 0)]).days).toBe(1);
  expect(wildFoodOf([table(0, 0)]).days).toBe(0);
  // Neighbours fed by the market do not share it.
  expect(wildFoodOf([table(6, 6), { hunger: six, eaten: { wheat: meals(6) }, fresh: {} }]).days).toBe(2);
});
