import { describe, test, expect } from '@jest/globals';
import { PriceBook } from '../../../src/contexts/supply/application/services/PriceBook.js';
import { MARGIN_BY_STAGE, priceFromCost, priceThrough, unitPriceAtStage } from '../../../src/shared/resource-catalog/ValueChainCatalog.js';
import { getResourceRoles } from '../../../src/shared/building-catalog/resourceRoleQueries.js';
import { getGoodCategories, marketPriceOf, unsoldRiskDiscount } from '../../../src/shared/resource-catalog/ResourceCategoryCatalog.js';
import { shelfLifeMonthsAt } from '../../../src/contexts/supply/domain/policies/ResourceRolePolicy.js';
import { scaleEuros } from '../../../src/shared/money/fixedPoint.js';

// The chain prices what it sells on what it cost: a warehouse and a market on the deliveries they received, a producer on its month's cost.
const warehouse = { id: 'warehouse-1', type: 'Warehouse' };
const market = { id: 'market-1', type: 'Market-Stall-Red' };
const farm = { id: 'farm-1', type: 'Farm-Wheat' };
const period = { year: 1, monthIndex: 4 };

// What a seller keeps of its price once it carries the risk of its stock going bad unsold.
const afterRisk = (seller, category, price) => scaleEuros(price, 1 - unsoldRiskDiscount(shelfLifeMonthsAt(seller.type, category)));

const costing = { wageRateOf: () => 8, maintenanceCostOf: () => 2, employerContributionRate: 0 };
const bookWith = (inflows, producerCosting = costing) => new PriceBook({ sumInflowCosts: async () => inflows, loadProducerCosting: async () => producerCosting, loadScarcity: async () => new Map(getGoodCategories().map((category) => [category, 1])), loadMoneyStart: async () => 0 });
const ready = async (inflows, producerCosting) => {
  const book = bookWith(inflows, producerCosting);
  await book.ensure(period);
  return book;
};

describe('PriceBook — prices built on the cost of the stock', () => {
  // What the dépêche of the granary tells the player (reserveStory.js) is what the shelf asks.
  test('a crop bought straight from the field is sold cheaper than through a granary, at the prices the player is told', async () => {
    const granary = { id: 'granary-1', type: 'Windmill-001' };
    const shelfPriceAfterPaying = async (paid) => (await ready([{ buyerId: market.id, category: 'wheat', stage: 'distributor', quantity: 100, amount: 100 * paid }])).sellingPrice(market, 'wheat', period);
    const fieldPrice = (await ready([])).sellingPrice(farm, 'wheat', period);
    const granaryPrice = (await ready([{ buyerId: granary.id, category: 'wheat', stage: 'hub', quantity: 100, amount: 100 * fieldPrice }])).sellingPrice(granary, 'wheat', period);

    const direct = await shelfPriceAfterPaying(fieldPrice);
    const throughGranary = await shelfPriceAfterPaying(granaryPrice);
    expect(direct).toBeLessThan(throughGranary);
    expect(direct).toBe(priceThrough('wheat', [market.type]));
    expect(throughGranary).toBe(priceThrough('wheat', [granary.type, market.type]));
  });

  test('with no delivery in the window, a warehouse values its stock at the reference chain (the opening cost)', async () => {
    const book = await ready([]);

    expect(book.sellingPrice(warehouse, 'wheat', period)).toBeCloseTo(afterRisk(warehouse, 'wheat', unitPriceAtStage('hub', 'wheat')), 2);
  });

  test('a seller whose stock keeps worse sells cheaper: the risk of an unsold stock comes from the shelf life, and a good that never goes bad carries none', async () => {
    const book = await ready([]);
    const cabbageFarm = { id: 'farm-2', type: 'Farm-Cabbage' };
    const granary = { id: 'granary-1', type: 'Windmill-001' };

    expect(unsoldRiskDiscount(Infinity)).toBe(0);
    expect(unsoldRiskDiscount(2)).toBeGreaterThan(unsoldRiskDiscount(6));
    expect(unsoldRiskDiscount(12)).toBe(0);
    // The cabbage keeps less than the wheat in the field; the granary keeps both longer than a stall would.
    expect(shelfLifeMonthsAt(cabbageFarm.type, 'cabbage')).toBeLessThan(shelfLifeMonthsAt(farm.type, 'wheat'));
    expect(book.sellingPrice(granary, 'wheat', period)).toBeCloseTo(afterRisk(granary, 'wheat', unitPriceAtStage('hub', 'wheat')), 2);
  });

  test('a dearer delivery reaches the price: the warehouse sells at its average cost plus its margin', async () => {
    // 10 units bought at 2.00 and 30 at 1.00: an average cost of 1.25.
    const book = await ready([{ buyerId: 'warehouse-1', category: 'coal', stage: 'hub', quantity: 40, amount: 10 * 2 + 30 * 1 }]);

    expect(book.sellingPrice(warehouse, 'coal', period)).toBeCloseTo(afterRisk(warehouse, 'coal', 1.25 * (1 + MARGIN_BY_STAGE.hub)), 2);
  });

  test('a market marks up what it paid the warehouse, so the duty is in the shelf price', async () => {
    const book = await ready([{ buyerId: 'market-1', category: 'coal', stage: 'distributor', quantity: 10, amount: 15 }]);

    expect(book.sellingPrice(market, 'coal', period)).toBeCloseTo(afterRisk(market, 'coal', 1.5 * (1 + MARGIN_BY_STAGE.distributor)), 2);
  });

  test('a crop sells at the market\'s price, whatever the farm costs; another producer sells at its standard cost plus its margin, contributions included', async () => {
    const pottery = { id: 'pottery-1', type: 'Factory-Pot' };
    const good = 'pot';
    const reference = await ready([]);
    const dearWages = await ready([], { ...costing, wageRateOf: () => 16 });
    const contributions = await ready([], { ...costing, employerContributionRate: 0.25 });

    for (const book of [reference, dearWages, contributions]) expect(book.sellingPrice(farm, 'wheat', period)).toBe(marketPriceOf('wheat'));
    expect(dearWages.sellingPrice(pottery, good, period)).toBeGreaterThan(reference.sellingPrice(pottery, good, period));
    expect(contributions.sellingPrice(pottery, good, period)).toBeGreaterThan(reference.sellingPrice(pottery, good, period));
  });

  test('who makes a good that rots sells it at its cost plus its margin: only who buys to sell on carries the risk of the unsold', async () => {
    const lumberjack = { id: 'lumberjack-1', type: 'Lumberjack' };
    const book = await ready([]);

    expect(unsoldRiskDiscount(shelfLifeMonthsAt(lumberjack.type, 'firewood'))).toBeGreaterThan(0);
    expect(book.sellingPrice(lumberjack, 'firewood', period)).toBeCloseTo(book.stockUnitCost(lumberjack, 'firewood', period) * (1 + MARGIN_BY_STAGE.producer), 2);
  });

  test('a sawmill that buys its trunks from the woodcutter prices them at his price, and at the warehouse\'s once one trades them', async () => {
    const sawmill = { id: 'sawmill-1', type: 'Sawmill' };
    const trunk = { id: 'woodcutter-1', type: 'Lumberjack-Industry' };
    const direct = await ready([]);
    const traded = await ready([{ buyerId: 'warehouse-1', category: 'wood', stage: 'hub', quantity: 10, amount: 100 }]);

    const [recipe] = getResourceRoles(sawmill.type).filter(({ role }) => role === 'producer');
    const dearer = traded.stockUnitCost(sawmill, 'plank', period) - direct.stockUnitCost(sawmill, 'plank', period);
    expect(dearer * recipe.amount).toBeCloseTo(recipe.inputs[0].amount * (priceFromCost('hub', 10) - direct.sellingPrice(trunk, 'wood', period)), 0);
  });

  test('a plant\'s energy is priced on its cost, fuel included: a dearer delivery of coal reaches the energy it sells', async () => {
    const plant = { id: 'plant-1', type: 'CoalPlant' };
    const reference = await ready([]);
    const dearer = await ready([{ buyerId: 'warehouse-1', category: 'coal', stage: 'hub', quantity: 10, amount: 60 }]); // coal at 6.00 a unit

    expect(dearer.sellingPrice(plant, 'energy', period)).toBeGreaterThan(reference.sellingPrice(plant, 'energy', period));
  });

  test('a service no producer makes stays at its base value', async () => {
    const book = await ready([]);

    expect(book.sellingPrice({ id: 'school-1', type: 'School' }, 'school', period)).toBe(unitPriceAtStage('distributor', 'school'));
  });

  test('a producer with no workforce declared (a house\'s own business) keeps the reference chain', async () => {
    const book = await ready([]);

    expect(book.sellingPrice({ id: 'house-1', type: 'House-Red' }, 'decoratedPot', period)).toBe(unitPriceAtStage('producer', 'decoratedPot'));
  });

  // Regression: reading a past year back in the Finances tab asked for a month older than the four kept, which deleted itself right after being prepared.
  test('a past month prepared after newer ones is still there to be priced', async () => {
    const book = bookWith([]);
    for (const monthIndex of [4, 5, 6, 7, 8]) await book.ensure({ year: 6, monthIndex });
    const past = { year: 5, monthIndex: 11 };
    await book.ensure(past);

    expect(() => book.sellingPrice(warehouse, 'wheat', past)).not.toThrow();
  });

  test('a price asked for a month that was not prepared throws', async () => {
    const book = await ready([]);

    expect(() => book.sellingPrice(warehouse, 'wheat', { year: 9, monthIndex: 0 })).toThrow(/not prepared/);
  });
});
