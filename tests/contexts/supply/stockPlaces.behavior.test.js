import { hubRoomsFor } from '../../../src/contexts/supply/domain/policies/HubStorageOrdersPolicy.js';
import { computeConsumerDeficit } from '../../../src/contexts/supply/domain/policies/ResourceRolePolicy.js';
import { gatheredRoomInHouse, stallRoomFor } from '../../../src/contexts/supply/domain/policies/StockRoomPolicy.js';
import { placesIn, roomForSource, stockZoneOf } from '../../../src/shared/stock-squares/StockPlacesPolicy.js';

const food = stockZoneOf('Market-Stall-Red', 'food');

describe('the squares of a stock kept for a source', () => {
  it('leaves everything open to whoever comes first by default, and holds a source to its squares and the open ones', () => {
    const room = (places, source, held) => roomForSource({ zone: food, places, source, built: 240, held });
    expect(room(null, 'hub', { direct: 100 })).toBe(140);
    // 12 of the 24 squares for the fields, 6 closed: 60 units are open to all
    const places = { direct: 12, closed: 6 };
    expect(room(places, 'hub', {})).toBe(60);
    expect(room(places, 'direct', {})).toBe(180);
    expect(room(places, 'hub', { direct: 150 })).toBe(30);
    // What it holds beyond its squares stays, and nothing more comes in
    expect(room({ hub: 24 }, 'direct', { direct: 240 })).toBe(0);
    expect(() => placesIn(food, { food: { import: 1 } })).toThrow('cannot be filled');
    expect(() => placesIn(food, { food: { hub: 25 } })).toThrow('which has 24');
  });

  it('reads where the goods of a stall and of a granary came from', () => {
    const stocks = { wheat: 100, food: 100 };
    const market = { type: 'Market-Stall-Red', stocks, lots: { wheat: { 'farm-1': 100 } }, stockPlaces: { food: { hub: 12 } } };
    expect(stallRoomFor(market, 'food', 'direct')).toBe(20);
    expect(stallRoomFor(market, 'food', 'hub')).toBe(140);
    const granary = { type: 'Windmill-001', maxStock: 2880, stocks: {}, lots: {}, stockPlaces: { hub: { import: 96 } } };
    expect([hubRoomsFor(granary, 'wheat', {}, 'direct').room, hubRoomsFor(granary, 'wheat', {}, 'import').room > 0]).toEqual([0, true]);
  });

  it('lets a house live on the market only, on what it gathers only, or on nothing', () => {
    const house = (places) => ({ type: 'House-Red', level: 0, pop: 6, stocks: { food: 0 }, mealTable: null, stockPlaces: places && { food: places } });
    const need = { category: 'wheat', wanted: 6, daysPerMonth: 5 };
    const figures = (places) => [computeConsumerDeficit(house(places), 'wheat', 0), gatheredRoomInHouse(house(places), need)];
    expect(figures(null)).toEqual([6, 3000]);
    expect(figures({ market: 12 })).toEqual([6, null]);
    expect(figures({ gathering: 12 })).toEqual([0, 3000]);
    expect(figures({ closed: 12 })).toEqual([0, null]);
  });
});
