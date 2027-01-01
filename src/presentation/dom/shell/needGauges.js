import { getDaysPerMonth } from '../../../config/events.js';
import { getTotalKeyForCategory, shelfLifeMonthsAt, typesHoldingRole } from '../../../shared/building-catalog/resourceRoleQueries.js';
import { CITY_NEEDS, RESERVE_SAFE_DAYS } from '../../../shared/population/CityNeedCatalog.js';
import { CITY_MEAL_WORDS, DRINK_WORDS } from '../../../shared/population/MealCatalog.js';
import { getShelfLifeMonths } from '../../../shared/resource-catalog/ResourceCategoryCatalog.js';
import { turnsPerYear } from '../../../shared/time/TimeCalendar.js';
import { goodIcon, goodLabel, goodUnit, namesOfBuildings, seasonalNeedText } from './CatalogVocabulary.js';
import { goodsTable, periodWords } from './goodsTable.js';
import { helpButton } from './HelpButton.js';
import { lastingWords } from './natureRow.js';
import { originBar } from './originBar.js';

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
const count = (value) => value.toLocaleString('fr-FR');
const inhabitants = (value) => `${count(value)} ${value >= 2 ? 'habitants' : 'habitant'}`;

/** "12 habitants sur 72 n’ont pas mangé hier." @param {{ people: number }} need @param {number} some @param {string} one @param {string} more */
const lacking = ({ people }, some, one, more) => `${inhabitants(some)} sur ${count(people)} ${some >= 2 ? more : one}.`;

/** What each bar says in words: who lacks it, or that nobody does. */
const SENTENCES = Object.freeze({
  food(need) {
    if (need.missed > 0) return lacking(need, need.missed, 'n’a pas mangé hier', 'n’ont pas mangé hier');
    if (need.uncovered > 0) return lacking(need, need.uncovered, 'n’aura rien à manger demain', 'n’auront rien à manger demain');
    return 'Tout le monde mange.';
  },
  water(need) {
    if (!need.measured) return 'Mesurée dès le premier jour joué.';
    const thirst = need.uncovered > 0 ? lacking(need, need.uncovered, 'n’a pas assez bu hier', 'n’ont pas assez bu hier') : null;
    // Who drinks what, and who drinks nothing: the figures add up to the people.
    const drunk = [...Object.entries(need.drinkers).filter(([, people]) => people > 0).map(([drink, people]) => `${DRINK_WORDS[drink].emoji} ${DRINK_WORDS[drink].label} : ${count(people)}`)].join(' · ');
    return [thirst, drunk && `${drunk}.`].filter(Boolean).join(' ');
  },
  heat(need) {
    if (!need.measured) return 'Mesuré dès le premier jour joué.';
    return need.uncovered > 0 ? lacking(need, need.uncovered, 'n’a pas eu assez de feu hier', 'n’ont pas eu assez de feu hier') : 'Tout le monde est chauffé.';
  },
});

/** Why the gathering will not bring as much any more; null when all goes well, or when there are no gatherers and the city does without. */
function gatheringTroubleOf({ gathering: { foragers, idle }, uncovered }) {
  if (foragers === 0) return uncovered > 0 ? 'Personne ne cueille ni ne chasse.' : null;
  if (idle === foragers) return 'Cueillette à l’arrêt : plus rien à portée en cette saison.';
  return idle > 0 ? `${count(idle)} ${idle >= 2 ? 'chasseurs-cueilleurs ne trouvent' : 'chasseur-cueilleur ne trouve'} plus rien.` : null;
}

/** Where the meals of the last day came from, every source together; null before the first one. */
function mealsEatenWords({ eaten }) {
  const sources = Object.entries(eaten).filter(([, meals]) => meals > 0);
  return sources.length === 0 ? null : `${sources.map(([source, meals]) => `${CITY_MEAL_WORDS[source].emoji} ${CITY_MEAL_WORDS[source].label} : ${count(Math.round(meals))}`).join(' · ')}.`;
}

/** What is in stock and reaches nobody, for want of a market that works; null when there is none. @param {string} unit its name for that many */
function waitingWords({ outOfReach, marketOpen, categories }, unit) {
  const waiting = Math.floor(outOfReach);
  if (waiting === 0) return null;
  const markets = namesOfBuildings('distributor', categories).join(' / ');
  const cause = marketOpen ? `un bâtiment « ${markets} » est fermé` : `aucun bâtiment « ${markets} » ne travaille pour les distribuer`;
  return `${count(waiting)} ${unit} ${waiting >= 2 ? 'attendent' : 'attend'} en stock : ${cause}.`;
}

/** What keeps the food from the tables, the widest cause first; null when nothing does. */
function foodTroubleOf(need) {
  const { unpaid, uncovered, days } = need;
  const waiting = waitingWords(need, 'repas');
  if (waiting) return waiting;
  if (uncovered > 0 && unpaid) return 'Des foyers n’ont pas de quoi payer leurs paniers.';
  // The gathering only matters to a city that has nothing else ahead.
  return uncovered > 0 || days < RESERVE_SAFE_DAYS ? gatheringTroubleOf(need) : null;
}

const logsWaiting = (need) => waitingWords(need, goodUnit(burntUnit(need.categories), Math.floor(need.outOfReach)));

/** How long the trees of the map last at the pace the city needs wood; null when nobody takes any. */
function woodLeftWords({ woodMonthsLeft }) {
  if (woodMonthsLeft === null) return null;
  return woodMonthsLeft === 0 ? 'Il ne reste presque plus d’arbres sur la carte.' : `Arbres de la carte : encore ${lastingWords(woodMonthsLeft)} de bois.`;
}

/** What is said under the sentence of a need: what is wrong, then what came from where, or what is left to take. */
const MORE_OF = Object.freeze({
  food: (need) => [foodTroubleOf(need), mealsEatenWords(need)],
  heat: (need) => [logsWaiting(need), woodLeftWords(need)],
});

function reserveWords(days) {
  if (days === 0) return 'aucune réserve';
  if (days >= turnsPerYear(getDaysPerMonth())) return 'réserve de plus d’un an';
  return `réserve de ${count(days)} ${days >= 2 ? 'jours' : 'jour'}`;
}

/** The "?" of a need, where its figures are explained. */
const HELP_OF = Object.freeze({
  food: ({ inHouses, inMarkets, inHubs, atProducers, gathered, categories }) => helpButton('city.food', { figures: {
    ...Object.fromEntries(Object.entries({ inHouses, inMarkets, inHubs, atProducers, gathered }).map(([place, meals]) => [place, Math.floor(meals)])),
    markets: namesOfBuildings('distributor', categories).join(' / '), hubs: namesOfBuildings('hub', categories).join(' / '),
  } }),
  heat: ({ inHouses, inMarkets, inHubs, atMakers, amountBySeason, categories }) => helpButton('city.heat', { figures: {
    inHouses: Math.floor(inHouses), inMarkets, inHubs, atMakers,
    markets: namesOfBuildings('distributor', categories).join(' / '), hubs: namesOfBuildings('hub', categories).join(' / '),
    bySeason: `${seasonalNeedText(amountBySeason, (amount) => `**${amount.toLocaleString('fr-FR')} ${goodUnit(burntUnit(categories), amount)}**`)}.`,
    keeping: categories.map(keepingWords).join(' '),
  } }),
});

/** What counts what is burnt: the good itself while there is only one. @param {ReadonlyArray<string>} categories */
const burntUnit = (categories) => (categories.length === 1 ? categories[0] : getTotalKeyForCategory(categories[0]));

/** "Bois : 6 mois dehors, 36 mois à l’abri (Entrepôt, Marché)." @param {string} good */
function keepingWords(good) {
  const outside = getShelfLifeMonths(good);
  if (outside === Infinity) return `${goodLabel(good)} : se garde sans limite.`;
  const shelter = typesHoldingRole('hub', [good])[0];
  const places = [...namesOfBuildings('hub', [good]), ...namesOfBuildings('distributor', [good])].join(', ');
  return `${goodLabel(good)} : **${outside} mois** dehors, **${shelfLifeMonthsAt(shelter, good)} mois** à l’abri (${places}).`;
}

/** One bar of parts of a whole; what is left of it stays empty. @param {number} whole @param {ReadonlyArray<[string, number]>} parts @param {string} words */
function barOf(whole, parts, words) {
  const bar = el('div', 'need-gauge__bar');
  bar.setAttribute('role', 'img');
  bar.setAttribute('aria-label', words);
  for (const [part, amount] of parts) {
    if (amount === 0) continue;
    const span = el('span', `need-gauge__part need-gauge__part--${part}`);
    span.style.width = `${(100 * amount) / whole}%`;
    bar.append(span);
  }
  return bar;
}

/** The people: its length is the share of them who are covered, its colour how long the reserve lasts; the rest, in red, are those who go without. */
const peopleBarOf = (need, words) => barOf(need.people, [['covered', need.covered - (need.raw ?? 0)], ['raw', need.raw ?? 0], ['uncovered', need.uncovered]], words);

/** Out of the cold nobody lacks heating: what is read is the reserve put aside for the next one. */
function reserveForTheCold({ held, coldNeed, categories }) {
  const unit = burntUnit(categories);
  const kept = Math.floor(held);
  const asked = Math.ceil(coldNeed - 1e-9);
  const share = `${Math.min(100, Math.floor((100 * kept) / asked))} % du prochain froid`;
  return [
    el('strong', 'need-gauge__reserve', share),
    barOf(asked, [['covered', Math.min(asked, kept)]], `${goodLabel('heat')} : ${share} en réserve`),
    el('p', 'need-gauge__sentence', `En cette saison, le feu ne sert qu’à bouillir l’eau. En réserve : ${count(kept)} ${goodUnit(unit, kept)}, sur ${count(asked)} pour passer le prochain froid.`),
  ];
}

/** @param {keyof typeof CITY_NEEDS} id */
function needGauge(id, need) {
  const box = el('li', `need-gauge need-gauge--${need.reserve}`);
  box.dataset.need = id;
  const sign = el('span', 'need-gauge__sign', goodIcon(id));
  sign.setAttribute('aria-hidden', 'true');
  const name = el('span', 'need-gauge__name', goodLabel(id));
  if (HELP_OF[id]) name.append(HELP_OF[id](need));
  const head = el('p', 'need-gauge__head');
  head.append(sign, name);
  box.append(head);
  const more = (MORE_OF[id]?.(need) ?? []).filter(Boolean).map((words) => el('p', 'need-gauge__sentence', words));
  if (need.heating === false) {
    const [share, bar, words] = reserveForTheCold(need);
    head.append(share);
    box.append(bar, words, ...more);
    return box;
  }
  const measured = need.measured !== false;
  const reserve = reserveWords(need.days);
  head.append(el('strong', 'need-gauge__reserve', reserve));
  const sentence = SENTENCES[id](need);
  if (measured) box.append(peopleBarOf(need, `${goodLabel(id)} : ${count(need.covered)} sur ${inhabitants(need.people)}, ${reserve}`));
  box.append(el('p', `need-gauge__sentence${measured && need.uncovered > 0 ? ' need-gauge__sentence--lacking' : ''}`, sentence));
  box.append(...more);
  return box;
}

/** The needs somebody has now and that can be read today. @param {Record<string, { people: number, measured?: boolean, heating?: boolean }>} needs */
const judged = (needs) => Object.keys(CITY_NEEDS).map((id) => needs[id]).filter(({ people, measured, heating }) => people > 0 && measured !== false && heating !== false);

/**
 * How many needs are covered for everybody, among those there are.
 * @param {Awaited<ReturnType<import('../../../contexts/supply/application/queries/DescribeCityNeeds.js').DescribeCityNeeds['execute']>>} needs
 * @returns {{ met: number, asked: number } | null} null while nobody needs anything
 */
export function needsMetOf(needs) {
  const asked = judged(needs);
  return asked.length === 0 ? null : { met: asked.filter(({ uncovered }) => uncovered === 0).length, asked: asked.length };
}

/**
 * Under each bar, where what was used comes from, then what the city has, got, asked for and used up of that need.
 * @param {HTMLElement} gauges what `needGauges` made @param {{ days: number, flows: ReadonlyArray<import('./goodsTable.js').NeedFlow> }} reading
 */
export function addGoodsTables(gauges, { days, flows }) {
  // Before its first day the city has nothing to say of it.
  if (days === 0) return;
  for (const flow of flows) {
    const gauge = gauges.querySelector(`[data-need="${flow.need}"]`);
    if (!gauge) continue;
    const origins = originBar(flow, periodWords(days));
    if (origins) gauge.querySelector('.need-gauge__bar')?.after(origins);
    gauge.append(goodsTable(flow, periodWords(days)));
  }
}

/** A bar for each need of the city. @param {Parameters<typeof needsMetOf>[0]} needs @returns {HTMLElement} */
export function needGauges(needs) {
  if (needs.food.people === 0) return el('p', 'need-gauge__sentence', 'Personne n’habite encore ici.');
  const list = el('ul', 'need-gauges');
  list.append(...Object.keys(CITY_NEEDS).map((id) => needGauge(id, needs[id])));
  return list;
}
