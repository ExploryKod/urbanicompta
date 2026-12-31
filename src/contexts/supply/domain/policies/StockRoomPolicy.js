import { PORTIONS_PER_MEAL } from '../../../../shared/population/MealCatalog.js';
import { freshPortions, portionsIn } from '../../../../shared/population/HouseMealPolicy.js';
import { HUB_ZONE, hasSquareFor, materialZoneId, placesIn, roomForSource, sourceOfUnits, stockZoneOf, stockZonesOf } from '../../../../shared/stock-squares/StockPlacesPolicy.js';
import { circuitsOf, reconcileLots } from './HubLotsPolicy.js';

/** The room a building has for each source of its goods, by the squares the player reserved (StockPlacesPolicy.js) and by where what it holds came from (its lots). */

/**
 * The units a zone holds, by source.
 * @param {import('../../../../shared/stock-squares/StockPlacesPolicy.js').StockZone} zone
 * @param {{ stocks: Record<string, number>, lots?: Record<string, Record<string, number>> | null }} building
 * @returns {Record<string, number>}
 */
export function heldBySource(zone, { stocks, lots }) {
  const held = {};
  for (const good of zone.goods) {
    const units = Math.max(0, Math.floor(stocks?.[good] ?? 0));
    if (units === 0) continue;
    if (zone.sources.length === 1) {
      held[zone.sources[0]] = (held[zone.sources[0]] ?? 0) + units;
      continue;
    }
    const takes = Object.entries(reconcileLots(lots?.[good], units)).map(([key, amount]) => ({ key, amount }));
    for (const [circuit, amount] of Object.entries(circuitsOf(takes))) {
      const source = sourceOfUnits(zone, good, circuit);
      held[source] = (held[source] ?? 0) + amount;
    }
  }
  return held;
}

/** The units a market still takes from a source, for one need. @param {object} market a snapshot @param {string} zoneId the need @param {'direct' | 'hub'} source */
export function stallRoomFor(market, zoneId, source) {
  const zone = stockZoneOf(market.type, zoneId);
  return roomForSource({ zone, places: placesIn(zone, market.stockPlaces), source, built: zone.capacity, held: heldBySource(zone, market) });
}

/** The units of a raw material a workplace still takes from a source, `bought` being what it has just bought of it, by source. */
export function materialRoomFor(workplace, category, source, bought = {}) {
  const zone = stockZoneOf(workplace.type, materialZoneId(category));
  const held = heldBySource(zone, workplace);
  for (const [from, units] of Object.entries(bought)) held[from] = (held[from] ?? 0) + units;
  return roomForSource({ zone, places: placesIn(zone, workplace.stockPlaces), source, built: zone.capacity, held });
}

/**
 * How many units of a good a source may still bring into a hub, whatever its storage orders say: `room` in the places open now, `builtRoom` with all its workers. `stocks` may be ahead of the
 * hub's own (a collection in progress): what is new in it came from the producers.
 * @returns {{ room: number, builtRoom: number }} no limit when the player reserved nothing
 */
export function hubSourceRooms(hub, good, stocks, source, built) {
  const zone = stockZoneOf(hub.type, HUB_ZONE);
  const places = placesIn(zone, hub.stockPlaces);
  if (places === null) return { room: Infinity, builtRoom: Infinity };
  const before = Object.fromEntries(zone.goods.map((category) => [category, Math.min(stocks[category] ?? 0, hub.stocks?.[category] ?? 0)]));
  const held = heldBySource(zone, { stocks: before, lots: hub.lots });
  for (const category of zone.goods) {
    const from = sourceOfUnits(zone, category, 'direct');
    held[from] = (held[from] ?? 0) + (stocks[category] ?? 0) - before[category];
  }
  const params = { zone, places, source: sourceOfUnits(zone, good, source), built, held };
  return { room: roomForSource({ ...params, capacity: Math.max(0, Math.floor(hub.maxStock)) }), builtRoom: roomForSource(params) };
}

/**
 * What a house may keep of a need, and what it holds of it: the food its people gathered and the market's baskets share one pantry, counted in baskets (a person's month).
 * @param {{ type: string, stocks: Record<string, number>, stockPlaces?: object | null, mealTable?: object | null }} house
 * @param {{ category: string, wanted: number, daysPerMonth: number }} need `category`: any good of the need; `wanted`: the units it wants to hold in all
 */
function pantryOf(house, { category, wanted, daysPerMonth }) {
  const zone = stockZonesOf(house.type).find(({ goods }) => goods.includes(category));
  if (!zone) return null;
  const held = { market: heldBySource({ ...zone, sources: ['market'] }, { stocks: house.stocks }).market ?? 0 };
  if (zone.sources.includes('gathering')) held.gathering = Math.floor(portionsIn(freshPortions(house.mealTable?.fresh ?? {})) / (PORTIONS_PER_MEAL * daysPerMonth));
  return { zone, places: placesIn(zone, house.stockPlaces), built: wanted, held };
}

/** The units a market may still bring to a house for a need; null for a need that is no stock of goods (the water of the tank). */
export function marketRoomInHouse(house, need) {
  const pantry = pantryOf(house, need);
  return pantry && roomForSource({ ...pantry, source: 'market' });
}

/**
 * The wild food a house may keep ahead, in portions: what is eaten the very day takes no place. Null when the player leaves no square to what its people gather: they bring nothing home.
 * @returns {number | null}
 */
export function gatheredRoomInHouse(house, need) {
  const pantry = pantryOf(house, need);
  if (!hasSquareFor(pantry.zone, pantry.places, 'gathering')) return null;
  return (roomForSource({ ...pantry, source: 'gathering' }) + pantry.held.gathering) * PORTIONS_PER_MEAL * need.daysPerMonth;
}
