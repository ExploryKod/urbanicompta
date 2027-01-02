import { isUndemolishable } from '../../../../shared/building-catalog/buildingCatalog.js';
import { isRoadBuildingType } from './FootprintAvailabilityPolicy.js';

/**
 * What a road may go through, if the player agrees to lose it: a building, a construction site, a piece of nature. What the catalog forbids to demolish (the
 * mayor's house, the abandoned castle), the water and the relief are no such obstacles: they stop the road.
 * Pure — no Dexie / Three / DOM.
 */

/**
 * @typedef {object} RoadObstacle
 * @property {'building' | 'site' | 'nature'} kind
 * @property {string} key One per obstacle, however many of its tiles the road crosses.
 * @property {string | null} id The building's instance or the site; null for nature, found by its tile.
 * @property {string | null} type The building's (or the site's) catalog id; null for nature, which its record names.
 * @property {number} x The tile the road meets it on.
 * @property {number} y
 */

/**
 * @param {{ tiles: object[][] }} city
 * @param {{ x: number, y: number }} at
 * @returns {RoadObstacle | null} null when nothing on the tile can be brought down for a road (free, a road already, or what stays)
 */
export function roadObstacleAt(city, { x, y }) {
  const tile = city.tiles[x]?.[y];
  // What stays stops the road even while a site works on it: the castle that is being taken down
  if (!tile || tile.relief?.lasting) return null;
  if (tile.site) return { kind: 'site', key: `site:${tile.site.id}`, id: tile.site.id, type: tile.site.type, x, y };
  if (tile.buildingId) {
    if (isRoadBuildingType(tile.buildingId) || isUndemolishable(tile.buildingId)) return null;
    if (!tile.instanceId) throw new Error(`[roads] the building "${tile.buildingId}" at (${x}, ${y}) has no instance: it cannot be demolished`);
    return { kind: 'building', key: `building:${tile.instanceId}`, id: tile.instanceId, type: tile.buildingId, x, y };
  }
  return tile.relief?.obstacle ? { kind: 'nature', key: `nature:${x},${y}`, id: null, type: null, x, y } : null;
}

/**
 * The city as it would be with the obstacle of one tile gone, for the placement rules to say whether a road could then stand there. The city given is not touched.
 * @param {{ size: number, tiles: object[][] }} city
 * @param {{ x: number, y: number }} at
 * @returns {{ size: number, tiles: object[][] }}
 */
export function cityWithoutObstacleAt(city, { x, y }) {
  const { buildingId, instanceId, site, ...ground } = city.tiles[x][y];
  const tile = ground.relief ? { ...ground, relief: { ...ground.relief, obstacle: false } } : ground;
  const column = [...city.tiles[x]];
  column[y] = tile;
  const tiles = [...city.tiles];
  tiles[x] = column;
  return { size: city.size, tiles };
}
