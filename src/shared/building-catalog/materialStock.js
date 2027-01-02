import { MONTHS_PER_YEAR, MONTH_IDS } from '../time/TimeCalendar.js';
import { getResourceRoles, salesNatureOf } from './resourceRoleQueries.js';

/**
 * What a workplace keeps of the goods its recipes use: an input that declares `from.reserveMonths` is bought ahead and waits in the building's own stock; one that does not (a house's
 * business) is bought at the very moment it is used. A material does not go bad there: it is used within its reserve's months. Everything here is read from the catalog. The server reads the same facts from the catalog export (`derived.materialsByType`).
 */

/** The inputs of a producer entry, those of its steps included, with the months between two of them. */
function inputsOf(entry) {
  const interval = entry.cycle?.[0].when?.interval ?? 1;
  return [...(entry.inputs ?? []), ...(entry.cycle ?? []).flatMap((step) => step.inputs ?? [])].map((input) => ({ input, interval }));
}

const producerInputs = (buildingType) => getResourceRoles(buildingType).filter((entry) => entry.role === 'producer').flatMap(inputsOf);

/** @type {Map<string, ReadonlyArray<Material>>} The catalog does not change while the game runs. */
const materialsByType = new Map();

/**
 * @typedef {{ category: string, amount: number, room: number, reserveMonths: number, months: ReadonlyArray<string> | null, from: { role: string, range?: number, buysFromProducers?: boolean } }} Material
 *   `amount`: what the recipe takes each time; `room`: the most the building keeps; `months`: the only months it is used in, null for all of them
 */

/**
 * The goods a workplace buys ahead, in the order of its recipes.
 * @param {string} buildingType
 * @returns {ReadonlyArray<Material>} empty for a building that keeps none
 */
export function materialsOf(buildingType) {
  if (!materialsByType.has(buildingType)) {
    const materials = producerInputs(buildingType)
      .filter(({ input }) => input.from?.reserveMonths)
      .map(({ input, interval }) => Object.freeze({
        category: input.category,
        amount: input.amount,
        room: input.amount * Math.ceil(input.from.reserveMonths / interval),
        reserveMonths: input.from.reserveMonths,
        months: input.when?.values ?? null,
        from: input.from,
      }));
    materialsByType.set(buildingType, Object.freeze(sharedBetweenRecipes(buildingType, materials)));
  }
  return materialsByType.get(buildingType);
}

/** A good several recipes use is bought once for all of them: the room is the sum of theirs, and the least to hold is what the neediest takes. */
function sharedBetweenRecipes(buildingType, materials) {
  const byGood = new Map();
  for (const material of materials) {
    const other = byGood.get(material.category);
    if (!other) {
      byGood.set(material.category, material);
      continue;
    }
    const sameTerms = other.months === null && material.months === null && other.reserveMonths === material.reserveMonths && JSON.stringify(other.from) === JSON.stringify(material.from);
    if (!sameTerms) throw new Error(`[materials] two recipes of "${buildingType}" do not buy ${material.category} on the same terms (from, reserveMonths, months)`);
    byGood.set(material.category, Object.freeze({ ...other, amount: Math.max(other.amount, material.amount), room: other.room + material.room }));
  }
  return [...byGood.values()];
}

/** What a workplace wants to hold of a material now: what its recipe uses over the months to come, this one included. @param {Material} material @param {number} monthIndex */
export function materialTargetOf({ amount, room, reserveMonths, months }, monthIndex) {
  if (months === null) return room;
  const ahead = Array.from({ length: reserveMonths }, (_, month) => MONTH_IDS[(monthIndex + month) % MONTHS_PER_YEAR]);
  return amount * ahead.filter((month) => months.includes(month)).length;
}

/** Whether a building buys this good to make another of it (601), and not to sell it again (607). @param {string} buildingType @param {string} category */
export function isBoughtToBeMade(buildingType, category) {
  const nature = salesNatureOf(buildingType);
  return nature !== null && nature !== 'merchandise' && producerInputs(buildingType).some(({ input }) => input.category === category);
}

/** The goods a building buys to make others of them. @param {string} buildingType @returns {string[]} */
export const goodsBoughtToBeMade = (buildingType) => [...new Set(producerInputs(buildingType).map(({ input }) => input.category))].filter((category) => isBoughtToBeMade(buildingType, category));

/** What a whole chain of steps makes. @param {{ cycle: ReadonlyArray<{ amount?: number, factor?: number }> }} entry */
export const cycleOutputOf = ({ cycle }) => cycle.reduce((made, step, index) => (index === 0 ? step.amount : made * (step.factor ?? 1)), 0);

/** Whether a workplace has stopped making a good because it has no room left for more. @param {string} buildingType @param {string} category @param {number} held */
export function isOutputFull(buildingType, category, held) {
  const room = outputRoomOf(buildingType, category);
  if (room === null) return false;
  const entry = getResourceRoles(buildingType).find(({ role, categories }) => role === 'producer' && categories.includes(category));
  return entry.cycle ? held + cycleOutputOf(entry) > room : held >= room;
}

/** The most a workplace keeps of a good it makes before it stops making it, or null when nothing says so. @param {string} buildingType @param {string} category @returns {number | null} */
export const outputRoomOf = (buildingType, category) =>
  getResourceRoles(buildingType).find((entry) => entry.role === 'producer' && entry.outputRoom && entry.categories.includes(category))?.outputRoom ?? null;
