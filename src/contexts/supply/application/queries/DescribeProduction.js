/**
 * Query (CQRS read): how far a workplace is with each thing it makes, for its sheet (the rules are ProductionProgressPolicy's). Read-only.
 */
import { productionProgressOf } from '../../domain/policies/ProductionProgressPolicy.js';
import { findNaturalSourcesInRange } from '../../domain/policies/ResourceRangePolicy.js';
import { listRoleEntries } from '../../domain/policies/ResourceRolePolicy.js';

export class DescribeProduction {
  /** @param {import('../ports/SupplyBuildingRepository.js').SupplyBuildingRepository} supplyBuildingRepository */
  constructor(supplyBuildingRepository) {
    this.supplyBuildingRepository = supplyBuildingRepository;
  }

  /**
   * @param {{ buildingId: string, turn: number, daysPerMonth: number, contextAhead: (monthsAhead: number) => object }} params
   * @returns {Promise<ReadonlyArray<import('../../domain/policies/ProductionProgressPolicy.js').ProductionProgress>>} one per thing it makes; empty for a building that makes nothing
   */
  async execute({ buildingId, turn, daysPerMonth, contextAhead }) {
    const building = await this.supplyBuildingRepository.findById(buildingId);
    if (!building) throw new Error(`[production] building ${buildingId} is not in the city`);
    const entries = listRoleEntries(building.type, 'producer');
    const naturals = entries.some(({ source }) => source) ? await this.supplyBuildingRepository.listNaturalResources() : [];
    return entries.map((entry) => productionProgressOf({
      building, entry, turn, daysPerMonth, contextAhead,
      sources: entry.source ? findNaturalSourcesInRange(building, naturals, entry.source) : [],
    }));
  }
}
