import { describe, expect, test, beforeEach } from '@jest/globals';
import 'fake-indexeddb/auto';
import db from '../../src/core/persistence/dexie/db.js';
import { markHamletNatureSeeded, setActiveHamletId } from '../../src/core/persistence/hamlet/hamletSession.js';
import {
  getHudResourceSnapshot,
  getHudNatureResourceSnapshot,
  sumCityStocksFromRows,
  sumNatureStocksFromRows,
  countDepositTiles,
} from '../../src/composition/hudResourceAggregates.js';
import { WILD_FOODS } from '../../src/shared/resource-catalog/WildFoodCatalog.js';
import { H, setupHamlets } from '../helpers/hamletIds.js';

describe('hudResourceAggregates', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await setupHamlets();
  });

  test('city food comes from windmill stocks only', () => {
    const rows = [
      {
        type: 'Windmill-001',
        stocks: { wheat: 10, carrot: 4, cabbage: 2, food: 16, wood: 3 },
      },
      {
        type: 'House-Blue',
        stocks: { wheat: 99 },
      },
    ];

    expect(sumCityStocksFromRows(rows)).toEqual({
      wheat: 10,
      carrot: 4,
      cabbage: 2,
      turnip: 0,
      melon: 0,
      egg: 0,
      milk: 0,
      pumpkin: 0,
      bread: 0,
      cabbageSoup: 0,
    });
  });

  test('counts the stores of the hamlet that is played alone', async () => {
    await db.houses.bulkPut([
      {
        instanceId: '11111111-1111-4111-8111-111111111111',
        hamletId: H['eraanurbs'],
        type: 'Windmill-001',
        x: 1,
        y: 1,
        stocks: { wheat: 5, carrot: 0, cabbage: 0, food: 5 },
      },
      {
        instanceId: '22222222-2222-4222-8222-222222222222',
        hamletId: H['clairiere'],
        type: 'Windmill-001',
        x: 2,
        y: 2,
        stocks: { wheat: 3, carrot: 1, cabbage: 0, food: 4 },
      },
    ]);

    const active = await getHudResourceSnapshot();

    expect(active.city).toEqual({ wheat: 5, carrot: 0, cabbage: 0, turnip: 0, melon: 0, pumpkin: 0, egg: 0, milk: 0, bread: 0, cabbageSoup: 0 });
    expect(active.cityTotal).toBe(5);
  });

  test('nature deposits sum wood/rock/iron/gold; clay from tiles', () => {
    const rows = [
      { category: 'nature', type: 'Tree-Sapin', stocks: { wood: 100 } },
      { category: 'nature', type: 'Tree-Chene', stocks: { wood: 40, game: 4 } },
      { category: 'nature', type: 'Boulder-001', stocks: { rock: 20, iron: 5, gold: 1 } },
      { category: 'nature', type: 'Boulder-001', stocks: { rock: 8, iron: 0, gold: 2 } },
      { category: 'house', type: 'House-Blue', stocks: { wood: 999 } },
    ];
    expect(sumNatureStocksFromRows(rows)).toEqual({
      ...Object.fromEntries(Object.keys(WILD_FOODS).map((kind) => [kind, 0])),
      wood: 140,
      rock: 28,
      clay: 0,
      iron: 5,
      gold: 3,
      game: 4,
    });

    const city = {
      size: 2,
      tiles: [
        [{ deposits: { clay: true } }, { deposits: {} }],
        [{ deposits: { clay: true } }, { deposits: { clay: true } }],
      ],
    };
    expect(countDepositTiles(city, 'clay')).toBe(3);
  });

  test('nature counts the trees and boulders of the hamlet that is played, and the clay of its map', async () => {
    await db.houses.bulkPut([
      {
        instanceId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        hamletId: H['eraanurbs'],
        category: 'nature',
        type: 'Tree-Sapin',
        x: 1,
        y: 1,
        stocks: { wood: 50 },
      },
      {
        instanceId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        hamletId: H['clairiere'],
        category: 'nature',
        type: 'Tree-Sapin',
        x: 2,
        y: 2,
        stocks: { wood: 30 },
      },
      {
        instanceId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
        hamletId: H['eraanurbs'],
        category: 'nature',
        type: 'Boulder-001',
        x: 3,
        y: 3,
        stocks: { rock: 10, iron: 2, gold: 0 },
      },
    ]);

    const city = {
      size: 1,
      tiles: [[{ deposits: { clay: true } }]],
    };

    // Before the nature is laid there is no first day to compare with; once it is, the count stays what it was.
    expect((await getHudNatureResourceSnapshot({ city })).natureAtStart).toBeNull();
    await markHamletNatureSeeded(H['eraanurbs'], { wood: 80 });
    const active = await getHudNatureResourceSnapshot({ city });
    expect(active.natureAtStart).toEqual({ wood: 80 });

    const noFood = Object.fromEntries(Object.keys(WILD_FOODS).map((kind) => [kind, 0]));
    expect(active.nature).toEqual({ ...noFood, wood: 50, rock: 10, clay: 1, iron: 2, gold: 0 });
  });
});
