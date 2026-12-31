import { getResourceRoles } from '../../../../shared/building-catalog/resourceRoleQueries.js';
import { FORAGING_RANGE, PORTIONS_PER_MEAL } from '../../../../shared/population/MealCatalog.js';
import { awayFrom, bagOf, lackingIn, travellerOf } from '../../../../shared/population/ExpeditionPolicy.js';
import { gatheringOf } from '../../../../shared/population/GatheringPolicy.js';
import { bedriddenOf } from '../../../../shared/population/OutbreakCatalog.js';
import { residentsCountOf } from '../../../../shared/population/residentsCount.js';
import { aged, consumptionOfMeals, freshPortions, hungerStagesOf, mealDay, mealsOfHouses, packProvisions, portionsIn } from '../../../../shared/population/HouseMealPolicy.js';
import { houseIsOutsideHealth } from '../../../../shared/population/workforceQueries.js';
import { wildReserveCapacity, wildReserveOf } from '../../../../shared/population/WildReservePolicy.js';
import { WILD_FOODS } from '../../../../shared/resource-catalog/WildFoodCatalog.js';
import { compareIds } from '../../../../shared/ordering/compareIds.js';
import { MONTHS_PER_YEAR } from '../../../../shared/time/TimeCalendar.js';
import { lotsOnceUsedUp } from '../../domain/policies/HubLotsPolicy.js';
import { isWithinRange, manhattanDistance } from '../../domain/policies/ResourceRangePolicy.js';
import { computeConsumerDemand, hasResourceRole } from '../../domain/policies/ResourceRolePolicy.js';
import { gatheredRoomInHouse } from '../../domain/policies/StockRoomPolicy.js';
import { takeCategoryAmount } from '../../domain/value-objects/ResourceStock.js';

/** What the row of a house says of the water its tank gives it (the `outcomeField` of that need). */
const WATER_OUTCOME = 'lastWaterConsumption';

const needOf = (type) => getResourceRoles(type).find((entry) => entry.mealByMeal === true) ?? null;

/**
 * Every house gathers the wild food around it and eats a meal, once a day (see HouseMealPolicy.js), one house after the other in the order of their ids: what one took is gone for
 * the next. Who gathers is the employment's to say (the founders at that post, the citizens without a job elsewhere). What they have beyond the meals of the day goes to the common reserve of the
 * granary, where whoever lacks food finds some (WildReservePolicy.js).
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
   */
  constructor({ buildings, citizensByHouse, foragersByHouse, explorersByHouse, foundersCanDie, foragerPortions }) {
    this.buildings = buildings;
    this.citizensByHouse = citizensByHouse;
    this.foragersByHouse = foragersByHouse;
    this.explorersByHouse = explorersByHouse;
    this.foundersCanDie = foundersCanDie;
    this.foragerPortions = foragerPortions;
  }

  /**
   * @param {{ season: string, monthNumber: number, turn: number, daysPerMonth: number, rawWater: boolean }} params `season`: a season id of the calendar; `rawWater`: whether there is raw water to drink (hasRawWater)
   * @returns {Promise<Array<{ houseId: string, pop: number, taken: number, totalKey: string }>>} who has eaten, house by house
   */
  async execute({ season, monthNumber, turn, daysPerMonth, rawWater }) {
    const { houses, foragers, rows } = await this.#houses();
    const explorers = await this.explorersByHouse(rows);
    const people = await this.citizensByHouse();
    const nature = foragers.size > 0 ? await this.#natureInSeason(season) : [];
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
      const gatherers = Math.min(foragers.get(id) ?? 0, residents.length - bedriddenOf(row).filter((citizenId) => residents.includes(citizenId)).length);
      const sources = gatherers > 0 ? wildFoodInReach(row, nature) : [];
      const { table, gathered, opened, reserve: left } = mealDay({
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
        cleanWater: row[WATER_OUTCOME]?.month === monthNumber && row[WATER_OUTCOME].totalUnfed === 0,
        rawWater,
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
      const { lots, circuits } = lotsAfter(row, opened);
      if (Object.keys(opened).length > 0) await this.buildings.saveStocks(id, stocksAfter(row, need, opened));
      const consumption = consumptionOfMeals({ table, before: row[need.outcomeField] ?? null, goods: need.categories, opened, circuits, monthNumber, turn, daysPerMonth });
      await this.buildings.updateBuildingFields(id, { mealTable: table, [need.outcomeField]: consumption, ...(Object.keys(opened).length > 0 ? { lots } : {}) });
      fed.push({ houseId: id, pop: residents.length, taken: consumption.taken, totalKey: need.totalKey });
    }
    for (const { id, stocks } of touched) await this.buildings.updateBuildingFields(id, { stocks });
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

  /** What a house's sheet shows of its table. @param {{ houseId: string, season: string }} params */
  async describe({ houseId, season }) {
    const { houses, foragers } = await this.#houses();
    const house = houses.find(({ row }) => row.instanceId === houseId);
    if (!house) throw new Error(`[meals] ${houseId} is not a house of the hamlet: it has no table to show`);
    const inReach = {};
    for (const { kind, held } of wildFoodInReach(house.row, await this.#natureInSeason(season))) inReach[kind] = (inReach[kind] ?? 0) + held;
    const table = house.row.mealTable ?? null;
    const toFeed = residentsCountOf(house.row) - awayFrom(house.row);
    return { table, outbreak: house.row.outbreak ?? null, foragers: foragers.get(houseId) ?? 0, inReach, gathering: gatheringOf({ table, foragers: foragers.get(houseId) ?? 0, toFeed, inReach, foragerPortions: await this.foragerPortions() }) };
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

  /** The pieces of nature that can give a food in this season, with the foods they hold then. */
  async #natureInSeason(season) {
    const kinds = Object.keys(WILD_FOODS).filter((kind) => WILD_FOODS[kind].gatheredIn.includes(season));
    return (await this.buildings.listNatureItems())
      .map((row) => ({ id: row.instanceId, x: row.x, y: row.y, stocks: { ...row.stocks }, kinds: kinds.filter((kind) => row.stocks?.[kind] > 0) }))
      .filter((piece) => piece.kinds.length > 0);
  }
}

/** What is left of a house's stocks once it has opened these baskets. */
const stocksAfter = ({ stocks }, need, opened) =>
  Object.entries(opened).reduce((left, [kind, baskets]) => takeCategoryAmount(left, kind, baskets, need.categories, need.totalKey), stocks);

/** What is left of the lots of a house once it has opened these baskets, and the circuit each basket came by. */
const lotsAfter = (house, opened) => lotsOnceUsedUp(house, opened, (kind) => hasResourceRole(house.type, 'producer', kind));

/** The pieces of nature that hold wild food around a house, the nearest first: one entry per kind of food. */
function wildFoodInReach(house, nature) {
  return nature
    .filter((piece) => isWithinRange(house, piece, FORAGING_RANGE))
    .flatMap((piece) => piece.kinds.filter((kind) => piece.stocks[kind] > 0).map((kind) => ({ piece, kind, held: piece.stocks[kind] })))
    .sort((a, b) => manhattanDistance(house, a.piece) - manhattanDistance(house, b.piece)
      || a.piece.y - b.piece.y || a.piece.x - b.piece.x || compareIds(a.piece.id, b.piece.id) || (a.kind < b.kind ? -1 : 1));
}
