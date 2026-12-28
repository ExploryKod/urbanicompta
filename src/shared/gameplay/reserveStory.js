import { getBuildingDefinition } from '../building-catalog/buildingCatalog.js';
import { getAnnualSupplyEntry, shelfLifeMonthsAt } from '../building-catalog/resourceRoleQueries.js';
import { CIRCUITS } from '../resource-catalog/CircuitCatalog.js';
import { monthOf, monthsToNextSale } from '../resource-catalog/CropCalendarPolicy.js';
import { priceThrough } from '../resource-catalog/ValueChainCatalog.js';
import { MONTHS, MONTHS_PER_YEAR } from '../time/TimeCalendar.js';

const nameOf = (type) => getBuildingDefinition(type).displayName;
const euros = (amount) => amount.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });

/**
 * Why a city that sells straight from its fields ends up needing a granary, what a basket then costs, and how each field ranks its buyers. Told once, by the tutorial or by the stages of the city.
 * Every month, span and price comes from the catalogs: a crop that would last until its next sale has no such story, and throws.
 * @param {{ field: string, market: string, granary: string }} chain building ids
 * @returns {string[]} the blocks of a dépêche (richText.js)
 */
export function reserveStory({ field, market, granary }) {
  const crop = getAnnualSupplyEntry(field);
  if (!crop?.sale) throw new Error(`[reserve] "${field}" is no field with a month it sells its harvest in`);
  const [good] = crop.categories;
  const keeps = shelfLifeMonthsAt(market, good);
  const stored = shelfLifeMonthsAt(granary, good);
  const nextSale = monthsToNextSale({ harvest: crop.schedule, sale: crop.sale.schedule });
  if (!(keeps < nextSale && stored >= nextSale)) {
    throw new Error(`[reserve] ${good} keeps ${keeps} months in "${market}" and ${stored} in "${granary}", for ${nextSale} until the next sale: the granary is not what bridges the year`);
  }
  const sold = MONTHS[monthOf(crop.sale.schedule)].toLowerCase();
  const gone = MONTHS[(monthOf(crop.schedule) + keeps) % MONTHS_PER_YEAR].toLowerCase();
  return [
    `« ${nameOf(market)} » achète la récolte **directement aux champs** : c’est le **circuit court**, sans intermédiaire.`,
    `Mais « ${nameOf(field)} » ne vend qu’en **${sold}**, et sa récolte ne se garde que **${keeps} mois** : en **${gone}**, il n’y en aurait plus.`,
    `« **${nameOf(granary)}** » la garde **${stored} mois** et fournit « ${nameOf(market)} » toute l’année. Chaque employé y ouvre des places : une maison entière peut y travailler.`,
    [
      '## Le prix d’un panier',
      `- 🌾 **${CIRCUITS.direct.label}** : environ **${euros(priceThrough(good, [market]))}**`,
      `- 📦 **Par « ${nameOf(granary)} »** : environ **${euros(priceThrough(good, [granary, market]))}**, car il y a un intermédiaire de plus à payer`,
    ].join('\n'),
    [
      '## Qui les champs servent-ils d’abord ?',
      `D’eux-mêmes, « ${nameOf(market)} », puis « ${nameOf(granary)} » avec ce qui reste. Chaque champ a son propre ordre, dans l’onglet **« Clients »** de sa fiche :`,
      `- 🛒 **« ${nameOf(market)} » d’abord** : moins cher, mais vite épuisé`,
      `- 📦 **« ${nameOf(granary)} » d’abord** : plus cher, mais une plus grande réserve`,
    ].join('\n'),
  ];
}
