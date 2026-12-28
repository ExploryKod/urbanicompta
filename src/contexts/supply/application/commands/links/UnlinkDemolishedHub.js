import { getCategoriesForRole, listRoleEntries } from '../../../domain/policies/ResourceRolePolicy.js';
import { rankRequirementCandidates } from '../../../domain/policies/PlacementRequirementPolicy.js';
import { addHubLink } from '../../../domain/policies/HubLinkPolicy.js';

/**
 * Before a hub is removed: the distributors linked to it forget it. They all stay; one whose link selects the nearest hub remembers the next in its
 * reach instead, or none until another is built.
 */
export class UnlinkDemolishedHub {
  /**
   * @param {import('../../ports/SupplyBuildingRepository.js').SupplyBuildingRepository} supplyBuildingRepository
   */
  constructor(supplyBuildingRepository) {
    this.supplyBuildingRepository = supplyBuildingRepository;
  }

  /** The hub a distributor remembers once `hubId` is gone: the first in its reach by priority (nothing: it has none left). */
  async #nextHubOf(distributor, entry, hubId) {
    const others = (await this.supplyBuildingRepository.findByResourceRole('hub')).filter((hub) => hub.id !== hubId && (!entry.hubLink.hubTypes || entry.hubLink.hubTypes.includes(hub.type)));
    const requirement = { role: 'hub', categories: entry.categories, range: entry.hubLink.range, directionOrder: entry.hubLink.directionOrder };
    return rankRequirementCandidates(distributor, others, requirement)[0] ?? null;
  }

  /**
   * @param {object} params
   * @param {string} params.hubId
   * @returns {Promise<void>}
   */
  async execute({ hubId }) {
    const hub = await this.supplyBuildingRepository.findById(hubId);

    for (const link of hub?.linkedDistributors ?? []) {
      if (!link?.distributorId) continue;
      const distributor = await this.supplyBuildingRepository.findById(link.distributorId);
      for (const entry of listRoleEntries(distributor?.type, 'distributor')) {
        const field = entry.hubLink?.sourceLinkField;
        if (field && distributor[field] === hubId) {
          const next = entry.hubLink.selection === 'nearest' ? await this.#nextHubOf(distributor, entry, hubId) : null;
          await this.supplyBuildingRepository.saveDistributorHubId(link.distributorId, next?.id ?? null, field);
          if (next) {
            const row = await this.supplyBuildingRepository.findById(next.id);
            await this.supplyBuildingRepository.saveHubLinkedDistributors(next.id, addHubLink(row.linkedDistributors ?? [], distributor.id, distributor.x, distributor.y, getCategoriesForRole(row.type, 'hub')));
          }
        }
      }
    }

    await this.supplyBuildingRepository.saveHubLinkedDistributors(hubId, []);
  }
}
