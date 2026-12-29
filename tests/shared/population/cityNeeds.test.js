import { expect, test } from '@jest/globals';
import { foodCoverOf, heatCoverOf, waterCoverOf } from '../../../src/shared/population/CityNeedPolicy.js';

test('the food counts every reserve, and never the stocks alone', () => {
  const food = (changes) => foodCoverOf({ houses: [], people: 6, inHouses: 0, inMarkets: 0, inHubs: 0, atProducers: 0, gathered: 0, ...changes });
  expect(food({})).toMatchObject({ covered: 0, uncovered: 6, days: 0, reserve: 'empty' });
  // Empty stocks, but the gatherers feed everyone.
  expect(food({ gathered: 6 })).toMatchObject({ uncovered: 0, days: 0, reserve: 'safe', gatheringFeedsAll: true });
  // The houses, the markets and the granaries together.
  expect(food({ inHouses: 6, inMarkets: 12, inHubs: 12 })).toMatchObject({ uncovered: 0, days: 5, reserve: 'safe' });
  expect(food({ inHouses: 6, inMarkets: 6 })).toMatchObject({ days: 2, reserve: 'tight' });
  // A harvest still in the farms feeds nobody yet.
  expect(food({ atProducers: 60 })).toMatchObject({ uncovered: 6, days: 0 });
  // Full stocks that do not reach a house are no comfort to it.
  const hungry = { mealTable: { hunger: { a: 1, b: 1 }, eaten: {}, fresh: {} } };
  expect(food({ inHubs: 60, houses: [hungry] })).toMatchObject({ missed: 2, covered: 4, uncovered: 2, days: 10 });
});

test('who drinks raw water is covered, and told apart', () => {
  const house = (drank) => ({ mealTable: { hunger: { a: 0, b: 0 }, drank: { clean: 0, raw: 0, juice: 0, ...drank } } });
  const water = waterCoverOf({ people: 6, held: 0, perDay: 1, houses: [house({ clean: 200 }), house({ raw: 200 }), house({ juice: 50 })] });
  expect(water).toMatchObject({ covered: 4, uncovered: 2, raw: 2, measured: true });
  expect(waterCoverOf({ people: 6, held: 0, perDay: 1, houses: [{ mealTable: null }] }).measured).toBe(false);
});

test('a house is warm when it was served this month or holds what a month takes', () => {
  const home = (changes) => ({ people: 6, demand: 0.6, held: 0, served: 0, ...changes });
  const heat = heatCoverOf({ homes: [home({ held: 1 }), home({ served: 1 }), home({})], held: 1, monthlyNeeds: Array(13).fill(2), daysPerMonth: 10, daysLeft: 9 });
  expect(heat).toMatchObject({ people: 18, covered: 12, uncovered: 6, days: 5, heating: true });
});

test('the heating follows the seasons: its reserve is judged on the cold to come, and lasts through the months that burn nothing', () => {
  const homes = [{ people: 6, demand: 0, held: 0, served: 0 }];
  // From July: six months of need after two without, then nothing again.
  const summer = { homes, monthlyNeeds: [0, 0, 1, 1, 1, 2, 2, 2, 0, 0, 0, 0, 0], daysPerMonth: 10, daysLeft: 5 };
  expect(heatCoverOf({ ...summer, held: 4 })).toMatchObject({ covered: 6, uncovered: 0, heating: false, coldNeed: 9, reserve: 'tight', days: 50 });
  expect(heatCoverOf({ ...summer, held: 9 })).toMatchObject({ reserve: 'safe', days: 125 });
  expect(heatCoverOf({ ...summer, held: 0 }).reserve).toBe('empty');
});
