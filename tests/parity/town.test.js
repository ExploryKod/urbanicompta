import 'fake-indexeddb/auto';
import { describe, test, expect } from '@jest/globals';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import db from '../../src/core/persistence/dexie/db.js';
import { DexieHousingBuildingRepository } from '../../src/contexts/housing/infrastructure/dexie/DexieHousingBuildingRepository.js';
import { WelcomeHouseGroups } from '../../src/contexts/housing/application/commands/growth/WelcomeHouseGroups.js';
import { WatchWealthyHouses } from '../../src/contexts/housing/application/commands/departure/WatchWealthyHouses.js';
import { SendExplorers } from '../../src/contexts/housing/application/commands/growth/SendExplorers.js';
import { FeedHouses } from '../../src/contexts/supply/application/commands/FeedHouses.js';
import { founderPlanOf, foundersAway, foundersByPost } from '../../src/contexts/employment/domain/policies/FounderPostPolicy.js';
import { EXPLORER_POST, founderWorkPost } from '../../src/shared/population/FounderPostCatalog.js';
import { FOUNDER_TRADES } from '../../src/shared/population/FounderTradeCatalog.js';
import { foundersAtWorkplaces } from '../../src/shared/population/founderTrades.js';
import { FOUNDER_WORKPLACES } from '../../src/shared/population/founderWorkplaces.js';
import { keepsWildFood } from '../../src/shared/population/WildReservePolicy.js';
import { bagOf } from '../../src/shared/population/ExpeditionPolicy.js';
import { EXPEDITION_MAX_GROUPS, EXPEDITION_PAY, PRESTIGE_LEVELS, WEALTHY_HOME_LEVEL } from '../../src/shared/population/ImmigrationCatalog.js';
import { SOCIAL_CATEGORY } from '../../src/shared/population/socialCategoryCatalog.js';
import { retiredPrestigeLevel } from '../../src/contexts/housing/application/commands/growth/retiredPrestige.js';
import { EvolveHouseBuilding } from '../../src/contexts/housing/application/commands/evolution/EvolveHouseBuilding.js';
import { EvolveAllHouseBuildings } from '../../src/contexts/housing/application/commands/evolution/EvolveAllHouseBuildings.js';
import { EvolveHealthOfHouses } from '../../src/contexts/housing/application/commands/health/EvolveHealthOfHouses.js';
import { RunOutbreaks } from '../../src/contexts/housing/application/commands/health/RunOutbreaks.js';
import { PATIENCE_BY_DIFFICULTY } from '../../src/shared/population/DepartureCauseCatalog.js';
import { RunDepartures } from '../../src/contexts/housing/application/commands/departure/RunDepartures.js';
import { freeTimePlanOf } from '../../src/contexts/employment/domain/policies/FreeTimePolicy.js';
import { FREE_ACTIVITY_TYPES } from '../../src/shared/population/FreeActivityCatalog.js';
import { houseCitizenHasSkillAtLevel, residentialGroupForHouseType } from '../../src/contexts/housing/domain/policies/GroupSkillPolicy.js';
import { isInvalid } from '../../src/contexts/housing/domain/policies/InvalidityPolicy.js';
import { DexieEmploymentBuildingRepository } from '../../src/contexts/employment/infrastructure/dexie/DexieEmploymentBuildingRepository.js';
import { DistributeCityWorkers } from '../../src/contexts/employment/application/commands/DistributeCityWorkers.js';
import { PRIORITY_BOXES, staffedTypes, staffingPlanOf } from '../../src/contexts/employment/domain/policies/StaffingPlanPolicy.js';
import { getDefaultEmployees } from '../../src/contexts/employment/domain/policies/BuildingEmploymentDefaults.js';
import { DescribeActivitySupplyAccess } from '../../src/contexts/supply/application/queries/DescribeActivitySupplyAccess.js';
import { DexieCitizenRegistry } from '../../src/shared/citizens/DexieCitizenRegistry.js';
import { buildingCatalog } from '../../src/shared/building-catalog/buildingCatalog.js';
import { canonicalizeHouseRecord } from '../../src/shared/building-identity/index.js';
import { levelOfRow } from '../../src/shared/building-identity/houseLevel.js';
import { buildingMaintenanceCost } from '../../src/contexts/accounting/domain/policies/BuildingMaintenanceBreakdownPolicy.js';
import { HEALTH_SICK_BELOW } from '../../src/shared/population/HealthFactorCatalog.js';
import { MONTH_IDS } from '../../src/shared/time/TimeCalendar.js';
import { houseInvalidityRule } from '../../src/shared/population/workforceQueries.js';
import { TEST_HAMLET_ID } from '../helpers/testHamlet.js';

/**
 * Days of a drawn town played by the JS, each a month's end too (groups that move, tiers, health, workers, departures, in the order of the game's turn), for the Rust core
 * to play again (`urbanicompta-rs/urbanicompta-core/tests/town.rs`). TOWN_OUT=<file> writes it. Floating figures are written as text: read back exactly.
 */
const file = process.env.TOWN_OUT;

const MONTHS = 90;
const SOUGHT_FROM = 60;
/** The city pays those who gather at first, then stops: nobody is without a job for as long as it does. */
const SHARED_UNTIL = 30;
const REOPENED_FROM = 75;
const OUTCOME_FIELDS = ['lastConsumption', 'lastWaterConsumption', 'lastEnergyConsumption', 'lastGoodsConsumption'];
const SERVICES = ['doctor', 'hospital', 'primarySchool', 'fire', 'police', 'pub', 'library', 'theatre', 'cinema'];

function seeded(seed) {
  let state = seed;
  const next = () => {
    state = (state * 48271) % 2147483647;
    return (state - 1) / 2147483646;
  };
  return { next, below: (count) => Math.floor(next() * count), chance: (p) => next() < p };
}

const uuid = (prefix, n) => `${prefix}-0000-4000-8000-${String(n).padStart(12, '0')}`;

const harnessRow = (row) => ({
  id: row.instanceId,
  type: row.type,
  x: row.x,
  y: row.y,
  roadCount: row.roads,
  pop: row.pop,
  level: row.level,
  worker: row.employees?.worker,
  workerNeed: row.employees?.worker_need,
  stocks: {},
  workerSources: row.employees?.workerSources,
  absentSources: row.employees?.absentSources,
  weakened: row.employees?.weakened,
  appointedFrom: row.employees?.appointedFrom,
  crews: row.employees?.crews,
  crewFloor: row.employees?.crewFloor,
  crewLevel: row.employees?.crewLevel,
  servedFlags: row.servedFlags,
  departures: row.departures,
  repopulationBans: row.repopulationBans,
  sickCount: row.sickCount,
  invalidCount: row.invalidCount,
  booking: row.booking,
  expedition: row.expedition,
  explorerBack: row.explorerBack,
  expeditionWait: row.expeditionWait,
  explorerBag: row.explorerBag,
  applicants: row.applicants,
  livedInSince: row.livedInSince,
  wealthy: row.wealthy,
  awaiting: row.awaiting,
  joblessSince: row.joblessSince,
  incomeOn: row.incomeOn,
  outbreak: row.outbreak,
  movedIn: row.movedIn,
  movedOut: row.movedOut,
  lastDeaths: row.lastDeaths,
  freeTime: row.freeTime,
  mealTable: row.mealTable,
  wildReserve: row.wildReserve,
  lastHealthMonth: row.lastHealthMonth,
  ...Object.fromEntries(OUTCOME_FIELDS.filter((field) => row[field]).map((field) => [field, row[field]])),
});

const harnessCitizen = (citizen) => ({
  id: citizen.id,
  arrivalTurn: citizen.arrivalTurn,
  convergence: String(citizen.constitution.convergence),
  sensitivity: String(citizen.constitution.sensitivity),
  workplaceId: citizen.workplaceId,
  trade: citizen.trade,
  health: String(citizen.health),
  mentalHealth: String(citizen.mentalHealth),
  severeMonths: citizen.severeMonths,
  invalid: citizen.invalid,
});

/**
 * Cities drawn around the thresholds of each level of prestige, and the groups of one day in each: who comes by himself, who waits, who fills a house. A town that lives (below) seldom gets
 * that far.
 */
async function drawnCities() {
  const draw = seeded(7);
  const invalidDraw = seeded(41);
  const settlersHouses = Object.entries(SOCIAL_CATEGORY).filter(([, { outsideHealth }]) => outsideHealth !== true)
    .map(([group, { tiers }]) => ({ type: Object.keys(buildingCatalog).find((type) => buildingCatalog[type].residentialGroup === group), top: Math.max(...Object.keys(tiers).map(Number)) }));
  const seen = { levels: new Set(), waiting: 0, filled: 0, renown: 0, wealth: 0 };
  const cities = [];
  for (let drawn = 0; drawn < 210; drawn += 1) {
    const level = drawn % (PRESTIGE_LEVELS.length + 1);
    const { asks } = PRESTIGE_LEVELS[Math.max(0, level - 1)];
    // Now and then a factor falls a little short, whichever it is.
    const share = (factor) => (Math.max(0, Math.min(100, (asks[factor] ?? 40) + draw.below(12) - (level === 0 ? 60 : draw.chance(0.08) ? 12 : 0)))) / 100;
    const [food, health, jobs, homes] = ['food', 'health', 'jobs', 'homes'].map(share);
    const row = (n, fields) => ({ id: uuid('30000000', n), x: n % 16, y: Math.floor(n / 16), roadCount: 1, stocks: {}, ...fields });
    const rows = [row(1, { type: 'House-Mayor', level: 1, pop: 6, applicants: draw.chance(0.5) ? { [Object.keys(SOCIAL_CATEGORY)[draw.below(2)]]: 1 + draw.below(8) } : {} })];
    const citizens = {};
    const homesNeeded = Math.ceil((asks.inhabitants + draw.below(12)) / 6);
    const full = draw.chance(0.6);
    const missing = draw.chance(0.3) ? SERVICES[draw.below(4)] : null;
    const reachesWarehouse = draw.chance(0.8);
    for (let n = 2; n < homesNeeded + 4; n += 1) {
      const { type, top } = settlersHouses[draw.below(settlersHouses.length)];
      // The last houses are empty; the others take nobody, or some of them do.
      const empty = n > homesNeeded + 1 && draw.chance(0.4);
      const pop = empty ? 0 : 6;
      rows.push(row(n, {
        type, pop, level: empty ? draw.below(2) : Math.max(1, Math.min(top, Math.ceil((homes + 0.1) * top))),
        repopulationBans: !empty && (full || draw.chance(0.7)) ? { hungry: { until: 90, remaining: 30 } } : {},
        lastConsumption: { month: 1, demand: 100, taken: Math.round(food * 100), totalUnfed: 0, categoriesTaken: [], takenByCategory: {} },
        // What its rich neighbours-to-be look at: now and then a service is missing all around.
        ...(empty ? {} : {
          servedFlags: Object.fromEntries(SERVICES.filter((service) => service !== missing).map((service) => [service, 1])),
          ...Object.fromEntries(OUTCOME_FIELDS.slice(1).map((field) => [field, { month: 1, demand: 4, taken: 4, totalUnfed: 0, categoriesTaken: ['a', 'b'], takenByCategory: {} }])),
        }),
      }));
      citizens[rows.at(-1).id] = Array.from({ length: pop }, (_, index) => harnessCitizen({
        id: uuid(`4000${String(n).padStart(4, '0')}`, index), arrivalTurn: 0, constitution: { convergence: 1, sensitivity: 1 }, workplaceId: draw.chance(jobs + 0.05) ? 'work' : null, trade: null,
        health: 100 * health + draw.next(), mentalHealth: 80, severeMonths: 0, invalid: invalidDraw.chance(0.15),
      }));
    }
    // The warehouse the business of a house draws from.
    if (reachesWarehouse) {
      const hub = getDefaultEmployees('Warehouse').worker_need;
      rows.push({ ...row(999, { type: 'Warehouse', worker: hub, workerNeed: hub }), x: 4, y: 4 });
    }
    const houses = new Map(rows.filter(({ type }) => buildingCatalog[type].residentialGroup).map((one) => [one.id, one]));
    const hubs = rows.filter(({ type }) => !buildingCatalog[type].residentialGroup);
    const supplied = new DescribeActivitySupplyAccess({
      findByResourceRole: async (role, category) => hubs.filter(({ type }) => buildingCatalog[type].resourceRoles.some((entry) => entry.role === role && entry.categories.includes(category))),
    });
    const repository = { findResidentialHouses: async () => [...houses.values()], saveArrivals: async (id, fields) => { houses.set(id, { ...houses.get(id), ...fields }); } };
    const residents = new Map(Object.entries(citizens).map(([id, people]) => [id, people.map((one) => ({ ...one, health: Number(one.health), mentalHealth: Number(one.mentalHealth) }))]));
    const partners = draw.chance(0.1) ? 0 : asks.partners ?? 0;
    const turn = draw.chance(0.8) ? (draw.chance(0.5) ? 60 : 84) : 61;
    seen.levels.add(retiredPrestigeLevel([...houses.values()], residents, partners));
    const groups = new WelcomeHouseGroups(repository, async () => residents);
    groups.setActivityAccessCheck(async (house) => !(await supplied.execute(house)).some((gap) => gap.status === 'no-hub'));
    await groups.execute({ turn, partners, periodKey: 1 });
    const after = [...houses.values()];
    seen.waiting += Object.keys(after[0].applicants).length;
    seen.filled += after.filter(({ movedIn }) => movedIn?.turn === turn).length;
    seen.renown += after.filter(({ booking }) => booking?.by === 'renown').length;
    seen.wealth += after.filter(({ booking }) => booking?.by === 'wealth').length;
    cities.push({ rows, citizens, partners, turn, expected: after });
  }
  expect([...seen.levels].sort()).toEqual([0, ...PRESTIGE_LEVELS.map((_, index) => index + 1)]);
  expect(Math.min(seen.waiting, seen.filled, seen.renown, seen.wealth)).toBeGreaterThan(0);
  return cities;
}

(file ? describe : describe.skip)('the town of the month', () => {
  test('writes what drawn months do', async () => {
    const draw = seeded(48);
    const citizenDraw = seeded(23);
    const deathDraw = seeded(53);
    const hungerDraw = seeded(71);
    const reserveDraw = seeded(83);
    await db.open();
    await db.houses.clear();
    await db.citizens.clear();

    let month = 0;
    let sequence = 0;
    const registry = new DexieCitizenRegistry({ currentTurn: () => month, random: citizenDraw.next, newId: () => uuid('20000000', (sequence += 1)) });
    let arrivals = [];
    db.citizens.hook('creating', (key, citizen) => { arrivals.push({ house: citizen.houseId, ...harnessCitizen(citizen) }); });

    const houseTypes = Object.keys(buildingCatalog).filter((type) => buildingCatalog[type].residentialGroup);
    const workTypes = Object.keys(buildingCatalog).filter((type) => !buildingCatalog[type].residentialGroup && !buildingCatalog[type].isRoad && getDefaultEmployees(type).worker_need > 0);
    // A second construction company, for the sites to be shared.
    workTypes.push('BuildersYard');
    const types = [...Array.from({ length: 4 }, () => houseTypes).flat(), ...workTypes, 'House-Red', 'House-Red', 'House-Red'];
    const free = [];
    for (let x = 0; x < 16; x += 1) for (let y = 0; y < 16; y += 1) free.push({ x, y });
    let buildings = 0;
    for (const type of types) {
      const house = Boolean(buildingCatalog[type].residentialGroup);
      const [{ x, y }] = free.splice(draw.below(free.length), 1);
      await db.houses.add(canonicalizeHouseRecord({
        hamletId: TEST_HAMLET_ID,
        instanceId: uuid('10000000', (buildings += 1)),
        type,
        x,
        y,
        price: 10,
        pop: 0,
        stocks: {},
        roads: draw.chance(0.9) ? 1 : 0,
        // Some still live in tents, which no service turns into a house.
        ...(house ? { level: type === 'House-Mayor' || draw.chance(0.8) ? 1 : 0 } : { employees: getDefaultEmployees(type) }),
      }));
    }
    const rows = async () => (await db.houses.toArray()).sort((a, b) => (a.instanceId < b.instanceId ? -1 : 1));
    const citizens = async () => Object.fromEntries([...(await registry.forHamlet(TEST_HAMLET_ID))].map(([house, list]) => [house, list.map(harnessCitizen)]));
    // The founders are there from the start, nobody joins them; so is a group in most of the houses.
    const housing = new DexieHousingBuildingRepository({ citizens: registry });
    for (const row of (await rows()).filter(({ type }) => buildingCatalog[type].residentialGroup)) {
      if (row.type === 'House-Mayor') await housing.saveArrivals(row.instanceId, { pop: 6, livedInSince: 0 }, { trades: FOUNDER_TRADES });
      else if (draw.chance(0.7)) await housing.saveArrivals(row.instanceId, { pop: 6, livedInSince: 0 });
    }
    // A house of invalids for life: nobody there could hold a post, and nobody leaves for want of one.
    const invalidHouse = (await rows()).findLast(({ type, pop }) => type === 'House-Red' && pop > 0);
    const invalids = (await registry.forHamlet(TEST_HAMLET_ID)).get(invalidHouse.instanceId).map((citizen) => ({ ...citizen, invalid: true }));
    await db.transaction('rw', db.houses, db.citizens, () => registry.updateHealth(invalids));
    const residentsAtStart = await citizens();
    const start = (await rows()).map(harnessRow);
    const houseRows = start.filter((row) => buildingCatalog[row.type].residentialGroup);
    // How well each house is served: the good ones climb the ladder, the neglected fall ill.
    const care = new Map(houseRows.map((row, index) => [row.id, [0.97, 0.8, 0, 0][index % 4]]));
    const distress = new Map();
    // Half of the neglected go hungry or thirsty; the others live on, without a job or an income.
    const deprived = new Map(houseRows.map((row, index) => [row.id, index % 4 === 2 ? ['hunger', 'thirst'][index % 8 === 2 ? 0 : 1] : null]));

    const citizensByHouse = () => registry.forHamlet(TEST_HAMLET_ID);
    const arrivalsOfDay = new WelcomeHouseGroups(housing, citizensByHouse);
    const statusOf = (citizen, type) => {
      if (isInvalid(citizen, houseInvalidityRule(type))) return 'invalid';
      return citizen.health < HEALTH_SICK_BELOW || citizen.mentalHealth < HEALTH_SICK_BELOW ? 'sick' : 'fit';
    };
    const employment = new DexieEmploymentBuildingRepository();
    const founderPlan = founderPlanOf({ ...Object.fromEntries(FOUNDER_WORKPLACES.map((type) => [founderWorkPost(type), { limit: 2 }])), [EXPLORER_POST]: { limit: 1 } });
    // What the State has that day, and the journeys it paid.
    let cash = 0;
    let journeys = [];
    const explorers = new SendExplorers({
      repository: housing,
      citizensByHouse,
      isFit: (citizen, type) => statusOf(citizen, type) === 'fit',
      explorersByHouse: async () => {
        const snapshots = await employment.listAllSnapshots();
        const founders = foundersByPost(snapshots, founderPlan)[EXPLORER_POST] - foundersAway(snapshots);
        return new Map((await rows()).map((row) => [row.instanceId, row.type === 'House-Mayor' ? founders : row.freeTime?.explore ?? 0]));
      },
      tradesAtWork: async () => foundersAtWorkplaces(await employment.listAllSnapshots()),
      packProvisions: async ({ houseId, turn, meals }) => FeedHouses.provisionsOf({ rows: await rows(), houseId, turn, daysPerMonth: 5, meals }),
      takeFromReserve: async ({ id, fields }) => { await db.houses.update(id, fields); },
      pay: async ({ houseId, cityId }) => {
        if (cash < EXPEDITION_PAY * 100) return false;
        cash -= EXPEDITION_PAY * 100;
        journeys.push({ houseId, cityId });
        return true;
      },
    });
    const evolveOne = new EvolveHouseBuilding(housing);
    // Read once a month, before the ladder: no staff or road moves during that pass.
    let standing = [];
    const holders = async (role, category) => standing
      .filter((row) => (buildingCatalog[row.type].resourceRoles ?? []).some((entry) => entry.role === role && entry.categories.includes(category)))
      .map((row) => ({ id: row.instanceId, type: row.type, x: row.x, y: row.y, roadCount: row.roads, worker: row.employees?.worker ?? 0, workerNeed: row.employees?.worker_need ?? 0 }));
    const access = new DescribeActivitySupplyAccess({ findByResourceRole: holders });
    const supplied = async (house) => !(await access.execute(house)).some((gap) => gap.status === 'no-hub');
    evolveOne.setActivityAccessCheck(supplied);
    arrivalsOfDay.setActivityAccessCheck(supplied);
    const evolution = new EvolveAllHouseBuildings(housing, evolveOne);
    let draws = [];
    const drawn = () => {
      const value = deathDraw.next();
      draws.push(String(value));
      return value;
    };
    const health = new EvolveHealthOfHouses(housing, registry, drawn);
    const outbreaks = new RunOutbreaks(housing, citizensByHouse, drawn);
    const workers = new DistributeCityWorkers(employment, {
      citizenProvidesSkillAtLevel: (house, skill, level) => houseCitizenHasSkillAtLevel({ level: house.level, residentialGroup: residentialGroupForHouseType(house.type) }, skill, level),
      citizens: {
        byHouse: citizensByHouse,
        statusOf,
        assign: (changes) => registry.assignWorkplaces(TEST_HAMLET_ID, changes),
      },
    });
    const departures = new RunDepartures(housing, citizensByHouse);
    const wealthyWatch = new WatchWealthyHouses(housing, citizensByHouse);

    const seen = { unable: 0, volunteers: 0, atRest: 0, fromReserve: 0, weakened: 0, renown: 0, explorer: 0, journeys: 0, returned: 0, home: 0, food: 0, order: 0, money: 0, up: 0, down: 0, arrived: 0, impatient: 0, jobless: 0, hungry: 0, noIncome: 0, thirsty: 0, bedridden: 0, plague: 0, hastened: 0, foraging: 0, building: 0, health: 0, suicides: 0, departed: 0, disappointed: 0, richWorkers: 0, invalid: 0, absent: 0, appointed: 0, builders: 0, btp: 0 };
    const steps = [];
    for (month = 0; month < MONTHS; month += 1) {
      const monthIndex = month % 12;
      const monthNumber = month + 1;
      const patches = [];
      // In the end the city looks after everyone.
      const sought = month >= SOUGHT_FROM;
      if (sought) for (const id of care.keys()) { care.set(id, 0.97); deprived.set(id, null); }
      const residents = await citizens();
      for (const row of await rows()) {
        const patch = {};
        if (draw.chance(0.03)) patch.roads = row.roads > 0 ? 0 : 1;
        if (keepsWildFood(row.type) && reserveDraw.chance(0.25)) patch.wildReserve = { fish: [100 * reserveDraw.below(20), 0, 0, 0, 50, 0, 0, 0] };
        if (buildingCatalog[row.type].residentialGroup) {
          const served = () => draw.chance(care.get(row.instanceId));
          // A household like any other turns out to be rich.
          if (row.type !== 'House-Mayor' && row.pop > 0 && !row.wealthy && draw.chance(0.015)) patch.wealthy = true;
          // And some have the house they came for: one level above, since this town's warehouse seldom works and a house goes down the same day.
          if (row.type !== 'House-Mayor' && row.pop > 0 && draw.chance(0.01)) Object.assign(patch, { wealthy: true, level: WEALTHY_HOME_LEVEL + 1 });
          // The player prepares an explorer, and most of the time tells him to leave.
          if (draw.chance(0.6)) patch.explorerBag = { ...bagOf(row), groups: 1 + draw.below(EXPEDITION_MAX_GROUPS), ordered: draw.chance(0.8) };
          const without = (Object.values(row.mealTable?.hunger ?? {})[0] ?? 0) + 1;
          const thirst = draw.chance(0.97) && deprived.get(row.instanceId) === 'thirst' ? (row.mealTable?.thirst ?? 0) + 1 : 0;
          const boils = month % 3 === 0;
          const unfiltered = draw.chance(0.9) ? 600 : 0;
          const drank = { clean: 0, boiled: boils ? unfiltered : 0, raw: boils ? 0 : unfiltered, juice: 0 };
          patch.mealTable = { thirst, tap: 0, drank, fire: { hearth: 0, onTheWay: 0, brought: 0, asked: 0, burnt: 0, cold: month % 5 === 0 ? month % 13 : 0 }, fresh: {}, reserve: draw.chance(0.7) ? { wheat: 700 } : {}, onTheWay: {}, brought: {}, eaten: {}, lastEaten: {}, missed: { someone: 0, ...Object.fromEntries((residents[row.instanceId] ?? []).map(({ id }) => [id, hungerDraw.chance(0.6) ? 0 : 2 ** hungerDraw.below(11) - 1])) }, hunger: { someone: draw.chance(0.9) && deprived.get(row.instanceId) === 'hunger' ? without : 0 } };
          // The founders themselves do not eat enough some days: they leave the workplaces.
          if (row.type === 'House-Mayor' && reserveDraw.chance(0.3)) patch.mealTable.missed.someone = 1023;
          patch.servedFlags = Object.fromEntries(SERVICES.filter(served).map((service) => [service, Math.max(1, monthNumber - (draw.chance(0.8) ? 0 : draw.below(4)))]));
          for (const field of OUTCOME_FIELDS) {
            const fed = served();
            const kinds = fed ? 1 + draw.below(5) : draw.below(2);
            patch[field] = { month: draw.chance(0.95) ? monthNumber : Math.max(1, monthNumber - 1), demand: 4, taken: fed ? 4 : 1, totalUnfed: fed ? 0 : 3, categoriesTaken: ['a', 'b', 'c', 'd', 'e'].slice(0, kinds), takenByCategory: {} };
          }
        }
        // No house takes anyone for a while, then all do again.
        if (sought && month < REOPENED_FROM && buildingCatalog[row.type].residentialGroup) patch.repopulationBans = { rentUnpaid: { until: month + 2, remaining: 2 } };
        if (Object.keys(patch).length === 0) continue;
        await db.houses.put({ ...row, ...patch });
        patches.push({ id: row.instanceId, ...(patch.wildReserve ? { wildReserve: patch.wildReserve } : {}), ...(patch.wealthy ? { wealthy: true } : {}), ...(patch.level ? { level: patch.level } : {}), ...(patch.explorerBag ? { explorerBag: patch.explorerBag } : {}), ...(patch.repopulationBans ? { repopulationBans: patch.repopulationBans } : {}), ...(patch.roads === undefined ? {} : { roadCount: patch.roads }), ...(patch.servedFlags ? { servedFlags: patch.servedFlags, mealTable: patch.mealTable, ...Object.fromEntries(OUTCOME_FIELDS.map((field) => [field, patch[field]])) } : {}) });
      }
      const signals = new Map();
      for (const row of houseRows) {
        const months = draw.chance(care.get(row.id) < 0.5 ? 0.2 : 0.04) ? (distress.get(row.id) ?? 0) + 1 : draw.chance(0.6) ? 0 : distress.get(row.id) ?? 0;
        distress.set(row.id, months);
        if (months > 0) signals.set(row.id, months);
      }
      const freeTime = freeTimePlanOf(Object.fromEntries(
        FREE_ACTIVITY_TYPES.filter(() => draw.chance(0.4)).map(({ type }) => [type, { priority: 1 + draw.below(PRIORITY_BOXES), limit: draw.chance(0.6) ? draw.below(5) : null }]),
      ));
      const plan = staffingPlanOf(Object.fromEntries(
        staffedTypes().filter(() => draw.chance(0.5)).map((type) => [type, { priority: 1 + draw.below(PRIORITY_BOXES), limit: draw.chance(0.4) ? draw.below(4) : null }])
          .concat(draw.chance(0.6) ? [['BuildersYard', { priority: 1, limit: null }]] : []),
      ));
      arrivals = [];
      draws = [];

      const plague = await outbreaks.execute({ turn: month, daysPerMonth: 5, deathsEnabled: true });
      const pace = { patience: Object.values(PATIENCE_BY_DIFFICULTY)[draw.below(4)], benefitPercent: draw.below(4) * 30, gatheringAid: month < SHARED_UNTIL ? 6 : 0 };
      const impatient = await departures.executeDay({ turn: month, daysPerMonth: 5, ...pace });
      const partners = draw.below(30) + (sought ? 30 : 0);
      const { arrived } = await arrivalsOfDay.execute({ turn: month, partners, periodKey: monthNumber });
      const treasury = draw.below(4) * EXPEDITION_PAY * 100;
      [cash, journeys] = [treasury, []];
      const reserveBefore = JSON.stringify((await rows()).map(({ wildReserve }) => wildReserve ?? null));
      await explorers.execute({ turn: month });
      seen.fromReserve += JSON.stringify((await rows()).map(({ wildReserve }) => wildReserve ?? null)) === reserveBefore ? 0 : 1;
      standing = await rows();
      const evolved = await evolution.execute({ periodKey: monthNumber });
      const judged = await health.execute({ turn: month, monthKey: month, periodKey: monthNumber, deathsEnabled: true });
      const sites = Array.from({ length: draw.below(5) }, () => ({
        skills: [['construction-amateur', 'construction-simple'], ['construction-simple'], ['btp']][draw.below(3)], maxBuilders: 1 + draw.below(9),
      }));
      const monthOpens = draw.chance(0.3);
      // The core reads it from the city itself.
      const upkeep = (await rows()).reduce((sum, row) => sum + buildingMaintenanceCost(row.type, levelOfRow(row)), 0);
      const distributed = await workers.execute({ plan, founderPlan, freeTime, sites, upkeep, monthIndex, monthOpens, turn: month });
      // Some of them owe the city their house too: they lose it all at once.
      const mortgages = new Map([...signals].filter((_, at) => at % 5 === 0));
      const fortunes = Object.fromEntries(houseRows.map(({ id }) => [id, draw.chance(0.95) ? 50000 : 50]));
      const disappointed = await wealthyWatch.execute({ monthKey: month, moneyOf: async (id) => fortunes[id] });
      // One house works and is never paid: it leaves for want of an income, with a job.
      const paid = new Set(houseRows.filter(({ id }, index) => draw.chance(care.get(id) < 0.5 ? 0.02 : 0.5) && (sought || index !== 1)).map(({ id }) => id));
      const left = await departures.executeMonth({ monthKey: month, turn: month, paid, signals: { rentUnpaid: signals, mortgageUnpaid: mortgages, disappointed } });
      // Those who left leave their posts, as the game's month does (runGameTurnEconomy.js)
      if (left.departed > 0) await workers.execute({ plan, founderPlan, freeTime, sites, upkeep, monthIndex, monthOpens, turn: month });

      const after = (await rows()).map(harnessRow);
      const workersOf = (id) => after.reduce((sum, row) => sum + (row.workerSources?.[id] ?? 0), 0);
      expect(after.filter((row) => workersOf(row.id) > row.pop)).toEqual([]);
      const residentsAfter = await citizens();
      const changes = evolved.changes.map((change) => ({
        houseId: change.houseId,
        previousLevel: change.previousLevel,
        targetLevel: change.targetLevel,
        previousPop: change.previousPop,
        targetPop: change.targetPop,
        unmet: (change.unmetRequirements ?? []).map(({ kind, category, current, target }) => ({ kind, category, current, target })),
      }));
      seen.unable += after.filter((row) => row.pop > 0 && row.type !== 'House-Mayor' && !row.expedition && row.joblessSince == null
        && residentsAfter[row.id].every((citizen) => citizen.invalid && citizen.workplaceId === null)).length;
      seen.up += changes.filter((change) => change.targetLevel > change.previousLevel).length;
      seen.down += changes.filter((change) => change.targetLevel < change.previousLevel).length;
      seen.arrived += arrived;
      seen.journeys += journeys.length;
      seen.returned += after.filter((row) => row.type === 'House-Mayor' && row.explorerBack?.turn === month).length;
      for (const by of ['renown', 'explorer']) seen[by] += after.filter((row) => row.booking?.by === by && row.booking.since === month).length;
      for (const wait of ['home', 'food', 'order', 'money']) seen[wait] += after.filter((row) => row.expeditionWait === wait).length;
      seen.impatient += impatient.departed;
      for (const cause of ['jobless', 'hungry', 'noIncome', 'thirsty']) seen[cause] += after.filter((row) => row.movedOut?.turn === month && row.movedOut.cause === cause).length;
      seen.foraging += after.filter((row) => row.freeTime?.forage > 0).length;
      seen.building += after.filter((row) => row.freeTime?.build > 0).length;
      seen.bedridden += after.filter((row) => row.outbreak).length;
      seen.plague += Object.values(plague.deaths).reduce((sum, count) => sum + count, 0);
      seen.hastened += after.flatMap((row) => Object.values(row.departures ?? {})).filter(({ extra }) => extra > 0).length;
      seen.health += judged.deaths;
      seen.suicides += judged.suicides;
      seen.departed += left.departed;
      seen.disappointed += after.filter((row) => row.movedOut?.turn === month && row.movedOut.cause === 'disappointed').length;
      seen.richWorkers += after.filter((row) => row.wealthy && row.pop > 0 && workersOf(row.id) > 0).length;
      seen.invalid += after.reduce((sum, row) => sum + (row.invalidCount ?? 0), 0);
      seen.weakened += after.reduce((sum, row) => sum + (row.weakened ?? 0), 0);
      seen.absent += after.reduce((sum, row) => sum + Object.keys(row.absentSources ?? {}).length, 0);
      const crews = after.flatMap((row) => row.crews ?? []);
      seen.builders += crews.filter((crew) => crew.role === 'builder' && Object.keys(crew.sources).length > 0).length;
      seen.btp += crews.filter((crew) => crew.skill === 'btp' && Object.keys(crew.sources).length > 0).length;
      const volunteers = after.filter((row) => !buildingCatalog[row.type].employment?.appointed).reduce((sum, row) => sum + Object.values(row.appointedFrom ?? {}).reduce((all, count) => all + count, 0), 0);
      seen.volunteers += volunteers;
      seen.atRest += volunteers === 0 ? 1 : 0;
      seen.appointed += after.reduce((sum, row) => sum + Object.keys(row.appointedFrom ?? {}).length, 0);
      steps.push({
        monthKey: month,
        monthNumber,
        patches,
        freeTime,
        staffing: plan,
        sites,
        month: MONTH_IDS[monthIndex],
        monthOpens,
        partners,
        treasury,
        pace,
        paid: [...paid],
        fortunes,
        signals: Object.fromEntries(signals), mortgages: Object.fromEntries(mortgages),
        arrivals,
        draws,
        expected: {
          plague: plague.deaths,
          impatient: impatient.leavers,
          journeys,
          changes,
          judged,
          available: distributed.availableWorkers,
          labourMarket: distributed.labourMarket,
          departed: left.leavers,
          rows: after,
          citizens: residentsAfter,
        },
      });
    }
    // The scenario reaches every branch it is there for.
    expect(Object.entries(seen).filter(([, count]) => count === 0)).toEqual([]);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify({ start, citizens: residentsAtStart, founderPlan, steps, cities: await drawnCities() }));
  }, 240000);
});
