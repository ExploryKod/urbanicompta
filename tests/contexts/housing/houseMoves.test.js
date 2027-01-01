import { describe, test, expect } from '@jest/globals';
import { WelcomeHouseGroups } from '../../../src/contexts/housing/application/commands/growth/WelcomeHouseGroups.js';
import { RunDepartures } from '../../../src/contexts/housing/application/commands/departure/RunDepartures.js';
import { OrderExplorer } from '../../../src/contexts/housing/application/commands/growth/OrderExplorer.js';
import { SendExplorers } from '../../../src/contexts/housing/application/commands/growth/SendExplorers.js';
import { EXPEDITION_MEALS_PER_GROUP, EXPEDITION_REACH_DAYS, PRESTIGE_LEVELS } from '../../../src/shared/population/ImmigrationCatalog.js';
import { prestigeOfHouses } from '../../../src/contexts/housing/application/queries/DescribePrestige.js';
import { WatchWealthyHouses } from '../../../src/contexts/housing/application/commands/departure/WatchWealthyHouses.js';
import { promisesNobleHome } from '../../../src/contexts/housing/domain/policies/WealthyHomePolicy.js';
import { hireableResidents, wouldWorkAs } from '../../../src/shared/population/workforceQueries.js';
import 'fake-indexeddb/auto';
import { DexieHouseHistoryRepository } from '../../../src/contexts/housing/infrastructure/dexie/DexieHouseHistoryRepository.js';
import { canTakeGroup } from '../../../src/contexts/housing/domain/policies/HouseCallPolicy.js';
import { withDeaths } from '../../../src/shared/population/MourningPolicy.js';
import { formatHouseHistory, formatHouseMoves, whyLeftEmpty } from '../../../src/presentation/dom/info/presenters/formats/houseMovesFormat.js';
import { INVALIDITY_MONTHS } from '../../../src/shared/population/HealthFactorCatalog.js';
import { DEPARTURE_CAUSES } from '../../../src/shared/population/DepartureCauseCatalog.js';
import { MOURNING_DAYS, ARRIVAL_DELAY_DAYS, HOUSE_GROUP } from '../../../src/shared/population/HouseMovesCatalog.js';

// People come and go by group (docs/gameplay/PLAN_SETTLERS.plan.md): a house with room gets one when somebody has heard of the city, and loses one when nobody there has a paid job, or a meal, for too long.
class Repository {
  constructor(house) { this.house = { type: 'House-Red', level: 1, pop: 0, ...house, id: 'h1' }; }
  async findResidentialHouses() { return [this.house]; }
  async saveArrivals(_id, fields) { this.house = { ...this.house, ...fields }; }
  async saveDepartures(_id, fields) { this.house = { ...this.house, ...fields }; }
}

/** Several houses, each kept by its id. */
class Town {
  constructor(houses) { this.houses = new Map(houses.map((house) => [house.id, { level: 1, ...house }])); }
  async findResidentialHouses() { return [...this.houses.values()]; }
  async saveArrivals(id, fields) { this.houses.set(id, { ...this.houses.get(id), ...fields }); }
}

/** Comfortable houses that take nobody, where everyone eats, works and is well: enough of them for a level of prestige. */
const neighboursFor = (level) => Array.from({ length: Math.ceil(PRESTIGE_LEVELS[level - 1].asks.inhabitants / 6) }, (_, index) => ({
  id: `z${index}`, type: 'House-Red', level: 3, pop: 6, lastConsumption: { taken: 1, demand: 1 }, repopulationBans: { hungry: { until: 999, remaining: 999 } },
}));
const livingWell = (houses) => async () => new Map(houses.map(({ id }) => [id, Array.from({ length: 6 }, () => ({ health: 100, mentalHealth: 100, workplaceId: 'farm' }))]));
const nobody = async () => new Map();
const welcome = (repository, turn, partners = 0, citizens = nobody) => new WelcomeHouseGroups(repository, citizens).execute({ turn, partners, periodKey: 1 });
const judge = (repository, turn, workplaceId = null, pace = {}) => new RunDepartures(repository, async () => new Map([['h1', [{ id: 'c1', workplaceId }]]]))
  .executeDay({ turn, daysPerMonth: 5, patience: 100, benefitPercent: 0, gatheringAid: 0, ...pace });

describe('the groups that move in', () => {
  const { everyDays } = PRESTIGE_LEVELS[0];

  test('nobody comes to a city nobody has heard of; a known one gets a group now and then, some days after it booked', async () => {
    const unknown = new Repository({});
    for (let turn = 0; turn <= 5 * everyDays; turn += 1) await welcome(unknown, turn);
    expect(unknown.house).toMatchObject({ pop: 0 });
    expect(unknown.house.booking ?? null).toBeNull();

    const neighbours = neighboursFor(1);
    const known = new Town([{ id: 'h1', type: 'House-Red', pop: 0, roadCount: 0 }, ...neighbours]);
    await welcome(known, everyDays, 0, livingWell(neighbours));
    const due = everyDays + ARRIVAL_DELAY_DAYS;
    expect(known.houses.get('h1')).toMatchObject({ pop: 0, booking: { due, count: HOUSE_GROUP, by: 'renown' } });
    for (let turn = everyDays + 1; turn <= due; turn += 1) await welcome(known, turn, 0, livingWell(neighbours));
    expect(known.houses.get('h1')).toMatchObject({ pop: HOUSE_GROUP, booking: null, livedInSince: due, movedIn: { turn: due, count: HOUSE_GROUP } });
  });

  test('a crowd alone makes no prestige: every factor of a level is asked for', async () => {
    const neighbours = neighboursFor(1).map((house) => ({ ...house, lastConsumption: { taken: 0, demand: 1 } }));
    const hungry = new Town([{ id: 'h1', type: 'House-Red', pop: 0 }, ...neighbours]);
    await welcome(hungry, everyDays, 0, livingWell(neighbours));
    expect(hungry.houses.get('h1').booking ?? null).toBeNull();
  });

  test('a house in distress, serving its penalty, or full takes nobody; the founders\' never does', async () => {
    for (const house of [
      { departures: { jobless: { left: 0, of: 6, count: 5, settledAt: 9 } } }, { repopulationBans: { hungry: { until: 30, remaining: 20 } } }, { pop: 6 }, { pop: 6, expedition: { citizenId: 'c1' } }, { type: 'House-Mayor', pop: 1 },
    ]) {
      const neighbours = neighboursFor(1);
      const town = new Town([{ id: 'h1', type: 'House-Red', pop: 0, ...house, booking: null }, ...neighbours]);
      await welcome(town, everyDays, 0, livingWell(neighbours));
      expect(town.houses.get('h1').booking).toBeNull();
    }
  });

  test('a city that attracts keeps a list, and a house that stands is filled from it the same day', async () => {
    const level = 4;
    const { asks: { partners }, everyDays: often } = PRESTIGE_LEVELS[level - 1];
    const neighbours = neighboursFor(level);
    const citizens = livingWell(neighbours);
    const town = new Town([{ id: 'a', type: 'House-Mayor', pop: 6 }, ...neighbours]);
    await welcome(town, often, partners, citizens);
    expect(town.houses.get('a').applicants).toEqual({ artisans: 1 });
    town.houses.set('c', { id: 'c', type: 'House-Red', level: 1, pop: 0 });
    await welcome(town, often + 1, partners, citizens);
    expect(town.houses.get('c')).toMatchObject({ pop: HOUSE_GROUP });
    expect(town.houses.get('a').applicants).toEqual({});
  });
});

describe('a rich household', () => {
  const period = 1;
  const served = { month: period, demand: 1, taken: 1, totalUnfed: 0, categoriesTaken: ['pot', 'plate'] };
  const comfort = {
    x: 1, y: 0, roadCount: 1, servedFlags: { doctor: 1, primarySchool: 1, fire: 1 }, lastConsumption: served, lastWaterConsumption: served, lastEnergyConsumption: served, lastGoodsConsumption: served,
  };
  const home = { id: 'h1', type: 'House-Red', level: 1, pop: 0, x: 0, y: 0, roadCount: 1 };

  test('comes only where everything is there for its house to reach the level of the noble trades', () => {
    const promises = (house, neighbour, activityAccess = true) => promisesNobleHome(house, { houses: [house, neighbour], activityAccess, periodKey: period });
    const neighbour = { id: 'n', type: 'House-Blue', level: 2, pop: 6, ...comfort };
    expect(promises(home, neighbour)).toBe(true);
    expect(promises({ ...home, roadCount: 0 }, neighbour)).toBe(false);
    expect(promises(home, neighbour, false)).toBe(false);
    expect(promises(home, { ...neighbour, servedFlags: { doctor: 1, primarySchool: 1 } })).toBe(false);
    expect(promises(home, { ...neighbour, x: 40 })).toBe(false);
  });

  test('takes only the trades its level opens, and leaves whole when what it came for does not come', async () => {
    const rich = { ...home, pop: 6, level: 3, wealthy: true };
    expect([wouldWorkAs(rich, 'fermier'), wouldWorkAs(rich, 'artisanat-specialise'), hireableResidents({ ...rich, level: 2 }), hireableResidents(rich)]).toEqual([false, true, 0, 6]);

    const month = async (repository, monthKey, workplaceId = null, money = 100000) => {
      const citizens = async () => new Map([['h1', [{ id: 'c1', workplaceId }]]]);
      const disappointed = await new WatchWealthyHouses(repository, citizens).execute({ monthKey, moneyOf: async () => money });
      return new RunDepartures(repository, citizens).executeMonth({ paid: new Set(), monthKey, turn: monthKey, signals: { rentUnpaid: new Map(), mortgageUnpaid: new Map(), disappointed } });
    };
    const { threshold } = DEPARTURE_CAUSES.disappointed;
    const waiting = new Repository({ ...rich, level: 1 });
    for (let at = 0; at < threshold; at += 1) await month(waiting, at);
    expect(waiting.house.pop).toBe(6);
    // Its house gets there: the months to find a trade are counted anew.
    waiting.house = { ...waiting.house, level: 3 };
    await month(waiting, threshold);
    expect(waiting.house).toMatchObject({ pop: 6, awaiting: { stage: 'job', since: threshold } });
    await month(waiting, threshold + 1, 'pottery', 0);
    expect(waiting.house).toMatchObject({ pop: 6, awaiting: null });
    for (let at = threshold + 2; at <= 2 * threshold + 2; at += 1) await month(waiting, at);
    expect(waiting.house).toMatchObject({ pop: 0, movedOut: { count: 6, cause: 'disappointed' } });

    const ruined = new Repository(rich);
    await month(ruined, 0, null, 0);
    expect(ruined.house.pop).toBe(0);
  });
});

describe('the explorer', () => {
  const start = { a: { id: 'a', type: 'House-Mayor', pop: 6 }, b: { id: 'b', type: 'House-Red', pop: 0 } };
  const send = (town, turn, { food = 9, money = true } = {}) => new SendExplorers({
    repository: town,
    citizensByHouse: async () => new Map([['a', [{ id: 'sick', workplaceId: null, trade: 'bucheronnage' }, { id: 'fit', workplaceId: null, trade: 'fermier' }]]]),
    tradesAtWork: async () => new Map(),
    isFit: ({ id }) => id === 'fit',
    explorersByHouse: async () => new Map([['a', town.houses.get('a').expedition ? 0 : 1]]),
    packProvisions: async ({ meals }) => (food > 0 ? { meals: Math.min(food, meals), fields: { mealTable: 'packed' } } : null),
    pay: async () => money,
  }).execute({ turn });

  test('his bag fills day after day, he leaves on the player\'s order only, books the place when he arrives, and comes home', async () => {
    const town = new Town([start.a, start.b]);
    const orders = new OrderExplorer(town);
    await send(town, 8, { food: 1 });
    expect(town.houses.get('a')).toMatchObject({ mealTable: 'packed', explorerBag: { meals: 1, readyOn: null }, expeditionWait: 'food' });
    expect(await orders.order({ houseId: 'a', leaves: true })).toBe(false);
    await send(town, 9, { food: 1 });
    expect(town.houses.get('a')).toMatchObject({ explorerBag: { meals: 2, readyOn: 9 }, expeditionWait: 'order' });
    // Told for one more city, he waits for its meals.
    await orders.prepare({ houseId: 'a', groups: 2 });
    expect(await orders.order({ houseId: 'a', leaves: true })).toBe(false);
    await orders.prepare({ houseId: 'a', groups: 1 });
    expect(await orders.order({ houseId: 'a', leaves: true })).toBe(true);
    await send(town, 10);
    expect(town.houses.get('a')).toMatchObject({ explorerBag: { meals: 0, ordered: false, readyOn: null }, expedition: { citizenId: 'fit', left: 10, groups: 1, visited: 0 } });
    await send(town, 10 + EXPEDITION_REACH_DAYS);
    expect(town.houses.get('b').booking).toMatchObject({ by: 'explorer', count: HOUSE_GROUP, due: 10 + EXPEDITION_REACH_DAYS + ARRIVAL_DELAY_DAYS });
    expect(town.houses.get('a').expedition.found).toBe(1);
    await send(town, 10 + EXPEDITION_MEALS_PER_GROUP);
    // Home again: the day is his, and the next one there is no place left to offer.
    expect(town.houses.get('a')).toMatchObject({ expedition: null, expeditionWait: null, explorerBack: { turn: 10 + EXPEDITION_MEALS_PER_GROUP, citizenId: 'fit', groups: 1, found: 1 } });
    await send(town, 11 + EXPEDITION_MEALS_PER_GROUP);
    expect(town.houses.get('a')).toMatchObject({ expedition: null, expeditionWait: 'home' });
  });

  test('with provisions for more, he goes from city to city and books a place in each', async () => {
    const town = new Town([{ ...start.a, explorerBag: { meals: 0, groups: 3, ordered: true, readyOn: null } }, start.b, { ...start.b, id: 'c' }]);
    const cities = [];
    for (let turn = 10; turn < 10 + 2 * EXPEDITION_MEALS_PER_GROUP; turn += 1) {
      await send(town, turn);
      cities.push(town.houses.get('a').expedition.cityId);
    }
    expect(town.houses.get('a').expedition).toMatchObject({ groups: 2, visited: 2, found: 2, back: 10 + 2 * EXPEDITION_MEALS_PER_GROUP });
    expect(new Set(cities).size).toBe(2);
    expect(town.houses.get('b').booking.cityId).not.toBe(town.houses.get('c').booking.cityId);
  });

  test('he waits while there is no provision, no pay or no place, and says which', async () => {
    const full = { ...start.a, explorerBag: { meals: EXPEDITION_MEALS_PER_GROUP, groups: 1, ordered: true, readyOn: null } };
    for (const [options, houses, wait] of [[{ food: 0 }, [start.a, start.b], 'food'], [{ money: false }, [full, start.b], 'money'], [{}, [full], 'home'], [{}, [start.a, start.b], 'order']]) {
      const town = new Town(houses);
      await send(town, 10, options);
      expect(town.houses.get('a')).toMatchObject({ expeditionWait: wait });
      expect(town.houses.get('a').expedition ?? null).toBeNull();
    }
  });
});

describe('the history of a house', () => {
  test('says who came and who left, the latest first, with the date and every reason', async () => {
    const history = new DexieHouseHistoryRepository();
    const day = { houseId: 'h1', year: 1, monthIndex: 1, dayInMonth: 3 };
    await history.record([{ ...day, turn: 63, way: 'in', count: 6, causes: [] }]);
    const left = { ...day, turn: 73, dayInMonth: 13, way: 'out', count: 6, causes: ['hungry', 'jobless'] };
    await history.record([left]);
    await history.record([left, { ...left, houseId: 'h2' }]);
    const houseMoves = await history.listOf('h1');
    const { items } = formatHouseHistory({ buildingType: 'House-Red', buildingPop: 0, houseMoves });
    expect(items.map(({ label }) => label)).toEqual(['🧳 6 habitants partis', '🏠 6 habitants arrivés']);
    expect(items[0].text.split('\n')).toHaveLength(3);
    expect(items[0].text).toMatch(/^13 .* \| 1 ap JC/);
  });
});

describe('a house that lost somebody', () => {
  const house = { type: 'House-Red', level: 1, pop: 1, lastDeaths: withDeaths(null, 40, { health: 1, suicide: 0 }) };

  test('takes nobody while it mourns, then does again', () => {
    expect(house.lastDeaths).toEqual({ turn: 40, causes: { health: 1 } });
    expect(canTakeGroup(house, 40 + MOURNING_DAYS - 1)).toBe(false);
    expect(canTakeGroup(house, 40 + MOURNING_DAYS)).toBe(true);
    // Nobody is left to mourn.
    expect(canTakeGroup({ ...house, pop: 0 }, 41)).toBe(true);
  });

  test('says so, and who died of what', () => {
    const lines = formatHouseMoves({ buildingType: house.type, buildingPop: 1, buildingRow: house, currentTurn: 41 }).map(({ text }) => text);
    expect(lines).toEqual([`Maison en deuil : personne ne s’installe ici avant ${MOURNING_DAYS - 1} jours`, '1 habitant est mort hier :', 'Maladie']);
  });
});

describe('the groups that move out', () => {
  const { jobless, hungry } = DEPARTURE_CAUSES;

  test('nobody has a paid job: a warning, then the group leaves and nobody comes for a while', async () => {
    // Money comes in (a benefit): the lack of a job is their only distress.
    const repository = new Repository({ pop: 6, livedInSince: 0, incomeOn: 999 });
    for (let turn = 0; turn < jobless.threshold; turn += 1) await judge(repository, turn);
    expect(repository.house).toMatchObject({ pop: 6, departures: { jobless: { left: 0, count: jobless.threshold - 1, remaining: 1 } } });
    await judge(repository, jobless.threshold);
    expect(repository.house).toMatchObject({ pop: 0, movedOut: { count: 6, cause: 'jobless' }, joblessSince: null });
    await judge(repository, jobless.threshold + 1);
    expect(repository.house).toMatchObject({ departures: {}, repopulationBans: { jobless: { remaining: jobless.repopulationDelay } } });
  });

  test('one job in the house is enough to keep everyone', async () => {
    const repository = new Repository({ pop: 6, livedInSince: 0, incomeOn: 999 });
    for (let turn = 0; turn < 10; turn += 1) await judge(repository, turn);
    await judge(repository, 10, 'farm');
    expect(repository.house).toMatchObject({ pop: 6, joblessSince: null, departures: {} });
  });

  test('nobody leaves for want of a job from a house of invalids, who can hold none; one who could work is enough to', async () => {
    const popAfter = async (people) => {
      const repository = new Repository({ pop: 6, livedInSince: 0, incomeOn: 999 });
      const run = new RunDepartures(repository, async () => new Map([['h1', people]]));
      for (let turn = 0; turn <= jobless.threshold; turn += 1) await run.executeDay({ turn, daysPerMonth: 5, patience: 100, benefitPercent: 0, gatheringAid: 0 });
      return repository.house.pop;
    };
    const invalid = { id: 'c1', workplaceId: null, severeMonths: INVALIDITY_MONTHS, invalid: false };
    expect([await popAfter([invalid]), await popAfter([invalid, { ...invalid, id: 'c2', severeMonths: 0 }])]).toEqual([6, 0]);
  });

  test('an invalid takes nothing off the share of the settlers who have a job', () => {
    const person = { health: 100, mentalHealth: 100, workplaceId: null, severeMonths: 0, invalid: false };
    const jobsOf = (people) => prestigeOfHouses([{ id: 'h1', type: 'House-Red', level: 1, pop: people.length }], new Map([['h1', people]]), 0).measures.jobs;
    const worker = { ...person, workplaceId: 'farm' };
    expect([jobsOf([worker, person]), jobsOf([worker, { ...person, severeMonths: INVALIDITY_MONTHS }])]).toEqual([50, 100]);
  });

  test('gathering keeps everyone when the city pays for it, and only then', async () => {
    const stay = async (gatheringAid) => {
      const repository = new Repository({ pop: 6, livedInSince: 0, incomeOn: 999, freeTime: { forage: 2 } });
      for (let turn = 0; turn <= jobless.threshold; turn += 1) await judge(repository, turn, null, { gatheringAid });
      return repository.house.pop;
    };
    expect([await stay(6), await stay(0)]).toEqual([6, 0]);
  });

  test('hunger makes a group leave, whoever works', async () => {
    const repository = new Repository({ pop: 12, level: 2, livedInSince: 0, incomeOn: 999, mealTable: { thirst: 0, hunger: { c1: hungry.threshold } } });
    await judge(repository, 3, 'farm');
    expect(repository.house).toMatchObject({ pop: 12 - HOUSE_GROUP, movedOut: { turn: 3, count: HOUSE_GROUP, cause: 'hungry' } });
  });

  test('a house left by people who had neither meals nor a job remembers both', async () => {
    const repository = new Repository({ pop: 6, livedInSince: 0, incomeOn: 999 });
    for (let turn = 0; turn < hungry.threshold; turn += 1) await judge(repository, turn);
    repository.house.mealTable = { thirst: 0, hunger: { c1: hungry.threshold } };
    await judge(repository, hungry.threshold);
    expect(repository.house).toMatchObject({ pop: 0, movedOut: { cause: 'hungry', causes: ['hungry', 'jobless'] } });
    expect(whyLeftEmpty(repository.house)).toEqual([hungry, jobless]);
    expect(whyLeftEmpty({ ...repository.house, pop: 6 })).toBeNull();
  });

  /** The day the group of a house without a job nor an income leaves. */
  const dayTheyLeave = async (house, pace) => {
    const repository = new Repository({ pop: 6, livedInSince: 0, ...house });
    for (let turn = 0; turn < 200; turn += 1) {
      await judge(repository, turn, null, pace);
      if (repository.house.movedOut) return turn;
    }
    return null;
  };

  test('distresses that come together make them leave sooner, a benefit and an easier game later', async () => {
    const paid = { incomeOn: 999 };
    const alone = await dayTheyLeave(paid);
    const withoutIncome = await dayTheyLeave({});
    const sickToo = await dayTheyLeave({ sickCount: 1 });
    expect(alone).toBe(jobless.threshold);
    expect(withoutIncome).toBeLessThan(alone);
    expect(sickToo).toBeLessThan(withoutIncome);
    expect(await dayTheyLeave(paid, { benefitPercent: 50 })).toBeGreaterThan(1.8 * alone);
    expect(await dayTheyLeave(paid, { patience: 150 })).toBe(1.5 * alone);
  });

  test('a house with sick people and nothing else to complain about keeps them, and still takes a group', async () => {
    const repository = new Repository({ pop: 3, livedInSince: 0, incomeOn: 999, sickCount: 2, level: 2 });
    for (let turn = 0; turn < 60; turn += 1) await judge(repository, turn, 'farm');
    expect(repository.house).toMatchObject({ pop: 3, departures: { sick: { left: 0, remaining: null } } });
    expect(canTakeGroup(repository.house, 60)).toBe(true);
  });
});
