import { getResourceRoles } from '../../../../shared/building-catalog/resourceRoleQueries.js';
import { DRINKING, FORAGING_RANGE, PORTIONS_PER_MEAL, RAW_WATER_TYPE } from '../../../../shared/population/MealCatalog.js';
import { awayFrom, bagOf, lackingIn, travellerOf } from '../../../../shared/population/ExpeditionPolicy.js';
import { gatheringOf } from '../../../../shared/population/GatheringPolicy.js';
import { bedriddenOf } from '../../../../shared/population/OutbreakCatalog.js';
import { residentsCountOf } from '../../../../shared/population/residentsCount.js';
import { consumptionOfMeals, mealDay, mealsOfHouses, packProvisions, portionsIn } from '../../../../shared/population/HouseMealPolicy.js';
import { houseIsOutsideHealth } from '../../../../shared/population/workforceQueries.js';
import { WILD_FOODS } from '../../../../shared/resource-catalog/WildFoodCatalog.js';
import { compareIds } from '../../../../shared/ordering/compareIds.js';
import { circuitsOf, drawFromLots, reconcileLots, takeFromLots } from '../../domain/policies/HubLotsPolicy.js';
import { isWithinRange, manhattanDistance } from '../../domain/policies/ResourceRangePolicy.js';
import { hasResourceRole } from '../../domain/policies/ResourceRolePolicy.js';
import { takeCategoryAmount } from '../../domain/value-objects/ResourceStock.js';

/** What the row of a house says of the water its tank gives it (the `outcomeField` of that need). */
const WATER_OUTCOME = 'lastWaterConsumption';

const needOf = (type) => getResourceRoles(type).find((entry) => entry.mealByMeal === true) ?? null;

/**
 * Every house gathers the wild food around it and eats a meal, once a day (see HouseMealPolicy.js), one house after the other in the order of their ids: what one took is gone for
 * the next. Who gathers is the employment's to say (the founders at that post, the citizens without a job elsewhere).
 */
export class FeedHouses {
  /**
   * @param {object} deps
   * @param {import('../ports/SupplyBuildingRepository.js').SupplyBuildingRepository} deps.buildings
   * @param {() => Promise<Map<string, ReadonlyArray<{ id: string }>>>} deps.citizensByHouse in each house's own order
   * @param {(rows: ReadonlyArray<object>) => Promise<Map<string, number>>} deps.foragersByHouse the people of each house who gather; a house absent from it has none
   * @param {(rows: ReadonlyArray<object>) => Promise<Map<string, number>>} deps.explorersByHouse the people of each house about to leave for an explorer's journey
   * @param {() => boolean} deps.foundersCanDie
   */
  constructor({ buildings, citizensByHouse, foragersByHouse, explorersByHouse, foundersCanDie }) {
    this.buildings = buildings;
    this.citizensByHouse = citizensByHouse;
    this.foragersByHouse = foragersByHouse;
    this.explorersByHouse = explorersByHouse;
    this.foundersCanDie = foundersCanDie;
  }

  /**
   * @param {{ season: string, monthNumber: number, turn: number, daysPerMonth: number }} params `season`: a season id of the calendar
   * @returns {Promise<Array<{ houseId: string, pop: number, taken: number, totalKey: string }>>} who has eaten, house by house
   */
  async execute({ season, monthNumber, turn, daysPerMonth }) {
    const { houses, foragers, rows } = await this.#houses();
    const explorers = await this.explorersByHouse(rows);
    const people = await this.citizensByHouse();
    const nature = foragers.size > 0 ? await this.#natureInSeason(season) : [];
    const waters = foragers.size > 0 ? await this.#rawWaters() : [];
    const touched = new Set();
    const fed = [];
    for (const { row, need } of houses) {
      const id = row.instanceId;
      const residents = (people.get(id) ?? []).map((citizen) => citizen.id).filter((citizenId) => citizenId !== travellerOf(row));
      if (residents.length === 0 && !row.mealTable) continue;
      const gatherers = Math.min(foragers.get(id) ?? 0, residents.length - bedriddenOf(row).filter((citizenId) => residents.includes(citizenId)).length);
      const sources = gatherers > 0 ? wildFoodInReach(row, nature) : [];
      const { table, gathered, opened } = mealDay({
        table: row.mealTable ?? null,
        people: residents,
        foragers: gatherers,
        provisions: explorers.get(id) > 0 && travellerOf(row) === null ? lackingIn(bagOf(row)) * PORTIONS_PER_MEAL : 0,
        wild: sources,
        market: need.categories.map((kind) => ({ kind, held: row.stocks[kind] ?? 0 })),
        mealsPerBasket: daysPerMonth,
        turn,
        canDie: houseIsOutsideHealth(row.type) && this.foundersCanDie(),
        cleanWater: row[WATER_OUTCOME]?.month === monthNumber && row[WATER_OUTCOME].totalUnfed === 0,
        rawWaterInReach: gatherers > 0 && hasWaterInReach(row, waters),
      });

      let left = gathered;
      for (const { piece, kind, held } of sources) {
        if (left === 0) break;
        const taken = Math.min(left, held);
        piece.stocks[kind] = held - taken;
        touched.add(piece);
        left -= taken;
      }
      const { lots, circuits } = lotsAfter(row, opened);
      if (Object.keys(opened).length > 0) await this.buildings.saveStocks(id, stocksAfter(row, need, opened));
      const consumption = consumptionOfMeals({ table, before: row[need.outcomeField] ?? null, goods: need.categories, opened, circuits, monthNumber, turn, daysPerMonth });
      await this.buildings.updateBuildingFields(id, { mealTable: table, [need.outcomeField]: consumption, ...(Object.keys(opened).length > 0 ? { lots } : {}) });
      fed.push({ houseId: id, pop: residents.length, taken: consumption.taken, totalKey: need.totalKey });
    }
    for (const { id, stocks } of touched) await this.buildings.updateBuildingFields(id, { stocks });
    return fed;
  }

  /**
   * What a house that has eaten can put in its explorer's bag, nothing written: how many meals, up to those the bag waits for, and what the house's row becomes; null when nothing is left.
   * @param {{ house: { type: string, stocks: object, mealTable?: object }, turn: number, daysPerMonth: number, meals: number }} params
   * @returns {{ meals: number, fields: { mealTable: object, stocks: object, lots: object } } | null}
   */
  static provisionsOf({ house, turn, daysPerMonth, meals }) {
    const need = needOf(house.type);
    if (!need) throw new Error(`[meals] a "${house.type}" has no table: nobody can take provisions from it`);
    const market = need.categories.map((kind) => ({ kind, held: house.stocks[kind] ?? 0 }));
    const packed = packProvisions({ table: house.mealTable ?? null, meals, mealsPerBasket: daysPerMonth, turn, market });
    return packed && { meals: packed.meals, fields: { mealTable: packed.table, stocks: stocksAfter(house, need, packed.opened), lots: lotsAfter(house, packed.opened).lots } };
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
    return { table, outbreak: house.row.outbreak ?? null, foragers: foragers.get(houseId) ?? 0, inReach, rawWaterInReach: hasWaterInReach(house.row, await this.#rawWaters()), gathering: gatheringOf({ table, foragers: foragers.get(houseId) ?? 0, toFeed, inReach }) };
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

  /** The water of the map. */
  async #rawWaters() {
    return (await this.buildings.listNatureItems()).filter(({ type }) => type === RAW_WATER_TYPE);
  }

  /** The pieces of nature that can give a food in this season, with the foods they hold then. */
  async #natureInSeason(season) {
    const kinds = Object.keys(WILD_FOODS).filter((kind) => WILD_FOODS[kind].gatheredIn.includes(season));
    return (await this.buildings.listNatureItems())
      .map((row) => ({ id: row.instanceId, x: row.x, y: row.y, stocks: { ...row.stocks }, kinds: kinds.filter((kind) => row.stocks?.[kind] > 0) }))
      .filter((piece) => piece.kinds.length > 0);
  }
}

const hasWaterInReach = (house, waters) => waters.some((piece) => isWithinRange(house, piece, DRINKING.range));

/** What is left of a house's stocks once it has opened these baskets. */
const stocksAfter = ({ stocks }, need, opened) =>
  Object.entries(opened).reduce((left, [kind, baskets]) => takeCategoryAmount(left, kind, baskets, need.categories, need.totalKey), stocks);

/**
 * What is left of the lots of a house once it has opened these baskets, and the circuit each basket came by (HubLotsPolicy.js).
 * @returns {{ lots: Record<string, Record<string, number>>, circuits: Record<string, Record<string, number>> }}
 */
function lotsAfter(house, opened) {
  const lots = { ...(house.lots ?? {}) };
  const circuits = {};
  for (const [kind, baskets] of Object.entries(opened)) {
    const held = reconcileLots(lots[kind], house.stocks[kind]);
    const takes = drawFromLots(held, baskets);
    lots[kind] = takeFromLots(held, takes);
    circuits[kind] = circuitsOf(takes, { madeHere: hasResourceRole(house.type, 'producer', kind) });
  }
  return { lots, circuits };
}

/** The pieces of nature that hold wild food around a house, the nearest first: one entry per kind of food. */
function wildFoodInReach(house, nature) {
  return nature
    .filter((piece) => isWithinRange(house, piece, FORAGING_RANGE))
    .flatMap((piece) => piece.kinds.filter((kind) => piece.stocks[kind] > 0).map((kind) => ({ piece, kind, held: piece.stocks[kind] })))
    .sort((a, b) => manhattanDistance(house, a.piece) - manhattanDistance(house, b.piece)
      || a.piece.y - b.piece.y || a.piece.x - b.piece.x || compareIds(a.piece.id, b.piece.id) || (a.kind < b.kind ? -1 : 1));
}
