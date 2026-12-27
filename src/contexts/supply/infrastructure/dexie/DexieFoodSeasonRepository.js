import db from '../../../../core/persistence/dexie/db.js';

/** The history of what each season gave (`foodSeasons` table, FoodSeasonPolicy.js): one row per hamlet and season, a day added to the current one. */
export class DexieFoodSeasonRepository {
  /** @param {string} hamletId @param {number} seasonNumber */
  async find(hamletId, seasonNumber) {
    return (await db.foodSeasons.get([hamletId, seasonNumber])) ?? null;
  }

  /** @param {import('../../domain/policies/FoodSeasonPolicy.js').FoodSeason} season */
  async save(season) {
    await db.foodSeasons.put(season);
  }

  /** @param {string} hamletId @returns {Promise<Array<import('../../domain/policies/FoodSeasonPolicy.js').FoodSeason>>} the latest first */
  async listOf(hamletId) {
    return (await db.foodSeasons.where('hamletId').equals(hamletId).sortBy('seasonNumber')).reverse();
  }
}
