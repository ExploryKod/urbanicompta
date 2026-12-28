import { beforeEach, describe, expect, test } from '@jest/globals';
import { BuyFromProducers } from '../../../src/contexts/supply/application/commands/surplus/BuyFromProducers.js';
import { MarkSourceCollectedByHub } from '../../../src/contexts/supply/application/commands/surplus/MarkSourceCollectedByHub.js';
import { GetClientPriorityBoardForBuilding } from '../../../src/contexts/supply/application/queries/GetClientPriorityBoardForBuilding.js';
import { HubServing } from '../../../src/contexts/supply/application/services/HubServing.js';
import { ProducerSales } from '../../../src/contexts/supply/application/services/ProducerSales.js';
import { askOfHub, directPurchaseCap } from '../../../src/contexts/supply/domain/policies/StallStockPolicy.js';
import { circuitsOf, drawFromLots } from '../../../src/contexts/supply/domain/policies/HubLotsPolicy.js';
import { createEmptyStocks, getResourceRoles } from '../../../src/shared/building-catalog/resourceRoleQueries.js';
import { buildingCatalog } from '../../../src/shared/building-catalog/buildingCatalog.js';
import { referencePriceBook } from '../../helpers/referencePriceBook.js';
import { repositoryOver } from '../../parity/turnCycle.js';

// The short circuit: a market buys straight from the fields, and the granary keeps what is left. The server plays the same rule (stall.rs).
const august = { year: 1, monthIndex: 7, dayInMonth: 1, turn: 100, month: 'august' };

describe('the short circuit', () => {
  let rows;
  const building = (id, type, more = {}) => ({ id, type, x: 0, y: 0, roadCount: 1, worker: 6, workerNeed: 6, stocks: createEmptyStocks(), ...more });
  const buy = async (collecting = []) => {
    const repository = repositoryOver(rows);
    const serving = new HubServing(repository);
    const sales = new ProducerSales(repository, new MarkSourceCollectedByHub(repository), serving);
    return new BuyFromProducers(repository, serving, { priceBook: referencePriceBook, purchasingPower: async () => Infinity }, sales).execute({ period: august, collecting });
  };
  const granary = () => building('granary', 'Windmill-001', { maxStock: 2880 });

  beforeEach(() => {
    rows = new Map([
      building('farm', 'Farm-Wheat', { stocks: { ...createEmptyStocks(), wheat: 288, food: 288 } }),
      building('market', 'Market-Stall-Red'),
      building('house', 'House-Red', { pop: 6, level: 1 }),
    ].map((row) => [row.id, row]));
  });

  test('a market is supplied without any granary, and its goods say where they come from', async () => {
    const [{ distributorId, transfers: [sale] }] = await buy();
    expect(distributorId).toBe('market');
    expect(sale.circuits).toEqual({ direct: sale.amount });
    const { stocks, lots } = rows.get('market');
    expect(stocks.wheat).toBe(sale.amount);
    expect(lots.wheat).toEqual({ farm: sale.amount });
    expect(rows.get('farm').stocks.wheat).toBe(288 - sale.amount);
    expect(rows.get('farm').salesToDistributor).toEqual([{ year: 1, productType: 'wheat', quantity: sale.amount, count: 1, distributorId: 'market' }]);
  });

  test('a field sells to the market first; the player may rank the granary before it, or keep the market out', async () => {
    rows.set('granary', granary());
    const board = await new GetClientPriorityBoardForBuilding(repositoryOver(rows)).execute('farm');
    expect(board.goods[0].clients.map(({ id }) => id).slice(0, 2)).toEqual(['market', 'granary']);

    const choose = (choice) => { rows.get('farm').clientPriorityByGood = { wheat: { order: [], disabled: [], ...choice } }; };
    choose({ order: ['granary', 'market'] });
    expect(await buy([granary()])).toEqual([]);
    choose({ disabled: ['market'] });
    expect(await buy([granary()])).toEqual([]);
    choose({});
    expect(await buy([granary()])).toHaveLength(1);
  });

  test('a market buys what it can sell before it spoils, within the share of the stall one good may fill', () => {
    const cap = (more) => directPurchaseCap({ deficit: 20, monthlyNeed: 40, lifeLeftTurns: 5, daysPerMonth: 5, heldByStalls: 0, held: 0, heldOfGood: 0, maxStock: 240, maxShare: 0.5, ...more });
    expect(cap({})).toBe(60);
    expect(cap({ heldByStalls: 50, held: 50, heldOfGood: 50 })).toBe(10);
    expect(cap({ lifeLeftTurns: 30 })).toBe(120);
    expect(cap({ lifeLeftTurns: Infinity, heldByStalls: 100, held: 100, heldOfGood: 100 })).toBe(20);
    expect(askOfHub({ demand: 30, held: [120, 0, 0], offered: [0, 50, 50], drawn: 0 })).toEqual({ wanted: 20, asks: [false, true, true] });
  });

  test('a unit keeps its circuit from the lot it is drawn from', () => {
    const takes = drawFromLots({ farm: 3, 'farm|Windmill-001': 3, 'city:x': 2 }, 6);
    expect(circuitsOf(takes)).toEqual({ direct: 2, hub: 2, import: 2 });
  });

  // The circuit is told with the baskets opened (`takenByCircuit`): a good bought straight and eaten otherwise would drop out of the figures.
  test('a good bought straight from the producers is eaten meal by meal', () => {
    const roles = Object.keys(buildingCatalog).flatMap((type) => getResourceRoles(type));
    const eaten = new Set(roles.filter((entry) => entry.role === 'consumer' && entry.mealByMeal).flatMap((entry) => entry.categories));
    const straight = roles.filter((entry) => entry.buysFromProducers).flatMap((entry) => entry.categories);
    expect(straight.length).toBeGreaterThan(0);
    expect(straight.filter((good) => !eaten.has(good))).toEqual([]);
  });
});
