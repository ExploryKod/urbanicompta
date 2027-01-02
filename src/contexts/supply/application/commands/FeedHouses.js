import { depositKindsOf } from '../../../../shared/building-catalog/depositQueries.js';
import { getResourceRoles } from '../../../../shared/building-catalog/resourceRoleQueries.js';
import { FORAGING_RANGE, PORTIONS_PER_MEAL } from '../../../../shared/population/MealCatalog.js';
import { awayFrom, bagOf, lackingIn, travellerOf } from '../../../../shared/population/ExpeditionPolicy.js';
import { gatheringOf } from '../../../../shared/population/GatheringPolicy.js';
import { bedriddenOf } from '../../../../shared/population/OutbreakCatalog.js';
import { residentsCountOf } from '../../../../shared/population/residentsCount.js';
import {
  aged, burnOfDay, burnPerLog, burntByEach, consumptionOfHeat, consumptionOfMeals, consumptionOfWater, drinkPerUnit, filteredWaterOf, fireDaysOf, freshPortions, hungerStagesOf, mealDay, mealsOfHouses, packProvisions,
  portionsIn, warmedBy,
} from '../../../../shared/population/HouseMealPolicy.js';
import { houseIsOutsideHealth } from '../../../../shared/population/workforceQueries.js';
import { wildReserveCapacity, wildReserveOf } from '../../../../shared/population/WildReservePolicy.js';
import { isSpent, WILD_FOODS } from '../../../../shared/resource-catalog/WildFoodCatalog.js';
import { WOOD_PER_LOG, WOOD_RESOURCE } from '../../../../shared/resource-catalog/ResourceCategoryCatalog.js';
import { compareIds } from '../../../../shared/ordering/compareIds.js';
import { MONTHS_PER_YEAR } from '../../../../shared/time/TimeCalendar.js';
import { lotsOnceUsedUp } from '../../domain/policies/HubLotsPolicy.js';
import { isWithinRange, manhattanDistance } from '../../domain/policies/ResourceRangePolicy.js';
import { woodPercentOf } from '../../../../shared/equipment/houseHearth.js';
import { computeConsumerDemand, hasResourceRole } from '../../domain/policies/ResourceRolePolicy.js';
import { gatheredRoomInHouse } from '../../domain/policies/StockRoomPolicy.js';
import { takeCategoryAmount } from '../../domain/value-objects/ResourceStock.js';

const needOf = (type) => getResourceRoles(type).find((entry) => entry.mealByMeal === true) ?? null;

/** The need of filtered water of a house, drunk every day out of its own stock. */
function waterNeedOf(type) {
  const need = getResourceRoles(type).find((entry) => entry.drunkDaily === true);
  if (!need) throw new Error(`[meals] a "${type}" declares no water to drink (drunkDaily)`);
  return need;
}

/** What a house burns, every day out of its own stock. */
function heatNeedOf(type) {
  const need = getResourceRoles(type).find((entry) => entry.burntDaily === true);
  if (!need) throw new Error(`[meals] a "${type}" declares nothing to burn (burntDaily)`);
  return need;
}

/**
 * Every house gathers the wild food and the wood around it, eats a meal, lights its fire and drinks, once a day (see HouseMealPolicy.js), one house after the other in the order of their ids: what one
 * took is gone for the next. Who gathers is the employment's to say (the founders at those posts, the citizens without a job elsewhere). What they have beyond the meals of the day goes to the common
 * reserve of the granary, where whoever lacks food finds some (WildReservePolicy.js). The wood is cut from the wild trees, never from those a workplace planted, and a tree with no wood left is felled.
 */
export class FeedHouses {
  /**
   * @param {object} deps
   * @param {import('../ports/SupplyBuildingRepository.js').SupplyBuildingRepository} deps.buildings
   * @param {() => Promise<Map<string, ReadonlyArray<{ id: string }>>>} deps.citizensByHouse in each house's own order
   * @param {(rows: ReadonlyArray<object>) => Promise<Map<string, number>>} deps.foragersByHouse the people of each house who gather; a house absent from it has none
   * @param {(rows: ReadonlyArray<object>) => Promise<Map<string, number>>} deps.explorersByHouse the people of each house about to leave for an explorer's journey
   * @param {() => boolean} deps.foundersCanDie
   * @param {() => Promise<number>} deps.foragerPortions what a well-fed gatherer brings back in a day (`foragerPortionsOf`, GatheringPolicy.js)
   * @param {(rows: ReadonlyArray<object>) => Promise<Map<string, number>>} deps.woodGatherersByHouse the people of each house who gather wood; a house absent from it has none
   * @param {(params: { instanceId: string }) => Promise<unknown>} deps.removeBuilding takes a felled tree off the map
   */
  constructor({ buildings, citizensByHouse, foragersByHouse, woodGatherersByHouse, explorersByHouse, foundersCanDie, foragerPortions, removeBuilding }) {
    if (typeof removeBuilding !== 'function') throw new Error('[meals] whoever gathers wood fells trees: removeBuilding is needed to take them off the map');
    this.buildings = buildings;
    this.citizensByHouse = citizensByHouse;
    this.foragersByHouse = foragersByHouse;
    this.woodGatherersByHouse = woodGatherersByHouse;
    this.removeBuilding = removeBuilding;
    this.explorersByHouse = explorersByHouse;
    this.foundersCanDie = foundersCanDie;
    this.foragerPortions = foragerPortions;
  }

  /**
   * @param {{ season: string, monthNumber: number, turn: number, daysPerMonth: number, rawWater: boolean }} params `season`: a season id of the calendar; `rawWater`: whether there is raw water to drink (hasRawWater)
   * @returns {Promise<Array<{ houseId: string, pop: number, taken: number, totalKey: string }>>} house by house: who has eaten, the filtered water used since the month began, and the logs a month of today's fire
   *   burns
   */
  async execute({ season, monthNumber, turn, daysPerMonth, rawWater }) {
    const { houses, foragers, rows } = await this.#houses();
    const explorers = await this.explorersByHouse(rows);
    const woodGatherers = await this.woodGatherersByHouse(rows);
    const people = await this.citizensByHouse();
    const nature = foragers.size > 0 || woodGatherers.size > 0 ? await this.#natureInSeason(season) : [];
    const touched = new Set();
    const fed = [];
    const foragerPortions = await this.foragerPortions();
    const residentsOf = (row) => (people.get(row.instanceId) ?? []).map((citizen) => citizen.id).filter((citizenId) => citizenId !== travellerOf(row));
    // The common reserve: a day older, and shared house after house.
    const reserve = wildReserveOf(rows);
    let common = reserve && aged(reserve.fresh, reserve.shelfFactor);
    const capacity = reserve ? wildReserveCapacity(rows, { people: houses.reduce((sum, { row }) => sum + residentsOf(row).length, 0), mealsPerBasket: daysPerMonth }) : 0;
    const heldInCommon = () => portionsIn(freshPortions(common));
    // The bags that are being filled come first: what they wait for is theirs, unless their own house does not eat enough. What the reserve lacks, the house gathers and sets aside.
    let promised = 0;
    const provisions = new Map(houses.map(({ row }) => {
      const asked = explorers.get(row.instanceId) > 0 && travellerOf(row) === null ? lackingIn(bagOf(row)) : 0;
      const fromReserve = common && !hungerStagesOf(row.mealTable).some(({ unfed }) => unfed) ? Math.min(asked, Math.floor((heldInCommon() - promised) / PORTIONS_PER_MEAL)) : 0;
      promised += fromReserve * PORTIONS_PER_MEAL;
      return [row.instanceId, (asked - fromReserve) * PORTIONS_PER_MEAL];
    }));
    for (const { row, need } of houses) {
      const id = row.instanceId;
      const residents = residentsOf(row);
      if (residents.length === 0 && !row.mealTable) continue;
      const upright = residents.length - bedriddenOf(row).filter((citizenId) => residents.includes(citizenId)).length;
      const gatherers = Math.min(foragers.get(id) ?? 0, upright);
      const sources = gatherers > 0 ? wildFoodInReach(row, nature) : [];
      const cutters = Math.min(woodGatherers.get(id) ?? 0, upright - gatherers);
      const trees = cutters > 0 ? wildTreesInReach(row, nature) : [];
      const water = waterNeedOf(row.type);
      const [waterGood] = water.categories;
      const waterHeld = row.stocks[waterGood] ?? 0;
      const heat = heatNeedOf(row.type);
      const [log] = heat.categories;
      const burn = burnOfDay(heat, season);
      const { table, gathered, opened, waterOpened, logsOpened, logsCut, reserve: left } = mealDay({
        table: row.mealTable ?? null,
        people: residents,
        foragers: gatherers,
        foragerPortions,
        granary: common && { fresh: common, room: Math.max(0, capacity - heldInCommon()), promised, shelfFactor: reserve.shelfFactor },
        provisions: provisions.get(id),
        pantry: gatheredRoomInHouse(row, { category: need.categories[0], wanted: Math.ceil(computeConsumerDemand({ ...row, pop: residentsCountOf(row) }, need.categories[0], (monthNumber - 1) % MONTHS_PER_YEAR) * need.stockTarget.periods), daysPerMonth }),
        wild: sources,
        market: need.categories.map((kind) => ({ kind, held: row.stocks[kind] ?? 0 })),
        mealsPerBasket: daysPerMonth,
        turn,
        canDie: houseIsOutsideHealth(row.type) && this.foundersCanDie(),
        filtered: { held: waterHeld, perUnit: drinkPerUnit({ amount: water.amount, daysPerMonth }) },
        rawWater,
        wood: { held: row.stocks[log] ?? 0, perLog: burnPerLog(daysPerMonth), ...burn, gatherers: cutters, inReach: trees.reduce((sum, { stocks }) => sum + logsIn(stocks), 0) },
        outbreak: row.outbreak ?? null,
      });

      common = left;
      let toTake = gathered;
      for (const { piece, kind, held } of sources) {
        if (toTake === 0) break;
        const taken = Math.min(toTake, held);
        piece.stocks[kind] = held - taken;
        touched.add(piece);
        toTake -= taken;
      }
      let toCut = logsCut;
      for (const tree of trees) {
        if (toCut === 0) break;
        const cut = Math.min(toCut, logsIn(tree.stocks));
        tree.stocks[WOOD_RESOURCE] -= cut * WOOD_PER_LOG;
        touched.add(tree);
        toCut -= cut;
        // Felled: nobody finds its game any more.
        if (isSpent(tree.stocks)) tree.felled = true;
      }
      const used = { ...opened, ...(logsOpened > 0 ? { [log]: logsOpened } : {}) };
      const { lots, circuits: { [log]: logCircuits = {}, ...circuits } } = lotsAfter(row, used);
      if (Object.keys(used).length > 0 || waterOpened > 0) {
        const eaten = stocksAfter(row, need, opened);
        await this.buildings.saveStocks(id, { ...eaten, ...takeCategoryAmount(eaten, log, logsOpened, heat.categories, heat.totalKey), [waterGood]: waterHeld - waterOpened });
      }
      const consumption = consumptionOfMeals({ table, before: row[need.outcomeField] ?? null, goods: need.categories, opened, circuits, monthNumber, turn, daysPerMonth });
      const drunk = consumptionOfWater({ table, before: row[water.outcomeField] ?? null, good: waterGood, opened: waterOpened, monthNumber });
      const heated = consumptionOfHeat({ table, before: row[heat.outcomeField] ?? null, good: log, opened: logsOpened, circuits: logCircuits, burn, monthNumber });
      await this.buildings.updateBuildingFields(id, {
        mealTable: table, [need.outcomeField]: consumption, [water.outcomeField]: drunk, [heat.outcomeField]: heated, ...(Object.keys(used).length > 0 ? { lots } : {}),
      });
      fed.push({ houseId: id, pop: residents.length, taken: consumption.taken, totalKey: need.totalKey });
      fed.push({ houseId: id, pop: residents.length, taken: drunk.takenByCategory[waterGood] ?? 0, totalKey: waterGood });
      // A house whose filtered water spares its fire lacks nothing.
      const { asked, burnt } = table.fire;
      fed.push({ houseId: id, pop: residents.length, taken: (residents.length * heat.amountBySeason[season] * (asked > 0 ? burnt / asked : 1)) / daysPerMonth, totalKey: heat.totalKey });
    }
    for (const { id, stocks, felled } of touched) await (felled ? this.removeBuilding({ instanceId: id }) : this.buildings.updateBuildingFields(id, { stocks }));
    if (reserve && JSON.stringify(common) !== JSON.stringify(reserve.fresh)) await this.buildings.updateBuildingFields(reserve.id, { wildReserve: common });
    return fed;
  }

  /**
   * What an explorer's bag can take once his house has eaten, nothing written: how many meals, up to those the bag waits for, from the common reserve of the granary first, then from the house's table;
   * what the house's row becomes, and what is left of the reserve (null when it gives nothing). Null when there is no meal anywhere.
   * @param {{ rows: ReadonlyArray<object>, houseId: string, turn: number, daysPerMonth: number, meals: number }} params `rows`: the buildings of the hamlet
   * @returns {{ meals: number, fields: { mealTable: object, stocks: object, lots: object }, reserve: { id: string, fields: { wildReserve: object } } | null } | null}
   */
  static provisionsOf({ rows, houseId, turn, daysPerMonth, meals }) {
    const house = rows.find(({ instanceId }) => instanceId === houseId);
    if (!house) throw new Error(`[meals] ${houseId} is no building of the hamlet: nobody can take provisions from it`);
    const common = wildReserveOf(rows);
    const need = needOf(house.type);
    if (!need) throw new Error(`[meals] a "${house.type}" has no table: nobody can take provisions from it`);
    const market = need.categories.map((kind) => ({ kind, held: house.stocks[kind] ?? 0 }));
    const packed = packProvisions({ table: house.mealTable ?? null, granary: common, meals, mealsPerBasket: daysPerMonth, turn, market });
    return packed && {
      meals: packed.meals,
      fields: { mealTable: packed.table, stocks: stocksAfter(house, need, packed.opened), lots: lotsAfter(house, packed.opened).lots },
      reserve: common && portionsIn(freshPortions(packed.reserve)) < portionsIn(freshPortions(common.fresh)) ? { id: common.id, fields: { wildReserve: packed.reserve } } : null,
    };
  }

  /** The hamlet's gatherers, and how many of them find nothing left to take in this season. @param {{ season: string }} params @returns {Promise<{ foragers: number, idle: number }>} */
  async describeGathering({ season }) {
    const { houses, foragers } = await this.#houses();
    const nature = await this.#natureInSeason(season);
    const gathering = houses.filter(({ row }) => foragers.has(row.instanceId)).map(({ row }) => ({
      count: foragers.get(row.instanceId), idle: portionsIn(row.mealTable?.onTheWay ?? {}) === 0 && wildFoodInReach(row, nature).length === 0,
    }));
    const total = (some) => some.reduce((sum, { count }) => sum + count, 0);
    return { foragers: total(gathering), idle: total(gathering.filter(({ idle }) => idle)) };
  }

  /**
   * The gathering of the day that has been played, for the whole hamlet: what was brought back (in portions, by food), who gathered and how many of them have nothing left to take, the meals
   * people went without, and how many are kept in bed by an illness.
   * @param {{ season: string }} params
   */
  async gatheredToday({ season }) {
    const { houses } = await this.#houses();
    const brought = {};
    for (const { row } of houses) for (const [kind, portions] of Object.entries(row.mealTable?.brought ?? {})) brought[kind] = (brought[kind] ?? 0) + portions;
    const rows = houses.map(({ row }) => row);
    return { brought, ...(await this.describeGathering({ season })), missing: mealsOfHouses(rows).missing, sick: rows.reduce((sum, row) => sum + bedriddenOf(row).length, 0) };
  }

  /** What a house's sheet shows of its table, of the filtered water it keeps (`room`: what its people ask for, a month of it) and of its fire (`warmed`: how many had one on the last day). @param {{ houseId: string, season: string, monthIndex: number, daysPerMonth: number }} params */
  async describe({ houseId, season, monthIndex, daysPerMonth }) {
    const { houses, foragers, rows } = await this.#houses();
    const house = houses.find(({ row }) => row.instanceId === houseId);
    if (!house) throw new Error(`[meals] ${houseId} is not a house of the hamlet: it has no table to show`);
    const inReach = {};
    for (const { kind, held } of wildFoodInReach(house.row, await this.#natureInSeason(season))) inReach[kind] = (inReach[kind] ?? 0) + held;
    const table = house.row.mealTable ?? null;
    const toFeed = residentsCountOf(house.row) - awayFrom(house.row);
    const { categories: [water], amount, stockTarget } = waterNeedOf(house.row.type);
    const room = Math.ceil(computeConsumerDemand({ ...house.row, pop: residentsCountOf(house.row) }, water, monthIndex) * stockTarget.periods);
    const filteredWater = { good: water, room, ...filteredWaterOf({ tap: table?.tap ?? 0, held: house.row.stocks[water] ?? 0, perUnit: drinkPerUnit({ amount, daysPerMonth }), people: toFeed }) };
    const heat = heatNeedOf(house.row.type);
    const [log] = heat.categories;
    const burn = burnOfDay(heat, season);
    const perLog = burnPerLog(daysPerMonth);
    const [hearth, held] = [table?.fire.hearth ?? 0, house.row.stocks[log] ?? 0];
    const woodPercent = woodPercentOf(house.row);
    const perPerson = burntByEach(burn.perPerson, woodPercent);
    // An electric fire burns nothing: there is no wood to speak of.
    const fire = woodPercent === 0 ? null : {
      good: log, units: held + hearth / perLog, days: fireDaysOf({ hearth, held, perLog, perPerson, people: toFeed }), heats: burn.heats,
      warmed: table ? warmedBy(table.fire, perPerson) : 0, cold: table?.fire.cold ?? 0, gatherers: (await this.woodGatherersByHouse(rows)).get(houseId) ?? 0,
    };
    const outbreak = house.row.outbreak ?? null;
    return { table, filteredWater, fire, outbreak, foragers: foragers.get(houseId) ?? 0, inReach, gathering: gatheringOf({ table, outbreak, foragers: foragers.get(houseId) ?? 0, toFeed, inReach, foragerPortions: await this.foragerPortions() }) };
  }

  /**
   * Where the people of each house gather in this season, the nearest first: only the houses that have someone gathering.
   * @param {{ season: string }} params
   * @returns {Promise<Array<{ houseId: string, foragers: number, places: Array<{ x: number, y: number }> }>>}
   */
  async gatheringPlaces({ season }) {
    const { houses, foragers } = await this.#houses();
    if (foragers.size === 0) return [];
    const nature = await this.#natureInSeason(season);
    return houses.filter(({ row }) => foragers.has(row.instanceId)).map(({ row }) => ({
      houseId: row.instanceId,
      foragers: foragers.get(row.instanceId),
      // A piece may hold several foods
      places: [...new Map(wildFoodInReach(row, nature).map(({ piece: { id, x, y } }) => [id, { x, y }])).values()],
    }));
  }

  async #houses() {
    const rows = await this.buildings.listAllBuildingRows();
    const houses = rows.map((row) => ({ row, need: needOf(row.type) })).filter(({ need }) => need).sort((a, b) => compareIds(a.row.instanceId, b.row.instanceId));
    const foragers = new Map([...(await this.foragersByHouse(rows))].filter(([, count]) => count > 0));
    return { houses, foragers, rows };
  }

  /** The pieces of nature that can give a food in this season, with the foods they hold then, and the wild trees that hold a log. */
  async #natureInSeason(season) {
    const kinds = Object.keys(WILD_FOODS).filter((kind) => WILD_FOODS[kind].gatheredIn.includes(season));
    return (await this.buildings.listNatureItems())
      .map((row) => ({
        id: row.instanceId, x: row.x, y: row.y, stocks: { ...row.stocks }, kinds: kinds.filter((kind) => row.stocks?.[kind] > 0), felled: false,
        isWildTree: row.planted !== true && depositKindsOf(row.type).includes(WOOD_RESOURCE) && logsIn(row.stocks) > 0,
      }))
      .filter((piece) => piece.kinds.length > 0 || piece.isWildTree);
  }
}

/** The whole logs a tree still holds. @param {Record<string, number>} stocks */
const logsIn = (stocks) => Math.floor(stocks[WOOD_RESOURCE] / WOOD_PER_LOG);

/** What is left of a house's stocks once it has opened these baskets. */
const stocksAfter = ({ stocks }, need, opened) =>
  // Taking a basket gives back the food alone: the rest of what the house keeps (water, wood, goods) stays.
  ({ ...stocks, ...Object.entries(opened).reduce((left, [kind, baskets]) => takeCategoryAmount(left, kind, baskets, need.categories, need.totalKey), stocks) });

/** What is left of the lots of a house once it has opened these baskets, and the circuit each basket came by. */
const lotsAfter = (house, opened) => lotsOnceUsedUp(house, opened, (kind) => hasResourceRole(house.type, 'producer', kind));

/** The pieces of nature that hold wild food around a house, the nearest first: one entry per kind of food. */
function wildFoodInReach(house, nature) {
  return nature
    .filter((piece) => !piece.felled && isWithinRange(house, piece, FORAGING_RANGE))
    .flatMap((piece) => piece.kinds.filter((kind) => piece.stocks[kind] > 0).map((kind) => ({ piece, kind, held: piece.stocks[kind] })))
    .sort((a, b) => nearerTo(house)(a.piece, b.piece) || (a.kind < b.kind ? -1 : 1));
}

/** The wild trees around a house with a log left at least, the nearest first. */
function wildTreesInReach(house, nature) {
  return nature.filter((piece) => piece.isWildTree && logsIn(piece.stocks) > 0 && isWithinRange(house, piece, FORAGING_RANGE)).sort(nearerTo(house));
}

const nearerTo = (house) => (a, b) => manhattanDistance(house, a) - manhattanDistance(house, b) || a.y - b.y || a.x - b.x || compareIds(a.id, b.id);
