import { describe, expect, test } from '@jest/globals';
import { readCityStages } from '../../src/composition/cityStages.js';

// The dépêches of the first stages (docs/gameplay/FIRST_STAGES.md): what the city is told depends on who works, who does not, and what stands.
const tent = (id, type, more = {}) => ({ id, type, level: 0, pop: 6, mealTable: { hunger: {} }, departures: {}, ...more });
const told = (city) => readCityStages({ time: 9, taxesCollected: false, rows: [], ...city }).map(({ milestoneId }) => milestoneId);

describe('the first stages of a city', () => {
  test('people settled with no work for them are told of, until a workplace stands', () => {
    const houses = [tent('a', 'House-Purple')];
    expect(told({ houses })).toEqual(['home-without-work']);
    expect(told({ houses, rows: [{ type: 'WaterTank', employees: { workerSources: { a: 1 } } }] })).toEqual(['first-wages']);
  });

  test('once half of the people earn a wage, the first chain is due; a home left without one envies the others', () => {
    const houses = [tent('a', 'House-Purple'), tent('b', 'House-Purple', { departures: { jobless: { count: 99 } } })];
    const rows = [{ type: 'WaterTank', employees: { workerSources: { a: 6 } } }];
    expect(told({ houses, rows })).toEqual(['first-wages', 'homes-without-wage', 'first-chain']);
  });

  test('a city past its tents hears of an illness only', () => {
    const house = tent('a', 'House-Purple', { level: 1, outbreak: { illness: 'dysentery', since: 9, until: 14, sick: ['x'] } });
    expect(told({ houses: [house] })).toEqual(['raw-water-illness']);
  });
});
