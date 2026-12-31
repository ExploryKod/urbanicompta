import {
  DAYS_A_DRINK_ERASES, DAYS_A_MEAL_ERASES, FORAGING_DAYS_AHEAD, FORAGING_MIN_WORK_PERCENT, HUNGER_STAGES, HUNGER_WINDOW_DAYS, JUICE_PERCENT, PORTIONS_PER_MEAL,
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

const copyOf = (fresh) => Object.fromEntries(Object.entries(fresh).map(([kind, batches]) => [kind, [...batches]]));

const add = (food, kind, portions) => { food[kind] = (food[kind] ?? 0) + portions; };

const byName = ([a], [b]) => (a < b ? -1 : 1);

/** The foods there are some of, in the order of their names. */
const kept = (food) => Object.fromEntries(Object.entries(food).filter(([, portions]) => portions > 0).sort(byName));

export const keptFresh = (fresh) => Object.fromEntries(Object.entries(fresh).filter(([, batches]) => batches.some((portions) => portions > 0)).sort(byName));

/** How many times longer than in a house a food keeps there: once. */
const AT_HOME = 1;

/** A night has passed: what was brought is a day older, and what no longer keeps is thrown away. `shelfFactor`: how many times longer than in a house it keeps there. */
export const aged = (fresh, shelfFactor) => Object.fromEntries(Object.entries(fresh).map(([kind, batches]) => [kind, [0, ...batches].slice(0, WILD_FOODS[kind].keepsDays * shelfFactor)]));

/** What goes bad first, then what the house holds the most of: the wild food before the market's. */
function nextFood(fresh, reserve, shelfFactor) {
  let best = null;
  for (const [kind, batches] of Object.entries(fresh).sort(byName)) {
    batches.forEach((portions, age) => {
      const daysLeft = WILD_FOODS[kind].keepsDays * shelfFactor - age;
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

/** Takes a meal from food that holds one at least, and adds it to `eaten`. */
export function eatMeal(fresh, reserve, eaten, shelfFactor) {
  let left = PORTIONS_PER_MEAL;
  while (left > 0) {
    const { kind, from, at } = nextFood(fresh, reserve, shelfFactor);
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
 * What a house drinks in a day: the tank's water, else raw water, and what the juice of its food makes up for when the ponds are dry.
 * @param {{ people: number, eaten: Portions, thirst: number, cleanWater: boolean, rawWater: boolean }} day `thirst`: the days without enough to drink before it
 * @returns {{ drank: { clean: number, raw: number, juice: number }, thirst: number }}
 */
function drinkOfDay({ people, eaten, thirst, cleanWater, rawWater }) {
  const need = people * 100;
  const clean = cleanWater ? need : 0;
  const raw = rawWater ? need - clean : 0;
  const juicy = Object.entries(eaten).reduce((sum, [kind, portions]) => sum + portions * (JUICE_PERCENT[kind] ?? 0), 0);
  const juice = Math.min(need - clean - raw, Math.floor(juicy / PORTIONS_PER_MEAL));
  const drunk = clean + raw + juice;
  // Half a drink keeps them going, and quenches nothing.
  const after = drunk >= need ? Math.max(0, thirst - DAYS_A_DRINK_ERASES) : 2 * drunk >= need ? thirst : Math.min(STARVATION_DAYS, thirst + 1);
  return { drank: { clean, raw, juice }, thirst: after };
}

/** Whether everybody in a house eats and drinks enough: nobody `unfed`, and no thirst that weighs on the work. A slight hunger is no reason. @param {MealTable | null | undefined} table none before their first day */
export const eatsAndDrinksEnough = (table) => !hungerStagesOf(table).some(({ unfed }) => unfed) && workWhenThirsty(table?.thirst ?? 0) === 100;

/** @param {MealTable | null | undefined} table @returns {number} the days without a meal of the hungriest of the house */
export function longestHunger(table) {
  return Math.max(0, ...Object.values(table?.hunger ?? {}));
}

/**
 * A day of a house: its foragers bring food back, then each of its people eats a meal, the hungriest first: from the wild food, then from the market baskets it opens, the food
 * it has not eaten for the longest first. While an explorer's bag is being filled, a meal a day is left on the table for it (packProvisions), even if somebody goes without: the house goes a
 * little hungry for it, and stops as soon as one of its people does not eat enough (`unfed`).
 *
 * While the city's granary takes wild food in (WildReservePolicy.js), the house keeps the meals of the day only and carries the rest there, up to the room there is; and whoever finds nothing at home,
 * not even a market basket, eats a meal of that common reserve, but for what is `promised` to the bags of the explorers.
 * @param {object} day
 * @param {MealTable | null} day.table none on their first day
 * @param {ReadonlyArray<string>} day.people their citizen ids, in their house's order (who eats first among equals)
 * @param {number} day.foragers how many of them gather
 * @param {number} day.foragerPortions what a well-fed one brings back in a day (`foragerPortionsOf`, GatheringPolicy.js)
 * @param {{ fresh: Record<string, number[]>, room: number, promised: number, shelfFactor: number } | null} day.granary the common reserve as this house finds it, the portions it still takes in and
 *   those nobody may eat; null in a city without a granary
 * @param {number} day.provisions the portions an explorer's bag still waits for: gathered on top of their own meals, and set aside from them
 * @param {number | null} day.pantry the most wild food it may keep ahead, in portions (what is eaten the same day takes no place); null when none may come home
 * @param {ReadonlyArray<{ kind: string, held: number }>} day.wild the baskets of wild food in reach, in season, in the order they are gathered
 * @param {ReadonlyArray<{ kind: string, held: number }>} day.market the baskets of food the market delivered to the house, in the catalog's order
 * @param {number} day.mealsPerBasket a basket feeds one person for a month: the days of a month
 * @param {number} day.turn
 * @param {boolean} day.cleanWater whether the water of a tank reached the house for all its people
 * @param {boolean} day.rawWater whether there is raw water to drink (hasRawWater, ClimatePolicy.js)
 * @param {boolean} day.canDie whether hunger kills them: the founders, in a game that can be lost (the others leave before)
 * @returns {{ table: MealTable, gathered: number, opened: Record<string, number>, reserve: Record<string, number[]> | null }} the baskets taken from nature, those taken from the market's, by good, and what the
 *   house leaves of the common reserve
 */
export function mealDay({ table, people, foragers, foragerPortions, granary, provisions, pantry, wild, market, mealsPerBasket, turn, canDie, cleanWater, rawWater }) {
  if (typeof cleanWater !== 'boolean' || typeof rawWater !== 'boolean') throw new Error('[meals] the day does not say what water the house can drink (cleanWater, rawWater)');
  if (!Number.isInteger(provisions)) throw new Error(`[meals] what is gathered for an explorer is a count of portions, got ${provisions}`);
  if (!Number.isInteger(foragerPortions)) throw new Error(`[meals] what a gatherer brings back in a day is not told, got ${foragerPortions}`);
  if (granary === undefined) throw new Error('[meals] the day does not say what the common reserve of the granary is (granary), nor that there is none (null)');
  if (pantry !== null && !(pantry >= 0)) throw new Error(`[meals] the day does not say how much wild food the house may keep (pantry), got ${pantry}`);
  const before = table ?? FIRST_DAY;
  const basket = mealsPerBasket * PORTIONS_PER_MEAL;
  const fresh = aged(before.fresh, AT_HOME);
  const common = granary && copyOf(granary.fresh);
  const reserve = { ...before.reserve };
  const onTheWay = { ...before.onTheWay };
  const [brought, eaten] = [{}, {}];
  const freshHeld = () => portionsIn(freshPortions(fresh));

  // What the gatherers can still carry today, and how many of the baskets around they have taken.
  let able = Math.floor((foragerPortions * foragers * Math.max(FORAGING_MIN_WORK_PERCENT, workPercentOf(table))) / 100);
  let gathered = 0;
  const left = wild.map(({ held }) => held);
  /** Brings so many portions back, as far as they can, into `store`: what was left on the way first. */
  const gather = (portionsWanted, store, shelfFactor) => {
    let wanted = Math.min(able, Math.max(0, portionsWanted));
    const bring = (kind) => {
      const portions = Math.min(wanted, onTheWay[kind]);
      onTheWay[kind] -= portions;
      add(brought, kind, portions);
      store[kind] ??= Array(WILD_FOODS[kind].keepsDays * shelfFactor).fill(0);
      store[kind][0] += portions;
      wanted -= portions;
      able -= portions;
    };
    Object.keys(onTheWay).sort().forEach(bring);
    wild.forEach(({ kind }, at) => {
      for (; left[at] > 0 && wanted > 0; left[at] -= 1) {
        gathered += 1;
        add(onTheWay, kind, basket);
        bring(kind);
      }
    });
  };
  const mealsAhead = (days) => days * PORTIONS_PER_MEAL * people.length + provisions - freshHeld();
  if (pantry !== null) gather(mealsAhead(1), fresh, AT_HOME);
  if (common) gather(granary.room, common, granary.shelfFactor);
  if (pantry !== null) gather(Math.min(mealsAhead(FORAGING_DAYS_AHEAD), pantry - freshHeld()), fresh, AT_HOME);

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
    if (isMeal()) eatMeal(fresh, reserve, eaten, AT_HOME);
    else if (common && portionsIn(freshPortions(common)) - granary.promised >= PORTIONS_PER_MEAL) eatMeal(common, {}, eaten, granary.shelfFactor);
    else {
      next[at] = Math.min(STARVATION_DAYS, days[at] + 1);
      continue;
    }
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
      ...drinkOfDay({ people: people.length, eaten, thirst: before.thirst, cleanWater, rawWater }),
    },
    gathered,
    opened,
    reserve: common && keptFresh(common),
  };
}

/**
 * The meals an explorer's bag takes, as many as there are up to `meals`: from the common reserve of the granary first, then from his house's table once it has eaten: what goes bad first, then the
 * market baskets it opens.
 * @param {{ table: MealTable | null, granary: { fresh: Record<string, number[]>, shelfFactor: number } | null, meals: number, market: ReadonlyArray<{ kind: string, held: number }>, mealsPerBasket: number, turn: number }} params
 *   `market`, `mealsPerBasket`, `turn`: as a day's
 * @returns {{ meals: number, table: MealTable, opened: Record<string, number>, reserve: Record<string, number[]> | null } | null} `reserve`: what is left of the common one; null when there is no meal anywhere
 */
export function packProvisions({ table, granary, meals, market, mealsPerBasket, turn }) {
  if (granary === undefined) throw new Error('[meals] the provisions do not say what the common reserve of the granary is (granary), nor that there is none (null)');
  const common = granary && copyOf(granary.fresh);
  const before = table ?? FIRST_DAY;
  const fresh = copyOf(before.fresh);
  const [reserve, lastEaten] = [{ ...before.reserve }, { ...before.lastEaten }];
  const [opened, packed] = [{}, {}];
  const isMeal = () => portionsIn(freshPortions(fresh)) + portionsIn(reserve) >= PORTIONS_PER_MEAL;
  let count = 0;
  for (; common && count < meals && portionsIn(freshPortions(common)) >= PORTIONS_PER_MEAL; count += 1) eatMeal(common, {}, packed, granary.shelfFactor);
  while (count < meals) {
    if (!isMeal()) openBasket({ market, opened, reserve, lastEaten, basket: mealsPerBasket * PORTIONS_PER_MEAL, turn });
    if (!isMeal()) break;
    eatMeal(fresh, reserve, packed, AT_HOME);
    count += 1;
  }
  if (count === 0) return null;
  return { meals: count, table: { ...before, fresh: keptFresh(fresh), reserve: kept(reserve), lastEaten: Object.fromEntries(Object.entries(lastEaten).sort(byName)) }, opened, reserve: common && keptFresh(common) };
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
