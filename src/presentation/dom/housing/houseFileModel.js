import { formatEuro } from '../../../contexts/accounting/presentation/formatMoney.js';
import { CASH_PURCHASE_KEPT_MONTHS, HOUSE_PRICE_PERCENT, RENT_DEPOSIT_MONTHS, RENT_INCOME_MULTIPLE } from '../../../shared/accounting-catalog/HousingFinanceCatalog.js';
import { LEGAL_FORMS } from '../../../shared/accounting-catalog/LegalFormCatalog.js';
import { HOUSE_SITE_KIND, SITE_KINDS } from '../../../shared/construction-catalog/ConstructionSiteCatalog.js';
import { DEPARTURE_CAUSES } from '../../../shared/population/DepartureCauseCatalog.js';
import { EXPEDITION_PAY, WEALTHY_HOME_LEVEL } from '../../../shared/population/ImmigrationCatalog.js';
import { MONTHS } from '../../../shared/time/TimeCalendar.js';
import { goodAmount, goodIcon } from '../shell/CatalogVocabulary.js';

/** The instalments missed in a row that make a household leave. */
const MISSED_LIMIT = DEPARTURE_CAUSES.mortgageUnpaid.threshold;

export const euros = (centimes) => formatEuro(centimes / 100);
const percent = (rate) => `${(rate * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`;
const counted = (count, word) => `${count} ${word}${count > 1 ? 's' : ''}`;

/** How a household lives in its home. `id`: its colour on the plan and on the cards (housing.css). @param {string} status @param {{ repaid: boolean, inhabitants: number }} home */
export function statusOfHome(status, { repaid, inhabitants }) {
  switch (status) {
    case 'tent': return { id: 'tent', sign: '⛺', label: 'Tente' };
    case 'rented': return { id: 'rented', sign: '🏠', label: inhabitants > 0 ? 'Louée' : 'À louer' };
    case 'loan': return { id: 'loan', sign: '🏠', label: 'Achetée avec un prêt' };
    case 'owned': return { id: 'owned', sign: '🏠', label: repaid ? 'Achetée, prêt remboursé' : 'Achetée comptant' };
    case 'city': return { id: 'city', sign: '🏠', label: 'À la ville' };
    default: throw new Error(`[housing] a home cannot be "${status}"`);
  }
}

/** What the house under way will be, said after "En travaux". */
export const BECOMING = Object.freeze({ rented: 'pour la louer', loan: 'achetée avec un prêt', owned: 'achetée comptant', city: 'pour la ville' });

/** What each event of a house is called (HouseStoryPolicy.js). `bad`: an incident. */
const EVENTS = Object.freeze({
  arrived: { sign: '🎒', words: ({ centimes }) => `Un groupe s’installe avec ${euros(centimes)}` },
  left: { sign: '👋', bad: true, words: ({ centimes }) => `Des habitants partent avec ${euros(centimes)}` },
  let: { sign: '🔑', words: ({ centimes }) => `Bail signé, dépôt de ${euros(centimes)}` },
  depositBack: { sign: '↩️', words: ({ centimes }) => `Dépôt de ${euros(centimes)} rendu` },
  loanSigned: { sign: '🏦', words: ({ centimes, byBank }) => `Prêt de ${euros(centimes)} signé avec la ${byBank ? 'banque' : 'ville'}` },
  loanStarted: { sign: '📅', words: ({ centimes }) => `Première mensualité fixée : ${euros(centimes)}` },
  missed: { sign: '⚠️', bad: true, words: ({ centimes }) => `Mensualité de ${euros(centimes)} manquée` },
  deferred: { sign: '⏳', words: () => 'Mensualités reportées' },
  loanLost: { sign: '❌', bad: true, words: ({ centimes }) => `${euros(centimes)} jamais remboursés` },
  loanClosed: { sign: '✅', words: () => 'Prêt clos' },
  bought: { sign: '💶', words: ({ centimes }) => `Maison payée ${euros(centimes)}` },
  refunded: { sign: '↩️', bad: true, words: ({ centimes }) => `Maison jamais bâtie, ${euros(centimes)} rendus` },
  built: { sign: '🏠', words: () => 'La maison est debout' },
  worksAbandoned: { sign: '🚧', bad: true, words: () => 'Chantier abandonné' },
});

const eventLine = (event) => {
  const { sign, words, bad = false } = EVENTS[event.kind];
  return { sign, text: words(event), date: `${MONTHS[event.month - 1]}, an ${event.year}`, bad };
};

/** The three steps every home goes through, and where this one stands. */
function pathOf({ tent, works, status, repaid, inhabitants }) {
  const arrival = tent ? null : statusOfHome(status, { repaid, inhabitants }).label;
  return [
    { label: 'Tente', detail: 'gratuite', state: tent && !works ? 'current' : 'done' },
    { label: 'Chantier', detail: works ? `${works.percent} %` : null, state: works ? 'current' : tent ? 'next' : 'done' },
    { label: 'Maison', detail: works ? BECOMING[works.becoming] : arrival, state: tent ? 'next' : 'current' },
  ];
}

/** Where things stand, in figures. */
function situationOf(file) {
  const { works, loan, status, lastRent, rentOwed, deposit } = file;
  const facts = [];
  if (works) facts.push(['Chantier', `${works.percent} %${works.waiting ? ', arrêté' : ''}`]);
  if (loan) {
    facts.push(['Prêteur', loan.lender ? 'La banque' : 'La ville'], ['Taux', `${percent(loan.rate)} par an`]);
    if (loan.due === null) facts.push(['Prêt accordé', euros(loan.principal)], ['Déjà utilisé', euros(loan.drawn)]);
    else {
      facts.push(['Mensualité', euros(loan.due.total)], ['Reste dû', euros(loan.owed)], ['Mensualités payées', String(loan.paid)], ['Mensualités restantes', String(loan.schedule.length)],
        ['Mensualités manquées', loan.missedInARow > 0 ? `${loan.missed}, dont ${loan.missedInARow} de suite` : String(loan.missed)]);
    }
  }
  if (status === 'rented' && lastRent) facts.push(['Dernier loyer', euros(lastRent.asked)], ['Payé par la ville', euros(lastRent.aid)], ['Payé par eux', euros(lastRent.asked - lastRent.aid)]);
  if (status === 'tent' || status === 'city') facts.push(['Loyer', 'Aucun']);
  if (rentOwed > 0) facts.push(['Loyers en retard', euros(rentOwed)]);
  if (deposit > 0) facts.push(['Dépôt de garantie', euros(deposit)]);
  return facts;
}

/** What is wrong right now, before what happened. */
function alertOf({ loan, works }) {
  if (loan?.missedInARow > 0) return `**${counted(loan.missedInARow, 'mensualité')} de suite sans payer.** À ${MISSED_LIMIT}, les habitants partent.`;
  if (works?.waiting) return 'Le chantier est **arrêté** : sa fiche sur la carte dit pourquoi.';
  return null;
}

/** How the price is made up: nothing in it is drawn by lot. */
function priceOf({ quote, price, rentalValue }) {
  if (quote) {
    return {
      lines: [
        ['Terrain, payé à la ville', euros(quote.land)], ['Travaux des professionnels', euros(quote.works)],
        ...(quote.subsidy > 0 ? [['Part payée par la ville', `−${euros(quote.subsidy)}`]] : []),
      ],
      total: euros(quote.own),
      materials: Object.entries(SITE_KINDS[HOUSE_SITE_KIND].goods).map(([good, units]) => `${goodIcon(good)} ${goodAmount(good, units)}`).join(', '),
      rentalValue: `${euros(rentalValue)} par an`,
    };
  }
  return { lines: [['Valeur locative', `${euros(rentalValue)} par an`], ['Part demandée, terrain compris', `${HOUSE_PRICE_PERCENT} %`]], total: euros(price), materials: null, rentalValue: null };
}

const condition = (ok, text, have = null) => ({ ok, text, have });
const noRentOwed = ({ rentOwed }) => (rentOwed > 0 ? [condition(false, 'Aucun loyer en retard', `ils doivent ${euros(rentOwed)}`)] : []);

function rentWay({ offers: { rent: offer }, company }) {
  const conditions = offer.inhabitants > 0
    ? [
      condition(offer.income >= offer.incomeNeeded, `Revenu de ${euros(offer.incomeNeeded)} par mois (${RENT_INCOME_MULTIPLE} fois le loyer)`, `ils ont ${euros(offer.income)}`),
      condition(offer.money >= offer.deposit, `Apport de ${euros(offer.deposit)} : le dépôt de garantie (${RENT_DEPOSIT_MONTHS} loyers)`, `ils ont ${euros(offer.money)}`),
    ]
    : [condition(true, 'Personne n’habite ici : elle sera louée au prochain groupe')];
  conditions.push(company === null
    ? condition(false, 'Une SCI qui accepte de bâtir', 'les fondateurs n’en ont pas')
    : condition(offer.missing === 0, 'La SCI des fondateurs accepte de bâtir', offer.missing === 0 ? `elle a ${euros(company.cash)}` : `il lui manque ${euros(offer.missing)}`));
  return {
    id: 'rent', group: 'Louer', sign: '🔑', title: 'Louer à la SCI',
    terms: [['Loyer', `${euros(offer.rent)} par mois au moins`], ['Calcul', `${percent(LEGAL_FORMS.sci.regime.rentYield)} de la valeur locative par an`]],
    conditions,
    consequence: 'La maison reste à la **SCI**, qui touche les loyers. Le dépôt est rendu au départ.',
    helper: company !== null && offer.missing > 0 ? { id: 'capital', label: 'Apporter un capital à la SCI', centimes: offer.missing } : null,
    action: { id: 'rent', label: 'Louer', enabled: offer.refusal === null },
  };
}

/** What a loan asks of the household, whoever lends. */
const loanConditions = (offer, inhabitants) => [
  condition(inhabitants > 0 && offer.waged, `Un salaire depuis ${offer.incomeMonths} mois`),
  condition(inhabitants > 0 && offer.instalment <= offer.highest, `Mensualité de ${euros(offer.instalment)}`, `au plus ${euros(offer.highest)} avec leur revenu`),
];
const loanTerms = (offer) => [['Mensualité', euros(offer.instalment)], ['Durée', `${offer.months} mois`], ['Taux', `${percent(offer.rate)} par an`], ['Coût du crédit', euros(Math.max(0, offer.instalment * offer.months - offer.principal))]];

function buyingWays(file) {
  const { offers: { city, bank, cash }, inhabitants, tent } = file;
  const owed = noRentOwed(file);
  const ways = [{
    id: 'city', group: 'Acheter', sign: '🏛️', title: 'Prêt de la ville', terms: loanTerms(city),
    conditions: [...loanConditions(city, inhabitants), ...owed, condition(city.missingFund === 0, 'La ville a réservé l’argent du prêt', city.missingFund > 0 ? `il manque ${euros(city.missingFund)}` : null)],
    consequence: `Après **${MISSED_LIMIT} mensualités manquées de suite**, ils partent : la **ville** perd le reste du prêt et récupère la maison.`,
    helper: city.missingFund > 0 ? { id: 'fund', label: 'Réserver de l’argent', centimes: city.missingFund } : null,
    action: { id: 'city', label: 'Prêter', enabled: city.refusal === null && owed.length === 0 },
  }];
  ways.push(bank.refusal === 'no_bank'
    ? { id: 'bank', group: 'Acheter', sign: '🏦', title: 'Prêt de la banque', terms: [], conditions: [condition(false, 'Une banque dans la ville')], consequence: null, helper: null, action: { id: 'bank', label: 'Emprunter', enabled: false } }
    : {
      id: 'bank', group: 'Acheter', sign: '🏦', title: 'Prêt de la banque', terms: loanTerms(bank),
      conditions: [...loanConditions(bank, inhabitants), ...owed,
        condition(bank.bankRefusal === null, 'La banque a de quoi prêter', { capital: 'son capital est trop faible', reserves: 'ses réserves sont trop basses' }[bank.bankRefusal] ?? null)],
      consequence: 'S’ils ne paient plus, c’est la **banque** qui perd le reste du prêt. La ville récupère la maison.',
      helper: null, action: { id: 'bank', label: 'Emprunter', enabled: bank.refusal === null && owed.length === 0 },
    });
  ways.push({
    id: 'cash', group: 'Acheter', sign: '💶', title: 'Payer comptant', terms: [['Prix', euros(cash.price)]],
    conditions: [condition(inhabitants > 0 && cash.money >= cash.needed, `Argent : ${euros(cash.needed)}${cash.kept > 0 ? `, le prix et ${CASH_PURCHASE_KEPT_MONTHS} mois de revenu gardé` : ''}`, `ils ont ${euros(cash.money)}`), ...owed],
    consequence: tent ? 'La **ville** touche le prix maintenant et fait bâtir. Ils ne devront plus rien.' : 'Ils ne devront plus rien.',
    helper: null, action: { id: 'cash', label: 'Acheter', enabled: cash.refusal === null && owed.length === 0 },
  });
  return ways;
}

/** What the player can order besides a way to a house. */
function ordersOf({ loan, owner, company, price, deferralMonths, canSearch }) {
  const orders = [];
  if (loan && loan.due !== null) orders.push({ id: 'defer', label: `Reporter ${deferralMonths} mensualités`, note: 'Le prêt dure plus longtemps, et le compte des mensualités manquées repart de zéro.' });
  if (owner === 'city' && company !== null) {
    orders.push({ id: 'sell', label: `Vendre à la SCI (${euros(price)})`, note: 'Tant qu’elle est à la ville, personne n’y paie de loyer.' }, { id: 'give', label: 'Donner à la SCI', note: null });
  }
  if (canSearch) orders.push({ id: 'search', label: `Chercher des locataires (${formatEuro(EXPEDITION_PAY)})`, note: 'Quelqu’un sans emploi part en chercher, payé par la SCI.' });
  return orders;
}

/**
 * All the screen of a home says and offers: where it stands, then each way to live in a house of its own.
 * @param {Awaited<ReturnType<ReturnType<import('../../../composition/housingDesk.js').createHousingDesk>['describeHouse']>>} file
 */
export function houseFileModel(file) {
  const { offers, wealth, inhabitants, wealthy, story, tent, works } = file;
  const events = story.map(eventLine);
  return {
    status: statusOfHome(file.status, file),
    path: pathOf(file),
    alert: alertOf(file),
    situation: situationOf(file),
    wealth: inhabitants > 0
      ? [['Sur leur compte', euros(wealth.cash)], ['Épargne à la banque', euros(wealth.savings)], ['En tout', euros(wealth.cash + wealth.savings)], ['Revenu sûr, par mois', euros(wealth.income)]]
      : [],
    wealthyNote: wealthy ? `Ils vivent de leur **fortune** et n’acceptent que les métiers ouverts par une maison de **niveau ${WEALTHY_HOME_LEVEL}**.` : null,
    story: events,
    incidents: events.filter(({ bad }) => bad).length,
    promise: offers && { title: tent ? 'La maison promise' : 'Cette maison', price: priceOf(file) },
    ways: offers ? [...(offers.rent ? [rentWay(file)] : []), ...buyingWays(file)] : [],
    orders: ordersOf(file),
    closed: offers ? null : works ? 'Le choix est fait : la maison se construit.' : 'La maison est à eux : plus rien à décider.',
    schedule: file.loan?.schedule ?? [],
  };
}
