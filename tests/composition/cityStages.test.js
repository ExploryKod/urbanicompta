import { describe, expect, test } from '@jest/globals';
import { milestoneDraft } from '../../src/contexts/intelligence/domain/catalogs/NewsDraftCatalog.js';
import { isStableCity, readCityStages } from '../../src/composition/cityStages.js';

// The dépêches of the first stages (docs/gameplay/FIRST_STAGES.md): what the city is told depends on who works, who does not, and what stands.
const tent = (id, type, more = {}) => ({ id, type, level: 0, pop: 6, mealTable: { hunger: {} }, departures: {}, ...more });
const told = (city) => readCityStages({ time: 9, tutorial: false, taxesCollected: false, rows: [], tradeOpening: null, month: null, ...city }).map(({ milestoneId }) => milestoneId);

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

  test('once a market sells what the fields give, the granary is told of: the month without grain, the two prices, whom the fields serve first', () => {
    const houses = [tent('a', 'House-Blue')];
    const rows = [{ type: 'Farm-Wheat' }, { type: 'Market-Stall-Red', employees: { workerSources: { a: 1 } } }];
    const [stage] = readCityStages({ houses, rows, time: 9, tutorial: false, taxesCollected: false, tradeOpening: null, month: null }).filter(({ milestoneId }) => milestoneId === 'granary-needed');
    const { body, action } = milestoneDraft(stage.milestoneId, stage.params);
    for (const word of ['août', 'janvier', '1,69', '2,03', '« Clients »']) expect(body).toContain(word);
    expect(action.toolId).toBe('Windmill-001');
    expect(readCityStages({ houses, rows, time: 9, tutorial: true, taxesCollected: false, tradeOpening: null, month: null }).map(({ milestoneId }) => milestoneId)).not.toContain('granary-needed');
  });

  test('a city past its tents hears of an illness only', () => {
    const house = tent('a', 'House-Purple', { level: 1, outbreak: { illness: 'dysentery', since: 9, until: 14, sick: ['x'] } });
    expect(told({ houses: [house] })).toEqual(['raw-water-illness']);
  });

  test('a city is stable once its chain feeds it, two homes earn a wage, nobody is too hungry to work and nobody wants to leave', () => {
    const at = (workerSources) => ({ workerSources });
    const rows = [{ type: 'Farm-Wheat' }, { type: 'Windmill-001', employees: at({ a: 2 }) }, { type: 'Market-Stall-Red', employees: at({ b: 1 }) }];
    // One bit per day without a meal, the last days.
    const eating = (missed) => ({ hunger: { x: 0 }, missed: { x: missed }, thirst: 0 });
    const houses = [tent('a', 'House-Purple'), tent('b', 'House-Red')];
    expect(isStableCity({ houses, rows })).toBe(true);
    expect(isStableCity({ houses, rows: rows.slice(1) })).toBe(false);
    expect(isStableCity({ houses, rows: [...rows.slice(0, 2), { type: 'Market-Stall-Red' }] })).toBe(false);
    expect(isStableCity({ houses: [houses[0], tent('b', 'House-Red', { departures: { jobless: { count: 6 } } })], rows })).toBe(false);
    expect(isStableCity({ houses: [houses[0], tent('b', 'House-Red', { mealTable: eating(0b11) })], rows })).toBe(true);
    expect(isStableCity({ houses: [houses[0], tent('b', 'House-Red', { mealTable: eating(0b11111) })], rows })).toBe(false);
    expect(told({ houses, rows })[0]).toBe('stable-city');
  });

  test('the first cities that trade open the trade, the next ones are told of apart, and the goods to exchange are named', () => {
    const cities = [{ name: 'Olivea', sells: ['wood'], buys: [] }, { name: 'Ateli', sells: [], buys: ['wheat'] }];
    expect(told({ houses: [], tradeOpening: { first: true, cities, staffed: false } })).toEqual(['first-trade']);
    expect(told({ houses: [], tradeOpening: { first: false, cities, staffed: true } })).toEqual(['trade-opens']);
    const { body } = milestoneDraft('first-trade', { cities, staffed: false });
    expect(body).toContain('**Bois brut** : Olivea');
    expect(body).toContain('**Blé** : Ateli');
    expect(body).toContain('**Négoce**');
  });
});
