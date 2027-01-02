import {
  DAYS_A_DRINK_ERASES, DAYS_A_FIRE_ERASES, DAYS_A_MEAL_ERASES, FORAGING_DAYS_AHEAD, FORAGING_MIN_WORK_PERCENT, HUNGER_STAGES, HUNGER_WINDOW_DAYS, JUICE_PERCENT,
  PEOPLE_WARMED_BY_A_WOOD_GATHERER, PORTIONS_PER_MEAL, STARVATION_DAYS, THIRST_STAGES,
} from './MealCatalog.js';
import { workWhenAiling } from './OutbreakCatalog.js';
import { WILD_FOODS } from '../resource-catalog/WildFoodCatalog.js';

/**
 * The table of a house: what it keeps to eat and how long each of its people has gone without a meal. It is a field of the house's row (`mealTable`), written once a day.
 * Every food is counted apart, in portions, by its kind (a wild food or a good of the market); a food there is none of is not written.
 * - `fresh`: the wild food brought back, by the age of what is left of it: today's first. It is thrown away once it is older than it keeps (`keepsDays`);
 * - `reserve`: what is left of the market baskets that were opened; `onTheWay`: of the baskets taken from nature, what was not brought back yet;
 * - `brought`: what the foragers brought back on the last day; `eaten`: what was eaten that day; `lastEaten`: the last day each food was eaten;
 * - `missed`: the meals each person missed over the last `HUNGER_WINDOW_DAYS` days, by citizen id: one bit a day, the last day first. How hungry he is comes from it (`hungerStageOf`);
 * - `hunger`: the days without a meal of each person that no later meal made up for: how close he is to leaving, or to dying;
 * - `drank`: what the house drank on the last day, a person's day being 100: filtered water (`clean`), raw water its fire `boiled`, `raw` water or the `juice` of its food; `thirst`: the days without
 *   enough to drink;
 * - `tap`: what is left to drink of the cubic metre of filtered water that was opened, in the same measure as `drank`. The whole ones wait in the house's stock;
 * - `fire`: its fire (MealCatalog.js), in hundredths of a person's log a day. `hearth`: what is left to burn of the logs opened and of the wood gathered (the whole logs wait in the house's stock);
 *   `onTheWay`: of the log cut from a tree, what was not brought back yet; `brought`, `asked` and `burnt`: on the last day; `cold`: the days of the cold season without enough fire.
 * - `fromCastle`: the portions of `eaten` that came from the granary of the abandoned castle; only there on a day some did.
 * @typedef {Record<string, number>} Portions
 * @typedef {{ hearth: number, onTheWay: number, brought: number, asked: number, burnt: number, cold: number }} Fire
 * @typedef {{ fresh: Record<string, number[]>, reserve: Portions, onTheWay: Portions, brought: Portions, eaten: Portions, lastEaten: Record<string, number>, missed: Record<string, number>, hunger: Record<string, number>, drank: { clean: number, boiled: number, raw: number, juice: number }, thirst: number, tap: number, fire: Fire }} MealTable
 */

/** The table of people who have just arrived. */
const FIRST_DAY = Object.freeze({
  fresh: Object.freeze({}), reserve: Object.freeze({}), onTheWay: Object.freeze({}), brought: Object.freeze({}), eaten: Object.freeze({}), lastEaten: Object.freeze({}), missed: Object.freeze({}), hunger: Object.freeze({}),
  drank: Object.freeze({ clean: 0, boiled: 0, raw: 0, juice: 0 }), thirst: 0, tap: 0,
  fire: Object.freeze({ hearth: 0, onTheWay: 0, brought: 0, asked: 0, burnt: 0, cold: 0 }),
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
 * @typedef {{ needed: number, wild: number, market: number, castle: number, missing: number, kept: number }} MealCount
 */

/** @param {MealTable | null | undefined} table none before their first day @returns {MealCount} */
export function mealsOfLastDay(table) {
  if (!table) return { needed: 0, wild: 0, market: 0, castle: 0, missing: 0, kept: 0 };
  const wild = portionsIn(Object.fromEntries(Object.entries(table.eaten).filter(([kind]) => Object.hasOwn(WILD_FOODS, kind)))) / PORTIONS_PER_MEAL;
  const [needed, eaten] = [Object.keys(table.hunger).length, portionsIn(table.eaten) / PORTIONS_PER_MEAL];
  // The server writes it only on a day the castle fed them.
  const castle = Object.hasOwn(table, 'fromCastle') ? table.fromCastle / PORTIONS_PER_MEAL : 0;
  return { needed, wild, market: eaten - wild - castle, castle, missing: Math.max(0, needed - eaten), kept: portionsIn(freshPortions(table.fresh)) / PORTIONS_PER_MEAL };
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
 * What the hunger, the thirst and a cold leave of the work of a house's people, the worst of them for each, on average and in percent: the measure of all the founders do (what they gather, the taxes
 * they levy).
 * @param {{ mealTable?: MealTable | null, outbreak?: object | null } | null | undefined} house no table before their first day: nobody is hungry yet
 */
export function workPercentOf(house) {
  const people = Object.keys(house?.mealTable?.hunger ?? {});
  if (people.length === 0) return 100;
  const { mealTable, outbreak } = house;
  const fit = people.map((id) => Math.min(workWhenAiling({ outbreak }, id), hungerStageOf(missedMealsOf(mealTable, id)).workPercent));
  return Math.min(workWhenThirsty(mealTable.thirst), Math.floor(fit.reduce((sum, percent) => sum + percent, 0) / people.length));
}

/** What is left of the work of one person, in percent: the worst of his hunger, his house's thirst and the cold he caught. @param {{ mealTable?: MealTable | null, outbreak?: object | null }} house his @param {string} id @returns {number} */
export function strengthOf({ mealTable, outbreak }, id) {
  const fit = workWhenAiling({ outbreak }, id);
  return mealTable ? Math.min(fit, workWhenThirsty(mealTable.thirst), hungerStageOf(missedMealsOf(mealTable, id)).workPercent) : fit;
}

/**
 * How many hands a paid crew lacks one day because its people are too weak: over the days, exactly the share of their work that is lost. One person at 60 % misses four days in ten; a crew in
 * famine is not there at all.
 * @param {{ lost: number, day: number }} crew `lost`: the percents of work its people lost, added up; `day`: a whole number that grows by one a day
 */
export const handsLost = ({ lost, day }) => Math.floor(((day + 1) * lost) / 100) - Math.floor((day * lost) / 100);

/** What a person drinks in a day. */
const DAY_OF_DRINK = 100;

/**
 * What a cubic metre of filtered water gives to drink, a person's day being 100.
 * @param {{ amount: number, daysPerMonth: number }} need `amount`: the cubic metres a person uses in a month
 */
export function drinkPerUnit({ amount, daysPerMonth }) {
  const drink = (DAY_OF_DRINK * daysPerMonth) / amount;
  if (!Number.isInteger(drink) || drink <= 0) throw new Error(`[meals] a cubic metre of water must give a whole number of hundredths of a day, got ${drink} (${amount} a month of ${daysPerMonth} days)`);
  return drink;
}

/** The filtered water of a house in cubic metres, the one opened included, and the whole days it lasts its people. @param {{ tap: number, held: number, perUnit: number, people: number }} water */
export const filteredWaterOf = ({ tap, held, perUnit, people }) => ({ units: held + tap / perUnit, days: people > 0 ? Math.floor((tap + held * perUnit) / (people * DAY_OF_DRINK)) : 0 });

/** What a person's log of a month is counted in: so many hundredths a day. */
const LOG_SHARES = 100;

/** What a log gives to burn: a person's log of a month, shared out over its days. @param {number} daysPerMonth */
export const burnPerLog = (daysPerMonth) => LOG_SHARES * daysPerMonth;

/**
 * What a person burns in a day of a season, and whether the fire heats then or only boils the water.
 * @param {{ amountBySeason: Record<string, number>, boiling: number }} need what a house burns (the catalog's `burntDaily` need): the logs of a person in a month, and those that only boil
 * @param {string} season a season id of the calendar
 * @returns {{ perPerson: number, heats: boolean }}
 */
export function burnOfDay({ amountBySeason, boiling }, season) {
  const perPerson = Math.round(amountBySeason[season] * LOG_SHARES);
  if (!(perPerson > 0) || Math.abs(perPerson - amountBySeason[season] * LOG_SHARES) > 1e-9) throw new Error(`[meals] a person must burn a whole number of hundredths of a log in "${season}", got ${amountBySeason[season]}`);
  return { perPerson, heats: amountBySeason[season] > boiling };
}

/** The whole days the logs of a house last its people, those of the hearth included. @param {{ hearth: number, held: number, perLog: number, perPerson: number, people: number }} wood */
export const fireDaysOf = ({ hearth, held, perLog, perPerson, people }) => (people > 0 ? Math.floor((hearth + held * perLog) / (people * perPerson)) : 0);

/** What each person's share of a fire burns in a day where the fire asks for `woodPercent` of an open one's (burn_at_home, meals.rs). @param {number} perPerson `burnOfDay` @param {number} woodPercent */
export const burntByEach = (perPerson, woodPercent) => Math.ceil((perPerson * woodPercent) / 100);

/** How many people of a house had a fire on the last day. @param {Fire} fire @param {number} perPerson `burnOfDay` */
export const warmedBy = ({ burnt }, perPerson) => Math.floor(burnt / perPerson);

/**
 * What a house drinks in a day: the filtered water it keeps, as far as it goes, then raw water, and what the juice of its food makes up for when the ponds are dry. Its fire boils the raw water, as far as
 * the wood goes: what was gathered first, then the logs of its stock.
 * @param {{ people: number, eaten: Portions, thirst: number, tap: number, filtered: { held: number, perUnit: number }, rawWater: boolean, fire: Fire, wood: { held: number, perLog: number, perPerson: number, heats: boolean } }} day
 *   `thirst`: the days without enough to drink before it; `fire`: once the day's wood is brought back
 * @returns {{ table: { drank: { clean: number, boiled: number, raw: number, juice: number }, thirst: number, tap: number, fire: Fire }, waterOpened: number, logsOpened: number }} `waterOpened`, `logsOpened`: the
 *   cubic metres and the logs taken from its stock
 */
function drinkOfDay({ people, eaten, thirst, tap, filtered: { held, perUnit }, rawWater, fire, wood }) {
  if (!Number.isInteger(tap)) throw new Error(`[meals] the house does not say what is left of the filtered water it opened (tap), got ${tap}`);
  const need = people * DAY_OF_DRINK;
  const clean = Math.min(need, tap + held * perUnit);
  const waterOpened = Math.max(0, Math.ceil((clean - tap) / perUnit));
  const toBoil = rawWater ? need - clean : 0;
  const asked = (wood.heats ? people : Math.ceil(toBoil / DAY_OF_DRINK)) * wood.perPerson;
  const burnt = Math.min(asked, fire.hearth + wood.held * wood.perLog);
  const logsOpened = Math.max(0, Math.ceil((burnt - fire.hearth) / wood.perLog));
  const boiled = Math.min(toBoil, Math.floor((burnt * DAY_OF_DRINK) / wood.perPerson));
  const raw = toBoil - boiled;
  const juicy = Object.entries(eaten).reduce((sum, [kind, portions]) => sum + portions * (JUICE_PERCENT[kind] ?? 0), 0);
  const juice = Math.min(need - clean - toBoil, Math.floor(juicy / PORTIONS_PER_MEAL));
  const drunk = clean + toBoil + juice;
  // Half a drink keeps them going, and quenches nothing; half a fire keeps the cold where it is.
  const after = drunk >= need ? Math.max(0, thirst - DAYS_A_DRINK_ERASES) : 2 * drunk >= need ? thirst : Math.min(STARVATION_DAYS, thirst + 1);
  const coldAfter = burnt >= asked ? Math.max(0, fire.cold - DAYS_A_FIRE_ERASES) : 2 * burnt >= asked ? fire.cold : fire.cold + 1;
  return {
    table: {
      drank: { clean, boiled, raw, juice }, thirst: after, tap: tap + waterOpened * perUnit - clean,
      fire: { ...fire, hearth: fire.hearth + logsOpened * wood.perLog - burnt, asked, burnt, cold: wood.heats ? coldAfter : 0 },
    },
    waterOpened, logsOpened,
  };
}

/**
 * The wood gathered by hand in a day: what was left of the last log first, then logs cut from the trees around, until the house has a month of fire.
 * @param {{ fire: Fire, gatherers: number, workPercent: number, people: number, daysPerMonth: number, wood: { held: number, perLog: number, perPerson: number, inReach: number } }} day `inReach`: the logs the
 *   wild trees around still hold
 * @returns {{ fire: Fire, logsCut: number }}
 */
function gatherWood({ fire, gatherers, workPercent, people, daysPerMonth, wood: { held, perLog, perPerson, inReach } }) {
  const able = Math.floor((PEOPLE_WARMED_BY_A_WOOD_GATHERER * perPerson * gatherers * Math.max(FORAGING_MIN_WORK_PERCENT, workPercent)) / 100);
  const wanted = Math.min(able, Math.max(0, people * perPerson * daysPerMonth - fire.hearth - held * perLog));
  const logsCut = Math.min(inReach, Math.max(0, Math.ceil((wanted - fire.onTheWay) / perLog)));
  const brought = Math.min(wanted, fire.onTheWay + logsCut * perLog);
  return { fire: { ...fire, hearth: fire.hearth + brought, onTheWay: fire.onTheWay + logsCut * perLog - brought, brought }, logsCut };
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
 * @param {{ held: number, perUnit: number }} day.filtered the cubic metres of filtered water the house keeps, and what each gives to drink (`drinkPerUnit`)
 * @param {boolean} day.rawWater whether there is raw water to drink (hasRawWater, ClimatePolicy.js)
 * @param {boolean} day.canDie whether hunger kills them: the founders, in a game that can be lost (the others leave before)
 * @param {{ held: number, perLog: number, perPerson: number, heats: boolean, gatherers: number, inReach: number }} day.wood its fire: the logs it keeps and what each gives (`burnPerLog`), what a person burns
 *   today and whether it heats (`burnOfDay`), how many of its people gather wood, and the logs the wild trees around still hold
 * @param {{ illness: string, sick: ReadonlyArray<string> } | null} day.outbreak the illness in the house: it may slow those who gather
 * @returns {{ table: MealTable, gathered: number, opened: Record<string, number>, waterOpened: number, logsOpened: number, logsCut: number, reserve: Record<string, number[]> | null }} the baskets taken from
 *   nature, those taken from the market's, by good, the cubic metres of filtered water and the logs opened, those cut from the trees around, and what the house leaves of the common reserve
 */
export function mealDay({ table, people, foragers, foragerPortions, granary, provisions, pantry, wild, market, mealsPerBasket, turn, canDie, filtered, rawWater, wood, outbreak }) {
  if (!Number.isInteger(wood?.held) || !Number.isInteger(wood.gatherers) || !Number.isInteger(wood.inReach) || typeof wood.heats !== 'boolean') throw new Error('[meals] the day does not say what the house can burn (wood)');
  if (outbreak === undefined) throw new Error('[meals] the day does not say which illness is in the house (outbreak), nor that there is none (null)');
  if (!Number.isInteger(filtered?.held) || !Number.isInteger(filtered.perUnit) || typeof rawWater !== 'boolean') throw new Error('[meals] the day does not say what water the house can drink (filtered, rawWater)');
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
  const workPercent = workPercentOf({ mealTable: table, outbreak });
  let able = Math.floor((foragerPortions * foragers * Math.max(FORAGING_MIN_WORK_PERCENT, workPercent)) / 100);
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
  const { fire, logsCut } = gatherWood({ fire: before.fire, gatherers: wood.gatherers, workPercent, people: people.length, daysPerMonth: mealsPerBasket, wood });
  const drink = drinkOfDay({ people: people.length, eaten, thirst: before.thirst, tap: before.tap, filtered, rawWater, fire, wood });
  return {
    table: {
      fresh: keptFresh(fresh),
      reserve: kept(reserve), onTheWay: kept(onTheWay), brought: kept(brought), eaten: kept(eaten),
      lastEaten: Object.fromEntries(Object.entries(lastEaten).sort(byName)),
      missed: Object.fromEntries(people.map((id, index) => [id, missed[index]])),
      hunger: Object.fromEntries(people.map((id, index) => [id, next[index]])),
      ...drink.table,
    },
    gathered,
    opened,
    waterOpened: drink.waterOpened,
    logsOpened: drink.logsOpened,
    logsCut,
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

/**
 * What a house says of its filtered water (`lastWaterConsumption`), as it does of its food: how many had nothing else to drink on the last day, and the cubic metres opened since the month began.
 * @param {{ table: MealTable, before: { month: number, takenByCategory: Record<string, number> } | null, good: string, opened: number, monthNumber: number }} params
 */
export function consumptionOfWater({ table, before, good, opened, monthNumber }) {
  const demand = Object.keys(table.hunger).length;
  const taken = Math.floor(table.drank.clean / DAY_OF_DRINK);
  const units = opened + (before?.month === monthNumber ? before.takenByCategory[good] ?? 0 : 0);
  return { month: monthNumber, demand, taken, totalUnfed: demand - taken, categoriesTaken: table.drank.clean > 0 ? [good] : [], takenByCategory: units > 0 ? { [good]: units } : {}, takenByCircuit: {} };
}

/**
 * What a house says of its heating (`lastHeatConsumption`): how many were cold on the last day, nobody once the cold season is over, and the logs opened since the month began, by the circuit they came by.
 * The wood gathered by hand warms as well, and is not among them.
 * @param {{ table: MealTable, before: { month: number, takenByCategory: Record<string, number>, takenByCircuit: Record<string, Record<string, number>> } | null, good: string, opened: number, circuits: Record<string, number>, burn: { perPerson: number, heats: boolean }, monthNumber: number }} params
 *   `circuits`: the logs opened today by circuit; `burn`: `burnOfDay`
 */
export function consumptionOfHeat({ table, before, good, opened, circuits, burn, monthNumber }) {
  const demand = burn.heats ? Object.keys(table.hunger).length : 0;
  const taken = burn.heats ? warmedBy(table.fire, burn.perPerson) : 0;
  const sameMonth = before?.month === monthNumber;
  const units = opened + (sameMonth ? before.takenByCategory[good] ?? 0 : 0);
  const byCircuit = sameMonth ? { ...before.takenByCircuit[good] } : {};
  for (const [circuit, logs] of Object.entries(circuits)) add(byCircuit, circuit, logs);
  return {
    month: monthNumber, demand, taken, totalUnfed: demand - taken, categoriesTaken: taken > 0 ? [good] : [],
    takenByCategory: units > 0 ? { [good]: units } : {}, takenByCircuit: units > 0 ? { [good]: byCircuit } : {},
  };
}
