import { describe, test, expect } from '@jest/globals';
import { dealsToGiveUp, hubRoomFor, planHubStorage } from '../../../src/contexts/supply/domain/policies/HubStorageOrdersPolicy.js';
import { formatHubOrders, surplusCells, surplusChoices } from '../../../src/presentation/dom/info/presenters/formats/hubOrdersFormat.js';
import { hubStockPlan } from '../../../src/presentation/dom/info/presenters/formats/stockGridFormat.js';
import { GetHubStorageInfoView } from '../../../src/contexts/supply/application/queries/GetHubStorageInfoView.js';
import { createEmptyStocks, hubRoomStateOf, stockRoomOf } from '../../../src/shared/building-catalog/resourceRoleQueries.js';

const orders = (...ids) => Object.fromEntries(ids.map((id) => [id, { mode: 'accept', maxPercent: 40 }]));
const hubOf = (type, ...ids) => ({ type, maxStock: 500, hubStorageOrders: orders(...ids), hubStoragePriority: ids });
const lineOf = (plan, id) => plan.lines.find((line) => line.id === id);

describe('the priority of the goods of a hub', () => {
  test('three goods at 40 % have 40, 40 and 20 % kept, and a fourth nothing', () => {
    const plan = planHubStorage(hubOf('Warehouse', 'pot', 'plate', 'wood', 'book'), {});
    expect(plan.lines.slice(0, 4).map((line) => line.share)).toEqual([200, 200, 100, 0]);
  });

  test('a kept place is refused to the goods that are not ranked, even while it is empty', () => {
    const hub = hubOf('Warehouse', 'pot', 'plate');
    expect(hubRoomFor(hub, 'wood', { wood: 90 }, 'direct')).toBe(10);
    expect(hubRoomFor(hub, 'pot', { wood: 90 }, 'direct')).toBe(200);
  });

  test('ranking a good in a full hub throws nothing away: it waits, and the plan says who is in its place', () => {
    const plan = planHubStorage(hubOf('Warehouse', 'plate'), { pot: 400, wood: 100 });
    expect(plan.shortage).toBe(200);
    expect(lineOf(plan, 'plate')).toMatchObject({ share: 200, room: 0, missing: 200 });
    expect(lineOf(plan, 'pot').surplus + lineOf(plan, 'wood').surplus).toBeGreaterThanOrEqual(200);
  });

  test('a deal to import gives its place up before a real good has to move', () => {
    const hub = hubOf('TradeWarehouse', 'petrol');
    expect(dealsToGiveUp(hub, { petrol: 100, dealCoal: 60, coal: 340 }).find((given) => given.deal === 'dealCoal')?.amount).toBe(60);
    expect(dealsToGiveUp(hub, { petrol: 100, dealCoal: 60 })).toEqual([]);
  });

  test('the plan to come and the plan of now both fill the hub exactly', () => {
    const stocks = { ...createEmptyStocks(), pot: 300, wood: 150 };
    const view = new GetHubStorageInfoView().execute({ hubKind: 'hub', buildingRow: { ...hubOf('Warehouse', 'plate'), stocks }, maxStock: 500 });
    for (const planned of [false, true]) {
      const { cells, cellSize, total, kept } = hubStockPlan(view, null, [], planned);
      expect(cells.length * cellSize).toBe(500);
      expect(total + kept).toBeLessThanOrEqual(500);
    }
    const board = formatHubOrders(view);
    expect(board.ranked.map((row) => row.state.text)).toEqual(['Attend 150 places']);
    expect(board.blockers.length).toBeGreaterThan(0);
  });

  test('a granary opens its room with its workers, keeps what it holds when they leave, and shows the places closed', () => {
    const type = 'Windmill-001';
    expect([0, 1, 3, 6, 9].map((workers) => stockRoomOf(type, workers))).toEqual([0, 480, 1440, 2880, 2880]);
    expect(() => stockRoomOf(type, undefined)).toThrow('depends on its workers');

    const drawn = (maxStock, wheat) => {
      const stocks = { ...createEmptyStocks(), wheat, food: wheat };
      const view = new GetHubStorageInfoView().execute({ hubKind: 'hub', buildingRow: { type, stocks }, maxStock });
      const { cells, cellSize, free, closed, missingHands, total } = hubStockPlan(view, null, []);
      expect(cells.length * cellSize).toBe(2880);
      return { free, closed, missingHands, total, leaving: cells.some((cell) => cell.leaving), room: hubRoomFor({ type, maxStock }, 'carrot', stocks, 'direct') };
    };
    expect(drawn(960, 240)).toEqual({ free: 720, closed: 1920, missingHands: 4, total: 240, leaving: false, room: 288 });
    expect(drawn(480, 600)).toEqual({ free: 0, closed: 2280, missingHands: 5, total: 600, leaving: false, room: 0 });
  });

  test('places closed for lack of workers are never said to be full (regression: a granary with nobody at work, empty, read as full)', () => {
    const type = 'Windmill-001';
    const stateOf = (maxStock, food) => hubRoomStateOf({ type, stocks: { food }, maxStock });
    expect([stateOf(0, 0), stateOf(480, 100), stateOf(480, 480), stateOf(2880, 2880), stateOf(480, 2880)]).toEqual(['closed', 'open', 'closed', 'full', 'full']);

    const stocks = { ...createEmptyStocks(), wheat: 144, food: 144 };
    const view = new GetHubStorageInfoView().execute({ hubKind: 'hub', buildingRow: { type, stocks }, maxStock: 480 });
    expect(formatHubOrders(view).others.map((row) => row.state.text)).toEqual(['Places fermées, faute de bras']);
    expect(hubStockPlan(view, null, [])).toMatchObject({ total: 144, capacity: 2880, free: 336, closed: 2400 });
    // With all its workers, the same good is stopped by its ceiling only.
    expect(lineOf(planHubStorage({ type, maxStock: 2880 }, { wheat: 864 }), 'wheat')).toMatchObject({ room: 0, closedRoom: 0 });
  });

  test('the cells ticked never carry more than the surplus', () => {
    const { source, hubs } = surplusCells({ units: 12, hubs: [{ id: 'a', room: 7 }, { id: 'b', room: 100 }] }, 5);
    expect(source).toEqual([5, 5, 2]);
    expect(hubs.map((hub) => hub.cells)).toEqual([[5, 2], [5, 5, 2]]);
    expect(surplusChoices(12, [{ toId: 'a', units: 7 }, { toId: 'b', units: 10 }])).toEqual([{ toId: 'a', units: 7 }, { toId: 'b', units: 5 }]);
  });
});
