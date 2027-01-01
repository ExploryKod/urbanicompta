/**
 * The food nature gives by itself (hunting, gathering, fishing), and how it comes back. A deposit named here is renewable: emptied, it grows again on the piece of nature
 * that holds it; a deposit that is not (wood, stone) is gone for good. How much a piece holds at most is the piece's own fact (naturePropCatalog.js).
 *
 * - `gatheredIn`: the seasons it can be taken in;
 * - `growsIn` / `perMonth`: the seasons it comes back in, and how many units a month each piece gets back (never more than it holds at most): slowly, on purpose;
 * - `perishes`: what was not taken is lost once neither of those seasons runs (a berry does not wait for the winter; an animal, a fish or the honey of a nest stays);
 * - `keepsDays`: how many days it keeps in a house once brought back, the day it is brought included (in days: the harvests of the fields keep for months);
 * - `juicePercent`: what a meal of it gives to drink, in percent of a person's day (nothing when it says none);
 * - `renewalVerb`: how the player is told it comes back.
 * Every season has a food that has already grown when it opens (what grows in the season before it, or stays from one year to the next), so that no first month is empty. The spring and the summer
 * live on what a tree or a plain plant gives, which every map has: a map without water nor bushes must feed its founders too (docs/gameplay/IMMIGRATION_AND_PRESTIGE.md, « Ce que la nature donne »).
 * Data only. First values, to tune by playing.
 */
export const WILD_FOODS = Object.freeze({
  game: Object.freeze({ gatheredIn: Object.freeze(['autumn', 'winter']), growsIn: Object.freeze(['spring', 'summer']), perMonth: 1, perishes: false, keepsDays: 4, renewalVerb: 'Se reproduit' }),
  berries: Object.freeze({ gatheredIn: Object.freeze(['summer', 'autumn']), growsIn: Object.freeze(['summer']), perMonth: 2, perishes: true, keepsDays: 2, juicePercent: 50, renewalVerb: 'Repousse' }),
  fruit: Object.freeze({ gatheredIn: Object.freeze(['autumn']), growsIn: Object.freeze(['summer', 'autumn']), perMonth: 2, perishes: true, keepsDays: 4, juicePercent: 60, renewalVerb: 'Repousse' }),
  wildGreens: Object.freeze({ gatheredIn: Object.freeze(['spring']), growsIn: Object.freeze(['winter', 'spring']), perMonth: 1, perishes: true, keepsDays: 2, juicePercent: 40, renewalVerb: 'Repousse' }),
  wildEggs: Object.freeze({ gatheredIn: Object.freeze(['spring']), growsIn: Object.freeze(['spring']), perMonth: 1, perishes: true, keepsDays: 4, renewalVerb: 'Revient' }),
  honey: Object.freeze({ gatheredIn: Object.freeze(['summer']), growsIn: Object.freeze(['spring', 'summer']), perMonth: 1, perishes: false, keepsDays: 4, renewalVerb: 'Se refait' }),
  pricklyPear: Object.freeze({ gatheredIn: Object.freeze(['summer', 'autumn']), growsIn: Object.freeze(['summer']), perMonth: 3, perishes: true, keepsDays: 4, juicePercent: 60, renewalVerb: 'Repousse' }),
  fish: Object.freeze({ gatheredIn: Object.freeze(['spring', 'summer', 'autumn']), growsIn: Object.freeze(['spring', 'summer']), perMonth: 2, perishes: false, keepsDays: 2, renewalVerb: 'Se reproduit' }),
});

/** Whether a piece of nature leaves the map: all it held that does not grow back is gone. A felled tree takes its game with it. @param {Record<string, number>} stocks */
export const isSpent = (stocks) => Object.entries(stocks).every(([kind, held]) => Object.hasOwn(WILD_FOODS, kind) || !(held > 0));

/** @param {string} kind a kind of deposit @returns {(typeof WILD_FOODS)[string] | null} null when the deposit is not renewable */
export function wildFoodOf(kind) {
  return Object.hasOwn(WILD_FOODS, kind) ? WILD_FOODS[kind] : null;
}
