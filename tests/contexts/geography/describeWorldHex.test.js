import { expect, test } from '@jest/globals';
import { buildWorldMapView } from '../../../src/contexts/geography/application/queries/buildWorldMapView.js';
import { describeWorldHex } from '../../../src/contexts/geography/application/queries/describeWorldHex.js';
import { WORLD_TERRAINS } from '../../../src/contexts/geography/domain/catalogs/WorldTerrainCatalog.js';
import { countryOfCity, WORLD_MAP_TILES } from '../../../src/contexts/geography/domain/world/worldMapDefinition.js';
import { HAMLET_CATALOG } from '../../../src/shared/hamlet-catalog/hamletCatalog.js';
import { RESOURCE_CATEGORY_PRESENTATION } from '../../../src/shared/resource-catalog/ResourceCategoryCatalog.js';
import { TRADE_CATALOG } from '../../../src/shared/trade-catalog/TradeCatalog.js';

const rows = HAMLET_CATALOG.map(({ slug, name, starting }) => ({ id: slug, slug, name, access: starting ? 'active' : 'locked' }));
const view = await buildWorldMapView({ listHamletsWithAccess: async () => rows, getActiveHamletId: () => rows[0].id });

test('what a city takes from the land and sells is found somewhere in its country', () => {
  const fromTheLand = new Set(Object.values(WORLD_TERRAINS).flatMap(({ worked }) => worked));
  for (const { cityId, offers } of TRADE_CATALOG) {
    const found = new Set(WORLD_MAP_TILES.filter((tile) => tile.countryId === countryOfCity(cityId)).flatMap((tile) => describeWorldHex(view, tile).worked));
    for (const { good } of offers.filter((offer) => fromTheLand.has(offer.good))) expect(`${cityId} ${found.has(good) ? 'has' : 'lacks'} ${good}`).toBe(`${cityId} has ${good}`);
  }
});

test('every good a terrain names is a good of the game', () => {
  for (const { nature, worked } of Object.values(WORLD_TERRAINS)) for (const good of [...nature, ...worked]) expect(RESOURCE_CATEGORY_PRESENTATION).toHaveProperty([good]);
});

test('says whose land it is, and nothing of a country nobody has visited', () => {
  expect(describeWorldHex(view, { q: 1, r: 0 })).toMatchObject({ holder: 'player', hamletName: rows[0].name });
  expect(describeWorldHex(view, { q: 1, r: -3 })).toMatchObject({ holder: 'wild', hamletName: 'Clairière' });
  expect(describeWorldHex(view, WORLD_MAP_TILES.find((tile) => tile.countryId === 'vexlor'))).toEqual({ visited: false });
});
