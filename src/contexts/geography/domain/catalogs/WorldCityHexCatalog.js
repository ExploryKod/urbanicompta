/**
 * Trade cities on the hex world map — axial coords + Kenney sprite keys.
 * A city whose goods travel by sea (TradeCatalog, `transport`) is separated from the castle by the sea; by land, it is not.
 */

/** @type {Readonly<Record<string, { q: number, r: number, sprite: string }>>} */
export const WORLD_CITY_HEX_SITES = Object.freeze({
  olivea: { q: -2, r: -4, sprite: 'village' },
  silvania: { q: 11, r: -8, sprite: 'village' },
  maris: { q: 3, r: 6, sprite: 'port' },
  briga: { q: 9, r: -5, sprite: 'hamlet' },
  vexlor: { q: -11, r: -3, sprite: 'village' },
  piceta: { q: 7, r: -10, sprite: 'village' },
  sablia: { q: -5, r: 9, sprite: 'village' },
  frumenta: { q: 16, r: -5, sprite: 'village' },
  carbonne: { q: 4, r: -7, sprite: 'hamlet' },
  ateli: { q: 11, r: 3, sprite: 'village' },
});

/**
 * @param {string} cityId
 */
export function getWorldCityHexSite(cityId) {
  return WORLD_CITY_HEX_SITES[cityId] ?? null;
}
