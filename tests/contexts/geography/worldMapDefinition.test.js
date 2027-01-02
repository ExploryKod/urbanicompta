import { describe, expect, it } from '@jest/globals';
import { resolveKenneyGameplaySprite } from '../../../src/contexts/geography/domain/catalogs/HexAssetCatalog.js';
import { WORLD_CITY_HEX_SITES } from '../../../src/contexts/geography/domain/catalogs/WorldCityHexCatalog.js';
import { WORLD_MAP_TILES, isWater, isWorldMapLandHex } from '../../../src/contexts/geography/domain/world/worldMapDefinition.js';
import { HEX_DIRECTIONS, hexKey } from '../../../src/shared/geography/hexCoordinates.js';
import { TRADE_CATALOG } from '../../../src/shared/trade-catalog/TradeCatalog.js';

// (the places on land and the courses of the rivers are checked by the definition itself, which throws)
describe('worldMapDefinition', () => {
  it('draws every hexagon of land with a picture of the pack', () => {
    for (const tile of WORLD_MAP_TILES.filter((each) => !isWater(each))) expect(resolveKenneyGameplaySprite(tile.terrain)).not.toBeNull();
  });

  it('agrees with the trade: a city reached by land stands on the land of the castle, one reached by sea does not', () => {
    const reached = new Set([hexKey({ q: 0, r: 0 })]);
    const toVisit = [{ q: 0, r: 0 }];
    while (toVisit.length > 0) {
      const hex = toVisit.pop();
      for (const direction of HEX_DIRECTIONS) {
        const next = { q: hex.q + direction.q, r: hex.r + direction.r };
        if (!isWorldMapLandHex(next) || reached.has(hexKey(next))) continue;
        reached.add(hexKey(next));
        toVisit.push(next);
      }
    }
    for (const { cityId, transport } of TRADE_CATALOG) {
      expect(`${cityId}: ${reached.has(hexKey(WORLD_CITY_HEX_SITES[cityId])) ? 'land' : 'sea'}`).toBe(`${cityId}: ${transport.mode}`);
    }
  });
});
