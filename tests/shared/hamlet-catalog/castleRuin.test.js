import { existsSync } from 'node:fs';
import { describe, expect, test } from '@jest/globals';
import { natureSharesOf } from '../../../src/contexts/geography/domain/policies/HamletLandPolicy.js';
import { roadObstacleAt } from '../../../src/contexts/construction/domain/policies/RoadObstaclePolicy.js';
import { findCampSite } from '../../../src/contexts/construction/domain/policies/OpenGroundPolicy.js';
import { generateNaturePieces } from '../../../src/presentation/three/managers/ResourceManager.js';
import { buildingCatalog } from '../../../src/shared/building-catalog/buildingCatalog.js';
import { CASTLE_RUIN, CASTLE_RUIN_TYPE } from '../../../src/shared/editor-catalog/castleRuin.js';
import { getGroundSurface } from '../../../src/shared/editor-catalog/kenneyPlacementProfile.js';
import { NATURE_PROP_CATALOG } from '../../../src/shared/editor-catalog/naturePropCatalog.js';
import { getFoundingCamp } from '../../../src/shared/gameplay/foundingCamp.js';
import { DEFAULT_HAMLET_SLUG, HAMLET_CATALOG, landmarkOf } from '../../../src/shared/hamlet-catalog/hamletCatalog.js';

/** The map of the castle's hamlet as a game begins on it. */
function bornMap(size) {
  const city = { size, tiles: Array.from({ length: size }, () => Array.from({ length: size }, () => ({ terrainId: 'grass' }))) };
  const pieces = generateNaturePieces(city, natureSharesOf(DEFAULT_HAMLET_SLUG), landmarkOf(DEFAULT_HAMLET_SLUG)).map(({ piece, type }) => ({ ...piece, type }));
  for (const { x, y } of pieces) city.tiles[x][y].relief = getGroundSurface(pieces, x, y, 'grass');
  return { city, pieces };
}

describe('the abandoned castle', () => {
  test('stands on the map of its own hamlet only, with every model it is made of', () => {
    expect(HAMLET_CATALOG.filter((hamlet) => hamlet.landmark).map((hamlet) => hamlet.slug)).toEqual([DEFAULT_HAMLET_SLUG]);
    for (const { assetId } of CASTLE_RUIN.pieces) {
      expect(NATURE_PROP_CATALOG[assetId]).toBeDefined();
      expect({ assetId, file: existsSync(`public${NATURE_PROP_CATALOG[assetId].glb}`) }).toEqual({ assetId, file: true });
    }
  });

  test.each([12, 16, 18])('on a map of %i tiles, it stands whole, one piece a tile, and leaves the founders their camp', (size) => {
    const { city, pieces } = bornMap(size);
    expect(new Set(pieces.map(({ x, y }) => `${x},${y}`)).size).toBe(pieces.length);
    expect(pieces.filter(({ type }) => type === CASTLE_RUIN_TYPE)).toHaveLength(CASTLE_RUIN.pieces.length - 1);
    const { buildingType, founders } = getFoundingCamp();
    expect(() => findCampSite({ city, buildingType, assetCatalog: buildingCatalog, people: founders })).not.toThrow();
  });

  test('a road does not go through it, as it does through a tree', () => {
    const { city, pieces } = bornMap(18);
    const wall = pieces.find(({ type }) => type === CASTLE_RUIN_TYPE);
    const tree = pieces.find(({ assetId }) => assetId === 'nature-prop:tree_oak');
    expect(roadObstacleAt(city, wall)).toBeNull();
    expect(roadObstacleAt(city, tree)).toMatchObject({ kind: 'nature' });
  });
});
