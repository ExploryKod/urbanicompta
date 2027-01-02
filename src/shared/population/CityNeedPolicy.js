import { RESERVE_SAFE_DAYS } from './CityNeedCatalog.js';
import { mealsOfHouses } from './HouseMealPolicy.js';

/**
 * The needs of the city as the player reads them (CityNeedCatalog.js): how many inhabitants are covered now, and how long what is already there lasts if nothing more comes in.
 * @typedef {{ people: number, covered: number, uncovered: number, days: number, reserve: 'safe' | 'tight' | 'empty' }} NeedCover `people`: those who have the need; `days`: whole days the reserve lasts
 */

/**
 * @param {{ people: number, covered: number, held: number, perDay: number, renewed: number }} need `held`, `perDay` and `renewed` in one unit: what is there, what they use up in a day, what comes in in a day
 * @returns {NeedCover}
 */
export function needCoverOf({ people, covered, held, perDay, renewed }) {
  for (const [name, value] of Object.entries({ people, covered, held, perDay, renewed })) if (!(value >= 0)) throw new Error(`[needs] "${name}" must be a number from 0, got ${value}`);
  const kept = Math.min(people, Math.floor(covered));
  const days = perDay > 0 ? Math.floor(held / perDay) : 0;
  const reserve = days >= RESERVE_SAFE_DAYS || (people > 0 && renewed >= perDay) ? 'safe' : days >= 1 ? 'tight' : 'empty';
  return { people, covered: kept, uncovered: people - kept, days, reserve };
}

/**
 * The food, in meals, one a day each. Covered: those who ate on the last day and will on the next, with what is held and what a day of gathering, or the castle's old granary, brings. What the producers have not sold yet
 * cannot be eaten: it is told apart (`atProducers`) and not counted. Nor is what no working market brings to the tables (`outOfReach`, a part of `inMarkets` and `inHubs`): a reserve of 35 days that
 * nobody can eat is none.
 * @param {{ people: number, inHouses: number, inMarkets: number, inHubs: number, outOfReach: number, atProducers: number, gathered: number, houses: ReadonlyArray<{ mealTable?: object | null }> }} food `gathered`: brought back on the last day
 */
export function foodCoverOf({ houses, ...food }) {
  const { people, inHouses, inMarkets, inHubs, outOfReach, gathered } = food;
  const held = inHouses + inMarkets + inHubs - outOfReach;
  const { missing, wild, market, castle } = mealsOfHouses(houses);
  const missed = Math.min(people, Math.ceil(missing));
  return { ...food, missed, eaten: { wild, market, castle }, ...needCoverOf({ people, covered: Math.min(people - missed, held + gathered + castle), held, perDay: people, renewed: gathered + castle }) };
}

/**
 * How many people of a house had each drink on the last day, the best first: whoever shares two of them is counted with the worse one. They add up with the `thirsty`, who had not enough of any.
 * @param {{ hunger: object, drank: { clean: number, boiled: number, raw: number, juice: number } }} table
 * @returns {{ needed: number, clean: number, boiled: number, raw: number, juice: number, thirsty: number }}
 */
export function drinkersOf({ hunger, drank }) {
  const needed = Object.keys(hunger).length;
  const upTo = (...drinks) => Math.min(needed, Math.floor(drinks.reduce((sum, drink) => sum + drank[drink], 0) / 100));
  const [clean, boiled, raw, all] = [upTo('clean'), upTo('clean', 'boiled'), upTo('clean', 'boiled', 'raw'), upTo('clean', 'boiled', 'raw', 'juice')];
  return { needed, clean, boiled: boiled - clean, raw: raw - boiled, juice: all - raw, thirsty: needed - all };
}

/**
 * The water, in cubic metres of filtered water. Covered: those who drank enough on the last day, whatever they drank (`drinkers`: how many had each drink). `measured` is false until a first day was
 * lived: nobody has drunk yet.
 * @param {{ people: number, held: number, perDay: number, houses: ReadonlyArray<{ mealTable?: { hunger: object, drank: { clean: number, boiled: number, raw: number, juice: number } } | null }> }} water
 */
export function waterCoverOf({ people, held, perDay, houses }) {
  const tables = houses.filter(({ mealTable }) => mealTable).map(({ mealTable }) => drinkersOf(mealTable));
  const sum = (key) => tables.reduce((total, one) => total + one[key], 0);
  const drinkers = Object.fromEntries(['clean', 'boiled', 'raw', 'juice'].map((drink) => [drink, sum(drink)]));
  const thirsty = Math.min(people, sum('thirsty'));
  const cover = needCoverOf({ people, covered: people - thirsty, held, perDay, renewed: 0 });
  return { ...cover, drinkers, raw: Math.min(cover.covered, drinkers.raw), measured: sum('needed') > 0 };
}

/** The whole days a stock lasts when each month asks for its own amount: what is left of the first month, then the next ones, to the end of those given. */
function daysHeldFor({ held, monthlyNeeds, daysPerMonth, daysLeft }) {
  let days = 0;
  let rest = held;
  for (const [at, need] of monthlyNeeds.entries()) {
    const length = at === 0 ? daysLeft : daysPerMonth;
    const asked = (need * length) / daysPerMonth;
    // Under a billionth, what is missing is the noise of decimals.
    if (asked - rest > 1e-9) return days + Math.floor((rest * daysPerMonth) / need);
    rest -= asked;
    days += length;
  }
  return days;
}

/** What the next cold season asks for in all: the first months in a row that heat. @param {ReadonlyArray<{ asked: number, heats: boolean }>} months */
function nextColdNeed(months) {
  const coming = months.slice(Math.max(0, months.findIndex(({ heats }) => heats)));
  const end = coming.findIndex(({ heats }) => !heats);
  return coming.slice(0, end === -1 ? coming.length : end).reduce((sum, { asked }) => sum + asked, 0);
}

/**
 * The fire of the houses, tents included, in logs. In the cold season (`heating`) the covered are those whose fire was lit enough on the last day (`warmed`). The rest of the year the fire only boils the
 * water, and nobody is cold: what counts is what is put aside (`held`) for the cold to come (`coldNeed`). `measured` is false until a first day was lived.
 * @param {{ people: number, warmed: number | null, held: number, gathered: number, months: ReadonlyArray<{ asked: number, heats: boolean }>, daysPerMonth: number, daysLeft: number }} heat
 *   `warmed`: null before the first day; `gathered`: the share of a day's fire that is gathered by hand; `months`: what they all ask for this month, then each of the twelve next ones; `daysLeft`: in this month
 */
export function heatCoverOf({ people, warmed, held, gathered, months, daysPerMonth, daysLeft }) {
  const [{ heats: heating }] = months;
  const coldNeed = nextColdNeed(months);
  // Counted in days already: a day a day.
  const days = daysHeldFor({ held, monthlyNeeds: months.map(({ asked }) => asked), daysPerMonth, daysLeft });
  const cover = needCoverOf({ people, covered: heating ? Math.min(people, warmed ?? 0) : people, held: days, perDay: 1, renewed: gathered });
  return { ...cover, heating, held, coldNeed, measured: warmed !== null, ...(heating ? {} : { reserve: held >= coldNeed ? 'safe' : held >= 1 ? 'tight' : 'empty' }) };
}
