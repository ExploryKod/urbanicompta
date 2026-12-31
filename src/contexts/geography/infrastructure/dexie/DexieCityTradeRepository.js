import db from '../../../../core/persistence/dexie/db.js';
import { requireActiveHamletId } from '../../../../core/persistence/hamlet/hamletSession.js';

/**
 * @typedef {{
 *   cityId: string,
 *   status: 'active' | 'suspended' | 'expired',
 *   satisfactionScore: number,
 *   openedTurn: number, // the day the city started to trade with us
 *   contractStartMonth: number,
 *   contractEndMonth: number,
 *   lastOrderMonth: number | null,
 *   lastTradedTurn: number | null, // the turn goods last went to or came from the city; null: never
 * }} CityRelationRow
 */

/** A relation as the game reads it: whose it is goes without saying, only the hamlet that is played is read. */
const relationOf = ({ hamletId: _hamletId, ...relation }) => relation;

/** The trade relations of the hamlet that is played: each hamlet is a State, with its own partners. */
export class DexieCityTradeRepository {
  /** @param {string} cityId @returns {Promise<CityRelationRow | undefined>} */
  async getRelation(cityId) {
    const row = await db.cityRelations.get([requireActiveHamletId(), cityId]);
    return row && relationOf(row);
  }

  /** @returns {Promise<CityRelationRow[]>} */
  async getAllRelations() {
    return (await db.cityRelations.where('hamletId').equals(requireActiveHamletId()).toArray()).map(relationOf);
  }

  /** @returns {Promise<CityRelationRow[]>} */
  async getActiveRelations() {
    return (await this.getAllRelations()).filter(({ status }) => status === 'active');
  }

  /** @param {CityRelationRow} relation @returns {Promise<void>} */
  async saveRelation(relation) {
    await db.cityRelations.put({ ...relation, hamletId: requireActiveHamletId() });
  }

  /** @param {string} cityId @returns {Promise<void>} */
  async deleteRelation(cityId) {
    await db.cityRelations.delete([requireActiveHamletId(), cityId]);
  }
}
