import { getLandUse } from '../../../../shared/land-catalog/LandUseCatalog.js';
import { heldInSources, isWithinRange, manhattanDistance } from './ResourceRangePolicy.js';

/** What a producer takes of its resource in a month with its whole staff. @param {{ amount: number, source: { perUnit: number } }} entry its 'producer' entry */
export const usedPerMonthOf = ({ amount, source: { perUnit } }) => amount * perUnit;

/**
 * Which plots a producer buys: when what it can count on makes less than `buysBelowMonths` months of its work, it buys the nearest plots for sale for its use, within its range, up to
 * `tilesPerPurchase` tiles. It counts on what the natural sources of its range hold, and on what a grown tree gives on each of its own plots, whatever stands there today: a plant is wood to come,
 * and a plot is not bought again every month while it grows. Whether it can pay is the books' business.
 *
 * @param {object} params
 * @param {{ id: string, x: number, y: number }} params.buyer
 * @param {ReadonlyArray<{ x: number, y: number, stocks: Record<string, number> }>} params.sources the natural sources of its resource within its range
 * @param {Array<{ x: number, y: number, use: string, owner: string | null }>} params.plots every plot of the hamlet
 * @param {{ use: string, resource: string, buysBelowMonths: number, tilesPerPurchase: number }} params.landPurchase the producer's catalog fact
 * @param {number} params.usedPerMonth what it takes of the resource in a month (`usedPerMonthOf`)
 * @param {number} params.range how far it reaches
 * @returns {Array<{ x: number, y: number, use: string, owner: null }>} the plots to buy, nearest first (none when it has enough ahead)
 */
export function plotsToBuy({ buyer, sources, plots, landPurchase, usedPerMonth, range }) {
  const own = plots.filter(({ owner, use }) => owner === buyer.id && use === landPurchase.use);
  const wild = sources.filter(({ x, y }) => !own.some((plot) => plot.x === x && plot.y === y));
  const ahead = heldInSources(wild, landPurchase.resource) + own.length * getLandUse(landPurchase.use).crop.stages.tree.yields;
  if (ahead >= landPurchase.buysBelowMonths * usedPerMonth) return [];
  return plots
    .filter((plot) => plot.owner === null && plot.use === landPurchase.use && isWithinRange(buyer, plot, range))
    .sort((a, b) => manhattanDistance(buyer, a) - manhattanDistance(buyer, b) || a.y - b.y || a.x - b.x)
    .slice(0, landPurchase.tilesPerPurchase);
}
