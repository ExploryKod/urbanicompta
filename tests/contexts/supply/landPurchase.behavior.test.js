import { describe, test, expect } from '@jest/globals';
import { RunMonthlyLandPurchases } from '../../../src/contexts/supply/application/commands/RunMonthlyLandPurchases.js';
import { plotsToBuy } from '../../../src/contexts/supply/domain/policies/LandPurchasePolicy.js';

// A month of its work takes a tree: it wants four ahead.
const landPurchase = { use: 'forest', resource: 'wood', buysBelowMonths: 4, tilesPerPurchase: 2 };
const buyer = { id: 'lumberjack-1', type: 'Lumberjack', x: 5, y: 5, name: 'Bûcheron', landPurchase, resource: 'wood', usedPerMonth: 100, range: 6 };
const tree = (x, y, wood = 100) => ({ id: `${x},${y}`, type: 'Tree-Chene', x, y, stocks: { wood } });
const plot = (x, y, owner = null) => ({ x, y, use: 'forest', owner });

function service({ plots, sources = [], sold = true }) {
  const state = { plots, sales: [], changed: 0 };
  const run = new RunMonthlyLandPurchases({
    listBuyers: async () => [buyer],
    listNaturalResources: async () => sources,
    listPlots: async () => state.plots,
    savePlots: async (next) => { state.plots = next; },
    priceOf: async () => 20,
    sellLand: async (sale) => { state.sales.push(sale); return { sold }; },
    onPlotsChanged: () => { state.changed += 1; },
  });
  return { state, run: () => run.execute({ time: 10, label: 'mars 1' }) };
}

describe('a producer short of natural sources buys land from the owner\'s house', () => {
  test('it buys the nearest plots in its range, pays the price per tile, and they become its own', async () => {
    const { state, run } = service({ plots: [plot(5, 9), plot(5, 6), plot(6, 5), plot(40, 40)] });
    await run();

    expect(state.sales).toEqual([expect.objectContaining({ buyerId: 'lumberjack-1', tileCount: 2, pricePerTile: 20 })]);
    expect(state.plots.filter((p) => p.owner === 'lumberjack-1').map((p) => `${p.x},${p.y}`).sort()).toEqual(['5,6', '6,5']);
    expect(state.changed).toBe(1);
  });

  test('it buys while the trees and its own plots hold less than the months it wants ahead: a plant is wood to come', () => {
    const buys = (sources, own) => plotsToBuy({ buyer, sources, plots: [plot(5, 6), ...own], landPurchase, usedPerMonth: 100, range: 6 }).length > 0;
    const planted = [plot(6, 6, buyer.id), plot(7, 6, buyer.id)];
    expect(buys([tree(1, 5), tree(2, 5), tree(3, 5), tree(4, 5, 90)], [])).toBe(true);
    expect(buys([tree(1, 5), tree(2, 5), tree(3, 5), tree(4, 5)], [])).toBe(false);
    expect(buys([tree(1, 5), tree(2, 5)], planted)).toBe(false);
    // The tree of its own plot is not counted twice.
    expect(buys([tree(1, 5), tree(6, 6)], planted)).toBe(true);
  });

  test('a plot already bought is not for sale, and a buyer that cannot pay leaves the plots as they were', async () => {
    const unsold = service({ plots: [plot(5, 6), plot(6, 5, 'lumberjack-2')], sold: false });
    await unsold.run();

    expect(unsold.state.plots.every((p) => p.owner === null || p.owner === 'lumberjack-2')).toBe(true);
    expect(unsold.state.sales[0].tileCount).toBe(1);
    expect(unsold.state.changed).toBe(0);
  });
});
