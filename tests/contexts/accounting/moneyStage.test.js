import { describe, expect, test } from '@jest/globals';
import { MONEY_AGREED_TYPE, MONEY_STARTED_TYPE, moneyStageOf, moneyStartOf } from '../../../src/contexts/accounting/domain/policies/MoneyStagePolicy.js';
import { PriceBook } from '../../../src/contexts/supply/application/services/PriceBook.js';

// A city passes from gifts to money once (docs/gameplay/GIFT_TO_MONEY.md): what was given before has no price, and is no cost of what is sold after.
const agreed = { type: MONEY_AGREED_TYPE, year: 0, month: 4 };
const started = { type: MONEY_STARTED_TYPE, year: 0, month: 5 };

describe('the passage from gifts to money', () => {
  test('the stage and its month are read from the journal', () => {
    expect([[], [agreed], [agreed, started]].map(moneyStageOf)).toEqual(['gift', 'agreed', 'money']);
    expect([moneyStartOf([agreed]), moneyStartOf([agreed, started])]).toEqual([null, 4]);
  });

  test('a month read as free is priced again once money starts on its first day, without the deliveries given before', async () => {
    let moneyStart = null;
    const ranges = [];
    const book = new PriceBook({
      sumInflowCosts: async (range) => { ranges.push(range); return []; },
      loadProducerCosting: async () => ({ wageRateOf: () => 8, maintenanceCostOf: () => 2, employerContributionRate: 0 }),
      loadScarcity: async () => new Map(),
      loadMoneyStart: async () => moneyStart,
    });
    const farm = { id: 'farm', type: 'Farm-Wheat' };
    const may = { year: 0, monthIndex: 4 };
    await book.ensure(may);
    expect([book.sellingPrice(farm, 'wheat', may), book.stockUnitCost(farm, 'wheat', may)]).toEqual([0, 0]);

    moneyStart = 4;
    await book.ensure(may);
    expect(book.sellingPrice(farm, 'wheat', may)).toBeGreaterThan(0);
    expect(ranges[0].fromKey).toBe(4);
  });
});
