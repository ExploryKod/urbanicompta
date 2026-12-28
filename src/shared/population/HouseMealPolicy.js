import {
  DAYS_A_DRINK_ERASES, DAYS_A_MEAL_ERASES, DRINKING, FORAGER_DAILY_PORTIONS, FORAGING_DAYS_AHEAD, FORAGING_MIN_WORK_PERCENT, HUNGER_STAGES, HUNGER_WINDOW_DAYS, JUICE_PERCENT, PORTIONS_PER_MEAL,
  STARVATION_DAYS, THIRST_STAGES,
} from './MealCatalog.js';
import { WILD_FOODS } from '../resource-catalog/WildFoodCatalog.js';

/**
 * The table of a house: what it keeps to eat and how long each of its people has gone without a meal. It is a field of the house's row (`mealTable`), written once a day.
 * Every food is counted apart, in portions, by its kind (a wild food or a good of the market); a food there is none of is not written.
 * - `fresh`: the wild food brought back, by the age of what is left of it: today's first. It is thrown away once it is older than it keeps (`keepsDays`);
 * - `reserve`: what is left of the market baskets that were opened; `onTheWay`: of the baskets taken from nature, what was not brought back yet;
 * - `brought`: what the foragers brought back on the last day; `eaten`: what was eaten that day; `lastEaten`: the last day each food was eaten;
 * - `missed`: the meals each person missed over the last `HUNGER_WINDOW_DAYS` days, by citizen id: one bit a day, the last day first. How hungry he is comes from it (`hungerStageOf`);
 * - `hunger`: the days without a meal of each person that no later meal made up for: how close he is to leaving, or to dying;
 * - `drank`: what the house drank on the last day, a person's day being 100: filtered water (`clean`), `raw` water or the `juice` of its food; `thirst`: the days without enough to drink.
 * @typedef {Record<string, number>} Portions
 * @typedef {{ fresh: Record<string, number[]>, reserve: Portions, onTheWay: Portions, brought: Portions, eaten: Portions, lastEaten: Record<string, number>, missed: Record<string, number>, hunger: Record<string, number>, drank: { clean: number, raw: number, juice: number }, thirst: number }} MealTable
 */

/** The table of people who have just arrived. */
const FIRST_DAY = Object.freeze({
  fresh: Object.freeze({}), reserve: Object.freeze({}), onTheWay: Object.freeze({}), brought: Object.freeze({}), eaten: Object.freeze({}), lastEaten: Object.freeze({}), missed: Object.freeze({}), hunger: Object.freeze({}),
  drank: Object.freeze({ clean: 0, raw: 0, juice: 0 }), thirst: 0,
});

/** @param {Portions} food @returns {number} all the portions, whatever the food */
export const portionsIn = (food) => Object.values(food).reduce((sum, portions) => sum + portions, 0);

/** @param {Record<string, number[]>} fresh @returns {Portions} the wild food kept, whatever its age */
export const freshPortions = (fresh) => Object.fromEntries(Object.entries(fresh).map(([kind, batches]) => [kind, batches.reduce((sum, portions) => sum + portions, 0)]));

const add = (food, kind, portions) => { food[kind] = (food[kind] ?? 0) + portions; };

const byName = ([a], [b]) => (a < b ? -1 : 1);

/** The foods there are some of, in the order of their names. */
const kept = (food) => Object.fromEntries(Object.entries(food).filter(([, portions]) => portions > 0).sort(byName));

const keptFresh = (fresh) => Object.fromEntries(Object.entries(fresh).filter(([, batches]) => batches.some((portions) => portions > 0)).sort(byName));

/** A night has passed: what was brought is a day older, and what no longer keeps is thrown away. */
const aged = (fresh) => Object.fromEntries(Object.entries(fresh).map(([kind, batches]) => [kind, [0, ...batches].slice(0, WILD_FOODS[kind].keepsDays)]));

/** What goes bad first, then what the house holds the most of: the wild food before the market's. */
function nextFood(fresh, reserve) {
  let best = null;
  for (const [kind, batches] of Object.entries(fresh).sort(byName)) {
    batches.forEach((portions, age) => {
      const daysLeft = WILD_FOODS[kind].keepsDays - age;
      if (portions > 0 && (best === null || daysLeft < best.daysLeft)) best = { kind, daysLeft, age };
    });
  }
  if (best !== null) return { kind: best.kind, from: fresh[best.kind], at: best.age };
  const [kind] = Object.entries(reserve).reduce((most, food) => (food[1] > most[1] || (food[1] === most[1] && food[0] < most[0]) ? food : most));
  return { kind, from: reserve, at: kind };
}

/** One more basket of the market is opened, of the food the house has not eaten for the longest. @returns {boolean} false when there is none left */
function openBasket({ market, opened, reserve, lastEaten, basket, turn }) {
  const closed = market.filter(({ kind, held }) => held > (opened[kind] ?? 0));
  if (closed.length === 0) return false;
  const { kind } = closed.reduce((oldest, food) => ((lastEaten[food.kind] ?? -1) < (lastEaten[oldest.kind] ?? -1) ? food : oldest));
  add(opened, kind, 1);
  add(reserve, kind, basket);
  lastEaten[kind] = turn;
  return true;
}

function eatMeal(fresh, reserve, eaten) {
  let left = PORTIONS_PER_MEAL;
  while (left > 0) {
    const { kind, from, at } = nextFood(fresh, reserve);
    const portions = Math.min(left, from[at]);
    from[at] -= portions;
    add(eaten, kind, portions);
    left -= portions;
  }
}

/**
 * The last day of meals of a house, or of many added up, in meals: what its people needed, what they ate of the wild food and of the market's, what they went without, and the wild food left.
 * @typedef {{ needed: number, wild: number, market: number, missing: number, kept: number }} MealCount
 */

/** @param {MealTable | null | undefined} table none before their first day @returns {MealCount} */
export function mealsOfLastDay(table) {
  if (!table) return { needed: 0, wild: 0, market: 0, missing: 0, kept: 0 };
  const wild = portionsIn(Object.fromEntries(Object.entries(table.eaten).filter(([kind]) => Object.hasOwn(WILD_FOODS, kind)))) / PORTIONS_PER_MEAL;
  const [needed, eaten] = [Object.keys(table.hunger).length, portionsIn(table.eaten) / PORTIONS_PER_MEAL];
  return { needed, wild, market: eaten - wild, missing: Math.max(0, needed - eaten), kept: portionsIn(freshPortions(table.fresh)) / PORTIONS_PER_MEAL };
}

/** The same for a whole city. @param {ReadonlyArray<{ mealTable?: MealTable | null }>} rows @returns {MealCount} */
export function mealsOfHouses(rows) {
  return rows.map(({ mealTable }) => mealsOfLastDay(mealTable)).reduce((sum, one) => Object.fromEntries(Object.entries(sum).map(([key, count]) => [key, count + one[key]])), mealsOfLastDay(null));
}

/** The bits of the days the hunger is read from. */
const WINDOW = 2 ** HUNGER_WINDOW_DAYS - 1;

/** The meals someone missed over the last days; none before his first day in the house. @param {MealTable | null | undefined} table @param {string} id @returns {number} */
export function missedMealsOf(table, id) {
  if (!table) return 0;
  if (!table.missed) throw new Error('[meals] the table of the house does not say which meals were missed (missed)');
  let count = 0;
  for (let bits = table.missed[id] ?? 0; bits > 0; bits >>= 1) count += bits & 1;
  return count;
}

/** @param {number} missed the meals missed over the last days @returns {(typeof HUNGER_STAGES)[number]} */
export function hungerStageOf(missed) {
  if (!Number.isInteger(missed) || missed < 0) throw new Error(`[meals] the meals missed are a count, got ${missed}`);
  return HUNGER_STAGES.findLast((stage) => missed >= stage.fromMissed);
}

/** How hungry each person of a house is. @param {MealTable | null | undefined} table none before their first day: nobody is hungry yet @returns {Array<(typeof HUNGER_STAGES)[number]>} */
export const hungerStagesOf = (table) => Object.keys(table?.hunger ?? {}).map((id) => hungerStageOf(missedMealsOf(table, id)));

/** "Petite faim : 3 repas manqués en 10 jours", or the stage alone when no meal was missed. @param {number} missed the meals missed over the last days */
export function hungerWords(missed) {
  const { emoji, label } = hungerStageOf(missed);
  return missed === 0 ? `${emoji} ${label}` : `${emoji} ${label} : ${missed} repas manqué${missed > 1 ? 's' : ''} en ${HUNGER_WINDOW_DAYS} jours`;
}

/** The worst hunger among some people, the first stage when there is nobody. @param {ReadonlyArray<(typeof HUNGER_STAGES)[number]>} stages */
export const worstStage = (stages) => HUNGER_STAGES.findLast((stage) => stages.includes(stage)) ?? HUNGER_STAGES[0];

/** How many people are at each stage of hunger, by stage id. @param {ReadonlyArray<{ mealTable?: MealTable | null }>} rows @returns {Record<string, number>} */
export function hungerByStage(rows) {
  const counts = Object.fromEntries(HUNGER_STAGES.map(({ id }) => [id, 0]));
  for (const { mealTable } of rows) for (const { id } of hungerStagesOf(mealTable)) counts[id] += 1;
  return counts;
}

/** What the thirst of a house leaves of its people's work, in percent. @param {number} days without enough to drink */
const workWhenThirsty = (days) => THIRST_STAGES.findLast((stage) => days >= stage.fromDays).workPercent;

/**
 * What the hunger and the thirst of a house leave of its people's work, the worse of the two, on average and in percent: the measure of all the founders do (what they gather, the taxes they levy).
 * @param {MealTable | null | undefined} table none before their first day: nobody is hungry yet
 */
export function workPercentOf(table) {
  const stages = hungerStagesOf(table);
  if (stages.length === 0) return 100;
  return Math.min(workWhenThirsty(table.thirst), Math.floor(stages.reduce((sum, { workPercent }) => sum + workPercent, 0) / stages.length));
}

/** What hunger and thirst leave of the work of one person, the worse of the two, in percent. @param {MealTable | null | undefined} table his house's @param {string} id @returns {number} */
export function strengthOf(table, id) {
  return table ? Math.min(workWhenThirsty(table.thirst), hungerStageOf(missedMealsOf(table, id)).workPercent) : 100;
}

/**
 * How many hands a paid crew lacks one day because its people are too weak: over the days, exactly the share of their work that is lost. One person at 60 % misses four days in ten; a crew in
 * famine is not there at all.
 * @param {{ lost: number, day: number }} crew `lost`: the percents of work its people lost, added up; `day`: a whole number that grows by one a day
 */
export const handsLost = ({ lost, day }) => Math.floor(((day + 1) * lost) / 100) - Math.floor((day * lost) / 100);

/**
 * What a house drinks in a day: the tank's water, else the raw water its foragers bring back, and what the juice of its food makes up for.
 * @param {{ people: number, foragers: number, eaten: Portions, thirst: number, cleanWater: boolean, rawWaterInReach: boolean }} day `thirst`: the days without enough to drink before it
 * @returns {{ drank: { clean: number, raw: number, juice: number }, thirst: number }}
 */
function drinkOfDay({ people, foragers, eaten, thirst, cleanWater, rawWaterInReach }) {
  const need = people * 100;
  const clean = cleanWater ? need : 0;
  const raw = rawWaterInReach ? Math.min(need - clean, foragers * DRINKING.peoplePerForager * 100) : 0;
  const juicy = Object.entries(eaten).reduce((sum, [kind, portions]) => sum + portions * (JUICE_PERCENT[kind] ?? 0), 0);
  const juice = Math.min(need - clean - raw, Math.floor(juicy / PORTIONS_PER_MEAL));
  const drunk = clean + raw + juice;
  // Half a drink keeps them going, and quenches nothing.
  const after = drunk >= need ? Math.max(0, thirst - DAYS_A_DRINK_ERASES) : 2 * drunk >= need ? thirst : Math.min(STARVATION_DAYS, thirst + 1);
  return { drank: { clean, raw, juice }, thirst: after };
}

/** @param {MealTable | null | undefined} table @returns {number} the days without a meal of the hungriest of the house */
export function longestHunger(table) {
  return Math.max(0, ...Object.values(table?.hunger ?? {}));
}

/**
 * A day of a house: its foragers bring food back, then each of its people eats a meal, the hungriest first: from the wild food, then from the market baskets it opens, the food
 * it has not eaten for the longest first. While an explorer's bag is being filled, a meal a day is left on the table for it (packProvisions), even if somebody goes without: the house goes a
 * little hungry for it, and stops as soon as one of its people does not eat enough (`unfed`).
 * @param {object} day
 * @param {MealTable | null} day.table none on their first day
 * @param {ReadonlyArray<string>} day.people their citizen ids, in their house's order (who eats first among equals)
 * @param {number} day.foragers how many of them gather
 * @param {number} day.provisions the portions an explorer's bag still waits for: gathered on top of their own meals, and set aside from them
 * @param {ReadonlyArray<{ kind: string, held: number }>} day.wild the baskets of wild food in reach, in season, in the order they are gathered
 * @param {ReadonlyArray<{ kind: string, held: number }>} day.market the baskets of food the market delivered to the house, in the catalog's order
 * @param {number} day.mealsPerBasket a basket feeds one person for a month: the days of a month
 * @param {number} day.turn
 * @param {boolean} day.cleanWater whether the water of a tank reached the house for all its people
 * @param {boolean} day.rawWaterInReach whether there is water to fetch around it
 * @param {boolean} day.canDie whether hunger kills them: the founders, in a game that can be lost (the others leave before)
 * @returns {{ table: MealTable, gathered: number, opened: Record<string, number> }} the baskets taken from nature, and those taken from the market's, by good
 */
export function mealDay({ table, people, foragers, provisions, wild, market, mealsPerBasket, turn, canDie, cleanWater, rawWaterInReach }) {
  if (typeof cleanWater !== 'boolean' || typeof rawWaterInReach !== 'boolean') throw new Error('[meals] the day does not say what water the house can drink (cleanWater, rawWaterInReach)');
  if (!Number.isInteger(provisions)) throw new Error(`[meals] what is gathered for an explorer is a count of portions, got ${provisions}`);
  const before = table ?? FIRST_DAY;
  const basket = mealsPerBasket * PORTIONS_PER_MEAL;
  const fresh = aged(before.fresh);
  const reserve = { ...before.reserve };
  const onTheWay = { ...before.onTheWay };
  const [brought, eaten] = [{}, {}];
  const freshHeld = () => portionsIn(freshPortions(fresh));

  const able = Math.floor((FORAGER_DAILY_PORTIONS * foragers * Math.max(FORAGING_MIN_WORK_PERCENT, workPercentOf(table))) / 100);
  let wanted = Math.min(able, Math.max(0, FORAGING_DAYS_AHEAD * PORTIONS_PER_MEAL * people.length + provisions - freshHeld()));
  const bring = (kind) => {
    const portions = Math.min(wanted, onTheWay[kind]);
    onTheWay[kind] -= portions;
    add(brought, kind, portions);
    fresh[kind] ??= Array(WILD_FOODS[kind].keepsDays).fill(0);
    fresh[kind][0] += portions;
    wanted -= portions;
  };
  Object.keys(onTheWay).sort().forEach(bring);
  let gathered = 0;
  for (const { kind, held } of wild) {
    for (let taken = 0; taken < held && wanted > 0; taken += 1) {
      gathered += 1;
      add(onTheWay, kind, basket);
      bring(kind);
    }
  }

  const lastEaten = { ...before.lastEaten };
  const opened = {};
  // Someone who has just arrived has missed no meal.
  const missedBefore = people.map((id) => missedMealsOf(before, id));
  const setAside = provisions > 0 && !missedBefore.some((count) => hungerStageOf(count).unfed) ? PORTIONS_PER_MEAL : 0;
  const isMeal = () => freshHeld() + portionsIn(reserve) >= PORTIONS_PER_MEAL + setAside;
  const days = people.map((id) => before.hunger[id] ?? 0);
  const next = [...days];
  const missed = people.map((id) => ((before.missed[id] ?? 0) * 2 + 1) & WINDOW);
  for (const at of people.map((_, index) => index).sort((a, b) => missedBefore[b] - missedBefore[a] || days[b] - days[a] || a - b)) {
    if (canDie && days[at] >= STARVATION_DAYS) continue;
    while (!isMeal() && openBasket({ market, opened, reserve, lastEaten, basket, turn }));
    if (!isMeal()) {
      next[at] = Math.min(STARVATION_DAYS, days[at] + 1);
      continue;
    }
    eatMeal(fresh, reserve, eaten);
    next[at] = Math.max(0, days[at] - DAYS_A_MEAL_ERASES);
    missed[at] -= 1;
  }
  for (const kind of Object.keys(eaten)) lastEaten[kind] = turn;
  return {
    table: {
      fresh: keptFresh(fresh),
      reserve: kept(reserve), onTheWay: kept(onTheWay), brought: kept(brought), eaten: kept(eaten),
      lastEaten: Object.fromEntries(Object.entries(lastEaten).sort(byName)),
      missed: Object.fromEntries(people.map((id, index) => [id, missed[index]])),
      hunger: Object.fromEntries(people.map((id, index) => [id, next[index]])),
      ...drinkOfDay({ people: people.length, foragers, eaten, thirst: before.thirst, cleanWater, rawWaterInReach }),
    },
    gathered,
    opened,
  };
}

/**
 * The meals an explorer's bag takes from his house's table once it has eaten, as many as there are up to `meals`: what goes bad first, then the market baskets it opens.
 * @param {{ table: MealTable | null, meals: number, market: ReadonlyArray<{ kind: string, held: number }>, mealsPerBasket: number, turn: number }} params `market`, `mealsPerBasket`, `turn`: as a day's
 * @returns {{ meals: number, table: MealTable, opened: Record<string, number> } | null} null when the house has no meal left
 */
export function packProvisions({ table, meals, market, mealsPerBasket, turn }) {
  const before = table ?? FIRST_DAY;
  const fresh = Object.fromEntries(Object.entries(before.fresh).map(([kind, batches]) => [kind, [...batches]]));
  const [reserve, lastEaten] = [{ ...before.reserve }, { ...before.lastEaten }];
  const [opened, packed] = [{}, {}];
  const isMeal = () => portionsIn(freshPortions(fresh)) + portionsIn(reserve) >= PORTIONS_PER_MEAL;
  let count = 0;
  while (count < meals) {
    if (!isMeal()) openBasket({ market, opened, reserve, lastEaten, basket: mealsPerBasket * PORTIONS_PER_MEAL, turn });
    if (!isMeal()) break;
    eatMeal(fresh, reserve, packed);
    count += 1;
  }
  if (count === 0) return null;
  return { meals: count, table: { ...before, fresh: keptFresh(fresh), reserve: kept(reserve), lastEaten: Object.fromEntries(Object.entries(lastEaten).sort(byName)) }, opened };
}

/**
 * What a house says of its food (`lastConsumption`): the unfed are those who do not eat enough (`unfed`, HUNGER_STAGES), the variety is that of the market's foods eaten over a month's days, and the
 * baskets are those opened since the month began (`takenByCategory`), and by the circuit they came by (`takenByCircuit`: straight from the field, through a granary, imported).
 * @param {{ table: MealTable, before: { month: number, takenByCategory: Record<string, number>, takenByCircuit: Record<string, Record<string, number>> } | null, goods: ReadonlyArray<string>, opened: Record<string, number>, circuits: Record<string, Record<string, number>>, monthNumber: number, turn: number, daysPerMonth: number }} params
 */
export function consumptionOfMeals({ table, before, goods, opened, circuits, monthNumber, turn, daysPerMonth }) {
  const stages = hungerStagesOf(table);
  const totalUnfed = stages.filter(({ unfed }) => unfed).length;
  const sameMonth = before?.month === monthNumber;
  const takenByCategory = sameMonth ? { ...before.takenByCategory } : {};
  for (const [kind, baskets] of Object.entries(opened)) add(takenByCategory, kind, baskets);
  const takenByCircuit = sameMonth ? structuredClone(before.takenByCircuit) : {};
  for (const [kind, byCircuit] of Object.entries(circuits)) {
    takenByCircuit[kind] ??= {};
    for (const [circuit, baskets] of Object.entries(byCircuit)) add(takenByCircuit[kind], circuit, baskets);
  }
  return {
    month: monthNumber,
    demand: stages.length,
    taken: stages.length - totalUnfed,
    totalUnfed,
    categoriesTaken: goods.filter((kind) => table.lastEaten[kind] > turn - daysPerMonth),
    takenByCategory: Object.fromEntries(Object.entries(takenByCategory).sort(byName)),
    takenByCircuit: Object.fromEntries(Object.entries(takenByCircuit).sort(byName)),
  };
}
