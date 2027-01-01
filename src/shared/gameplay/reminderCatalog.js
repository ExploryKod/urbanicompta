import { getBuildingDefinition } from '../building-catalog/buildingCatalog.js';
import { LAND_USES } from '../land-catalog/LandUseCatalog.js';
import { getSkillDisplay } from '../population/skillCatalog.js';
import { FOUNDER_POSTS, TAX_COLLECTOR_POST } from '../population/FounderPostCatalog.js';
import { OWNER_SKILL } from '../population/socialCategoryCatalog.js';

const { singular: FOREST, crop: FOREST_CROP } = LAND_USES.forest;
/** Under this many months of wood left on the map, the player is warned: what a tree planted today takes to give its own. */
const WOOD_WARNING_MONTHS = FOREST_CROP.stages.plant.months;

/**
 * The short reminders the game shows as circles while their cause lasts (see AlertCircles.js): each rule reads the facts of the city
 * (`ReminderFacts`, gathered by composition/reminderFacts.js) and says its words. A reminder shows while its `when` is true and goes by itself when
 * the player has settled the cause, so a new reminder is one more entry here. Names and skills come from the catalogs; the sentences are narrative.
 *
 * A reminder says what is wrong, never what is going well: while the player does what the game guided them to do (picking the mayor's house to place
 * it, or having placed it), nothing is said.
 *
 * @typedef {{
 *   openingOver: boolean,
 *   ownerHousePlaced: boolean,
 *   placingOwnerHouse: boolean,
 *   ownerHouseHasResidents: boolean,
 *   otherHousesPlaced: boolean,
 *   rentDebtors: number,
 *   rentDebtTotal: number,
 *   woodMonthsLeft: number | null,
 *   chainGaps: import('../building-catalog/chainGapQueries.js').ChainGap[],
 * }} ReminderFacts `openingOver`: the game's opening (the dépêches that guide the player) is over; `placingOwnerHouse`: the owner's house is the tool in hand;
 *   `chainGaps`: the links missing from the supply chain, but for the one the tool in hand would close
 * @typedef {{ euro: (amount: number) => string }} ReminderWords the money's words, given by the screen
 */

const mayorHouse = () => getBuildingDefinition('House-Mayor').displayName;

/** The two ends of a missing link, by their names in the catalog. @param {import('../building-catalog/chainGapQueries.js').ChainGap} gap */
const endsOf = ({ type, lacking }) => ({
  here: `« ${getBuildingDefinition(type).displayName} »`,
  missing: lacking.map((one) => `« ${getBuildingDefinition(one).displayName} »`).join(' ou '),
});

/**
 * A link missing from the supply chain, in one sentence.
 * @param {import('../building-catalog/chainGapQueries.js').ChainGap} gap
 * @param {{ afterLoss?: boolean }} [options] `afterLoss`: said of what a demolition would leave
 */
export function chainGapText(gap, { afterLoss = false } = {}) {
  const { here, missing } = endsOf(gap);
  const lacks = afterLoss ? 'n’aura plus de' : 'n’a pas de';
  return gap.gap === 'no-hub' ? `${here} achète aux champs mais ${lacks} ${missing} : pas de réserve entre deux récoltes.` : `${here} ${lacks} ${missing} pour vendre ce qu’il garde.`;
}

/** The same, said before the building is placed: what will be needed besides. @param {import('../building-catalog/chainGapQueries.js').ChainGap} gap */
export function chainGapAdvice(gap) {
  const { here, missing } = endsOf(gap);
  return gap.gap === 'no-hub' ? `${here} achète aux champs ; pour une réserve entre deux récoltes, prévoyez aussi ${missing}.` : `Prévoyez aussi ${missing}, pour vendre ce que garde ${here}.`;
}

/**
 * `title` and `icon`: the circle's; `text`: what its card says.
 * @type {ReadonlyArray<{ id: string, title: string, icon: string, when: (facts: ReminderFacts) => boolean, text: (facts: ReminderFacts, words: ReminderWords) => string }>}
 */
export const REMINDERS = Object.freeze([
  {
    id: 'place-mayor-house',
    title: 'Campement à placer',
    icon: '/icons/map-pin-house.svg',
    // Only when the player has let the guidance go: the opening is over, the house is not placed, and it is not in hand to be placed.
    when: (facts) => facts.openingOver && !facts.ownerHousePlaced && !facts.placingOwnerHouse,
    text: () => `Placez le campement (${mayorHouse()}) : sans lui, aucune autre maison ne peut être construite.`,
  },
  {
    id: 'house-the-mayor',
    title: 'Campement vide',
    icon: '/icons/map-pin-house.svg',
    // Right after it is placed the house is empty, which is normal: it is a problem once other houses stand and it still has no residents.
    when: (facts) => facts.ownerHousePlaced && facts.otherHousesPlaced && !facts.ownerHouseHasResidents,
    text: () => `Le campement (${mayorHouse()}) attend ses habitants : sans ${getSkillDisplay(OWNER_SKILL).label.toLowerCase()} ni ${FOUNDER_POSTS[TAX_COLLECTOR_POST].label.toLowerCase()}, ni loyers ni impôts.`,
  },
  {
    id: 'chain-gap',
    title: 'Chaîne incomplète',
    icon: '/icons/package.svg',
    when: (facts) => facts.openingOver && facts.chainGaps.length > 0,
    text: (facts) => facts.chainGaps.map((gap) => chainGapText(gap)).join(' '),
  },
  {
    id: 'wood-running-out',
    title: 'Bois bientôt épuisé',
    icon: '/icons/triangle-exclamation-point.svg',
    when: (facts) => facts.openingOver && facts.woodMonthsLeft !== null && facts.woodMonthsLeft < WOOD_WARNING_MONTHS,
    text: (facts) => `${facts.woodMonthsLeft === 0 ? 'Il ne reste presque plus d’arbres' : `Les arbres de la carte tiennent encore ${facts.woodMonthsLeft} mois`}. Un arbre planté met ${WOOD_WARNING_MONTHS} mois à pousser : réservez des parcelles de ${FOREST}.`,
  },
  {
    id: 'rent-debt',
    title: 'Loyers impayés',
    icon: '/icons/receipt-euro.svg',
    when: (facts) => facts.rentDebtors > 0,
    text: (facts, words) => `${facts.rentDebtors} ${facts.rentDebtors > 1 ? 'maisons doivent' : 'maison doit'} un loyer aux ${mayorHouse().toLowerCase()} (${words.euro(facts.rentDebtTotal)} en tout).`,
  },
]);

/**
 * @param {ReminderFacts} facts
 * @param {ReminderWords} words
 * @returns {Array<{ id: string, title: string, icon: string, text: string }>} the reminders that hold now, in the catalog's order
 */
export function remindersFor(facts, words) {
  return REMINDERS.filter((reminder) => reminder.when(facts)).map(({ id, title, icon, text }) => ({ id, title, icon, text: text(facts, words) }));
}
