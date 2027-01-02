import { describe, expect, test } from '@jest/globals';
import { WORLD_TERRAINS } from '../../../src/contexts/geography/domain/catalogs/WorldTerrainCatalog.js';
import { goodsPerTileOf, natureAgainstCastle, natureSharesOf } from '../../../src/contexts/geography/domain/policies/HamletLandPolicy.js';
import { generateNaturePieces } from '../../../src/presentation/three/managers/ResourceManager.js';
import { seededStocksOf } from '../../../src/shared/editor-catalog/naturePropCatalog.js';
import { DEFAULT_HAMLET_SLUG, HAMLET_CATALOG } from '../../../src/shared/hamlet-catalog/hamletCatalog.js';
import { WILD_FOODS } from '../../../src/shared/resource-catalog/WildFoodCatalog.js';

const openCity = (size) => ({ size, tiles: Array.from({ length: size }, () => Array.from({ length: size }, () => ({ terrainId: 'grass' }))) });
const others = HAMLET_CATALOG.filter((hamlet) => hamlet.slug !== DEFAULT_HAMLET_SLUG).map((hamlet) => hamlet.slug);

describe('the land of a hamlet and the nature it is born with', () => {
  test('the castle keeps the nature every game began with: trees on 5 % of its tiles, rocks on 3 %, bushes on 3 %', () => {
    const shares = natureSharesOf(DEFAULT_HAMLET_SLUG);
    expect(shares.tree + shares.fruitTree).toBeCloseTo(0.05, 3);
    expect(shares.stone + shares.ironRock + shares.goldRock).toBeCloseTo(0.03, 3);
    expect(shares.bush).toBeCloseTo(0.03, 3);
    const pieces = generateNaturePieces(openCity(18), shares, null);
    const held = (good) => pieces.filter(({ stocks }) => stocks[good] > 0).length;
    expect([held('wood'), held('rock'), held('berries')]).toEqual([16, 9, 9]);
  });

  test('each other hamlet has something the castle has less of, and none starves its founders', () => {
    const foodOf = (slug) => Object.entries(goodsPerTileOf(slug)).filter(([good]) => Object.hasOwn(WILD_FOODS, good)).reduce((sum, [, held]) => sum + held, 0);
    for (const slug of others) {
      expect(natureAgainstCastle(slug).more).not.toEqual([]);
      expect(foodOf(slug)).toBeGreaterThan(0.75 * foodOf(DEFAULT_HAMLET_SLUG));
    }
  });

  test('what the map says of a land is what a hamlet finds there', () => {
    for (const { name, nature, seeds } of Object.values(WORLD_TERRAINS).filter((terrain) => terrain.seeds)) {
      const found = Object.entries(seeds).filter(([, share]) => share > 0).flatMap(([kind]) => Object.keys(seededStocksOf(kind)));
      expect({ name, missing: nature.filter((good) => !found.includes(good)) }).toEqual({ name, missing: [] });
    }
  });
});
