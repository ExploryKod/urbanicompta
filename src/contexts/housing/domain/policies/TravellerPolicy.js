import { travellerAmong } from '../../../../shared/population/founderTrades.js';
import { bedriddenOf } from '../../../../shared/population/OutbreakCatalog.js';

/**
 * Who would leave a house for a journey: one of its people who holds no job, is not in bed and is fit, the one the city misses least (founderTrades.js). The screens name the same one as the day sends.
 * @template {{ id: string, workplaceId: string | null, trade: string | null }} T
 * @param {{ type: string, outbreak?: object | null }} home
 * @param {ReadonlyArray<T>} people its residents, in the house's own order
 * @param {{ isFit: (citizen: T, houseType: string) => boolean, atWork: { has: (trade: string) => boolean } }} city `atWork`: the trades of the founders who hold a post in a workplace
 * @returns {T | undefined}
 */
export function travellerFrom(home, people, { isFit, atWork }) {
  return travellerAmong(people.filter((citizen) => citizen.workplaceId === null && !bedriddenOf(home).includes(citizen.id) && isFit(citizen, home.type)), atWork);
}
