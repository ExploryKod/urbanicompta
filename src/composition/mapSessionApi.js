import { buildWorldMapView } from '../contexts/geography/application/queries/buildWorldMapView.js';
import { describeWorldHex } from '../contexts/geography/application/queries/describeWorldHex.js';
import { listHamletsWithAccess } from '../core/persistence/hamlet/hamletAccess.js';
import { getActiveHamletId } from '../core/persistence/hamlet/hamletSession.js';
import { getOrCreateTradeContext } from './createTradeContext.js';

/** What the map of the world reads, from the game that is running. */
export function createMapSessionApi() {
  return Object.freeze({
    async getWorldMapView() {
      return buildWorldMapView({ listHamletsWithAccess, getActiveHamletId });
    },

    describeWorldHex,

    /**
     * Trade relation + full sale history for a city.
     * Returns null for cities with no trade catalog entry.
     * @param {string} cityId
     */
    async getCityTradeInfo(cityId) {
      return getOrCreateTradeContext().getCityTradeInfo(cityId);
    },
  });
}
