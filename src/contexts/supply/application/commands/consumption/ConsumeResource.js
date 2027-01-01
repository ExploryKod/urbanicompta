import { listDirectBuyerTypes } from '../../../../../shared/building-catalog/clientQueries.js';
import { lotsOnceUsedUp } from '../../../domain/policies/HubLotsPolicy.js';
import { takeAcrossCategories } from '../../../domain/value-objects/ResourceStock.js';
import { matchesSchedule } from '../../../domain/policies/ResourceSchedulePolicy.js';
import { isLockedForPeriod, buildLockUpdate } from '../../../domain/policies/PeriodLockPolicy.js';
import { aheadAfter, aheadOf, unitsToOpen } from '../../../../../shared/population/MonthlyNeedPolicy.js';
import { monthNumberOf } from '../../../../../shared/time/TimeCalendar.js';
import {
  computeConsumerDemand,
  getCategoriesForRole,
  getScheduleForRole,
  getTotalKeyForRole,
  getPeriodLockForRole,
  getRoleEntry,
  hasResourceRole,
} from '../../../domain/policies/ResourceRolePolicy.js';

/**
 * Command: a building consumes resource units for its population (once per
 * period), gated by its 'consumer' role's declarative `schedule` and
 * `periodLock` (see PeriodLockPolicy.js). `amount` on that role is read as a
 * per-capita rate (demand = pop × amount) — the only way 'consumer'
 * interprets `amount` differently from producer/collector/distributor, which
 * treat it as a flat quantity. Units are opened whole and what is left of one
 * serves the next months (`ahead`, see MonthlyNeedPolicy.js). Drains the total (whichever categories have
 * stock), not a specific one — "was demand met" (`totalUnfed`) is the
 * primary answer, but `categoriesTaken` also records which distinct
 * categories contributed this period, for a diet-variety-style need (see
 * HouseTierRequirementPolicy.js's `goodsVariety` kind) without this command
 * needing to know that concept exists.
 *
 * Only ever targets the 'quantity'-consumption consumer entry — a building
 * can also hold a 'flag'-consumption consumer entry (a service coverage
 * need, e.g. the water tank's water service) with no stock to drain at all; that
 * entry is handled entirely inside DistributeResourceToConsumers.js and
 * never reaches this command.
 */
export class ConsumeResource {
  /**
   * @param {import('../../ports/SupplyBuildingRepository.js').SupplyBuildingRepository} supplyBuildingRepository
   */
  constructor(supplyBuildingRepository) {
    this.supplyBuildingRepository = supplyBuildingRepository;
  }

  /**
   * @param {object} params
   * @param {string} params.buildingId
   * @param {object} params.period
   * @param {string} [params.category] Any good of the need to consume when the building has several (a diet, the goods it
   *   wears out); the primary need by default.
   * @returns {Promise<{
   *   consumed: boolean,
   *   reason?: string,
   *   buildingId?: string,
   *   pop?: number,
   *   demand?: number,
   *   taken?: number,
   *   totalUnfed?: number,
   *   categoriesTaken?: string[],
   *   takenByCategory?: Record<string, number>,
   *   takenByCircuit?: Record<string, Record<string, number>>,
   * }>} `takenByCircuit`: the same units by the circuit they came by, for the goods a market buys straight from their producers
   */
  async execute({ buildingId, period, category }) {
    const building = await this.supplyBuildingRepository.findById(buildingId);
    if (!building) {
      return { consumed: false, reason: 'building_not_found' };
    }

    const daily = getRoleEntry(building.type, 'consumer', { category, consumption: 'quantity' });
    if (daily?.mealByMeal === true) return { consumed: false, reason: 'eaten_meal_by_meal' };
    if (daily?.drunkDaily === true) return { consumed: false, reason: 'drunk_daily' };
    if (daily?.burntDaily === true) return { consumed: false, reason: 'burnt_daily' };

    const schedule = getScheduleForRole(building.type, 'consumer', category, 'quantity');
    if (!matchesSchedule(schedule, period)) {
      return { consumed: false, reason: 'not_consumption_period' };
    }

    const periodLock = getPeriodLockForRole(building.type, 'consumer', category, 'quantity');
    if (isLockedForPeriod(building, periodLock, period)) {
      return { consumed: false, reason: 'already_consumed_this_period' };
    }

    const pop = Number.isFinite(building.pop) ? Math.max(0, Math.floor(building.pop)) : 0;
    if (pop <= 0) {
      return { consumed: false, reason: 'no_population' };
    }

    const categories = getCategoriesForRole(building.type, 'consumer', category, 'quantity');
    const totalKey = getTotalKeyForRole(building.type, 'consumer', category, 'quantity');
    const demand = computeConsumerDemand(building, category, period.monthIndex);
    // What the building used up is filed under the field this need declares (`outcomeField`), so that one
    // need's outcome (its diet) is never overwritten by another's (the goods it wears out).
    const { outcomeField } = getRoleEntry(building.type, 'consumer', { category, consumption: 'quantity' });
    if (!outcomeField) {
      throw new Error(`[ConsumeResource] "${building.type}" consumer of ${categories.join(', ')} declares no outcomeField`);
    }
    const ahead = aheadOf(building[outcomeField], `${outcomeField} of ${buildingId}`);
    const due = unitsToOpen({ demand, ahead });

    const { nextStock, taken, categoriesTaken, takenByCategory } = takeAcrossCategories(building.stocks, categories, totalKey, due);
    const totalUnfed = due - taken;

    // A good the markets buy straight from its producers keeps its circuit up to here (CircuitCatalog.js); the others are not followed.
    const followed = Object.fromEntries(Object.entries(takenByCategory).filter(([good]) => listDirectBuyerTypes(good).length > 0));
    const { lots, circuits: takenByCircuit } = lotsOnceUsedUp(building, followed, (good) => hasResourceRole(building.type, 'producer', good));

    await this.supplyBuildingRepository.saveStocks(buildingId, nextStock);
    if (Object.keys(followed).length > 0) await this.supplyBuildingRepository.updateBuildingFields(buildingId, { lots });
    if (periodLock) {
      await this.supplyBuildingRepository.updateBuildingFields(
        buildingId,
        buildLockUpdate(building, periodLock, period, categories[0], {
          [outcomeField]: { month: monthNumberOf(period), demand, taken, totalUnfed, ahead: aheadAfter({ demand, ahead, taken }), categoriesTaken, takenByCategory, takenByCircuit },
        })
      );
    }

    return { consumed: true, buildingId, pop, demand, taken, totalUnfed, categoriesTaken, takenByCategory, takenByCircuit };
  }
}
