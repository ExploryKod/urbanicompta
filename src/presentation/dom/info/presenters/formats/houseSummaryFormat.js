/**
 * The Résumé tab of a house, the first of its sheet — pure format: is all well, what happens to the house, the few figures to know, and every need as a percentage, the worst first.
 * It computes no need of its own: the figures are the cards of the Ressources tab (houseInfoFormat.js), the problems the Problèmes tab's.
 */

import { formatEuro } from '../../../../../contexts/accounting/presentation/formatMoney.js';
import { TENT_LEVEL } from '../../../../../shared/building-identity/houseLevel.js';
import { HEALTH_LABELS, HEALTH_SICK_BELOW } from '../../../../../shared/population/HealthFactorCatalog.js';
import { HEALTH_MAX } from '../../../../../shared/population/CitizenCatalog.js';
import { DRINK_WORDS, MEAL_LABELS } from '../../../../../shared/population/MealCatalog.js';
import { SOCIAL_CATEGORY } from '../../../../../shared/population/socialCategoryCatalog.js';
import { houseIsOutsideHealth } from '../../../../../shared/population/workforceQueries.js';
import { getConsumerEntries } from '../../../../../shared/building-catalog/resourceRoleQueries.js';
import { openHouseFile } from '../../../housing/houseFileModal.js';
import { residentialGroupForType } from '../../../shell/ResidentialGroupLabels.js';
import { LABOUR_SIGNS, PEOPLE_SIGNS } from '../../../shell/SignCatalog.js';
import { BUILDING_INFO_TAB_IDS } from '../../buildingInfoTabCatalog.js';
import { formatBuildingSummaryModel, summaryVerdict } from './buildingSummaryFormat.js';
import { filteredWaterText, formatHouseResourcesModel, housePlaces } from './houseInfoFormat.js';
import { formatHouseHistory, formatHouseMoves } from './houseMovesFormat.js';

/** @typedef {import('./buildingSummaryFormat.js').SummaryCard} SummaryCard */

/** Under this share of what it needs, a house is in danger rather than short. */
const DANGER_BELOW = 50;
const UNREAD = '…';
const TONE_ORDER = Object.freeze({ danger: 0, warning: 1, ok: 2 });

const card = (fields) => ({ note: null, tone: 'ok', fill: null, ...fields });

/**
 * Where the people of the house are today, each one counted once (HouseholdPresencePolicy.js): the first figure is how many live there over its places, the others add up to it. Those who live on
 * a fortune are only told in a house that has some. Empty for an empty house.
 * @returns {Array<{ sign: import('../../../shell/SignCatalog.js').Sign, name: string, value: string }>}
 */
export function formatHousePeople(vm) {
  if (!(vm.buildingPop > 0)) return [];
  const { presence } = vm;
  const figure = (sign, count, name = sign.name) => ({ sign, name, value: String(count) });
  return [
    figure(PEOPLE_SIGNS.people, `${presence.people}/${housePlaces(vm)}`),
    figure(PEOPLE_SIGNS.away, presence.away),
    figure(LABOUR_SIGNS.employed, presence.atWork, 'Au travail'),
    figure(LABOUR_SIGNS.unemployed, presence.unemployed),
    figure(LABOUR_SIGNS.onLeave, presence.onLeave),
    ...(presence.living > 0 ? [figure(PEOPLE_SIGNS.living, presence.living)] : []),
    figure(PEOPLE_SIGNS.elderly, presence.elderly),
    figure(PEOPLE_SIGNS.children, presence.children),
  ];
}

/** What the household's people were paid this month: wages, benefits, the founders' pay (the Habitants tab says it person by person). */
function payCard({ buildingPop, residents }) {
  if (buildingPop === 0) return null;
  const facts = { icon: '💶', label: 'Paies et allocations', tabId: BUILDING_INFO_TAB_IDS.residents };
  if (!residents) return card({ ...facts, value: UNREAD });
  const settled = residents.filter((resident) => resident.settled);
  const waiting = residents.length - settled.length;
  if (settled.length === 0) return card({ ...facts, value: UNREAD, note: 'Pas encore réglées ce mois-ci' });
  return card({ ...facts, value: formatEuro(settled.reduce((sum, { amount }) => sum + amount, 0)), note: waiting > 0 ? `${waiting} pas encore réglée${waiting > 1 ? 's' : ''}` : 'Ce mois-ci' });
}

/** The average health of the household. Null for the founders, who stand outside health, and for an empty house. */
function healthCard({ buildingType, buildingPop, houseHealth }) {
  if (houseIsOutsideHealth(buildingType) || buildingPop === 0) return null;
  const facts = { icon: '❤️', label: HEALTH_LABELS.average, tabId: BUILDING_INFO_TAB_IDS.residents };
  if (!houseHealth || houseHealth.average === null) return card({ ...facts, value: UNREAD });
  const { average, sick } = houseHealth;
  return card({
    ...facts,
    value: `${Math.round(average)} / ${HEALTH_MAX}`,
    note: sick > 0 ? `${HEALTH_LABELS.sickCount} : ${sick}` : null,
    tone: average < HEALTH_SICK_BELOW ? 'danger' : sick > 0 ? 'warning' : 'ok',
  });
}

const toneOf = (percent) => (percent < DANGER_BELOW ? 'danger' : percent < 100 ? 'warning' : 'ok');

/** What the house drank on the last day, whatever the water, over what its people need. Null before its first day. */
function drinkCard({ buildingPop, houseMeals }) {
  const table = houseMeals?.table;
  if (!table) return null;
  // A person's day of drinking is 100: the sum over the people is already a percentage of each.
  const { clean, boiled, raw, juice } = table.drank;
  const percent = Math.min(100, Math.floor((clean + boiled + raw + juice) / buildingPop));
  // The waters it drank, the best first; the filtered one alone says what is left of it.
  const waters = ['clean', 'boiled', 'raw'].filter((drink) => table.drank[drink] > 0).map((drink) => DRINK_WORDS[drink].label);
  return card({
    icon: '💧',
    label: MEAL_LABELS.drink,
    value: `${percent} %`,
    percent,
    note: boiled + raw > 0 ? waters.join(' · ') : houseMeals.filteredWater?.units > 0 ? `Réserve : ${filteredWaterText(houseMeals.filteredWater)}` : null,
    tone: raw > 0 && percent === 100 ? 'warning' : toneOf(percent),
    tabId: BUILDING_INFO_TAB_IDS.residents,
  });
}

/** The needs a level asks for, by the name of their card in the Ressources tab. */
function needsAsked(requirements) {
  return new Set(requirements.flatMap(({ kind, category }) => (kind === 'goodsVariety' ? ['goods'] : category ? [category] : [])));
}

/**
 * Every need of the house as a share of what it asks, the worst first. Eating, drinking and what its own level asks for count as problems; what only the next level asks for says so and
 * is none; a service no level near asks for is left to the Ressources tab.
 * @param {import('../../buildingInfoTypes.js').BuildingInfoViewModel} vm
 * @returns {Array<SummaryCard & { percent: number }>}
 */
export function formatHouseNeedCards(vm) {
  if (!(vm.buildingPop > 0)) return [];
  const { tiers } = SOCIAL_CATEGORY[residentialGroupForType(vm.buildingType)];
  const now = needsAsked(tiers[vm.houseLevel].requirements);
  const next = needsAsked(tiers[vm.houseLevel + 1]?.requirements ?? []);
  const meals = new Set(getConsumerEntries(vm.buildingType).filter((entry) => entry.mealByMeal).map((entry) => entry.totalKey));

  const { needs } = formatHouseResourcesModel(vm);
  const read = needs.flatMap((need) => (need.kind === 'services' ? need.details.filter(({ kind }) => now.has(kind) || next.has(kind)) : [need.card]));
  const cards = read
    // Nothing recorded yet, or nothing asked: no share to show.
    .filter(({ percent }) => percent !== null)
    .map(({ kind, icon, label, percent }) => {
      const counts = meals.has(kind) || now.has(kind);
      return card({
        icon,
        label,
        value: `${percent} %`,
        percent,
        note: !counts && next.has(kind) && percent < 100 ? `Pour le niveau ${vm.houseLevel + 1}` : null,
        tone: counts ? toneOf(percent) : 'ok',
        tabId: BUILDING_INFO_TAB_IDS.stocks,
      });
    });
  return [drinkCard(vm), ...cards].filter((entry) => entry !== null).sort((a, b) => TONE_ORDER[a.tone] - TONE_ORDER[b.tone] || a.percent - b.percent);
}

function verdictOf(vm, summary, needs) {
  if (summary.problems.length > 0) return summaryVerdict(summary);
  if (vm.buildingPop === 0) return '🏠 Maison vide';
  const short = needs.filter(({ tone }) => tone !== 'ok').length;
  return short > 0 ? `⚠️ ${short} besoin${short > 1 ? 's' : ''} mal couvert${short > 1 ? 's' : ''}` : summaryVerdict(summary);
}

/** @param {import('../../buildingInfoTypes.js').BuildingInfoViewModel} vm */
export function formatHouseSummaryModel(vm) {
  const summary = formatBuildingSummaryModel(vm, null);
  const needs = formatHouseNeedCards(vm);
  return {
    ...summary,
    verdict: verdictOf(vm, summary, needs),
    people: formatHousePeople(vm),
    cards: [payCard(vm), healthCard(vm), ...summary.cards].filter((entry) => entry !== null),
    needs,
    goods: vm.buildingPop > 0 ? vm.goodsFlows ?? [] : [],
    moves: formatHouseMoves(vm),
    explorers: vm.explorers ?? null,
    equipment: vm.uniqueId && vm.equipmentDesk ? { desk: vm.equipmentDesk, houseId: vm.uniqueId } : null,
    history: formatHouseHistory(vm),
    deed: vm.uniqueId && vm.housingDesk && !houseIsOutsideHealth(vm.buildingType)
      ? { ...(vm.houseLevel === TENT_LEVEL ? { icon: '🏠', label: 'Vraie maison', title: 'la louer ou l’acheter à la place de la tente' } : { icon: '🔑', label: 'Logement', title: 'louée ou achetée, et le prêt' }), open: () => openHouseFile(vm.housingDesk, vm.uniqueId) }
      : null,
  };
}
