import { RESOURCE_CATEGORY_PRESENTATION } from '../resource-catalog/ResourceCategoryCatalog.js';
import { WILD_FOODS } from '../resource-catalog/WildFoodCatalog.js';
import { SKILL_CATALOG } from './skillCatalog.js';
import { FORAGING_SKILL } from './socialCategoryCatalog.js';

/**
 * The meals of the houses: what a forager brings back, what a house keeps of it, and what days without a meal do to its people. Data only, first values to tune by playing;
 * the rule is HouseMealPolicy.js, and the server's (urbanicompta-rs/urbanicompta-core/src/meals.rs) reads the same figures.
 *
 * Meals are counted in portions, whole numbers, so that both sides find the same figures. A day is a turn: these thresholds do not follow the length of a month.
 */
export const PORTIONS_PER_MEAL = 100;

/**
 * What a well-fed forager brings back in a day, by the difficulty of the game (difficulty.js): two meals, a meal and a half, or only his own. The same for a founder and for a citizen without a job.
 * Out of six founders, three feed everybody at the easy level, four at the medium one, and all six at the hard one. Read it with `foragerPortionsOf` (GatheringPolicy.js).
 */
export const FORAGER_PORTIONS_BY_DIFFICULTY = Object.freeze({ easy: 200, medium: 150, hard: 100, extreme: 100 });

/** Hunger never leaves a forager less than this share of what he brings, in percent: six starving people still bring most of what they eat, and can recover. */
export const FORAGING_MIN_WORK_PERCENT = 75;

/** How far from their house people gather, in tiles (Manhattan). */
export const FORAGING_RANGE = 12;

/** The days of meals a house gathers ahead: wild food goes bad, so once it holds that much for everyone nobody gathers more. */
export const FORAGING_DAYS_AHEAD = 2;

/**
 * The common reserve of wild food a granary keeps (`keepsWildFood`, WildReservePolicy.js): the days of meals for the whole city it takes in at most. The most fragile food keeps that long there
 * (two days, four times over): more would rot before anybody eats it, and strip the trees for nothing.
 */
export const WILD_RESERVE_DAYS = 8;

/** How far back the hunger of someone is read, in days: what counts is how many meals he missed in them, so a house fed by halves stays half hungry, and does not slide into the famine. */
export const HUNGER_WINDOW_DAYS = 10;

/**
 * The degrees of hunger, from the meals missed over `HUNGER_WINDOW_DAYS` days: the last one reached is in force (docs/gameplay/FIRST_STAGES.md, « La faim, puis la famine »).
 * - `workPercent`: what is left of someone's work. The gathering never falls under `FORAGING_MIN_WORK_PERCENT`: it is what gets people out of the famine;
 * - `unfed`: whether he counts among those who do not eat enough, for his health, the prestige and the counts of the city. A slight hunger is only felt at work.
 */
export const HUNGER_STAGES = Object.freeze([
  Object.freeze({ id: 'fed', fromMissed: 0, workPercent: 100, unfed: false, emoji: '🟢', label: 'Bien nourri' }),
  Object.freeze({ id: 'peckish', fromMissed: 2, workPercent: 90, unfed: false, emoji: '🟡', label: 'Petite faim' }),
  Object.freeze({ id: 'hungry', fromMissed: 5, workPercent: 60, unfed: true, emoji: '🟠', label: 'Faim' }),
  Object.freeze({ id: 'veryHungry', fromMissed: 8, workPercent: 30, unfed: true, emoji: '🔴', label: 'Grande faim' }),
  Object.freeze({ id: 'famine', fromMissed: 10, workPercent: 0, unfed: true, emoji: '⚫', label: 'Famine' }),
]);

/** What days without enough to drink leave of someone's work, in percent: the last stage reached is in force. Lighter than the hunger: it is only met in a drought. */
export const THIRST_STAGES = Object.freeze([
  Object.freeze({ id: 'quenched', fromDays: 0, workPercent: 100 }),
  Object.freeze({ id: 'thirsty', fromDays: 5, workPercent: 90 }),
  Object.freeze({ id: 'parched', fromDays: 15, workPercent: 70 }),
]);

/** A founder left this many days without a meal (`DAYS_A_MEAL_ERASES`) dies, in a game that can be lost: the others lose faith, and the game is over. */
export const STARVATION_DAYS = 30;

/**
 * What people drink: the water a tank filters first; without it, raw water, which every house has by itself (no hand to spare, no distance), boiled as far as its fire goes. Raw water often makes
 * people ill, boiled water rarely, filtered water never (OutbreakCatalog.js). Raw water only lacks when the ponds are dry (`pondsDryIn`, ClimateCatalog.js): what is left then is the tank, which draws from the ground, and the juice of the food.
 * Days without enough to drink weigh on the work (THIRST_STAGES), and never kill.
 *
 * What a meal of a food gives to drink, in percent of a day's need: what the catalogs of the goods and of the wild foods say (`juicePercent`), for those that give any.
 */
export const JUICE_PERCENT = Object.freeze(Object.fromEntries(
  Object.entries({ ...RESOURCE_CATEGORY_PRESENTATION, ...WILD_FOODS }).filter(([, { juicePercent }]) => juicePercent > 0).map(([kind, { juicePercent }]) => [kind, juicePercent])
));

/**
 * The days without a meal, which end in a departure or a death, and what a meal makes up for: two of them. Whoever eats a third of his meals or more never gets there, however weak he is; under
 * that he does, slowly.
 */
export const DAYS_A_MEAL_ERASES = 2;

/** The days without enough to drink that a day of drinking makes up for. */
export const DAYS_A_DRINK_ERASES = 3;

/**
 * The fire of a house: the same logs heat it and boil its water (what a person burns is on the house's need, `amountBySeason` and `boiling`, buildingEconomy.js). In autumn and in winter it burns for
 * everybody; the rest of the year only for those who have no filtered water. What a log holds is counted in hundredths of a person's log a day, whole numbers, so that both sides find the same figures.
 *
 * Whoever gathers wood by hand fells wild trees around the house, and brings back what this many people burn that day, whatever the season: enough to begin with, never for a city.
 */
export const PEOPLE_WARMED_BY_A_WOOD_GATHERER = 2;

/** The activity as the player reads it, among the founders' posts and the citizens' free activities. */
export const WOOD_GATHERING_WORDS = Object.freeze({ label: 'Corvée de bois', plural: 'Ramasseurs de bois', emoji: RESOURCE_CATEGORY_PRESENTATION.firewood.emoji });

/** The days in the cold that a day with enough fire makes up for. They are forgotten once the cold season is over. */
export const DAYS_A_FIRE_ERASES = 2;

/** The dépêche of a founder about to die comes when he has this many days left. */
export const STARVATION_ALERT_DAYS_LEFT = Object.freeze([15, 10, 5, 1]);

/** What the player reads of the city's last day of meals (`mealsOfLastDay`, HouseMealPolicy.js). */
export const CITY_MEAL_WORDS = Object.freeze({
  needed: Object.freeze({ emoji: '🍽️', label: 'Repas nécessaires par jour' }),
  wild: Object.freeze({ emoji: SKILL_CATALOG[FORAGING_SKILL].emoji, label: 'Repas de la cueillette et de la chasse' }),
  market: Object.freeze({ emoji: '🛒', label: 'Repas achetés aux marchés' }),
  castle: Object.freeze({ emoji: '🏰', label: 'Repas du vieux grenier du château' }),
  missing: Object.freeze({ emoji: '❗', label: 'Repas qui manquent' }),
  kept: Object.freeze({ emoji: '🧺', label: 'Repas de cueillette gardés dans les maisons' }),
  stored: Object.freeze({ emoji: '🌾', label: 'Repas de cueillette gardés au grenier' }),
});

/** What a house drank on the last day, as the player reads it. */
export const DRINK_WORDS = Object.freeze({
  clean: Object.freeze({ emoji: '🚰', label: 'Eau filtrée' }),
  boiled: Object.freeze({ emoji: '♨️', label: 'Eau bouillie' }),
  raw: Object.freeze({ emoji: '💧', label: 'Eau brute' }),
  juice: Object.freeze({ emoji: '🍎', label: 'Jus des fruits et légumes' }),
});

/** What the player reads about it. */
export const MEAL_LABELS = Object.freeze({
  hunger: 'Faim',
  reserve: 'Paniers entamés',
  fresh: 'Cueillette en réserve',
  foragers: 'Cueillent et chassent',
  lastBrought: 'Rapporté au dernier jour',
  inReach: 'Paniers sauvages à portée',
  nothingInReach: 'Rien en cette saison',
  work: 'Forme au travail',
  weakenedWorkers: 'Absents (faim, soif ou incendie)',
  days: 'Sans manger',
  drink: 'Boisson',
  filteredWater: 'Eau filtrée en réserve',
  fire: 'Bois en réserve',
  woodGatherers: 'Ramassent du bois',
  cold: 'Sans assez de feu',
  thirst: 'Sans boire',
  nothingToDrink: 'Rien à boire',
});
