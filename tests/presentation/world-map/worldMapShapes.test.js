import { expect, test } from '@jest/globals';
import { WORLD_COUNTRIES } from '../../../src/contexts/geography/domain/catalogs/WorldCountryCatalog.js';
import { borderSides, outlineLoops, seaDepths } from '../../../src/presentation/world-map/canvas/worldMapShapes.js';
import { WORLD_MAP_THEME } from '../../../src/presentation/world-map/canvas/worldMapTheme.js';
import { HEX_DIRECTIONS } from '../../../src/shared/geography/hexCoordinates.js';

test('the coast of a ring of land goes around the land and around its lake', () => {
  const loops = outlineLoops(HEX_DIRECTIONS, 70);
  expect(loops.map((loop) => loop.length).sort((a, b) => a - b)).toEqual([6, 18]);
});

test('a border is drawn once, between two lands only', () => {
  const tiles = [{ q: 0, r: 0, holder: 'a' }, { q: 1, r: 0, holder: 'b' }, { q: 0, r: 1, holder: 'a' }, { q: -1, r: 0, holder: null }];
  // b touches both hexagons of a
  expect(borderSides(tiles, 70)).toHaveLength(2);
});

test('the sea deepens away from the land, and a lake is no sea', () => {
  const tiles = [{ q: 0, r: 0, terrain: 'grassland' }, { q: 1, r: 0, terrain: 'sea' }, { q: 2, r: 0, terrain: 'sea' }, { q: -1, r: 0, terrain: 'lake' }];
  expect(Object.fromEntries(seaDepths(tiles))).toEqual({ '1,0': 1, '2,0': 2 });
});

test('every country has its colour', () => {
  for (const { id } of WORLD_COUNTRIES) expect(WORLD_MAP_THEME.countries).toHaveProperty([id]);
});
