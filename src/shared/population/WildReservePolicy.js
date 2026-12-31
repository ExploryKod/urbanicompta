import { getResourceRoles, stockRoomOf } from '../building-catalog/resourceRoleQueries.js';
import { presentWorkersOf } from '../building-catalog/staffingFigures.js';
import { compareIds } from '../ordering/compareIds.js';
import { freshPortions, portionsIn } from './HouseMealPolicy.js';
import { PORTIONS_PER_MEAL, WILD_RESERVE_DAYS } from './MealCatalog.js';

/**
 * The common reserve of wild food of a hamlet, kept at its granary (`keepsWildFood` on the hub's role): what the houses that gather have beyond the meals of the day. Nobody buys nor sells it, so it is
 * no écriture and no stock of the granary's goods. It fills the bags of the explorers, then feeds whoever finds nothing at home (HouseMealPolicy.js).
 *
 * There is one for the whole hamlet, whatever the number of granaries: a field of the row of one of them (`wildReserve`), the wild food by the age of what is left of it, today's first; none until some
 * is brought. It goes in while somebody works at a granary and there are places the goods leave free; what is in stays, and can be eaten, when nobody does. It is lost with the granary that holds it.
 * The server has the same rule (urbanicompta-rs/urbanicompta-core/src/wild_reserve.rs).
 */

const keeperRoleOf = (type) => getResourceRoles(type).find((entry) => entry.role === 'hub' && entry.keepsWildFood === true) ?? null;

/** @param {string} buildingType @returns {boolean} whether it can hold the common reserve */
export const keepsWildFood = (buildingType) => keeperRoleOf(buildingType) !== null;

const granariesOf = (rows) => rows.filter(({ type }) => keepsWildFood(type)).sort((a, b) => compareIds(a.instanceId, b.instanceId));

/**
 * @param {ReadonlyArray<object>} rows the buildings of ONE hamlet
 * @returns {{ id: string, fresh: Record<string, number[]>, shelfFactor: number } | null} null without a granary
 */
export function wildReserveOf(rows) {
  const granaries = granariesOf(rows);
  const holder = granaries.find(({ wildReserve }) => wildReserve) ?? granaries[0];
  return holder ? { id: holder.instanceId, fresh: holder.wildReserve ?? {}, shelfFactor: keeperRoleOf(holder.type).shelfLifeFactor } : null;
}

/**
 * The portions the common reserve may hold today: the places the goods leave free where somebody works, and never more than `WILD_RESERVE_DAYS` days of meals for the hamlet.
 * @param {ReadonlyArray<object>} rows the buildings of ONE hamlet
 * @param {{ people: number, mealsPerBasket: number }} hamlet `mealsPerBasket`: the meals of a basket, the days of a month
 */
export function wildReserveCapacity(rows, { people, mealsPerBasket }) {
  const places = granariesOf(rows).reduce((sum, row) => sum + Math.max(0, stockRoomOf(row.type, presentWorkersOf(row)) - (row.stocks?.[keeperRoleOf(row.type).totalKey] ?? 0)), 0);
  return Math.min(places * mealsPerBasket, WILD_RESERVE_DAYS * people) * PORTIONS_PER_MEAL;
}

/** The meals in the common reserve. @param {ReadonlyArray<object>} rows the buildings of ONE hamlet */
export function mealsInReserve(rows) {
  const reserve = wildReserveOf(rows);
  return reserve ? portionsIn(freshPortions(reserve.fresh)) / PORTIONS_PER_MEAL : 0;
}
