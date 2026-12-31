import { invalidsByHouseOf } from '../../domain/policies/OnLeavePolicy.js';
import { computeCityEmploymentSummary, openPostsInHamlet } from '../../domain/computeCityEmploymentSummary.js';

/**
 * Query: single read model for employment presentation (status bar, work-section, icons).
 */
export class GetCityEmploymentSummary {
  /**
   * @param {import('../ports/EmploymentBuildingRepository.js').EmploymentBuildingRepository} employmentBuildingRepository
   * @param {() => ReadonlyArray<import('../../domain/policies/StaffingPlanPolicy.js').StaffingRule>} readPlan the active hamlet's staffing plan
   * @param {{ byHouse: () => Promise<Map<string, ReadonlyArray<object>>>, statusOf: (citizen: object, houseType: string) => 'fit' | 'sick' | 'invalid' }} citizens the port of the worker distribution
   */
  constructor(employmentBuildingRepository, readPlan, citizens) {
    this.employmentBuildingRepository = employmentBuildingRepository;
    this.readPlan = readPlan;
    this.citizens = citizens;
  }

  /**
   * @returns {Promise<ReturnType<typeof computeCityEmploymentSummary>>}
   */
  async execute() {
    const buildings = await this.employmentBuildingRepository.listAllSnapshots();
    return computeCityEmploymentSummary(buildings, openPostsInHamlet(buildings, this.readPlan()),
      invalidsByHouseOf({ buildings, citizensByHouse: await this.citizens.byHouse(), statusOf: this.citizens.statusOf }));
  }
}
