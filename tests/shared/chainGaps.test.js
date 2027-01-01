import { canPlaceBuildingAtTileWithSupplyRules } from '../../src/composition/canPlaceBuildingAtTileWithSupplyRules.js';
import { chainGapsOf, typesInCity } from '../../src/shared/building-catalog/chainGapQueries.js';
import { remindersFor } from '../../src/shared/gameplay/reminderCatalog.js';

const GRANARY = 'Windmill-001';
const MARKET = 'Market-Stall-Red';

describe('a market and a granary are built one without the other, and the player is warned', () => {
  test('markets are placed with no granary, however many already stand', () => {
    const city = { size: 3, tiles: Array.from({ length: 3 }, () => Array.from({ length: 3 }, () => ({}))) };
    const place = () => canPlaceBuildingAtTileWithSupplyRules({ city, x: 2, y: 2, buildingType: MARKET, assetCatalog: {} });
    expect(place().ok).toBe(true);
    city.tiles[0][0] = { buildingId: MARKET, instanceId: 'm1' };
    expect(place().ok).toBe(true);
  });

  test('what lacks its other end is told, and nothing is once both stand', () => {
    expect(chainGapsOf([MARKET])).toEqual([{ type: MARKET, gap: 'no-hub', lacking: [GRANARY] }]);
    expect(chainGapsOf([GRANARY])).toEqual([{ type: GRANARY, gap: 'no-outlet', lacking: [MARKET] }]);
    expect(chainGapsOf([GRANARY, MARKET, 'Warehouse', 'House-Red'])).toEqual([]);
  });

  test('a granary being built counts, and a demolition is read before it is done', () => {
    const city = { tiles: [[{ buildingId: MARKET, instanceId: 'm1' }, { site: { id: 's1', type: GRANARY } }]] };
    expect(chainGapsOf(typesInCity(city))).toEqual([]);
    expect(chainGapsOf(typesInCity(city, { without: 'm1' }))).toMatchObject([{ type: GRANARY, gap: 'no-outlet' }]);
  });

  test('the reminders say it while it lasts', () => {
    const facts = { openingOver: true, ownerHousePlaced: true, otherHousesPlaced: false, rentDebtors: 0, woodMonthsLeft: null, chainGaps: chainGapsOf([MARKET]) };
    expect(remindersFor(facts, { euro: String }).map(({ text }) => text)).toEqual(['« Marché » achète aux champs mais n’a pas de « Grenier » : pas de réserve entre deux récoltes.']);
    expect(remindersFor({ ...facts, chainGaps: [] }, { euro: String })).toEqual([]);
  });
});
