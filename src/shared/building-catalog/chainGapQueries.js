import { buildingCatalog } from './buildingCatalog.js';
import { getResourceRoles } from './resourceRoleQueries.js';

/**
 * The links missing from a city's supply chain: a distributor with no hub to draw on (a market without a granary), a hub nobody draws on (a granary without a market).
 * Nothing is refused for it, the player is only warned. Read from the links the catalog calls `vital`; distance does not count.
 *
 * @typedef {{ type: string, gap: 'no-hub' | 'no-outlet', lacking: string[] }} ChainGap `lacking`: the catalog ids that would close the gap, any one of them
 */

/** The 'distributor' entries of a type that are worth little without their hub. */
const vitalEntriesOf = (type) => getResourceRoles(type).filter((entry) => entry.role === 'distributor' && entry.hubLink?.vital);

const serves = (hubType, entry) => (!entry.hubLink.hubTypes || entry.hubLink.hubTypes.includes(hubType))
  && getResourceRoles(hubType).some((hub) => hub.role === 'hub' && hub.categories.some((category) => entry.categories.includes(category)));

/**
 * The types that stand in the city or are being built there.
 * @param {{ tiles: object[][] }} city
 * @param {{ without?: string | null }} [options] `without`: a building left out, to know what its demolition would leave
 * @returns {string[]}
 */
export function typesInCity(city, { without = null } = {}) {
  const types = new Set();
  for (const column of city.tiles) {
    for (const tile of column) {
      if (tile.buildingId && (without === null || tile.instanceId !== without)) types.add(tile.buildingId);
      if (tile.site) types.add(tile.site.type);
    }
  }
  return [...types];
}

/**
 * @param {ReadonlyArray<string>} types the types that stand, each once
 * @returns {ChainGap[]}
 */
export function chainGapsOf(types) {
  const known = Object.keys(buildingCatalog);
  return types.flatMap((type) => {
    const gaps = vitalEntriesOf(type)
      .filter((entry) => !types.some((other) => serves(other, entry)))
      .map((entry) => ({ type, gap: 'no-hub', lacking: known.filter((other) => serves(other, entry)) }));
    const drawers = known.filter((other) => vitalEntriesOf(other).some((entry) => serves(type, entry)));
    if (drawers.length > 0 && !types.some((other) => drawers.includes(other))) gaps.push({ type, gap: 'no-outlet', lacking: drawers });
    return gaps;
  });
}
