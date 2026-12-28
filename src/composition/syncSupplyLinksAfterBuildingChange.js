import { hasResourceRole, listRoleEntries } from '../contexts/supply/domain/policies/ResourceRolePolicy.js';
import { refreshSupplyPlacementIndex } from '../contexts/supply/infrastructure/presentation/SupplyPlacementIndex.js';

/** Whether a type is a distributor that declares a hub it may draw on. */
const drawsOnHub = (buildingType) => listRoleEntries(buildingType, 'distributor').some((entry) => entry.hubLink?.sourceLinkField);

/** Whether placing or demolishing this type moves links between hubs and distributors. @param {string} buildingType */
export const hasSupplyLinks = (buildingType) => hasResourceRole(buildingType, 'hub') || drawsOnHub(buildingType);

/**
 * Event-driven supply link maintenance after placement / demolition.
 * Generic — driven by catalog roles (see ResourceRolePolicy.js), not a
 * hardcoded windmill/market type check: any 'hub'-role building gets its links
 * opened or forgotten, any distributor with a `hubLink` gets assign/detach.
 *
 * @param {object} params
 * @param {object} params.supply
 * @param {object} params.construction
 * @param {'placed' | 'bulldozed'} params.event
 * @param {string | null | undefined} params.buildingType
 * @param {string | null | undefined} params.instanceId
 * @param {number} [params.x]
 * @param {number} [params.y]
 * @returns {Promise<void>}
 */
export async function syncSupplyLinksAfterBuildingChange({
  supply,
  construction,
  event,
  buildingType,
  instanceId,
  x,
  y,
}) {
  const isHub = hasResourceRole(buildingType, 'hub');
  const isLinkedDistributor = drawsOnHub(buildingType);

  if (event === 'bulldozed' && isHub && instanceId) {
    await supply.unlinkDemolishedHub({ hubId: instanceId });
  }

  if (event === 'placed' && isLinkedDistributor && instanceId) {
    await supply.assignDistributorToHub({
      distributorId: instanceId,
      distributorType: buildingType,
      x: x ?? 0,
      y: y ?? 0,
    });
  }

  if (event === 'bulldozed' && isLinkedDistributor && instanceId) {
    await supply.detachDistributorFromHub({ distributorId: instanceId });
  }

  if (event === 'placed' && isHub && instanceId) {
    await supply.initializeHubLinks({ hubId: instanceId });
    await supply.linkWaitingDistributors({ hubId: instanceId });
  }

  const rows = await construction.listAllBuildingRows();
  refreshSupplyPlacementIndex(rows);
}
