import { describe, test, expect } from '@jest/globals';
import { DescribeStockLots } from '../../../src/contexts/supply/application/queries/DescribeStockLots.js';
import { soonLostCells, stockLotsModel } from '../../../src/presentation/dom/info/presenters/formats/stockLotsFormat.js';
import { LOSS_CAUSES, UNSOLD_REASONS } from '../../../src/shared/resource-catalog/LossCauseCatalog.js';
import { getShelfLifeMonths } from '../../../src/shared/resource-catalog/ResourceCategoryCatalog.js';
import { foodOriginOf, NEED_ORIGINS } from '../../../src/shared/population/NeedOriginCatalog.js';
import { listQuantityConsumerNeeds } from '../../../src/shared/building-catalog/resourceRoleQueries.js';
import { WILD_FOODS } from '../../../src/shared/resource-catalog/WildFoodCatalog.js';

const daysPerMonth = 5;
const turn = 200;

describe('what a stock holds lot by lot, and what was lost of it', () => {
  test('the lot that is about to spoil is apart, with what stops its sale; a lost one keeps its reasons', async () => {
    const life = getShelfLifeMonths('wheat') * daysPerMonth;
    const row = {
      type: 'Farm-Wheat', stocks: { wheat: 12 }, stockAges: { wheat: [[turn - life + 1, 4], [turn, 8]] }, unsold: { wheat: 'too_expensive' },
      losses: [{ good: 'wheat', month: 38, units: 5, cause: 'expired', unsold: 'no_buyer' }],
    };
    const lots = await new DescribeStockLots({ findRowById: async () => row }).execute({ buildingId: 'farm', turn, daysPerMonth });
    expect(lots.held.map(({ units, soon, daysLeft }) => ({ units, soon, daysLeft }))).toEqual([{ units: 4, soon: true, daysLeft: 1 }, { units: 8, soon: false, daysLeft: life }]);
    expect(lots.lost).toEqual([{ good: 'wheat', units: 5, cause: 'expired', unsold: 'no_buyer', wild: false, monthsAgo: 2 }]);

    const { held: [soon], lost: [lost] } = stockLotsModel(lots);
    expect(soon.message).toContain(UNSOLD_REASONS.too_expensive.sentence);
    expect(lost.message).toContain(LOSS_CAUSES.expired.sentence);
    expect(lost.message).toContain(UNSOLD_REASONS.no_buyer.sentence);
    expect(soonLostCells(['wheat', 'wheat', null], { wheat: 4 }, () => 5)).toEqual([true, false, false]);
  });

  test('every food of the houses has an origin the bar can colour', () => {
    const foods = [...Object.keys(WILD_FOODS), ...listQuantityConsumerNeeds().find(({ mealByMeal }) => mealByMeal).categories];
    expect(foods.filter((food) => !NEED_ORIGINS.food[foodOriginOf(food)])).toEqual([]);
  });
});
