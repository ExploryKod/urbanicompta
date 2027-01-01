import { describe, test, expect } from '@jest/globals';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { FeedHouses } from '../../src/contexts/supply/application/commands/FeedHouses.js';
import { getResourceRoles } from '../../src/shared/building-catalog/resourceRoleQueries.js';
import { EXPEDITION_MAX_GROUPS } from '../../src/shared/population/ImmigrationCatalog.js';
import { mealsForGroups } from '../../src/shared/population/ExpeditionPolicy.js';
import { bedriddenOf, OUTBREAKS } from '../../src/shared/population/OutbreakCatalog.js';
import { WOOD_RESOURCE } from '../../src/shared/resource-catalog/ResourceCategoryCatalog.js';
import { WILD_FOODS } from '../../src/shared/resource-catalog/WildFoodCatalog.js';
import { depositKindsOf } from '../../src/shared/building-catalog/depositQueries.js';
import { foundersByPost } from '../../src/contexts/employment/domain/policies/FounderPostPolicy.js';
import { EXPLORER_POST, FORAGER_POST, FOUNDER_POSTS, TAX_COLLECTOR_POST, WOOD_GATHERER_POST } from '../../src/shared/population/FounderPostCatalog.js';
import { workPercentOf, portionsIn } from '../../src/shared/population/HouseMealPolicy.js';
import { FORAGER_PORTIONS_BY_DIFFICULTY } from '../../src/shared/population/MealCatalog.js';
import { SEASON_IDS } from '../../src/shared/time/TimeCalendar.js';
import { getFoundingCamp } from '../../src/shared/gameplay/foundingCamp.js';

/**
 * Drawn days of the founders and two houses around them fed by the JS, with a granary and its common reserve of wild food in two games out of three, for the Rust core to feed them again (`urbanicompta-rs/urbanicompta-core/tests/founders.rs`). FOUNDERS_OUT=<file> writes
 * them.
 */
const file = process.env.FOUNDERS_OUT;

function seeded(seed) {
  let state = seed;
  return (count) => {
    state = (state * 48271) % 2147483647;
    return state % count;
  };
}

(file ? describe : describe.skip)('the days of the houses', () => {
  test('writes what drawn days leave of the food and the hunger', async () => {
    const below = seeded(5);
    const { buildingType, founders } = getFoundingCamp();
    const HOUSES = ['camp', 'house-1', 'house-2'];
    const people = Object.fromEntries(HOUSES.map((house) => [house, Array.from({ length: founders }, (_, at) => `${house}-${at}`)]));
    const goods = getResourceRoles(buildingType).find((entry) => entry.mealByMeal).categories;
    const games = [];
    for (let game = 0; game < 30; game += 1) {
      const homes = HOUSES.map((id, at) => ({ instanceId: id, id, type: at === 0 ? buildingType : 'House-Red', kind: 'house', level: 1, x: 6 + 4 * at, y: 8, roads: 0, pop: founders, stocks: { food: 0 },
        // The pantry of some houses is kept for a source, or closed.
        ...(game % 2 === 0 ? {} : { stockPlaces: { food: [{ market: 12 }, { gathering: 6, closed: 6 }, { closed: 12 }, { market: 6 }][(game + at) % 4] } }) }));
      const nature = Array.from({ length: 1 + below(12) }, (_, at) => {
        const type = ['Tree-Chene', 'Tree-Fruit', 'Bush-Berries', 'Water-Piece', 'Wild-Plants', 'Cactus-Pear'][below(6)];
        // A tree in four belongs to the workplace that planted it: nobody gathers its wood.
        return {
          instanceId: `piece-${at}`, id: `piece-${at}`, type, category: 'nature', x: below(24), y: below(24), roads: 0, ...(below(4) === 0 ? { planted: true } : {}),
          stocks: Object.fromEntries(depositKindsOf(type).filter((kind) => WILD_FOODS[kind] || kind === WOOD_RESOURCE).map((kind) => [kind, kind === WOOD_RESOURCE ? below(4) * 10 : below(8)])),
        };
      });
      const granary = game % 3 === 2 ? null : { instanceId: 'granary', id: 'granary', type: 'Windmill-001', kind: 'building', x: 0, y: 0, roads: 1, pop: 0, stocks: { food: 0 }, employees: { worker: 0, worker_need: 6 } };
      const foragerPortions = Object.values(FORAGER_PORTIONS_BY_DIFFICULTY)[game % 4];
      const rows = new Map([...homes, ...nature, ...(granary ? [granary] : [])].map((row) => [row.instanceId, row]));
      const start = structuredClone([...rows.values()]);
      let foragers = [0, 0, 0];
      let woodGatherers = [0, 0, 0];
      let explorers = [0, 0, 0];
      const canDie = below(2) === 0;
      const feed = new FeedHouses({
        buildings: {
          listAllBuildingRows: async () => structuredClone([...rows.values()]),
          listNatureItems: async () => structuredClone(nature.map(({ instanceId }) => rows.get(instanceId)).filter(Boolean)),
          updateBuildingFields: async (id, fields) => { rows.set(id, { ...rows.get(id), ...fields }); },
          saveStocks: async (id, stocks) => { rows.set(id, { ...rows.get(id), stocks: { ...rows.get(id).stocks, ...stocks } }); },
        },
        citizensByHouse: async () => new Map(HOUSES.map((house) => [house, people[house].map((id) => ({ id }))])),
        foragersByHouse: async () => new Map(HOUSES.map((house, at) => [house, foragers[at]])),
        woodGatherersByHouse: async () => new Map(HOUSES.map((house, at) => [house, woodGatherers[at]])),
        removeBuilding: async ({ instanceId }) => { rows.delete(instanceId); },
        // Those ready to leave: the founder on a journey holds the only post of the camp.
        explorersByHouse: async () => new Map(HOUSES.map((house, at) => [house, at === 0 && rows.get(house).expedition ? 0 : explorers[at]])),
        foundersCanDie: () => canDie,
        foragerPortions: async () => foragerPortions,
      });
      const daysPerMonth = [5, 10, 30][below(3)];
      const days = [];
      for (let day = 0; day < 60; day += 1) {
        if (day % 7 === 0) {
          foragers = HOUSES.map(() => below(founders + 1));
          woodGatherers = HOUSES.map(() => below(4));
          explorers = HOUSES.map(() => below(2));
          HOUSES.forEach((house) => {
            const away = below(3) === 0 ? people[house][below(founders)] : null;
            rows.get(house).explorerBag = below(4) === 0 ? null : { meals: below(6), groups: 1 + below(EXPEDITION_MAX_GROUPS), ordered: false, readyOn: null };
            const illness = ['dysentery', 'cold'][below(2)];
            rows.get(house).outbreak = below(3) > 0 ? null : { illness, workPercent: OUTBREAKS[illness].workPercent, since: day, until: day + 5, sick: people[house].filter((id) => id !== away).slice(0, 1 + below(2)) };
            rows.get(house).expedition = away && { citizenId: away, cityId: 'somewhere', left: day, reaches: day + 1, back: day + 6, groups: 3, visited: 0, found: 0 };
          });
          // The founders' plan fills the three posts: together they are no more than the founders.
          const upright = founders - bedriddenOf(rows.get('camp')).length - (explorers[0] > 0 || rows.get('camp').expedition ? 1 : 0);
          foragers[0] = Math.min(foragers[0], upright);
          woodGatherers[0] = Math.min(woodGatherers[0], upright - foragers[0]);
        }
        // Somebody works at the granary now and then, and its harvests leave it more or less room.
        if (granary && day % 5 === 0) {
          rows.get('granary').employees = { worker: below(3), worker_need: 6 };
          rows.get('granary').stocks = { food: below(3) * 460 };
        }
        const atGranary = granary && { workers: rows.get('granary').employees.worker, stocks: rows.get('granary').stocks };
        const [season, monthNumber] = [SEASON_IDS[Math.floor(day / 15)], Math.floor(day / daysPerMonth) + 1];
        // A market delivers now and then.
        const delivered = HOUSES.map(() => (below(9) === 0 ? { [goods[below(goods.length)]]: 1 + below(3) } : {}));
        HOUSES.forEach((house, at) => {
          for (const [good, units] of Object.entries(delivered[at])) {
            const { stocks } = rows.get(house);
            rows.get(house).stocks = { ...stocks, [good]: (stocks[good] ?? 0) + units, food: stocks.food + units };
          }
        });
        // The water of a tank reaches a house now and then, much of it or little.
        const water = HOUSES.map(() => (below(5) === 0 ? 1 + below(20) : 0));
        HOUSES.forEach((house, at) => { rows.get(house).stocks = { ...rows.get(house).stocks, water: (rows.get(house).stocks.water ?? 0) + water[at] }; });
        // So do some logs.
        const logs = HOUSES.map(() => (below(12) === 0 ? 1 + below(3) : 0));
        HOUSES.forEach((house, at) => { const { stocks } = rows.get(house); rows.get(house).stocks = { ...stocks, firewood: (stocks.firewood ?? 0) + logs[at], heat: (stocks.heat ?? 0) + logs[at] }; });
        // One game in two has a dry summer.
        const rawWater = !(season === 'summer' && game % 2 === 1);
        await feed.execute({ season, monthNumber, turn: day, daysPerMonth, rawWater });
        // What the founders levy of the taxes that day: the gatherers and the explorer first.
        const limits = { [FORAGER_POST]: foragers[0], [WOOD_GATHERER_POST]: woodGatherers[0], [EXPLORER_POST]: explorers[0] };
        const plan = Object.keys(FOUNDER_POSTS).map((type) => ({ type, priority: type in limits ? 1 : 2, limit: limits[type] ?? null }));
        const collectors = foundersByPost([...rows.values()].map((row) => ({ ...row, appointedFrom: {} })), plan)[TAX_COLLECTOR_POST];
        days.push({
          taxes: collectors > 0 ? workPercentOf(rows.get('camp')) : 0,
          season, monthNumber, turn: day, rawWater, foragers, woodGatherers, explorers, delivered, logs,
          houses: HOUSES.map((house) => {
            const after = rows.get(house);
            const asked = 1 + below(mealsForGroups(EXPEDITION_MAX_GROUPS));
            return {
              water: water[HOUSES.indexOf(house)],
              outbreak: after.outbreak,
              bag: after.explorerBag,
              expedition: after.expedition,
              // What the bag of an explorer that waits for so many meals would take that day.
              asked, provisions: FeedHouses.provisionsOf({ rows: [...rows.values()], houseId: house, turn: day, daysPerMonth, meals: asked }),
              table: after.mealTable, consumption: after.lastConsumption, waterLeft: after.stocks.water, drunk: after.lastWaterConsumption, workPercent: workPercentOf(after), food: after.stocks.food,
              logsLeft: after.stocks.firewood, heated: after.lastHeatConsumption,
            };
          }),
          granary: atGranary && { ...atGranary, after: rows.get('granary').wildReserve ?? null },
          // A tree with no wood left is off the map.
          wild: nature.map(({ instanceId }) => rows.get(instanceId)?.stocks ?? null),
        });
      }
      games.push({ start, foragerPortions, canDie, daysPerMonth, days });
    }
    const all = games.flatMap((game) => game.days).flatMap((day) => day.houses);
    expect(all.some((house) => Object.values(house.table.hunger).includes(30))).toBe(true);
    expect(all.some((house) => portionsIn(house.table.brought) > 0 && house.workPercent < 100)).toBe(true);
    expect(all.some((house) => house.consumption.categoriesTaken.length > 1)).toBe(true);
    expect(all.some(({ table: { fire } }) => fire.cold > 5)).toBe(true);
    expect(all.some(({ table: { fire } }) => fire.brought > 0 && fire.onTheWay > 0)).toBe(true);
    expect(all.some((house) => house.heated.takenByCategory.firewood > 0)).toBe(true);
    expect(games.some(({ days }) => days.at(-1).wild.includes(null))).toBe(true);
    for (const kind of ['clean', 'boiled', 'raw', 'juice']) expect(all.some((house) => house.table.drank[kind] > 0)).toBe(true);
    expect(all.some((house) => house.table.thirst > 5)).toBe(true);
    expect(all.some((house) => house.table.tap > 0 && house.table.drank.clean > 0 && house.table.drank.raw > 0)).toBe(false);
    expect(all.some((house) => house.table.drank.clean > 0 && house.table.drank.raw > 0)).toBe(true);
    expect(all.some((house) => house.provisions === null)).toBe(true);
    expect(all.some((house) => house.provisions !== null && house.provisions.fields.stocks.food < house.food)).toBe(true);
    expect(all.some((house) => house.provisions !== null && house.provisions.meals < house.asked)).toBe(true);
    const reserves = games.flatMap((game) => game.days).filter(({ granary }) => granary?.after && Object.keys(granary.after).length > 0);
    expect(reserves.length).toBeGreaterThan(100);
    expect(all.some((house) => house.provisions?.reserve)).toBe(true);
    for (const kind of Object.keys(WILD_FOODS)) expect(all.some((house) => house.table.brought[kind] > 0)).toBe(true);

    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify({ people, forager: FORAGER_POST, wood: WOOD_GATHERER_POST, explorer: EXPLORER_POST, posts: Object.keys(FOUNDER_POSTS), games }));
  });
});
