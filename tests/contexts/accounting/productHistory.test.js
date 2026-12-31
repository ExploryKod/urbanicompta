import { describe, expect, test } from '@jest/globals';
import { productHistoryOf } from '../../../src/contexts/accounting/domain/policies/ProductHistoryPolicy.js';
import { citiesRanked, datesEvery } from '../../../src/presentation/dom/economy/ProductViews.js';

const reading = (key, more = {}) => ({ hamletId: 'h', year: Math.floor(key / 12), monthIndex: key % 12, population: 10, parity: 2, ...more });

describe('the product per inhabitant, date after date', () => {
  test('a point is the twelve months that end with it, brought to a year at first; none before the economy is measured, for the running month, or without a reading', () => {
    // 10 € a month, and a harvest of 120 € in the first August.
    const products = new Map(Array.from({ length: 21 }, (_, key) => [key, key === 7 ? 12000 : 1000]));
    const readings = [3, 4, 18, 19, 20].map((key) => reading(key));
    const points = productHistoryOf({ products, readings, nowKey: 20 });
    // May: 5 months of 10 €, so 120 € a year for 10 people. July of the next year still holds the harvest, August does not.
    expect(points.map(({ key, months, nominal, ppp }) => [key, months, nominal, ppp])).toEqual([[4, 5, 12, 24], [18, 12, 23, 46], [19, 12, 12, 24]]);
  });

  test('nobody to share it, or no market to compare prices, gives no figure', () => {
    const products = new Map([[5, 1000]]);
    const of = (more) => productHistoryOf({ products, readings: [reading(5, more)], nowKey: 6 })[0];
    expect(of({ population: 0 })).toMatchObject({ nominal: null, ppp: null });
    expect(of({ parity: null })).toMatchObject({ nominal: 2, ppp: null });
  });

  test('the dates go back from the last one by the months chosen, as many as there is room for', () => {
    const points = Array.from({ length: 20 }, (_, key) => ({ key }));
    expect(datesEvery(points, { step: 3, most: 4 }).map(({ key }) => key)).toEqual([10, 13, 16, 19]);
    expect(datesEvery(points, { step: 12, most: 4 }).map(({ key }) => key)).toEqual([7, 19]);
  });

  test('every city of the catalog has its product, and the player\'s takes its place among them, last without a market', () => {
    const alone = { policyRate: 0.02, hamlets: [] };
    const cities = citiesRanked({ gdp: 100, gdpPpp: 100 }, alone);
    expect(cities.every(({ nominal, ppp }) => nominal > 0 && ppp > 0)).toBe(true);
    expect(cities.map(({ ppp }) => ppp)).toEqual(cities.map(({ ppp }) => ppp).sort((a, b) => b - a));
    expect(citiesRanked({ gdp: 100, gdpPpp: null }, alone).at(-1).own).toBe(true);
  });
});
