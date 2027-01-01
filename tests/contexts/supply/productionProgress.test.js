/**
 * What the sheet of a workplace announces (DescribeProduction) is what the production then does (ProduceResource): the two read the same catalog facts, and must not drift apart.
 */
import { beforeEach, describe, expect, test } from '@jest/globals';
import { useDaysPerMonthForTests, useEnvDaysPerMonthForTests } from '../../../src/config/events.js';
import { createSupplyBuildingSnapshot } from '../../../src/contexts/supply/domain/SupplyBuildingSnapshot.js';
import { ProduceResource } from '../../../src/contexts/supply/application/commands/harvest/ProduceResource.js';
import { DescribeProduction } from '../../../src/contexts/supply/application/queries/DescribeProduction.js';
import { supplyTimeContextAhead } from '../../../src/composition/supplyTimeLabels.js';
import { formatProductionBlocks } from '../../../src/presentation/dom/info/presenters/formats/productionFormat.js';

const DAYS = 10;
const JULY = 6 * DAYS;

/** One building, and the two sides that read it. */
function cityWith(row) {
  const building = { id: 'b', x: 1, y: 1, roadCount: 1, worker: 2, workerNeed: 2, ...row };
  const repository = {
    findById: async () => createSupplyBuildingSnapshot(building),
    listNaturalResources: async () => [],
    saveStocks: async (_, stocks) => { building.stocks = { ...building.stocks, ...stocks }; },
    updateBuildingFields: async (_, fields) => { Object.assign(building, fields); },
  };
  return {
    building,
    play: (turn) => new ProduceResource(repository).execute({ buildingId: 'b', period: { ...supplyTimeContextAhead(turn, 0), turn } }),
    describe: async (turn) => (await new DescribeProduction(repository).execute({ buildingId: 'b', turn, daysPerMonth: DAYS, contextAhead: (ahead) => supplyTimeContextAhead(turn, ahead) }))[0],
  };
}

describe('how far a workplace is with what it makes', () => {
  beforeEach(() => {
    useEnvDaysPerMonthForTests(DAYS);
    useDaysPerMonthForTests(DAYS);
  });

  test('a sawmill with half its staff announces what it then makes and takes', async () => {
    const city = cityWith({ type: 'Sawmill', worker: 1, stocks: { wood: 30, plank: 0 } });
    const announced = await city.describe(3);
    expect(announced).toMatchObject({ rhythm: 'month', daysLeft: 0, halt: null, makesFullyStaffed: 20 });

    await city.play(3);
    expect(city.building.stocks.plank).toBe(announced.makes);
    expect(30 - city.building.stocks.wood).toBe(announced.inputs[0].need);
    // Done for this month: the next one gives on its first day.
    expect((await city.describe(3)).daysLeft).toBe(DAYS - 3);
  });

  test('a workshop gives on the day it announced, from one step to the next', async () => {
    const city = cityWith({ type: 'Factory-Pot', stocks: { pot: 0 } });
    await city.play(0);
    const announced = await city.describe(4);
    expect(announced).toMatchObject({ rhythm: 'steps', daysLeft: DAYS - 4, makes: 10 });
    expect(announced.steps.map(({ done }) => done)).toEqual([true, false]);

    for (let turn = 4; turn < DAYS; turn += 1) await city.play(turn);
    expect(city.building.stocks.pot).toBe(0);
    await city.play(DAYS);
    expect(city.building.stocks.pot).toBe(announced.makes);
    expect((await city.describe(DAYS)).daysLeft).toBe(2 * DAYS);
  });

  test('a field waits for its month, is harvested over it, then waits for the next year', async () => {
    const city = cityWith({ type: 'Farm-Wheat', worker: 3, workerNeed: 3, stocks: { wheat: 0 }, firstHarvestYear: 0 });
    expect((await city.describe(0)).harvest).toEqual({ monthIndex: 6, yearsAhead: 0, underWay: false });

    city.building.harvestWork = { year: 0, days: 9, gave: null };
    expect(await city.describe(JULY + 2)).toMatchObject({ harvest: { underWay: true }, done: 9, total: 3 * DAYS, gathered: expect.any(Number), daysLeft: DAYS - 3 });

    Object.assign(city.building, { harvestWork: { year: 0, days: 30, gave: 288 }, lastProductionYear: 0 });
    expect((await city.describe(JULY + DAYS - 1)).harvest).toEqual({ monthIndex: 6, yearsAhead: 1, underWay: false });
  });

  test('what stops it is named, and no day is promised', async () => {
    const haltOf = async (row) => {
      const { halt, daysLeft } = await cityWith({ type: 'Sawmill', stocks: { wood: 30, plank: 0 }, ...row }).describe(0);
      expect(daysLeft).toBeNull();
      return halt;
    };
    expect(await haltOf({ stocks: { wood: 4, plank: 0 } })).toBe('input');
    expect(await haltOf({ stocks: { wood: 30, plank: 120 } })).toBe('full');
    expect(await haltOf({ worker: 0 })).toBe('staff');
    expect(await haltOf({ roadCount: 0 })).toBe('road');
    expect(await haltOf({ type: 'Lumberjack-Industry', stocks: { wood: 0 } })).toBe('resource');
  });

  test('the sheet says how much of a material is lacking', async () => {
    const progress = await cityWith({ type: 'Sawmill', stocks: { wood: 4, plank: 0 } }).describe(0);
    const [block] = formatProductionBlocks({ production: [progress] });
    expect(block.inputs[0].lacking).toBe('il en manque 6');
    expect(block.tone).toBe('warning');
  });
});
