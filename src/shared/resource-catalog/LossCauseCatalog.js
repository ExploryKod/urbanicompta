/**
 * What is lost of a stock, and why what it holds does not sell (docs/gameplay/STOCK_SQUARES.md). The day writes both on the building's row (`losses`, `unsold`: `losses.rs`);
 * the screens read the words here. Data only.
 */
import { getDeliveryCycleMonths, getShelfLifeMonths, listShelfLifeGoods } from './ResourceCategoryCatalog.js';
import { WILD_FOODS } from './WildFoodCatalog.js';

/** Food of nature comes in every day: what is lost of it is told for a month. */
const WILD_LOSS_MONTHS = 1;

/** How many months a loss of each good is told: until its next production. @returns {Record<string, number>} */
export function lossMonthsByGood() {
  const perishable = listShelfLifeGoods().filter((good) => getShelfLifeMonths(good) !== Infinity);
  return {
    ...Object.fromEntries(perishable.map((good) => [good, getDeliveryCycleMonths(good)])),
    ...Object.fromEntries(Object.keys(WILD_FOODS).map((kind) => [kind, WILD_LOSS_MONTHS])),
  };
}

const words = (emoji, label, sentence) => Object.freeze({ emoji, label, sentence });

/** Why some was lost. */
export const LOSS_CAUSES = Object.freeze({
  expired: words('⏳', 'Périmé', 'Sa durée de vie était passée : il a été jeté.'),
  no_room: words('📦', 'Pas de place', 'La réserve était pleine : il est resté dans la nature.'),
});

/** Why a good on sale is still there. Read by the day's rule by these ids. */
export const UNSOLD_REASONS = Object.freeze({
  no_road: words('🛣️', 'Pas de route', 'Sans route, personne ne vient l’acheter.'),
  sale_closed: words('📅', 'Hors période de vente', 'Il ne se vend pas en cette saison.'),
  no_buyer: words('🔎', 'Pas d’acheteur', 'Personne à portée n’en achète.'),
  not_ordered: words('🏠', 'Prêt à vendre', 'Il attend qu’une maison le commande.'),
  refused: words('✋', 'Acheteurs écartés', 'Tous ceux qui pourraient l’acheter ont été retirés de ses clients.'),
  closed: words('⛔', 'Vendeur à l’arrêt', 'Le bâtiment qui le vend ne fonctionne pas, faute de route ou de personnel.'),
  buyer_closed: words('⛔', 'Acheteurs à l’arrêt', 'Ceux qui l’achètent ne fonctionnent pas, faute de route ou de personnel.'),
  buyer_short_staffed: words('👷', 'Places fermées', 'Ceux qui l’achètent ont des places vides, mais fermées faute de bras.'),
  buyer_full: words('🫙', 'Acheteurs déjà servis', 'Ceux qui l’achètent en ont assez, ou n’ont plus de place.'),
  too_expensive: words('💰', 'Trop cher', 'Ceux qui en voudraient n’ont pas de quoi le payer.'),
  waiting: words('🕒', 'En attente', 'Il part au prochain passage de ses acheteurs.'),
});

const named = (table, id, what) => {
  if (!Object.hasOwn(table, id)) throw new Error(`[losses] "${id}" is no ${what} of LossCauseCatalog`);
  return table[id];
};
/** @param {string} id */
export const lossCauseOf = (id) => named(LOSS_CAUSES, id, 'cause of loss');
/** @param {string} id */
export const unsoldReasonOf = (id) => named(UNSOLD_REASONS, id, 'reason of an unsold good');

/** A lot is soon lost once it has less than this share of its life left. A first value, to tune by playing. */
export const SOON_LOST_SHARE = 0.25;
