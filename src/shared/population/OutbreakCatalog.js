/**
 * The illnesses of the raw water: a house that drinks it risks an outbreak, which keeps some of its people in bed for a few days and may kill one. Water filtered by a tank ends it. The
 * founders fall ill as the others, and never die of it. Data only, first values to tune by playing; the rule is RunOutbreaks.js, and the server's (outbreaks.rs) reads the same figures.
 */
export const OUTBREAKS = Object.freeze({
  dysentery: Object.freeze({
    icon: '🤢',
    label: 'Dysenterie',
    /** The chance a house that drinks raw water all month has to catch it, in percent. */
    monthlyChancePercent: 25,
    /** How many people of the house are ill together, the frailest first, and for how many days. */
    people: 2,
    days: 5,
    /** The chance that the frailest of them dies of it, in percent, in a game that can be lost. */
    deathChancePercent: 20,
    deathCause: 'waterborne',
  }),
});

/** The one the raw water gives. */
export const RAW_WATER_OUTBREAK = 'dysentery';

/** @param {string} id */
export function outbreakOf(id) {
  if (!Object.hasOwn(OUTBREAKS, id)) throw new Error(`[outbreak] "${id}" is no illness of OutbreakCatalog.js`);
  return OUTBREAKS[id];
}

/** The people of a house an outbreak keeps in bed. @param {{ outbreak?: { sick: ReadonlyArray<string> } | null }} house @returns {ReadonlyArray<string>} their citizen ids */
export const bedriddenOf = ({ outbreak }) => outbreak?.sick ?? [];
