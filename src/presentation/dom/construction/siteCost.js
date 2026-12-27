import { houseFoundingCapitalOf } from '../../../contexts/accounting/presentation/index.js';
import { getPlacedSiteCompanies } from '../../../contexts/supply/infrastructure/presentation/SupplyPlacementIndex.js';
import { formatEuro } from '../../../contexts/accounting/presentation/formatMoney.js';
import { crewFactsOf } from '../../../shared/building-catalog/siteCrewQueries.js';
import { TENT_SITE_KIND } from '../../../shared/construction-catalog/ConstructionSiteCatalog.js';
import { amateursCanBuild, companyCanBuild, companyStandsFor, siteKindOf } from '../../../shared/construction-catalog/constructionSiteQueries.js';

/**
 * What a building costs the city, in the player's words. Those who build for nothing come first; a construction company, once one stands, joins them if the player calls it in, or takes
 * over when nobody builds for nothing, and bills its part. Apart from the works, the city leaves a capital in the building for the people who will work there (FundNewCompanies.js): it is no price.
 */

/** Whether a construction company that stands does this kind of work. @param {string} kind */
export const companyCanJoin = (kind) => companyStandsFor(kind, getPlacedSiteCompanies());

/** Whether it costs nothing as things stand. @param {string} buildingType @param {number} freeBuilders how many build for nothing in the hamlet */
const isFree = (buildingType, freeBuilders) => amateursCanBuild(buildingType) && (freeBuilders > 0 || !companyCanJoin(siteKindOf(buildingType)));

/** The price shown before building. @param {string} buildingType @param {number} quote euros, all of it done by a company @param {number} freeBuilders */
export function priceLabelOf(buildingType, quote, freeBuilders) {
  return isFree(buildingType, freeBuilders) ? 'Gratuit' : formatEuro(quote);
}

/** Who builds it for nothing, and what the company would ask if the player called it in; null when only a company can. @param {string} buildingType @param {number} quote @param {number} freeBuilders */
export function freeWorkNote(buildingType, quote, freeBuilders) {
  const kind = siteKindOf(buildingType);
  if (!amateursCanBuild(buildingType)) return null;
  if (!isFree(buildingType, freeBuilders)) return 'Personne ne bâtit sans salaire : l’entreprise s’en charge.';
  return companyCanBuild(kind) && companyCanJoin(kind)
    ? `Bâti sans salaire par vos fondateurs, ou plus vite avec l’entreprise : ${formatEuro(quote)} au plus.`
    : 'Bâti sans salaire par vos fondateurs.';
}

/** The capital the city leaves in the building and what it is for; null when it leaves none that is told. @param {string} buildingType @param {string} kind the kind of site: a tent has no business */
export function capitalNote(buildingType, kind) {
  if (kind === TENT_SITE_KIND) return null;
  if (crewFactsOf(buildingType)) return 'La ville y laisse un capital de départ : de quoi payer ses premiers salaires.';
  const capital = houseFoundingCapitalOf(buildingType);
  return capital > 0 ? `La ville y laisse ${formatEuro(capital)} de capital : de quoi lancer la coopérative de ses habitants.` : null;
}
