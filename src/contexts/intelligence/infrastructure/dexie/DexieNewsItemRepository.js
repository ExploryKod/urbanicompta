import db from '../../../../core/persistence/dexie/db.js';
import { createNewsItem } from '../../domain/NewsItem.js';
import { requireActiveHamletId } from '../../../../core/persistence/hamlet/hamletSession.js';

/**
 * Dexie adapter — table `newsItems`: the dépêches of the hamlet that is played. Each hamlet is told its own story, so the same one may be written in several.
 */
export class DexieNewsItemRepository {
  /**
   * @param {import('../../domain/NewsItem.js').NewsItem} item
   */
  async save(item) {
    await db.newsItems.put({ ...createNewsItem(item), hamletId: requireActiveHamletId() });
  }

  /**
   * @param {string} id
   * @returns {Promise<import('../../domain/NewsItem.js').NewsItem | null>}
   */
  async getById(id) {
    const row = await db.newsItems.get([requireActiveHamletId(), id]);
    return row ? createNewsItem(row) : null;
  }

  /**
   * @param {string} id
   */
  async deleteById(id) {
    await db.newsItems.delete([requireActiveHamletId(), id]);
  }

  /**
   * @param {number} turn
   * @param {string} sourceId
   */
  async hasAnyForTurnAndSource(turn, sourceId) {
    const count = await db.newsItems
      .where('[hamletId+turn+sourceId]').equals([requireActiveHamletId(), Number(turn) || 0, sourceId])
      .count();
    return count > 0;
  }

  /**
   * @param {string} prefix
   */
  async hasAnyWithIdPrefix(prefix) {
    return (await db.newsItems.where('[hamletId+id]').between([requireActiveHamletId(), prefix], [requireActiveHamletId(), `${prefix}\uffff`]).count()) > 0;
  }

  async listIncoming() {
    const rows = await db.newsItems.where('[hamletId+lifecycle]').equals([requireActiveHamletId(), 'incoming']).toArray();
    return rows.map((row) => createNewsItem(row));
  }

  async listArchived() {
    const rows = await db.newsItems.where('[hamletId+lifecycle]').equals([requireActiveHamletId(), 'archived']).toArray();
    return rows.map((row) => createNewsItem(row));
  }
}
