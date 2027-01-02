import { KENNEY_HEX_DEFAULT_RADIUS } from '../catalogs/HexAssetCatalog.js';
import { HAMLET_MAP_SITES } from '../catalogs/HamletMapCatalog.js';
import { WORLD_CITY_HEX_SITES } from '../catalogs/WorldCityHexCatalog.js';
import { WORLD_COUNTRIES } from '../catalogs/WorldCountryCatalog.js';
import { WORLD_TERRAINS } from '../catalogs/WorldTerrainCatalog.js';
import { WORLD_GRID, WORLD_GRID_ORIGIN, WORLD_RIVER_COURSES } from './worldMapGrid.js';
import { HEX_DIRECTIONS, hexDistance, hexKey } from '../../../../shared/geography/hexCoordinates.js';

/** The world as the map draws it, read from the grid. A mistake in the grid throws here, naming the hexagon. */

export const WORLD_MAP_HEX_SIZE = KENNEY_HEX_DEFAULT_RADIUS;

const TERRAIN_BY_SIGN = new Map(Object.entries(WORLD_TERRAINS).map(([id, { sign }]) => [sign, id]));

/** @typedef {{ q: number, r: number, terrain: string, countryId: string | null }} WorldTile `countryId`: null for water */

/** @param {{ terrain: string }} tile */
export const isWater = (tile) => tile.terrain === 'sea' || tile.terrain === 'lake';

/** @returns {ReadonlyArray<WorldTile>} */
function readGrid() {
  const countryByLetter = new Map(WORLD_COUNTRIES.map(({ letter, id }) => [letter, id]));
  const lines = WORLD_GRID.split('\n').filter((line) => line.trim() !== '');
  const width = lines[0].trim().split(' ').length;
  return Object.freeze(lines.flatMap((line, row) => {
    const signs = line.trim().split(' ');
    if (signs.length !== width) throw new Error(`[world-map] row ${row + 1} of the grid has ${signs.length} hexagons, not ${width}`);
    const r = row - WORLD_GRID_ORIGIN.row;
    return signs.map((pair, column) => {
      const where = `"${pair}", hexagon ${column + 1} of row ${row + 1} of the grid`;
      const tile = { q: column - WORLD_GRID_ORIGIN.column - Math.floor(r / 2), r, terrain: TERRAIN_BY_SIGN.get(pair[0]), countryId: countryByLetter.get(pair[1]) ?? null };
      if (!tile.terrain) throw new Error(`[world-map] unknown terrain: ${where}`);
      if (isWater(tile) ? pair[1] !== '~' : tile.countryId === null) throw new Error(`[world-map] unknown country: ${where}`);
      return Object.freeze(tile);
    });
  }));
}

export const WORLD_MAP_TILES = readGrid();

const tileByKey = new Map(WORLD_MAP_TILES.map((tile) => [hexKey(tile), tile]));

/** @param {{ q: number, r: number }} hex @returns {WorldTile | null} null outside the world */
export const worldTileAt = (hex) => tileByKey.get(hexKey(hex)) ?? null;

/** @param {{ q: number, r: number }} hex @returns {boolean} false for water and outside the world */
export function isWorldMapLandHex(hex) {
  const tile = worldTileAt(hex);
  return tile !== null && !isWater(tile);
}

/** The places of the map, all on land. */
const places = [
  ...Object.entries(WORLD_CITY_HEX_SITES).map(([id, { q, r }]) => ({ id, q, r })),
  ...HAMLET_MAP_SITES.map(({ id, q, r }) => ({ id, q, r })),
];
for (const place of places) {
  if (!isWorldMapLandHex(place)) throw new Error(`[world-map] "${place.id}" does not stand on land (${hexKey(place)})`);
}

/** @param {string} cityId @returns {string} the country a city stands in */
export function countryOfCity(cityId) {
  const site = WORLD_CITY_HEX_SITES[cityId];
  if (!site) throw new Error(`[world-map] the city "${cityId}" has no hexagon`);
  return worldTileAt(site).countryId;
}

/** @type {ReadonlyArray<ReadonlyArray<WorldTile>>} */
export const WORLD_RIVERS = Object.freeze(WORLD_RIVER_COURSES.map((course) => {
  const tiles = course.map(([q, r]) => worldTileAt({ q, r }));
  const named = `the river that begins at ${course[0].join(',')}`;
  tiles.forEach((tile, index) => {
    if (!tile) throw new Error(`[world-map] ${named} leaves the world`);
    if (index > 0 && hexDistance(tiles[index - 1], tile) !== 1) throw new Error(`[world-map] ${named} jumps to ${hexKey(tile)}`);
    if (index > 0 && isWater(tile) !== (index === tiles.length - 1)) throw new Error(`[world-map] ${named} must end in water, and only there (${hexKey(tile)})`);
    if (places.some((place) => place.q === tile.q && place.r === tile.r)) throw new Error(`[world-map] ${named} crosses a place (${hexKey(tile)})`);
  });
  return Object.freeze(tiles);
}));

const riverKeys = new Set(WORLD_RIVERS.flat().filter((tile) => !isWater(tile)).map(hexKey));

/** @param {{ q: number, r: number }} hex */
export const hasRiver = (hex) => riverKeys.has(hexKey(hex));

/**
 * Where a country's name is written: its hexagon that is farthest from its borders and from the places.
 * @type {ReadonlyMap<string, { q: number, r: number }>}
 */
export const WORLD_COUNTRY_LABEL_HEXES = new Map(WORLD_COUNTRIES.map(({ id }) => {
  const own = WORLD_MAP_TILES.filter((tile) => tile.countryId === id);
  if (own.length === 0) throw new Error(`[world-map] the country "${id}" holds no hexagon of the grid`);
  // Only the hexagons that touch the country matter: whoever leaves it crosses one.
  const around = WORLD_MAP_TILES.filter((tile) => tile.countryId !== id && HEX_DIRECTIONS.some(({ q, r }) => worldTileAt({ q: tile.q + q, r: tile.r + r })?.countryId === id));
  const room = (tile) => Math.min(...[...around, ...places].map((other) => hexDistance(tile, other)));
  const widest = own.reduce((best, tile) => (room(tile) > room(best) ? tile : best));
  return [id, { q: widest.q, r: widest.r }];
}));
