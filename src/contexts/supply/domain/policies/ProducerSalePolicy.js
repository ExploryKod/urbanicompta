import { isRoadNeedMet } from '../../../../shared/building-catalog/resourceRoleQueries.js';
import { UNATTRIBUTED, reconcileLots } from './HubLotsPolicy.js';
import { getResourceRoles } from './ResourceRolePolicy.js';
import { matchesSchedule } from './ResourceSchedulePolicy.js';

/**
 * What a producer has to sell of a good, and whether it can be bought now: one rule for whoever buys from it, a hub (CollectResourceToHub) or a market (BuyFromProducers).
 */

/**
 * The units a building made itself and may sell. A house that bakes bread also buys some for its table: what was delivered to it keeps the lot it came with, and is not its to sell again.
 * @param {{ stocks?: Record<string, number>, lots?: Record<string, Record<string, number>> }} producer
 * @param {string} category
 * @returns {number}
 */
export function sellableOf(producer, category) {
  return reconcileLots(producer.lots?.[category], producer.stocks?.[category] ?? 0)[UNATTRIBUTED] ?? 0;
}

/**
 * Why nobody can buy a good from this producer now, or null.
 * @param {{ type: string, roadCount: number }} producer
 * @param {string} category
 * @param {object} period
 * @returns {'source_no_road' | 'source_sale_window' | null} a producer that declares its own `sale` window sells only inside it
 */
export function saleBlockOf(producer, category, period) {
  if (!isRoadNeedMet(producer.type, producer.roadCount)) return 'source_no_road';
  const sale = getResourceRoles(producer.type).find((entry) => entry.role === 'producer' && entry.sale && entry.categories.includes(category))?.sale;
  return sale && !matchesSchedule(sale.schedule, period) ? 'source_sale_window' : null;
}

/** Whether the player lets this buyer have the good of this producer (the ✕ of its Clients tab). @param {object} producer @param {string} category @param {string} buyerId */
export const sellsTo = (producer, category, buyerId) => !(producer.clientPriorityByGood?.[category]?.disabled ?? []).includes(buyerId);

/** The units a budget pays for, to the centime; what has no price (a trade deal) is always affordable. @param {{ wanted: number, budget: number, price: number }} params */
export const affordableUnits = ({ wanted, budget, price }) => (price === 0 ? wanted : Math.min(wanted, Math.floor(Math.round(budget * 100) / Math.round(price * 100))));
