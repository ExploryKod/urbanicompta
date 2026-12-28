import { describe, expect, test } from '@jest/globals';
import { getTradeCatalogEntry } from '../../../src/shared/trade-catalog/TradeCatalog.js';
import { tradeGroundsOf, tradeOpeningOf } from '../../../src/shared/trade-catalog/TradeOpeningPolicy.js';

// Regression: the neighbouring cities traded with a city that had just been founded.
const home = (type, pop = 6, level = 0) => ({ type, pop, level, stocks: {} });
const stands = (type, stocks = {}) => ({ type, pop: 0, stocks });
const openingOf = (cityId, rows, collected = {}) => tradeOpeningOf(getTradeCatalogEntry(cityId), tradeGroundsOf({ rows, collected }));

const merchants = [home('House-Blue'), home('House-Blue')];
const warehouse = stands('TradeWarehouse');
const wood = stands('Warehouse', { wood: 10 });

describe('when a neighbouring city starts to trade', () => {
  test('it asks for two merchants\' homes with people in them, a trade warehouse and something to exchange', () => {
    expect(openingOf('olivea', []).open).toBe(false);
    expect(openingOf('olivea', [...merchants, warehouse, wood])).toMatchObject({ open: true, exchange: { sells: ['wood'], buys: [] } });
    expect(openingOf('olivea', [merchants[0], home('House-Blue', 0), warehouse, wood]).open).toBe(false);
    expect(openingOf('olivea', [...merchants, wood]).open).toBe(false);
    expect(openingOf('olivea', [...merchants, warehouse]).open).toBe(false);
  });

  test('food is a surplus only beyond what the people eat; one there was over the year counts too', () => {
    const city = (wheat) => [...merchants, warehouse, stands('Windmill-001', { wheat })];
    // 12 people keep three months of meals: 36 baskets.
    expect(openingOf('briga', city(45)).exchange.sells).toEqual([]);
    expect(openingOf('briga', city(46)).exchange.sells).toEqual(['wheat']);
    expect(openingOf('briga', city(20), { wheat: 12 * 12 + 10 }).exchange.sells).toEqual(['wheat']);
  });

  test('a need is an empty granary, or a workplace without what it burns', () => {
    expect(openingOf('frumenta', [...merchants, warehouse]).exchange.buys).toEqual(['wheat']);
    expect(openingOf('frumenta', [...merchants, warehouse, stands('Windmill-001', { wheat: 12 })]).exchange.buys).toEqual([]);
    expect(openingOf('briga', [...merchants, warehouse]).exchange.buys).toEqual([]);
  });
});
