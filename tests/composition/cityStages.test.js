import { describe, expect, test } from '@jest/globals';
import { milestoneDraft } from '../../src/contexts/intelligence/domain/catalogs/NewsDraftCatalog.js';
import { getFoundingCamp } from '../../src/shared/gameplay/foundingCamp.js';
import { readCityStages } from '../../src/composition/cityStages.js';

// The dépêches of the first stages (docs/gameplay/FIRST_STAGES.md): what the city is told depends on who works, who does not, and what stands.
const tent = (id, type, more = {}) => ({ id, type, level: 0, pop: 6, mealTable: { hunger: {} }, departures: {}, ...more });
const NO_CASTLE = { stage: 0, daysLeft: 0, illness: null, worked: false, daysPerMonth: 5 };
const stagesOf = (city) => readCityStages({ time: 9, moneyStarted: true, tutorial: false, taxesCollected: false, rows: [], tradeOpening: null, month: null, gathering: { aid: 0, treasury: 1000, homes: { count: 2, cost: 400 } }, founderWorkplaces: [], castle: NO_CASTLE, ...city });
const told = (city) => stagesOf(city).map(({ milestoneId }) => milestoneId);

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
    const [stage] = stagesOf({ houses, rows }).filter(({ milestoneId }) => milestoneId === 'granary-needed');
    const { body, action } = milestoneDraft(stage.milestoneId, stage.params);
    for (const word of ['août', 'janvier', '1,69', '2,03', '« Clients »']) expect(body).toContain(word);
    expect(action.toolId).toBe('Windmill-001');
    expect(told({ houses, rows, tutorial: true })).not.toContain('granary-needed');
  });

  test('a city past its tents hears of an illness only', () => {
    const house = tent('a', 'House-Purple', { level: 1, outbreak: { illness: 'dysentery', since: 9, until: 14, sick: ['x'] } });
    expect(told({ houses: [house] })).toEqual(['raw-water-illness']);
    const cold = { ...house, outbreak: { ...house.outbreak, illness: 'pneumonia' } };
    const [news] = stagesOf({ houses: [cold] });
    expect(news.milestoneId).toBe('cold-illness');
    expect(milestoneDraft(news.milestoneId, news.params).title).toContain('Pneumonie');
  });

  test('every house that drinks from the castle falls ill on its own days, told at once, and the city is told when its stores run out', () => {
    const camp = { id: 'camp', type: getFoundingCamp().buildingType, level: 0, pop: 6, mealTable: { hunger: {} }, outbreak: { illness: 'dysentery', since: 9, until: 14, sick: ['x', 'y'] } };
    const on = (castle) => told({ houses: [camp], castle: { ...NO_CASTLE, stage: 2, daysLeft: 9, ...castle } });
    expect(on({ illness: 'dysentery' })).toContain('castle-water-illness');
    expect(on({ illness: 'dysentery' })).not.toContain('raw-water-illness');
    expect(on({})).toContain('raw-water-illness');
    expect(on({ daysLeft: 5 })).toContain('castle-stores-low');
    expect(on({})).not.toContain('castle-stores-low');
    // Another stage comes as long as somebody takes it down.
    expect(on({ daysLeft: 5, worked: true })).not.toContain('castle-stores-low');
    const [news] = stagesOf({ houses: [camp, tent('a', 'House-Purple', { outbreak: camp.outbreak })], castle: { ...NO_CASTLE, stage: 2, daysLeft: 9, illness: 'dysentery' } });
    expect(milestoneDraft(news.milestoneId, news.params).title).toContain('4 malades');
  });

  // Regression: a city was called stable as soon as its chain had its hands, months before its first harvest, and starved right after.
  test('a city is stable once a harvest is in and feeds it until the next one, nobody being hungry, leaving nor gone; before that it is told what is missing', () => {
    const at = (workerSources) => ({ workerSources });
    const field = { type: 'Farm-Wheat', harvestWork: { year: 1, days: 5, gave: 200 } };
    const others = [{ type: 'Windmill-001', employees: at({ a: 2 }) }, { type: 'Market-Stall-Red', employees: at({ b: 1 }) }];
    // One bit per day without a meal, the last days.
    const eating = (missed) => ({ hunger: { x: 0 }, missed: { x: missed }, thirst: 0 });
    // October, months of 5 days: the wheat is sold in August, 10 months away. 12 people eat, 2 of them what they gather.
    const goal = ({ home = {}, rows = [field, ...others], held = 500, time = 100 } = {}) => stagesOf({
      houses: [tent('a', 'House-Purple'), tent('b', 'House-Red', home)], rows, time,
      month: { key: 2, treasury: null, unemployment: 0, bankType: null, monthIndex: 9, daysPerMonth: 5, food: { categories: ['wheat'], people: 12, gathered: 2, held }, firstEconomy: null },
    }).find(({ milestoneId }) => ['stable-city', 'chain-works'].includes(milestoneId));

    expect(goal().milestoneId).toBe('stable-city');
    expect(goal({ home: { mealTable: eating(0b11) } }).milestoneId).toBe('stable-city');
    expect(goal({ rows: [field, others[0], { type: 'Market-Stall-Red' }] })).toBeUndefined();
    for (const missing of [
      { rows: [{ type: 'Farm-Wheat', harvestWork: null }, ...others] }, { held: 499 }, { home: { departures: { jobless: { count: 6 } } } }, { home: { mealTable: eating(0b11111) } }, { home: { movedOut: { turn: 90 } } },
    ]) expect(goal(missing).milestoneId).toBe('chain-works');

    const { milestoneId, params } = goal({ rows: [{ type: 'Farm-Wheat' }, ...others], held: 60 });
    const { body } = milestoneDraft(milestoneId, params);
    for (const word of ['première récolte', 'août', '6 jours', '50']) expect(body).toContain(word);
  });

  test('the first time the economy is measured is told with its figures, and opens its screen', () => {
    const month = { key: 0, treasury: null, unemployment: 0, bankType: null, monthIndex: 5, daysPerMonth: 5, food: { categories: [], people: 12, gathered: 12, held: 0 } };
    const firstEconomy = { months: 6, gdp: -120, population: 12, publicDebt: { gross: 0 } };
    const [report] = stagesOf({ houses: [], month: { ...month, firstEconomy } });
    expect(report.milestoneId).toBe('first-statistics');
    const { body } = milestoneDraft(report.milestoneId, report.params);
    for (const word of ['négative', 'IDH', '> economy']) expect(body).toContain(word);
    expect(told({ houses: [], month: { ...month, firstEconomy: null } })).toEqual([]);
  });

  test('when those who gather for nothing begin to complain, the city may share its treasure with them; once it does, it is not proposed', () => {
    const houses = [tent('a', 'House-Blue', { freeTime: { forage: 5, build: 0, explore: 0 }, departures: { jobless: { count: 6 } } })];
    const [offer] = stagesOf({ houses }).filter(({ milestoneId }) => milestoneId === 'share-treasure');
    // The real houses come out of the same Treasury: 600 € are left to share, 30 € a month.
    expect(offer.params).toMatchObject({ gatherers: 5, tents: 2, months: 20 });
    expect(milestoneDraft(offer.milestoneId, offer.params).body).toContain('> services');
    expect(told({ houses, gathering: { aid: 6, treasury: 1000, homes: { count: 2, cost: 400 } } })).not.toContain('share-treasure');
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
