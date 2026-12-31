import db from '../../../../core/persistence/dexie/db.js';
import { isActiveHamletRow } from '../../../../core/persistence/hamlet/hamletSession.js';

/** Read-only inventory of the active hamlet's built rows (valuation, counts). */
export class DexieBuildingInventoryReader {
  async listBuildingRows() {
    return (await db.houses.toArray()).filter(isActiveHamletRow);
  }
}
