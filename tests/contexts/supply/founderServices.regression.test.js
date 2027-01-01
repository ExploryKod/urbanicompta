import { describe, expect, test } from '@jest/globals';
import { FeedHouses } from '../../../src/contexts/supply/application/commands/FeedHouses.js';
import { DistributeResourceToConsumers } from '../../../src/contexts/supply/application/commands/distribution/DistributeResourceToConsumers.js';
import { createSupplyBuildingSnapshot } from '../../../src/contexts/supply/domain/SupplyBuildingSnapshot.js';
import { createBuildingInstanceId } from '../../../src/shared/building-identity/index.js';
import { housePaysServices } from '../../../src/shared/population/workforceQueries.js';
import { referencePriceBook } from '../../helpers/referencePriceBook.js';

// The tank gave nothing to founders without a pay: they drank raw water beside it.
describe('the founders pay for no service', () => {
  test('without money they get the filtered water of the tank, and another house does not', async () => {
    const [tank, founders, house] = [
      { type: 'WaterTank', worker: 1, workerNeed: 1, stocks: { water: 100 } },
      { type: 'House-Mayor', pop: 6, stocks: {} },
      { type: 'House-Red', pop: 6, stocks: {} },
    ].map((building) => createSupplyBuildingSnapshot({ id: createBuildingInstanceId(), roadCount: 1, ...building }));
    const rows = new Map([tank, founders, house].map((row) => [row.id, { ...row }]));
    const repository = {
      findById: async (id) => rows.get(id),
      saveStocks: async (id, stocks) => rows.set(id, { ...rows.get(id), stocks }),
      updateBuildingFields: async (id, fields) => rows.set(id, { ...rows.get(id), ...fields }),
    };
    const noMoney = { fundsOf: async () => 0, isServiceCutOff: async () => false };
    const distribute = new DistributeResourceToConsumers(repository, noMoney, referencePriceBook);

    await distribute.execute({
      sourceId: tank.id, category: 'water', consumerRefs: [founders, house].map(({ id }) => ({ instanceId: id })),
      period: { turn: 1, year: 1, monthIndex: 0, month: 'january', season: 'winter' },
    });

    expect(rows.get(founders.id).stocks.water).toBe(24);
    expect(rows.get(house.id).stocks.water ?? 0).toBe(0);
    expect(['House-Mayor', 'House-Red'].map(housePaysServices)).toEqual([false, true]);
  });
});

// Filling the bag wrote the food alone back: the house lost its water, its wood and its goods.
test('an explorer who takes meals out of the market baskets leaves the house the rest of its stocks', () => {
  const rows = [{ instanceId: 'camp', id: 'camp', type: 'House-Mayor', kind: 'house', level: 1, pop: 6, mealTable: null, stocks: { wheat: 2, food: 2, water: 20, firewood: 3 } }];

  const { fields } = FeedHouses.provisionsOf({ rows, houseId: 'camp', turn: 4, daysPerMonth: 10, meals: 5 });

  expect(fields.stocks).toMatchObject({ wheat: 1, food: 1, water: 20, firewood: 3 });
});
