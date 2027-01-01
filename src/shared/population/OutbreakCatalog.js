/**
 * The illnesses a house catches: from the water it drinks (raw water often, boiled water rarely, water filtered by a tank never), and from the cold when its fire is out in autumn or in winter. Each
 * lasts a few days; most keep the sick in bed, a cold only slows them down, and the worst may kill one. The founders fall ill as the others, and never die of it. Data only, first values to tune by
 * playing; the rule is RunOutbreaks.js, and the server's (outbreaks.rs) reads the same figures.
 *
 * - `people`: how many of the house are ill together, the frailest first, and for how many `days`;
 * - `workPercent`: what is left of the work of the sick: 0 keeps them in bed;
 * - `deathChancePercent`: the chance that the frailest of them dies of it, in a game that can be lost, of `deathCause`.
 */
export const OUTBREAKS = Object.freeze({
  dysentery: Object.freeze({ icon: '🤢', label: 'Dysenterie', people: 2, days: 5, workPercent: 0, deathChancePercent: 20, deathCause: 'waterborne' }),
  cold: Object.freeze({ icon: '🤧', label: 'Rhume', people: 3, days: 3, workPercent: 60, deathChancePercent: 0, deathCause: null }),
  bronchitis: Object.freeze({ icon: '😷', label: 'Bronchite', people: 2, days: 4, workPercent: 0, deathChancePercent: 0, deathCause: null }),
  pneumonia: Object.freeze({ icon: '🫁', label: 'Pneumonie', people: 1, days: 8, workPercent: 0, deathChancePercent: 25, deathCause: 'cold' }),
});

/** What the waters give (`drank`, HouseMealPolicy.js): the chance a house that drinks it all month has to catch it, in percent. The filtered one gives nothing. */
export const WATER_RISKS = Object.freeze([
  Object.freeze({ drink: 'raw', illness: 'dysentery', monthlyChancePercent: 25 }),
  Object.freeze({ drink: 'boiled', illness: 'dysentery', monthlyChancePercent: 3 }),
]);

/** What the cold gives, the mildest first: the last one whose days without enough fire are reached (`fire.cold`), with the chance to catch it in a month spent at that stage. */
export const COLD_RISKS = Object.freeze([
  Object.freeze({ fromColdDays: 2, illness: 'cold', monthlyChancePercent: 60 }),
  Object.freeze({ fromColdDays: 5, illness: 'bronchitis', monthlyChancePercent: 50 }),
  Object.freeze({ fromColdDays: 10, illness: 'pneumonia', monthlyChancePercent: 40 }),
]);

/** What a house risks on a day, in the order it is drawn: its waters, then the cold. @param {{ drank: Record<string, number>, fire: { cold: number } }} table its `mealTable` @returns {ReadonlyArray<{ illness: string, monthlyChancePercent: number }>} */
export function illnessRisksOf({ drank, fire }) {
  const cold = COLD_RISKS.findLast(({ fromColdDays }) => fire.cold >= fromColdDays);
  return [...WATER_RISKS.filter(({ drink }) => drank[drink] > 0), ...(cold ? [cold] : [])];
}

/** @param {string} id */
export function outbreakOf(id) {
  if (!Object.hasOwn(OUTBREAKS, id)) throw new Error(`[outbreak] "${id}" is no illness of OutbreakCatalog.js`);
  return OUTBREAKS[id];
}

/**
 * An illness in a house, as its row keeps it: `workPercent` is the illness's, written with the rest the day it is caught.
 * @typedef {{ illness: string, workPercent: number, since: number, until: number, sick: ReadonlyArray<string> }} Outbreak
 */
function workLeftBy({ illness, workPercent }) {
  if (!Number.isInteger(workPercent)) throw new Error(`[outbreak] the "${illness}" of a house does not say what it leaves of the work of the sick (workPercent)`);
  return workPercent;
}

/** The people of a house an outbreak keeps in bed. @param {{ outbreak?: Outbreak | null }} house @returns {ReadonlyArray<string>} their citizen ids */
export const bedriddenOf = ({ outbreak }) => (outbreak && workLeftBy(outbreak) === 0 ? outbreak.sick : []);

/** What an illness that does not keep someone in bed leaves of his work, in percent: 100 for whoever is well, and for the bedridden, who are counted apart. @param {{ outbreak?: Outbreak | null }} house @param {string} id */
export function workWhenAiling({ outbreak }, id) {
  return outbreak?.sick.includes(id) ? workLeftBy(outbreak) || 100 : 100;
}
