import { expect, test } from '@jest/globals';
import { foodCoverOf, heatCoverOf, waterCoverOf } from '../../../src/shared/population/CityNeedPolicy.js';

test('the food counts every reserve, and never the stocks alone', () => {
  const food = (changes) => foodCoverOf({ houses: [], people: 6, inHouses: 0, inMarkets: 0, inHubs: 0, outOfReach: 0, atProducers: 0, gathered: 0, ...changes });
  expect(food({})).toMatchObject({ covered: 0, uncovered: 6, days: 0, reserve: 'empty' });
  // Empty stocks, but the gatherers feed everyone.
  expect(food({ gathered: 6 })).toMatchObject({ uncovered: 0, days: 0, reserve: 'safe' });
  // The houses, the markets and the granaries together.
  expect(food({ inHouses: 6, inMarkets: 12, inHubs: 12 })).toMatchObject({ uncovered: 0, days: 5, reserve: 'safe' });
  expect(food({ inHouses: 6, inMarkets: 6 })).toMatchObject({ days: 2, reserve: 'tight' });
  // A harvest still in the farms feeds nobody yet.
  expect(food({ atProducers: 60 })).toMatchObject({ uncovered: 6, days: 0 });
  // Nor does a granary with no market to bring its baskets to the houses.
  expect(food({ inHubs: 210, outOfReach: 210, gathered: 3 })).toMatchObject({ uncovered: 3, days: 0, reserve: 'empty' });
  // Full stocks that do not reach a house are no comfort to it.
  const hungry = { mealTable: { hunger: { a: 1, b: 1 }, eaten: {}, fresh: {} } };
  expect(food({ inHubs: 60, houses: [hungry] })).toMatchObject({ missed: 2, covered: 4, uncovered: 2, days: 10 });
});

test('each drinker is counted once, with the worse of the waters he shares, and they add up to the people with those who go thirsty', () => {
  const house = (drank) => ({ mealTable: { hunger: { a: 0, b: 0 }, drank: { clean: 0, boiled: 0, raw: 0, juice: 0, ...drank } } });
  const water = waterCoverOf({ people: 8, held: 0, perDay: 1, houses: [house({ clean: 200 }), house({ raw: 200 }), house({ juice: 50 }), house({ clean: 50, boiled: 100, raw: 50 })] });
  expect(water).toMatchObject({ covered: 6, uncovered: 2, raw: 3, drinkers: { clean: 2, boiled: 1, raw: 3, juice: 0 }, measured: true });
  expect(waterCoverOf({ people: 6, held: 0, perDay: 1, houses: [{ mealTable: null }] }).measured).toBe(false);
});

const months = (asked, heating) => asked.map((logs, at) => ({ asked: logs, heats: heating.includes(at) }));
const ALL_YEAR = Array.from({ length: 13 }, (_, at) => at);

test('in the cold season, those whose fire was lit enough yesterday are covered', () => {
  const heat = { people: 18, held: 1, gathered: 0, months: months(Array(13).fill(2), ALL_YEAR), daysPerMonth: 10, daysLeft: 9 };
  expect(heatCoverOf({ ...heat, warmed: 12 })).toMatchObject({ covered: 12, uncovered: 6, days: 5, heating: true, measured: true });
  expect(heatCoverOf({ ...heat, warmed: null }).measured).toBe(false);
  // No reserve, but the gatherers bring a day of fire every day.
  expect(heatCoverOf({ ...heat, warmed: 18, held: 0, gathered: 1 })).toMatchObject({ uncovered: 0, days: 0, reserve: 'safe' });
});

test('out of the cold season the reserve is judged on the cold to come, and the water that is boiled until then is taken from it', () => {
  // From July: two months that only boil, six that heat, then the boiling again.
  const summer = { people: 6, warmed: 0, gathered: 0, months: months([1, 1, 1, 1, 1, 2, 2, 2, 1, 1, 1, 1, 1], [2, 3, 4, 5, 6, 7]), daysPerMonth: 10, daysLeft: 5 };
  expect(heatCoverOf({ ...summer, held: 4 })).toMatchObject({ covered: 6, uncovered: 0, heating: false, coldNeed: 9, reserve: 'tight', days: 40 });
  expect(heatCoverOf({ ...summer, held: 9 }).reserve).toBe('safe');
  expect(heatCoverOf({ ...summer, held: 0 }).reserve).toBe('empty');
});
