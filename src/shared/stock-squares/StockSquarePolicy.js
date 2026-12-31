/** How a stock is cut into squares: for the picture, and for what the player reserves of it (StockPlacesPolicy.js). */

/** The most squares a full stock is cut into: a grid that is still read at a glance on a phone. */
export const MAX_SQUARES = 24;

/** The most squares of a hub. */
export const HUB_MAX_SQUARES = 100;

/** The squares of what a house keeps for a need: its people come and go, so a square is a share of the month's needs and not a number of units. */
export const HOUSE_SQUARES = 12;

/**
 * The size of a square: the smallest divisor of the capacity that cuts it into at most `maxSquares` squares, so that they add up to the capacity exactly.
 * @param {number} capacity
 * @param {number} [maxSquares]
 * @returns {number}
 */
export function squareSizeOf(capacity, maxSquares = MAX_SQUARES) {
  if (!Number.isInteger(capacity) || capacity <= 0) throw new Error(`[stock squares] a capacity is a whole number above zero, got ${capacity}`);
  let size = Math.ceil(capacity / maxSquares);
  while (capacity % size !== 0) size += 1;
  return size;
}
