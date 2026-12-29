import { describe, test, expect } from '@jest/globals';
import { createSupplyBuildingSnapshot } from '../../../src/contexts/supply/domain/SupplyBuildingSnapshot.js';
import { createSupplyStock } from '../../../src/contexts/supply/domain/value-objects/SupplyStock.js';
import { getAmountForRole } from '../../../src/contexts/supply/domain/policies/ResourceRolePolicy.js';
import { ConsumeResource } from '../../../src/contexts/supply/application/commands/consumption/ConsumeResource.js';

// What a house uses up once a month (its goods); its food is eaten a meal a day (HouseMealPolicy.js).
class Repository {
  constructor(row) { this.row = { id: 'h1', type: 'House-Blue', roadCount: 1, level: 2, ...row }; }
  async findById() { return createSupplyBuildingSnapshot({ ...this.row, stocks: createSupplyStock(this.row.stocks) }); }
  async saveStocks(_id, stocks) { this.row.stocks = { ...this.row.stocks, ...stocks }; }
  async updateBuildingFields(_id, fields) { Object.assign(this.row, fields); }
}

const POP = 8;
const need = POP * getAmountForRole('House-Blue', 'consumer', 'pot');
const consume = (repository, monthIndex, category = 'pot') => new ConsumeResource(repository).execute({ buildingId: 'h1', period: { year: 0, monthIndex }, category });

describe('the goods a house uses up', () => {
  test('once a month, from whichever good there is, and each kind is recorded', async () => {
    const repository = new Repository({ pop: POP, stocks: { pot: 1, plate: 1, goods: 2 } });
    expect(await consume(repository, 5)).toMatchObject({ consumed: true, demand: need, taken: need, totalUnfed: 0 });
    expect(repository.row.stocks.goods).toBe(2 - need);
    expect(repository.row.lastGoodsConsumption.categoriesTaken.sort()).toEqual(['plate', 'pot']);
    expect(await consume(repository, 5)).toMatchObject({ consumed: false, reason: 'already_consumed_this_period' });
  });

  // Regression: a need under one unit a month was rounded down to nothing, so a small house never burnt a log.
  test('a small house burns what it needs over the months, and what is left of a unit serves the next one', async () => {
    const burnt = async (pop, months) => {
      const repository = new Repository({ pop, stocks: { candle: 20, light: 20 } });
      const taken = [];
      for (let month = 0; month < months; month += 1) {
        const outcome = await consume(repository, month, 'candle');
        expect(outcome.totalUnfed).toBe(0);
        taken.push(outcome.taken);
      }
      return taken;
    };
    expect(await burnt(6, 5)).toEqual([1, 1, 0, 1, 0]);
    expect((await burnt(12, 10)).reduce((sum, units) => sum + units, 0)).toBe(12);
    // A house without light goes without every month: nothing is saved up nor owed.
    const dark = new Repository({ pop: 6, stocks: {} });
    for (const month of [0, 1, 2]) expect(await consume(dark, month, 'candle')).toMatchObject({ taken: 0, totalUnfed: 1 });
  });

  test('wood is burnt in winter, less in autumn, and not at all in spring nor in summer', async () => {
    const repository = new Repository({ pop: 20, stocks: { firewood: 60, heat: 60 } });
    const taken = [];
    for (let month = 0; month < 12; month += 1) taken.push((await consume(repository, month, 'firewood')).taken);
    expect(taken).toEqual([5, 5, 0, 0, 0, 0, 0, 0, 3, 3, 3, 5]);
    expect(await consume(new Repository({ pop: 6, stocks: {} }), 6, 'firewood')).toMatchObject({ demand: 0, totalUnfed: 0 });
  });

  test('a short stock is told, an empty house uses nothing', async () => {
    expect(await consume(new Repository({ pop: POP, stocks: { pot: 1, goods: 1 } }), 1)).toMatchObject({ taken: 1, totalUnfed: need - 1 });
    expect(await consume(new Repository({ pop: 0, stocks: { pot: 1, goods: 1 } }), 1)).toMatchObject({ consumed: false, reason: 'no_population' });
  });

  test('the food is left to the daily meal', async () => {
    expect(await consume(new Repository({ pop: POP, stocks: { wheat: 9, food: 9 } }), 1, 'wheat')).toMatchObject({ consumed: false, reason: 'eaten_meal_by_meal' });
  });
});
