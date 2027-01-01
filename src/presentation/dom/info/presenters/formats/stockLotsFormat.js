/**
 * What a building holds lot by lot, and what it lost since its last production — pure format (no DOM, no I/O). A box opens on its reason (stockLotsView.js).
 */

import { lossCauseOf, unsoldReasonOf } from '../../../../../shared/resource-catalog/LossCauseCatalog.js';
import { getResourceCategoryColors } from '../../../../../shared/resource-catalog/ResourceCategoryCatalog.js';
import { PORTIONS_PER_MEAL } from '../../../../../shared/population/MealCatalog.js';
import { goodAmount, goodIcon, goodLabel } from '../../../shell/CatalogVocabulary.js';

/** @typedef {Awaited<ReturnType<import('../../../../../contexts/supply/application/queries/DescribeStockLots.js').DescribeStockLots['execute']>>} StockLots */

/**
 * @typedef {object} LotBox
 * @property {string} icon
 * @property {string} figure
 * @property {string} color
 * @property {string | null} sign what stops its sale, or why it was lost; null when there is nothing to say
 * @property {boolean} soon about to be lost
 * @property {string} title
 * @property {string} message rich text
 */

const figureOf = ({ units, wild }) => (wild ? units / PORTIONS_PER_MEAL : units).toLocaleString('fr-FR', { maximumFractionDigits: 1 });
const amountOf = (lot) => (lot.wild ? `${figureOf(lot)} repas` : goodAmount(lot.good, lot.units));
const days = (count) => `${count} jour${count >= 2 ? 's' : ''}`;
/** A reason in words: what to catch first, then the sentence. */
const said = ({ emoji, label, sentence }) => `${emoji} **${label}** : ${sentence}`;

/** @param {StockLots['held'][number]} lot @returns {LotBox} */
function heldBox(lot) {
  const reason = lot.unsold === null ? null : unsoldReasonOf(lot.unsold);
  const life = lot.daysLeft === null ? 'Il se garde sans limite.' : `Se garde encore **${days(lot.daysLeft)}**.`;
  const willBeLost = lot.soon && reason !== null ? 'S’il ne part pas d’ici là, ce sera une **vente ratée**.' : null;
  return {
    icon: goodIcon(lot.good),
    figure: figureOf(lot),
    color: getResourceCategoryColors(lot.good).pale,
    sign: reason?.emoji ?? null,
    soon: lot.soon,
    title: `${goodLabel(lot.good)} : ${amountOf(lot)}`,
    message: [lot.soon ? `**Bientôt périmé.** ${life}` : life, reason && said(reason), willBeLost].filter(Boolean).join('\n\n'),
  };
}

function sinceWords(monthsAgo) {
  if (monthsAgo === 0) return 'Ce mois-ci';
  return monthsAgo === 1 ? 'Le mois dernier' : `Il y a ${monthsAgo} mois`;
}

/** @param {StockLots['lost'][number]} lot @returns {LotBox} */
function lostBox(lot) {
  const cause = lossCauseOf(lot.cause);
  const reason = lot.unsold === null ? null : unsoldReasonOf(lot.unsold);
  return {
    icon: goodIcon(lot.good),
    figure: figureOf(lot),
    color: getResourceCategoryColors(lot.good).pale,
    sign: (reason ?? cause).emoji,
    soon: false,
    title: `${reason ? 'Vente ratée' : 'Perdu'} : ${goodLabel(lot.good)}, ${amountOf(lot)}`,
    message: [`${sinceWords(lot.monthsAgo)}.`, said(cause), reason && `Pourquoi il n’avait pas été vendu :\n\n${said(reason)}`].filter(Boolean).join('\n\n'),
  };
}

/**
 * @param {StockLots | undefined} lots undefined for a building whose lots are not read
 * @returns {{ held: LotBox[], lost: LotBox[] } | null} null when there is nothing to show
 */
export function stockLotsModel(lots) {
  if (!lots || lots.held.length + lots.lost.length === 0) return null;
  return { held: lots.held.map(heldBox), lost: lots.lost.map(lostBox) };
}

/** How many units of each good are about to be lost, for the squares of a stock. @param {StockLots | undefined} lots @returns {Record<string, number>} */
export function soonLostByGood(lots) {
  return Object.fromEntries((lots?.held ?? []).filter(({ soon, wild }) => soon && !wild).map(({ good, units }) => [good, units]));
}

/**
 * Which cells of a stock hold what is about to be lost: the first of each good, as many as its units fill.
 * @param {ReadonlyArray<string | null>} goods the good of each cell @param {Record<string, number>} soon @param {(at: number) => number} unitsIn @returns {boolean[]}
 */
export function soonLostCells(goods, soon, unitsIn) {
  const left = { ...soon };
  return goods.map((good, at) => {
    if (good === null || !(left[good] > 0)) return false;
    left[good] -= unitsIn(at);
    return true;
  });
}
