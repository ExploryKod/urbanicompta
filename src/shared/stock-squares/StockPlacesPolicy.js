/**
 * Where each square of a stock may be filled from. By default a square is open: it takes from any source. The player may keep some for one source, or close some (`stockPlaces` on the
 * building's row: `{ [zone]: { [source]: squares, closed: squares } }`, the others being open). A number of squares, not which ones: units are not laid in a given square.
 * Nothing is thrown away: what a square holds stays until it is used up or sold, the rule is for what comes in. The server plays the same rule (stock_places.rs).
 */

import { buildingCatalog } from '../building-catalog/buildingCatalog.js';
import { materialsOf } from '../building-catalog/materialStock.js';
import { getResourceRoles } from '../building-catalog/resourceRoleQueries.js';
import { RESOURCE_CATEGORY_PRESENTATION, getGoodCategories } from '../resource-catalog/ResourceCategoryCatalog.js';
import { HOUSE_SQUARES, HUB_MAX_SQUARES, squareSizeOf } from './StockSquarePolicy.js';

/** What a square that takes nothing more in is called in a building's `stockPlaces`. */
export const CLOSED = 'closed';

/** The zone of a hub: all its goods share one room. */
export const HUB_ZONE = 'hub';

/**
 * @typedef {'direct' | 'hub' | 'import' | 'gathering' | 'market'} StockSource `direct`: who makes the good; `hub`: a granary or a warehouse; `import`: a partner city; `gathering`: what the
 *   people of the house bring back; `market`: what a market delivers
 * @typedef {object} StockZone
 * @property {string} id
 * @property {'hub' | 'stall' | 'material' | 'house'} kind
 * @property {ReadonlyArray<string>} goods
 * @property {ReadonlyArray<StockSource>} sources what can fill it, by the catalog
 * @property {number} squares
 * @property {number | null} capacity its units; null for a house, whose needs follow its people
 */

export const materialZoneId = (category) => `material:${category}`;

const isImportDeal = (good) => RESOURCE_CATEGORY_PRESENTATION[good]?.kind === 'importDeal';

const zone = (id, kind, goods, sources, capacity, squares) => Object.freeze({ id, kind, goods: Object.freeze([...goods]), sources: Object.freeze(sources), capacity, squares });

/** @type {Map<string, ReadonlyArray<StockZone>>} the catalog does not change */
const zonesByType = new Map();

/**
 * The stocks of a type of building the player may reserve squares of; none for a building that keeps nothing it is brought.
 * @param {string} type
 * @returns {ReadonlyArray<StockZone>}
 */
export function stockZonesOf(type) {
  if (!zonesByType.has(type)) zonesByType.set(type, Object.freeze(buildingCatalog[type] ? zonesIn(type) : []));
  return zonesByType.get(type);
}

function zonesIn(type) {
  const zones = [];
  const goods = getGoodCategories();
  for (const entry of getResourceRoles(type)) {
    if (entry.role === 'hub') {
      const imports = entry.categories.some((good) => isImportDeal(good) || importedGoods().has(good));
      zones.push(zone(HUB_ZONE, 'hub', entry.categories, ['direct', 'hub', ...(imports ? ['import'] : [])], entry.maxStock, entry.maxStock / squareSizeOf(entry.maxStock, HUB_MAX_SQUARES)));
    } else if (entry.role === 'distributor' && (entry.buysFromProducers || entry.hubLink)) {
      const sources = [...(entry.buysFromProducers ? ['direct'] : []), ...(entry.hubLink ? ['hub'] : [])];
      zones.push(zone(entry.totalKey ?? entry.categories[0], 'stall', entry.categories, sources, entry.maxStock, entry.maxStock / squareSizeOf(entry.maxStock)));
    } else if (entry.role === 'consumer' && entry.stockTarget && entry.categories.every((good) => goods.includes(good))) {
      zones.push(zone(entry.totalKey ?? entry.categories[0], 'house', entry.categories, entry.mealByMeal ? ['gathering', 'market'] : ['market'], null, HOUSE_SQUARES));
    }
  }
  for (const { category, room, from } of materialsOf(type)) {
    zones.push(zone(materialZoneId(category), 'material', [category], [...(from.buysFromProducers ? ['direct'] : []), 'hub'], room, room / squareSizeOf(room)));
  }
  return zones;
}

let imported = null;
function importedGoods() {
  imported ??= new Set(Object.values(RESOURCE_CATEGORY_PRESENTATION).filter(({ kind }) => kind === 'importDeal').map(({ importGood }) => importGood));
  return imported;
}

/** @param {string} type @param {string} zoneId @returns {StockZone} */
export function stockZoneOf(type, zoneId) {
  const found = stockZonesOf(type).find(({ id }) => id === zoneId);
  if (!found) throw new Error(`[stock places] a "${type}" has no stock "${zoneId}" to reserve`);
  return found;
}

/**
 * The squares the player reserved in a zone, checked. @param {StockZone} zone @param {Record<string, Record<string, number>> | null | undefined} stockPlaces
 * @returns {Record<string, number> | null} null when all are open
 */
export function placesIn(zone, stockPlaces) {
  const places = stockPlaces?.[zone.id];
  if (!places) return null;
  let taken = 0;
  for (const [source, squares] of Object.entries(places)) {
    if (source !== CLOSED && !zone.sources.includes(source)) throw new Error(`[stock places] the stock "${zone.id}" cannot be filled from "${source}"`);
    if (!Number.isInteger(squares) || squares < 0) throw new Error(`[stock places] the stock "${zone.id}" keeps ${squares} squares for "${source}"`);
    taken += squares;
  }
  if (taken > zone.squares) throw new Error(`[stock places] ${taken} squares are reserved in the stock "${zone.id}", which has ${zone.squares}`);
  return taken === 0 ? null : places;
}

/** The source a unit counts for, by the circuit it came by: what nobody can tell came through a hub, or the only source there is; a deal to import keeps the place of the import. */
export function sourceOfUnits(zone, good, circuit) {
  if (isImportDeal(good) && zone.sources.includes('import')) return 'import';
  if (zone.sources.includes(circuit)) return circuit;
  return zone.sources.includes('hub') ? 'hub' : zone.sources[0];
}

/**
 * How many units a source may still bring into a zone: the squares kept for it, then the open ones the other units leave.
 * @param {object} params
 * @param {StockZone} params.zone
 * @param {Record<string, number> | null} params.places see `placesIn`
 * @param {string} params.source
 * @param {number} params.built what all its squares hold
 * @param {number} [params.capacity] what they hold now, when some are closed for lack of workers
 * @param {Record<string, number>} params.held the units it holds, by source
 * @returns {number}
 */
export function roomForSource({ zone, places, source, built, capacity = built, held }) {
  if (!zone.sources.includes(source)) throw new Error(`[stock places] the stock "${zone.id}" cannot be filled from "${source}"`);
  const total = Object.values(held).reduce((sum, units) => sum + units, 0);
  if (places === null) return Math.max(0, capacity - total);
  const unitsOf = (name) => Math.floor((built * (places[name] ?? 0)) / zone.squares);
  const closed = unitsOf(CLOSED);
  const reserved = zone.sources.reduce((sum, name) => sum + unitsOf(name), 0);
  const inOpenSquares = zone.sources.reduce((sum, name) => sum + Math.max(0, (held[name] ?? 0) - unitsOf(name)), 0);
  const own = Math.max(0, unitsOf(source) - (held[source] ?? 0)) + Math.max(0, built - closed - reserved - inOpenSquares);
  return Math.max(0, Math.min(own, Math.min(capacity, built - closed) - total));
}

/** Whether a source has a square to fill at all: one of its own, or an open one. */
export const hasSquareFor = (zone, places, source) =>
  places === null || (places[source] ?? 0) > 0 || Object.values(places).reduce((sum, squares) => sum + squares, 0) < zone.squares;
