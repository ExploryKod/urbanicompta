import { depositKindsOf } from '../../../../shared/building-catalog/depositQueries.js';
import { listQuantityConsumerNeeds } from '../../../../shared/building-catalog/resourceRoleQueries.js';
import { CITY_NEEDS } from '../../../../shared/population/CityNeedCatalog.js';
import { burnPerLog, drinkPerUnit, freshPortions } from '../../../../shared/population/HouseMealPolicy.js';
import { DRINK_WORDS, PORTIONS_PER_MEAL } from '../../../../shared/population/MealCatalog.js';
import { foodOriginOf } from '../../../../shared/population/NeedOriginCatalog.js';
import { wildReserveOf } from '../../../../shared/population/WildReservePolicy.js';
import { WILD_FOODS } from '../../../../shared/resource-catalog/WildFoodCatalog.js';
import { MONTHS_PER_YEAR } from '../../../../shared/time/TimeCalendar.js';

/**
 * A line of the table « stock, produit, besoin, consommé », in what the player counts it in: meals, cubic metres, logs. Null where the figure means nothing: no food is needed by itself, and raw
 * water is neither kept nor made.
 * @typedef {{ stock: number | null, made: number | null, asked: number | null, used: number | null }} Flow
 * @typedef {{ need: keyof typeof CITY_NEEDS, total: Flow, goods: Array<Flow & { kind: string }>, origins: Record<string, number> }} NeedFlow `origins`: what each origin of NeedOriginCatalog.js gave of it
 */

const sum = (values) => values.reduce((total, value) => total + value, 0);

/** What the houses ask for, for each need of the city. */
const needOf = Object.fromEntries(Object.entries(CITY_NEEDS).map(([id, { outcomeField }]) => {
  const need = listQuantityConsumerNeeds().find((entry) => entry.outcomeField === outcomeField);
  if (!need) throw new Error(`[needs] no house of the catalog keeps what it got in "${outcomeField}"`);
  return [id, need];
}));
const [FILTERED_WATER] = needOf.water.categories;
const [LOG] = needOf.heat.categories;

/** What some buildings hold of each good of the needs, the houses' tables and the common reserve of wild food included; the map's own trees and bushes are no stock. */
function stocksIn(rows, daysPerMonth) {
  const held = rows.filter(({ type }) => depositKindsOf(type).length === 0);
  const unitsOf = (good) => sum(held.map(({ stocks }) => stocks?.[good] ?? 0));
  const tables = held.map(({ mealTable }) => mealTable).filter(Boolean);
  const mealsOf = (kind) => sum(tables.map(({ fresh, reserve }) => (freshPortions(fresh)[kind] ?? 0) + (reserve[kind] ?? 0))) / PORTIONS_PER_MEAL;
  const common = freshPortions(wildReserveOf(rows)?.fresh ?? {});
  return {
    ...Object.fromEntries(Object.keys(WILD_FOODS).map((kind) => [kind, mealsOf(kind) + (common[kind] ?? 0) / PORTIONS_PER_MEAL])),
    // A basket of the market is a month of meals.
    ...Object.fromEntries(needOf.food.categories.map((kind) => [kind, mealsOf(kind) + unitsOf(kind) * daysPerMonth])),
    [FILTERED_WATER]: unitsOf(FILTERED_WATER) + sum(tables.map(({ tap }) => tap)) / drinkPerUnit({ amount: needOf.water.amount, daysPerMonth }),
    [LOG]: unitsOf(LOG) + sum(tables.map(({ fire }) => fire.hearth)) / burnPerLog(daysPerMonth),
  };
}

/** @param {{ stock: Record<string, number>, made: Record<string, number>, asked: Record<string, number>, used: Record<string, number>, drunk: Record<string, number>, byHand: Record<string, number> }} figures @returns {NeedFlow[]} */
function flowsOf({ stock, made, asked, used, drunk, byHand }) {
  const askedFor = (id) => asked[CITY_NEEDS[id].outcomeField] ?? 0;
  const foods = [...Object.keys(WILD_FOODS), ...needOf.food.categories].map((kind) => ({ kind, stock: stock[kind], made: made[kind] ?? 0, asked: null, used: used[kind] ?? 0 }));
  const waters = Object.keys(DRINK_WORDS).map((kind) => (kind === 'clean'
    ? { kind, stock: stock[FILTERED_WATER], made: made[FILTERED_WATER] ?? 0, asked: null, used: drunk.clean ?? 0 }
    : { kind, stock: null, made: null, asked: null, used: drunk[kind] ?? 0 }));
  const moved = (line) => line.stock > 0 || line.made > 0 || line.used > 0;
  const told = {
    food: { stock: sum(foods.map((food) => food.stock)), made: sum(foods.map((food) => food.made)), used: sum(foods.map((food) => food.used)), goods: foods.filter(moved) },
    water: { stock: stock[FILTERED_WATER], made: made[FILTERED_WATER] ?? 0, used: sum(Object.values(drunk)), goods: waters.filter(moved) },
    heat: { stock: stock[LOG], made: made[LOG] ?? 0, used: used[LOG] ?? 0, goods: [] },
  };
  const eatenFrom = {};
  for (const { kind, used: meals } of foods.filter((food) => food.used > 0)) eatenFrom[foodOriginOf(kind)] = (eatenFrom[foodOriginOf(kind)] ?? 0) + meals;
  const gathered = byHand[LOG] ?? 0;
  // A log is not followed to the fire: what is told is who made those of the period.
  const origins = { food: eatenFrom, water: drunk, heat: { maker: Math.max(0, told.heat.made - gathered), byHand: gathered } };
  return Object.entries(told).map(([need, { goods, ...total }]) => ({ need, total: { ...total, asked: askedFor(need) }, goods, origins: origins[need] }));
}

/** Query (CQRS read): of the food, the water and the fire, what there is, what came in, what was needed and what was used up, for the city over a year and for a house on its last day. */
export class DescribeGoodsFlows {
  /**
   * @param {{ listAllBuildingRows: () => Promise<ReadonlyArray<object>> }} buildings
   * @param {{ sumGoodsDays: (range: { fromKey: number, toKey: number }) => Promise<{ days: number } & Record<'made' | 'asked' | 'used' | 'drunk' | 'byHand', Record<string, number>>> }} trace
   */
  constructor(buildings, trace) {
    this.buildings = buildings;
    this.trace = trace;
  }

  /** The city, over the last twelve months played. @param {{ year: number, monthIndex: number, daysPerMonth: number }} now @returns {Promise<{ days: number, flows: NeedFlow[] }>} */
  async ofCity({ year, monthIndex, daysPerMonth }) {
    const toKey = year * MONTHS_PER_YEAR + monthIndex;
    const [rows, { days, ...moved }] = await Promise.all([this.buildings.listAllBuildingRows(), this.trace.sumGoodsDays({ fromKey: Math.max(0, toKey - MONTHS_PER_YEAR + 1), toKey })]);
    return { days, flows: flowsOf({ stock: stocksIn(rows, daysPerMonth), ...moved }) };
  }

  /** A house, on its last day; null before its first. What its people brought back is what it made. @param {{ houseId: string, daysPerMonth: number }} params @returns {Promise<NeedFlow[] | null>} */
  async ofHouse({ houseId, daysPerMonth }) {
    const row = (await this.buildings.listAllBuildingRows()).find(({ instanceId }) => instanceId === houseId);
    if (!row) throw new Error(`[needs] the house ${houseId} is not in the hamlet`);
    const table = row.mealTable;
    if (!table) return null;
    const people = Object.keys(table.hunger).length;
    const inMeals = (food) => Object.fromEntries(Object.entries(food).map(([kind, portions]) => [kind, portions / PORTIONS_PER_MEAL]));
    const perUnit = drinkPerUnit({ amount: needOf.water.amount, daysPerMonth });
    const perLog = burnPerLog(daysPerMonth);
    return flowsOf({
      stock: stocksIn([row], daysPerMonth),
      made: { ...inMeals(table.brought), [LOG]: table.fire.brought / perLog },
      asked: {
        [CITY_NEEDS.food.outcomeField]: people,
        [CITY_NEEDS.water.outcomeField]: (people * needOf.water.amount) / daysPerMonth,
        [CITY_NEEDS.heat.outcomeField]: table.fire.asked / perLog,
      },
      used: { ...inMeals(table.eaten), [LOG]: table.fire.burnt / perLog },
      drunk: Object.fromEntries(Object.entries(table.drank).map(([drink, amount]) => [drink, amount / perUnit])),
      byHand: { [LOG]: table.fire.brought / perLog },
    });
  }
}
