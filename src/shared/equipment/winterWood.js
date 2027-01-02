import { getConsumerEntries } from '../building-catalog/resourceRoleQueries.js';
import { MONTHS_PER_SEASON } from '../time/TimeCalendar.js';
import { isUnderCanvas, woodPercentOf } from './houseHearth.js';

/** What a dwelling burns (the catalog's `burntDaily` need). @param {string} type */
export function heatNeedOf(type) {
  const need = getConsumerEntries(type).find((entry) => entry.burntDaily);
  if (!need) throw new Error(`[equipment] the catalog does not say what "${type}" burns (burntDaily)`);
  return need;
}

/** The logs a dwelling has room for, under the canvas or in the shed; none where the fire burns none. @param {{ type: string, level: number, equipped?: object | null }} house */
export function woodRoomOf(house) {
  const { stockRoom } = heatNeedOf(house.type);
  if (woodPercentOf(house) === 0) return 0;
  return isUnderCanvas(house) ? stockRoom.tent : stockRoom.house;
}

/** The logs a household burns over the seasons that are heated, whole ones. @param {{ type: string, level: number, equipped?: object | null }} house @param {number} people */
export function winterLogsOf(house, people) {
  const { amountBySeason, boiling } = heatNeedOf(house.type);
  const perPerson = Object.values(amountBySeason).filter((amount) => amount > boiling).reduce((sum, amount) => sum + amount * MONTHS_PER_SEASON, 0);
  return Math.ceil((people * perPerson * woodPercentOf(house)) / 100);
}
