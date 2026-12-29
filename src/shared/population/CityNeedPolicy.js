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
 * The food, in meals, one a day each. Covered: those who ate on the last day and will on the next, with what is held and what a day of gathering brings. What the producers have not sold yet
 * cannot be eaten: it is told apart (`atProducers`) and not counted.
 * @param {{ people: number, inHouses: number, inMarkets: number, inHubs: number, atProducers: number, gathered: number, houses: ReadonlyArray<{ mealTable?: object | null }> }} food `gathered`: brought back on the last day
 */
export function foodCoverOf({ houses, ...food }) {
  const { people, inHouses, inMarkets, inHubs, gathered } = food;
  const held = inHouses + inMarkets + inHubs;
  const missed = Math.min(people, Math.ceil(mealsOfHouses(houses).missing));
  return { ...food, missed, gatheringFeedsAll: people > 0 && gathered >= people, ...needCoverOf({ people, covered: Math.min(people - missed, held + gathered), held, perDay: people, renewed: gathered }) };
}

/**
 * The water, in cubic metres of filtered water. Covered: those who drank enough on the last day, whatever they drank; `raw`: those of them who had raw water, which can make them ill.
 * `measured` is false until a first day was lived: nobody has drunk yet.
 * @param {{ people: number, held: number, perDay: number, houses: ReadonlyArray<{ mealTable?: { hunger: object, drank: { clean: number, raw: number, juice: number } } | null }> }} water
 */
export function waterCoverOf({ people, held, perDay, houses }) {
  const drinks = houses.filter(({ mealTable }) => mealTable).map(({ mealTable: { hunger, drank } }) => {
    const needed = Object.keys(hunger).length;
    return { needed, thirsty: Math.max(0, needed - Math.floor((drank.clean + drank.raw + drank.juice) / 100)), raw: Math.ceil(drank.raw / 100) };
  });
  const sum = (key) => drinks.reduce((total, one) => total + one[key], 0);
  const thirsty = Math.min(people, sum('thirsty'));
  const cover = needCoverOf({ people, covered: people - thirsty, held, perDay, renewed: 0 });
  return { ...cover, raw: Math.min(cover.covered, sum('raw')), measured: sum('needed') > 0 };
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

/** What the next cold season asks for in all: the first months in a row that ask for something. @param {ReadonlyArray<number>} monthlyNeeds */
function nextColdNeed(monthlyNeeds) {
  const from = monthlyNeeds.findIndex((need) => need > 0);
  if (from === -1) return 0;
  const months = monthlyNeeds.slice(from);
  const end = months.findIndex((need) => need === 0);
  return months.slice(0, end === -1 ? months.length : end).reduce((sum, need) => sum + need, 0);
}

/**
 * The heating, in units of what is burnt. Covered: the people of the houses that were served this month, or that hold what the month takes. In a season without heating (`heating` false)
 * nobody lacks anything: what counts is what is put aside (`held`) for the cold to come (`coldNeed`).
 * @param {{ homes: ReadonlyArray<{ people: number, demand: number, held: number, served: number }>, held: number, monthlyNeeds: ReadonlyArray<number>, daysPerMonth: number, daysLeft: number }} heat
 *   `demand`: this month's; `served`: what the house was given for this month; the homes are those with walls (nobody heats a tent). `monthlyNeeds`: what they all ask for this month, then each of the
 *   twelve next ones; `daysLeft`: in this month
 */
export function heatCoverOf({ homes, held, monthlyNeeds, daysPerMonth, daysLeft }) {
  const warm = homes.reduce((sum, home) => sum + (home.demand > 0 ? Math.floor(home.people * Math.min(1, Math.max(home.served, home.held) / home.demand)) : home.people), 0);
  const heating = monthlyNeeds[0] > 0;
  const coldNeed = nextColdNeed(monthlyNeeds);
  // Counted in days already: a day a day.
  const cover = needCoverOf({ people: homes.reduce((sum, { people }) => sum + people, 0), covered: warm, held: daysHeldFor({ held, monthlyNeeds, daysPerMonth, daysLeft }), perDay: 1, renewed: 0 });
  return { ...cover, heating, held, coldNeed, ...(heating ? {} : { reserve: held >= coldNeed ? 'safe' : held >= 1 ? 'tight' : 'empty' }) };
}
