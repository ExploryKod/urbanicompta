import { EXPEDITION_MAX_GROUPS, EXPEDITION_MEALS_PER_GROUP, EXPEDITION_REACH_DAYS, EXPLORER_DESTINATIONS } from './ImmigrationCatalog.js';

/**
 * What the next explorer of a house takes along: `house.explorerBag = { meals, groups, ordered, readyOn }`. The meals in it no longer spoil and feed nobody at home.
 * - `groups`: how many groups the player prepares him for, so the meals the bag waits for; `ordered`: the player told him to leave;
 * - `readyOn`: since which day he only waits for that order, null when he waits for something else.
 * A house whose bag was never opened has none.
 * @typedef {{ meals: number, groups: number, ordered: boolean, readyOn: number | null }} ExplorerBag
 */
const NEW_BAG = Object.freeze({ meals: 0, groups: 1, ordered: false, readyOn: null });

/** @param {{ explorerBag?: ExplorerBag | null }} house @returns {ExplorerBag} */
export const bagOf = (house) => house.explorerBag ?? NEW_BAG;

/** @param {number} groups @returns {number} the meals a journey to that many groups takes, and its days */
export const mealsForGroups = (groups) => groups * EXPEDITION_MEALS_PER_GROUP;

/** @param {ExplorerBag} bag @returns {number} the meals it still waits for */
export const lackingIn = ({ meals, groups }) => Math.max(0, mealsForGroups(groups) - meals);

/** The bag once the player prepares it for that many groups: an order already given was for another journey. @param {ExplorerBag} bag @param {number} groups @returns {ExplorerBag} */
export function bagFor(bag, groups) {
  if (!Number.isInteger(groups) || groups < 1 || groups > EXPEDITION_MAX_GROUPS) throw new Error(`[explorer] a journey is for 1 to ${EXPEDITION_MAX_GROUPS} groups, got ${groups}`);
  return { ...bag, groups, ordered: false, readyOn: null };
}

/**
 * Where the explorer of a house stands: `away` on his journey, `packing`, `ordered` to leave, `ready` for the order, or `home` when no house has a place to offer.
 * @param {{ expedition: Expedition | null, wait: string | null, bag: ExplorerBag }} explorer `wait`: what the last day said (`EXPEDITION_WAITS`)
 * @returns {'away' | 'packing' | 'ordered' | 'ready' | 'home'}
 */
export function explorerStage({ expedition, wait, bag }) {
  if (expedition) return 'away';
  if (lackingIn(bag) > 0) return 'packing';
  if (bag.ordered) return 'ordered';
  return wait === 'home' ? 'home' : 'ready';
}

/**
 * The explorers under way: `house.expedition = { citizenId, cityId, left, reaches, back, groups, visited, found, placeId? }`, one at most per house. `groups`: how many he took provisions for, so
 * the cities he goes to; `visited`: those he has been to; `found`: the groups that will come; `cityId`: where he goes, or the last he saw; `reaches`: when he gets there.
 * @typedef {{ citizenId: string, cityId: string, left: number, reaches: number, back: number, groups: number, visited: number, found: number, placeId?: string }} Expedition
 */

/** The city of a journey that starts on that day. @param {number} turn */
export const firstCityOf = (turn) => EXPLORER_DESTINATIONS[turn % EXPLORER_DESTINATIONS.length];

/** @param {{ citizenId: string, turn: number, groups: number, placeId?: string }} params `placeId`: the one house it is for @returns {Expedition} */
export function startExpedition({ citizenId, turn, groups, placeId }) {
  return {
    citizenId, cityId: firstCityOf(turn), left: turn, reaches: turn + EXPEDITION_REACH_DAYS, back: turn + groups * EXPEDITION_MEALS_PER_GROUP, groups, visited: 0, found: 0,
    ...(placeId ? { placeId } : {}),
  };
}

/** The groups he still looks for. @param {Expedition} trip */
export const groupsToFind = ({ groups, visited }) => groups - visited;

/** What a journey becomes once he has spoken in the city he reached: he goes on to the next one, or home. @param {Expedition} trip @param {boolean} convinced @returns {Expedition} */
export function afterCity(trip, convinced) {
  const seen = { ...trip, visited: trip.visited + 1, found: trip.found + (convinced ? 1 : 0) };
  if (groupsToFind(seen) === 0) return seen;
  const next = (EXPLORER_DESTINATIONS.indexOf(trip.cityId) + 1) % EXPLORER_DESTINATIONS.length;
  return { ...seen, cityId: EXPLORER_DESTINATIONS[next], reaches: trip.reaches + EXPEDITION_MEALS_PER_GROUP };
}

/**
 * What a house keeps of its last explorer once he is home: `house.explorerBack`. `turn`: the day he came back. Nobody prepares the next journey that day.
 * @param {Expedition} trip @param {number} turn
 */
export const comeHome = ({ citizenId, cityId, groups, found, placeId }, turn) => ({ turn, citizenId, cityId, groups, found, ...(placeId ? { placeId } : {}) });

/** The citizen of a house who is on a journey; null when everyone is home. @param {{ expedition?: { citizenId: string } | null }} house */
export const travellerOf = (house) => house.expedition?.citizenId ?? null;

/** @param {{ expedition?: object | null }} house @returns {0 | 1} how many of its people are away */
export const awayFrom = (house) => (travellerOf(house) === null ? 0 : 1);
