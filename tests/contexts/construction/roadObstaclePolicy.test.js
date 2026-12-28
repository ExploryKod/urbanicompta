import { cityWithoutObstacleAt, roadObstacleAt } from '../../../src/contexts/construction/domain/policies/RoadObstaclePolicy.js';
import { canPlaceBuildingAtTile } from '../../../src/contexts/construction/domain/policies/FootprintAvailabilityPolicy.js';
import { buildingCatalog } from '../../../src/shared/building-catalog/buildingCatalog.js';

const flat = { elevation: 0, flat: true, obstacle: false, slope: null };
const cityOf = (tile) => ({ size: 1, tiles: [[tile]] });
const at = { x: 0, y: 0 };
const roadFits = (city) => canPlaceBuildingAtTile({ city, ...at, buildingType: 'DirtPath-001', assetCatalog: {} });

describe('what a road may go through', () => {
  test('a building, a site and a tree can be sacrificed, and a road stands there once they are gone', () => {
    const tiles = {
      building: { buildingId: 'House-Red', instanceId: 'h1', relief: flat },
      site: { site: { id: 's1', type: 'House-Red' }, relief: flat },
      nature: { relief: { ...flat, obstacle: true } },
    };
    for (const [kind, tile] of Object.entries(tiles)) {
      const city = cityOf(tile);
      const before = structuredClone(city);
      expect(roadObstacleAt(city, at)).toMatchObject({ kind, ...at });
      expect(roadFits(city).ok).toBe(false);
      expect(roadFits(cityWithoutObstacleAt(city, at)).ok).toBe(true);
      expect(city).toEqual(before);
    }
  });

  test('what cannot be demolished stops the road, and the land for sale under a building still does', () => {
    const kept = Object.keys(buildingCatalog).find((type) => buildingCatalog[type].undemolishable && buildingCatalog[type].residentialGroup);
    expect(roadObstacleAt(cityOf({ buildingId: kept, instanceId: 'm' }), at)).toBeNull();
    expect(roadObstacleAt(cityOf({ buildingId: 'DirtPath-001', instanceId: 'r' }), at)).toBeNull();
    expect(roadObstacleAt(cityOf({ relief: { ...flat, flat: false } }), at)).toBeNull();
    const onSoldLand = cityOf({ buildingId: 'House-Red', instanceId: 'h1', plot: { use: 'farm', owner: null } });
    expect(roadFits(cityWithoutObstacleAt(onSoldLand, at))).toMatchObject({ ok: false, reason: 'ground_plot' });
  });
});
