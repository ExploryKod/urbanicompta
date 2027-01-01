/**
 * The squares of a stock the player may keep for a source or close — pure format (no DOM, no I/O). The game keeps a number of squares per source and not which ones: they are laid out here,
 * those kept first, and what the stock holds is drawn in the squares of its source, then in the open ones.
 */

import { CLOSED } from '../../../../../shared/stock-squares/StockPlacesPolicy.js';
import { getResourceCategoryColors } from '../../../../../shared/resource-catalog/ResourceCategoryCatalog.js';
import { CIRCUITS } from '../../../../../shared/resource-catalog/CircuitCatalog.js';
import { FREE_ACTIVITIES } from '../../../../../shared/population/FreeActivityCatalog.js';
import { goodLabel, namesOfBuildings } from '../../../shell/CatalogVocabulary.js';
import { stockIcon } from './stockGridFormat.js';
import { soonLostCells } from './stockLotsFormat.js';

/** A square that takes from any source. */
export const OPEN = 'open';

/** @typedef {Awaited<ReturnType<import('../../../../../contexts/supply/application/queries/DescribeStockPlaces.js').DescribeStockPlaces['execute']>>[number]} PlacesZone */

/** What a square can be, in the order a click goes through them. @param {PlacesZone} zone */
export const statesOf = (zone) => [OPEN, ...(zone.sources.length > 1 ? zone.sources : []), CLOSED];

/** @param {PlacesZone} zone @param {string} state */
export function stateLabel(zone, state) {
  if (state === OPEN) return zone.sources.length > 1 ? 'Toute source' : 'Ouvert';
  if (state === CLOSED) return 'Fermé';
  if (state === 'direct') return 'Producteurs';
  if (state === 'gathering') return FREE_ACTIVITIES.forage.label;
  if (state === 'market') return namesOfBuildings('distributor', zone.goods).join(' / ');
  // A good a hub brings to another came through the hubs that keep it.
  return CIRCUITS[state].label ?? namesOfBuildings('hub', zone.goods).join(' / ');
}

/** The state of each square, from the number kept for each. @param {PlacesZone} zone @returns {string[]} */
export function squaresOf(zone) {
  const kept = [...zone.sources, CLOSED].flatMap((state) => Array(zone.places[state] ?? 0).fill(state));
  const open = Array(zone.squares - kept.length).fill(OPEN);
  const closedAt = kept.indexOf(CLOSED);
  return closedAt < 0 ? [...kept, ...open] : [...kept.slice(0, closedAt), ...open, ...kept.slice(closedAt)];
}

/** What is stored: the squares that are not open, by state. @param {ReadonlyArray<string>} squares @returns {Record<string, number>} */
export function placesOfSquares(squares) {
  const places = {};
  for (const state of squares) if (state !== OPEN) places[state] = (places[state] ?? 0) + 1;
  return places;
}

/**
 * The next square to turn when the player asks for one more, or one less, of a state: the open squares give and take. @param {ReadonlyArray<string>} squares
 * @returns {string[] | null} null when there is none
 */
export function withOneMore(squares, state, step) {
  const at = step > 0 ? squares.lastIndexOf(OPEN) : squares.lastIndexOf(state);
  if (at < 0) return null;
  return squares.map((current, index) => (index === at ? (step > 0 ? state : OPEN) : current));
}

/**
 * What each square shows of the stock: the good there is most of in it, and how full it is.
 * @param {PlacesZone} zone
 * @param {ReadonlyArray<string>} squares
 * @param {Record<string, number>} [soon] the units of each good about to be lost
 * @returns {Array<{ icon: string, color: string, fill: number, soon: boolean } | null>} null for an empty square
 */
export function contentsOf(zone, squares, soon = {}) {
  const size = zone.capacity / zone.squares;
  const contents = squares.map(() => ({ units: 0, goods: {} }));
  const pour = (item, takes) => {
    squares.forEach((state, at) => {
      if (!takes(state) || !(item.left > 0)) return;
      const units = Math.min(item.left, size - contents[at].units);
      if (!(units > 0)) return;
      contents[at].units += units;
      contents[at].goods[item.good] = (contents[at].goods[item.good] ?? 0) + units;
      item.left -= units;
    });
  };
  const items = zone.held.map(({ good, source, amount }) => ({ good, source, left: amount }));
  for (const item of items) pour(item, (state) => state === item.source);
  for (const item of items) pour(item, (state) => state === OPEN);
  // More than its squares and the open ones hold: it stays where it is until it is used up.
  for (const item of items) pour(item, () => true);
  const mostOf = ({ units, goods }) => (units === 0 ? null : Object.entries(goods).reduce((most, entry) => (entry[1] > most[1] ? entry : most))[0]);
  const marked = soonLostCells(contents.map(mostOf), soon, (at) => contents[at].units);
  return contents.map((content, at) => {
    const { units } = content;
    if (units === 0) return null;
    const good = mostOf(content);
    return { icon: stockIcon(good), label: goodLabel(good), color: getResourceCategoryColors(good).pale, fill: Math.min(1, units / size), soon: marked[at] };
  });
}

/** What the player must know of his choice, which the squares do not show. @param {PlacesZone} zone @param {ReadonlyArray<string>} squares @returns {string[]} */
export function placesNotes(zone, squares) {
  const has = (state) => squares.includes(state);
  const notes = [];
  if (squares.some((state) => state !== OPEN && state !== CLOSED)) notes.push('Un carré réservé reste vide tant que sa source ne livre rien.');
  if (zone.kind === 'house' && zone.sources.includes('gathering') && has(CLOSED)) notes.push('⚠️ Ces habitants mangent ce que leur réserve contient : trop fermée, ils auront faim et partiront.');
  if (zone.kind === 'house' && zone.sources.includes('gathering') && !has(OPEN) && !has('gathering')) notes.push('⚠️ Ce que cueillent ses habitants n’entre plus dans la maison.');
  return notes;
}
