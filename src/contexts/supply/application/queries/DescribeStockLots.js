import { shelfLifeMonthsAt } from '../../../../shared/building-catalog/resourceRoleQueries.js';
import { SOON_LOST_SHARE } from '../../../../shared/resource-catalog/LossCauseCatalog.js';
import { getGoodCategories } from '../../../../shared/resource-catalog/ResourceCategoryCatalog.js';
import { WILD_FOODS } from '../../../../shared/resource-catalog/WildFoodCatalog.js';
import { getTimeInfo, MONTHS_PER_YEAR } from '../../../../shared/time/TimeCalendar.js';
import { listRoleEntries } from '../../domain/policies/ResourceRolePolicy.js';
import { reconcileAges, remainingLifeOf } from '../../domain/policies/StockAgingPolicy.js';

const KEEPING_ROLES = Object.freeze(['producer', 'hub', 'distributor']);

/**
 * @typedef {object} HeldLot units of a good that will be lost at about the same time
 * @property {string} good
 * @property {number} units in portions for the food of nature
 * @property {boolean} wild
 * @property {number | null} daysLeft of the first to go; null for a good that never goes bad
 * @property {boolean} soon
 * @property {string | null} unsold why it is still there (LossCauseCatalog.js); null when it is not for sale
 *
 * @typedef {object} LostLot
 * @property {string} good
 * @property {number} units in portions for the food of nature
 * @property {boolean} wild
 * @property {string} cause
 * @property {string | null} unsold why it had not been sold
 * @property {number} monthsAgo
 */

/** The batches of a good put together: those about to be lost, then one lot per month of life left. */
function lotsOf(batches, life, daysPerMonth) {
  const lots = new Map();
  for (const { amount, remainingTurns } of batches.filter(({ amount: units }) => units > 0)) {
    const daysLeft = Math.ceil(remainingTurns);
    const soon = daysLeft <= Math.max(1, life * SOON_LOST_SHARE);
    const key = soon ? 'soon' : Math.ceil(daysLeft / daysPerMonth);
    const lot = lots.get(key);
    lots.set(key, { units: (lot?.units ?? 0) + amount, soon, daysLeft: Math.min(lot?.daysLeft ?? Infinity, daysLeft) });
  }
  return [...lots.values()].sort((a, b) => a.daysLeft - b.daysLeft);
}

/** The food of nature, kept by days of age, today's first. */
function wildLots(fresh, shelfFactor, daysPerMonth) {
  return Object.entries(fresh).flatMap(([good, byAge]) => {
    const life = WILD_FOODS[good].keepsDays * shelfFactor;
    return lotsOf(byAge.map((amount, age) => ({ amount, remainingTurns: life - age })), life, daysPerMonth).map((lot) => ({ good, wild: true, unsold: null, ...lot }));
  });
}

/** Query (CQRS read): what a building holds lot by lot, which will soon be lost, why it does not sell, and what was lost since the last production. The day wrote the reasons and the losses on the row. */
export class DescribeStockLots {
  /** @param {import('../ports/SupplyBuildingRepository.js').SupplyBuildingRepository} supplyBuildingRepository */
  constructor(supplyBuildingRepository) {
    this.supplyBuildingRepository = supplyBuildingRepository;
  }

  /** @param {{ buildingId: string, turn: number, daysPerMonth: number }} params @returns {Promise<{ held: HeldLot[], lost: LostLot[] }>} */
  async execute({ buildingId, turn, daysPerMonth }) {
    const row = await this.supplyBuildingRepository.findRowById(buildingId);
    if (!row) throw new Error(`[losses] building ${buildingId} is not in the city`);
    const sold = new Set(getGoodCategories());
    const hub = listRoleEntries(row.type, 'hub')[0];
    const goods = new Set(KEEPING_ROLES.flatMap((role) => listRoleEntries(row.type, role)).flatMap(({ categories }) => categories).filter((good) => sold.has(good) && row.stocks?.[good] > 0));
    const held = [...goods].flatMap((good) => {
      const unsold = row.unsold?.[good] ?? null;
      const life = shelfLifeMonthsAt(row.type, good) * daysPerMonth;
      if (life === Infinity) return [{ good, wild: false, unsold, units: row.stocks[good], daysLeft: null, soon: false }];
      const ages = reconcileAges(row.stockAges?.[good], row.stocks[good], turn);
      return lotsOf(remainingLifeOf({ ages, turn, lifeTurns: life }), life, daysPerMonth).map((lot) => ({ good, wild: false, unsold, ...lot }));
    });
    held.push(...wildLots(row.mealTable?.fresh ?? {}, 1, daysPerMonth));
    if (row.wildReserve) held.push(...wildLots(row.wildReserve, hub.shelfLifeFactor, daysPerMonth));

    const now = getTimeInfo(turn, daysPerMonth);
    const month = now.year * MONTHS_PER_YEAR + now.monthIndex;
    const lost = (row.losses ?? []).map(({ month: then, unsold, ...loss }) => ({ ...loss, unsold: unsold ?? null, wild: Object.hasOwn(WILD_FOODS, loss.good), monthsAgo: month - then }));
    return { held, lost: lost.sort((a, b) => a.monthsAgo - b.monthsAgo) };
  }
}
