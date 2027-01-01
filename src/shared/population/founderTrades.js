import { getBuildingDefinition } from '../building-catalog/buildingCatalog.js';
import { FOUNDER_TRADES } from './FounderTradeCatalog.js';

/** What a workplace asks of a founder (FounderTradeCatalog.js). The server has the same rules (urbanicompta-rs/urbanicompta-core/src/founders.rs). */

/** @param {string} workplace its type @returns {string} the trade a founder must have to hold a post there */
export function tradeAskedBy(workplace) {
  const skill = getBuildingDefinition(workplace).employment?.requiredSkill;
  if (!FOUNDER_TRADES.includes(skill)) throw new Error(`[founders] "${workplace}" asks for "${skill}", which is no founder's trade`);
  return skill;
}

/**
 * The trades at work: the founders named to a workplace by the last distribution. One founder holds each, so this says who works, and where.
 * @param {ReadonlyArray<{ id: string, type: string, appointedFrom: Record<string, number> }>} buildings the buildings of ONE hamlet
 * @returns {Map<string, { id: string, type: string }>} the workplace, by trade
 */
export function foundersAtWorkplaces(buildings) {
  const at = new Map();
  for (const { id, type, appointedFrom } of buildings) {
    // Those of the central bank are named for no trade.
    if (Object.keys(appointedFrom).length > 0 && !getBuildingDefinition(type).employment.appointed) at.set(tradeAskedBy(type), { id, type });
  }
  return at;
}

const rankOf = ({ trade }) => FOUNDER_TRADES.indexOf(trade);

/**
 * Who leaves for a journey, among the people of a house who can: whoever has no work first, then the one whose trade the city misses least. Settlers have no trade of their own: the first of the house.
 * @template {{ trade: string | null }} T
 * @param {ReadonlyArray<T>} people
 * @param {{ has: (trade: string) => boolean }} atWork the founders' trades at work
 * @returns {T | undefined}
 */
export function travellerAmong(people, atWork) {
  const works = ({ trade }) => Number(trade !== null && atWork.has(trade));
  return [...people].sort((a, b) => works(a) - works(b) || rankOf(b) - rankOf(a))[0];
}
