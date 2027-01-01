import { hasResourceRole, getLinkCapacityForRole } from './ResourceRolePolicy.js';
import { isWithinRange, findNaturalSourcesInRange, unitsInSources } from './ResourceRangePolicy.js';
import { rankHubsByPriority } from './HubPriorityPolicy.js';
import { isRoadNeedMet, getNaturalSources } from '../../../../shared/building-catalog/resourceRoleQueries.js';

/**
 * Rank the hubs that may serve a distributor's link (closest first, then the link's order of orientations if it declares one, then a stable tie-break: HubPriorityPolicy).
 *
 * @param {{ x: number, y: number }} pos
 * @param {Array<{ id: string, type: string, x?: number, y?: number, roadCount?: number, linkedDistributors?: object[] }>} candidates
 * @param {import('../../../../shared/building-catalog/buildingCatalog.js').HubRequirement} requirement
 */
export function rankRequirementCandidates(pos, candidates, requirement) {
  const fits = [...candidates].filter((candidate) => {
    if (candidate.x == null || candidate.y == null) return false;
    if (!isRoadNeedMet(candidate.type, candidate.roadCount)) return false;
    if (!hasResourceRole(candidate.type, requirement.role, requirement.categories)) return false;
    if (requirement.range != null && !isWithinRange(pos, candidate, requirement.range)) return false;

    if (requirement.requiresCapacity) {
      const capacity = getLinkCapacityForRole(candidate.type, requirement.role);
      const linkedCount = candidate.linkedDistributors?.length ?? 0;
      if (capacity != null && linkedCount >= capacity) return false;
    }

    return true;
  });
  return rankHubsByPriority(pos, fits, requirement.directionOrder);
}

/**
 * Whether the supply lets a building stand there: a raw-material producer needs its natural resource in reach. No building waits for another one to be
 * placed: a market without a granary is only warned about (chainGapQueries.js).
 *
 * @param {object} params
 * @param {number} params.x
 * @param {number} params.y
 * @param {string} params.buildingType
 * @param {Array<object>} params.naturalCandidates Every placed natural
 *   resource (a tree, ...), for the producer's `source` fact.
 * @returns {{ ok: boolean, reason?: string }}
 */
export function canPlaceBuildingAt({ x, y, buildingType, naturalCandidates }) {
  // A producer with several sources (a mine: stone, iron, gold) is placed where it can draw on at least one of them
  const sources = getNaturalSources(buildingType);
  if (sources.length > 0 && sources.every((source) => unitsInSources(findNaturalSourcesInRange({ x, y }, naturalCandidates, source), source) < 1)) {
    return { ok: false, reason: 'natural_resource_missing' };
  }
  return { ok: true };
}
