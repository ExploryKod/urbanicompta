import db from '../../../../core/persistence/dexie/db.js';

/**
 * The world's prices, one row per month drawn (`worldMarketMonths`): the first hamlet to reach a month draws it, the next ones read it again. A month is never drawn twice.
 */
export class WorldMarketRepository {
  /** @param {import('dexie').Dexie} [database] */
  constructor(database = db) {
    this.db = database;
  }

  /** @param {number} monthKey @returns {Promise<Record<string, number> | null>} the index of each good that month, null while it is not drawn */
  async get(monthKey) {
    const row = await this.db.worldMarketMonths.get(monthKey);
    return row ? { ...row.indices } : null;
  }

  /** @returns {Promise<{ monthKey: number, indices: Record<string, number> } | null>} the last month drawn, by whichever hamlet went the furthest */
  async latest() {
    return (await this.db.worldMarketMonths.orderBy('monthKey').last()) ?? null;
  }

  /** @param {number} monthKey @returns {Promise<Record<number, Record<string, number>>>} the months drawn after that one */
  async after(monthKey) {
    const rows = await this.db.worldMarketMonths.where('monthKey').above(monthKey).toArray();
    return Object.fromEntries(rows.map((row) => [row.monthKey, row.indices]));
  }

  /** @param {{ monthKey: number, indices: Record<string, number> }} month */
  async save({ monthKey, indices }) {
    await this.db.worldMarketMonths.put({ monthKey, indices });
  }
}
