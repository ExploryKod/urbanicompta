import { PLAYER_TERRITORY, WILD_COUNTRY } from '../catalogs/WorldCountryCatalog.js';
import { hexDistance } from '../../../../shared/geography/hexCoordinates.js';

/** An open hamlet holds its hexagon and those that touch it. */
const HAMLET_REACH = 1;

/**
 * The hamlet a hexagon of the wild goes with, open or not; where several are as near, the first of the list (the castle before the others).
 * @template {{ q: number, r: number }} Site
 * @param {{ q: number, r: number, countryId: string | null }} tile
 * @param {ReadonlyArray<Site>} sites
 * @returns {Site | null}
 */
export function hamletOfLand(tile, sites) {
  if (tile.countryId !== WILD_COUNTRY) return null;
  return sites.find((site) => hexDistance(site, tile) <= HAMLET_REACH) ?? null;
}

/**
 * Who holds a hexagon of land: the wild around a hamlet is the player's once that hamlet is open, and a country keeps its own.
 * @param {import('../world/worldMapDefinition.js').WorldTile} tile
 * @param {ReadonlyArray<{ q: number, r: number, open: boolean }>} hamlets where the hamlets stand, the castle first
 * @returns {string | null} a country, `PLAYER_TERRITORY`, or null for water
 */
export function holderOf(tile, hamlets) {
  return hamletOfLand(tile, hamlets)?.open ? PLAYER_TERRITORY : tile.countryId;
}
