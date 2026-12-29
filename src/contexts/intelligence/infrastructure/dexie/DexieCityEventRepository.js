import db from '../../../../core/persistence/dexie/db.js';
import { requireActiveHamletId } from '../../../../core/persistence/hamlet/hamletSession.js';

/**
 * What happened in the city (`cityEvents` table): people who came or left, a site finished, a building lost. Appended, never edited: the circle that told it goes away, the
 * Archives keep it. The year, the month and the day are stamped when the event is written.
 * @typedef {object} CityEvent
 * @property {string} kind which circle told it (CityEventCatalog.js)
 * @property {string} text the sentence the player read
 * @property {ReadonlyArray<{ instanceId: string, type: string }>} buildings the buildings it speaks of that stood then
 * @property {number} turn
 * @property {number} year
 * @property {number} monthIndex
 * @property {number} dayInMonth
 */
export class DexieCityEventRepository {
  /** @param {CityEvent} event @returns {Promise<void>} */
  async append(event) {
    await db.cityEvents.add({ ...event, hamletId: requireActiveHamletId() });
  }

  /** The events of the active hamlet, the latest first. @returns {Promise<Array<CityEvent & { id: number }>>} */
  async list() {
    return (await db.cityEvents.where('hamletId').equals(requireActiveHamletId()).sortBy('id')).reverse();
  }
}
