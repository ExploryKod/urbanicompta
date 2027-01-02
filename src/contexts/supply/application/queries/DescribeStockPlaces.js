import { PORTIONS_PER_MEAL } from '../../../../shared/population/MealCatalog.js';
import { freshPortions } from '../../../../shared/population/HouseMealPolicy.js';
import { placesIn, stockZonesOf } from '../../../../shared/stock-squares/StockPlacesPolicy.js';
import { getMaxStockForBuilding } from '../../../../shared/building-catalog/resourceRoleQueries.js';
import { heatNeedOf, woodRoomOf } from '../../../../shared/equipment/winterWood.js';
import { computeConsumerDemand, getStockTargetForRole } from '../../domain/policies/ResourceRolePolicy.js';
import { heldBySource } from '../../domain/policies/StockRoomPolicy.js';

/**
 * Query: the stocks of a building the player may reserve squares of, with what each holds and where it came from (StockPlacesPolicy.js).
 */
export class DescribeStockPlaces {
  /** @param {import('../ports/SupplyBuildingRepository.js').SupplyBuildingRepository} supplyBuildingRepository */
  constructor(supplyBuildingRepository) {
    this.supplyBuildingRepository = supplyBuildingRepository;
  }

  /**
   * @param {{ buildingId: string, monthIndex: number, daysPerMonth: number }} params
   * @returns {Promise<Array<import('../../../../shared/stock-squares/StockPlacesPolicy.js').StockZone & { capacity: number, places: Record<string, number>, held: Array<{ good: string, source: string, amount: number }> }>>}
   *   `capacity`: in units; for a house, the month's needs of its people, and its winter wood; `places`: the squares reserved or closed, the others being open
   */
  async execute({ buildingId, monthIndex, daysPerMonth }) {
    const building = await this.supplyBuildingRepository.findById(buildingId);
    if (!building) return [];
    return stockZonesOf(building.type).map((zone) => {
      const held = zone.goods.flatMap((good) => Object.entries(heldBySource({ ...zone, goods: [good], ...(zone.kind === 'house' ? { sources: ['market'] } : {}) }, building)).map(([source, amount]) => ({ good, source, amount })));
      if (zone.sources.includes('gathering')) {
        for (const [good, portions] of Object.entries(freshPortions(building.mealTable?.fresh ?? {}))) held.push({ good, source: 'gathering', amount: portions / (PORTIONS_PER_MEAL * daysPerMonth) });
      }
      return { ...zone, capacity: capacityOf(zone, building, monthIndex), places: { ...placesIn(zone, building.stockPlaces) }, held };
    });
  }
}

function capacityOf(zone, building, monthIndex) {
  if (zone.kind === 'hub') return getMaxStockForBuilding(building.type);
  if (zone.kind !== 'house') return zone.capacity;
  const [category] = zone.goods;
  const month = Math.ceil(computeConsumerDemand(building, category, monthIndex) * getStockTargetForRole(building.type, 'consumer', category, 'quantity').periods);
  // The logs are put aside for the winter, beyond the month (`stockRoom`).
  return month > 0 && heatNeedOf(building.type).categories.includes(category) ? Math.max(month, woodRoomOf(building)) : month;
}
