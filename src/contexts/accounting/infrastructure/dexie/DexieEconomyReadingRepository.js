import db from '../../../../core/persistence/dexie/db.js';

/** What the journal cannot say of a past month: its inhabitants and its prices (`economyReadings` table, ProductHistoryPolicy.js), one row per hamlet and month. */
export class DexieEconomyReadingRepository {
  /** @param {import('../../domain/policies/ProductHistoryPolicy.js').EconomyReading} reading */
  async save(reading) {
    await db.economyReadings.put(reading);
  }

  /** @param {string} hamletId @returns {Promise<import('../../domain/policies/ProductHistoryPolicy.js').EconomyReading[]>} */
  async listOf(hamletId) {
    return db.economyReadings.where('hamletId').equals(hamletId).toArray();
  }
}
