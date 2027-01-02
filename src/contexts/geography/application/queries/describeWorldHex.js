import { WORLD_TERRAINS } from '../../domain/catalogs/WorldTerrainCatalog.js';
import { hamletOfLand } from '../../domain/policies/TerritoryPolicy.js';
import { hasRiver, worldTileAt } from '../../domain/world/worldMapDefinition.js';
import { hexKey } from '../../../../shared/geography/hexCoordinates.js';

/**
 * What there is to read of one hexagon of the map.
 * @param {Awaited<ReturnType<import('./buildWorldMapView.js').buildWorldMapView>>} view
 * @param {{ q: number, r: number }} hex
 * @returns {{ visited: false } | {
 *   visited: true, name: string, description: string, holder: string | null, countryName: string | null, hamletName: string | null,
 *   river: boolean, nature: readonly string[], worked: string[], cities: object[],
 * }} `holder`: null for water; `hamletName`: the hamlet this land goes with, when one is near enough; `cities`: those of the country, or the ports for the sea
 */
export function describeWorldHex(view, hex) {
  const tile = view.tiles.find((each) => hexKey(each) === hexKey(hex));
  if (!tile) throw new Error(`[world-map] no hexagon ${hexKey(hex)} in the world`);
  const country = view.countries.find(({ id }) => id === tile.holder) ?? null;
  if (country?.visited === false) return { visited: false };

  const terrain = WORLD_TERRAINS[tile.terrain];
  const cities = tile.terrain === 'sea' ? view.cities.filter((city) => city.bySea) : view.cities.filter((city) => tile.holder !== null && city.countryId === tile.holder);
  const site = hamletOfLand(worldTileAt(tile), view.hamlets.map(({ name, map }) => ({ name, ...map.hex })));
  const sold = new Set(tile.holder === null ? [] : cities.flatMap(({ sells }) => sells));
  const worked = terrain.worked.filter((good) => sold.has(good));
  return {
    visited: true,
    name: terrain.name,
    description: terrain.description,
    holder: tile.holder,
    countryName: country?.name ?? null,
    hamletName: site?.name ?? null,
    river: hasRiver(tile),
    nature: terrain.nature.filter((good) => !worked.includes(good)),
    worked,
    cities,
  };
}
