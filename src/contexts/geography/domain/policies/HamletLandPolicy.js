import { HAMLET_MAP_SITES, getHamletMapSite } from '../catalogs/HamletMapCatalog.js';
import { WORLD_TERRAINS } from '../catalogs/WorldTerrainCatalog.js';
import { WORLD_MAP_TILES } from '../world/worldMapDefinition.js';
import { hamletOfLand } from './TerritoryPolicy.js';
import { DEFAULT_HAMLET_SLUG } from '../../../../shared/hamlet-catalog/hamletCatalog.js';
import { SEEDED_KINDS, seededStocksOf } from '../../../../shared/editor-catalog/naturePropCatalog.js';

/** What the land of a hamlet on the world map gives the hamlet: the nature its own map is born with. */

/** From this much more, or this much less, than around the castle, a good is worth telling the player. */
const TOLD_FROM = Object.freeze({ more: 1.25, less: 0.8 });

/** @param {string} slug @returns {import('../world/worldMapDefinition.js').WorldTile[]} the hexagons that go with a hamlet, open or not */
export function landOfHamlet(slug) {
  const site = getHamletMapSite(slug);
  if (!site) throw new Error(`[world-map] the hamlet "${slug}" has no place on the map`);
  return WORLD_MAP_TILES.filter((tile) => hamletOfLand(tile, HAMLET_MAP_SITES) === site);
}

/** @param {string} slug @returns {Record<string, number>} the share of the hamlet's tiles each kind of piece stands on: the mean of its land */
export function natureSharesOf(slug) {
  const land = landOfHamlet(slug);
  return Object.fromEntries(SEEDED_KINDS.map((kind) => [kind, land.reduce((sum, { terrain }) => {
    const share = WORLD_TERRAINS[terrain].seeds?.[kind];
    if (share === undefined) throw new Error(`[world-map] "${slug}" holds a land (${terrain}) that does not say its share of "${kind}"`);
    return sum + share;
  }, 0) / land.length]));
}

/** @param {string} slug @returns {Record<string, number>} what a tile of the hamlet holds of each good, on average, as it is born */
export function goodsPerTileOf(slug) {
  const goods = {};
  for (const [kind, share] of Object.entries(natureSharesOf(slug))) {
    for (const [good, held] of Object.entries(seededStocksOf(kind))) goods[good] = (goods[good] ?? 0) + share * held;
  }
  return goods;
}

/** What a hamlet has clearly more of, and clearly less of, than the castle. @param {string} slug @returns {{ more: string[], less: string[] }} */
export function natureAgainstCastle(slug) {
  const castle = goodsPerTileOf(DEFAULT_HAMLET_SLUG);
  const ratios = Object.entries(goodsPerTileOf(slug)).map(([good, held]) => ({ good, ratio: held / castle[good] }));
  return {
    more: ratios.filter(({ ratio }) => ratio >= TOLD_FROM.more).sort((a, b) => b.ratio - a.ratio).map(({ good }) => good),
    less: ratios.filter(({ ratio }) => ratio <= TOLD_FROM.less).sort((a, b) => a.ratio - b.ratio).map(({ good }) => good),
  };
}
