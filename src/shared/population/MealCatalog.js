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

/** What a well-fed forager brings back in a day: a meal and a half, so that four of them feed a house of six. */
export const FORAGER_DAILY_PORTIONS = 150;

/** Hunger never leaves a forager less than this share of what he brings, in percent: six starving people still bring more than the six of them eat, and can recover. */
export const FORAGING_MIN_WORK_PERCENT = 75;

/** How far from their house people gather, in tiles (Manhattan). */
export const FORAGING_RANGE = 12;

/** The days of meals a house gathers ahead: wild food goes bad, so once it holds that much for everyone nobody gathers more. */
export const FORAGING_DAYS_AHEAD = 2;

/** What days without a meal leave of someone's work, in percent: the last stage reached is in force. */
export const HUNGER_STAGES = Object.freeze([
  Object.freeze({ id: 'fed', fromDays: 0, workPercent: 100 }),
  Object.freeze({ id: 'hungry', fromDays: 3, workPercent: 50 }),
  Object.freeze({ id: 'starving', fromDays: 15, workPercent: 25 }),
]);

/** A founder left this many days without a meal dies, in a game that can be lost: the others lose faith, and the game is over. */
export const STARVATION_DAYS = 30;

/**
 * What people drink. The water a tank filters and hands out is enough for the whole house. Without it, those who gather bring raw water back on the same trip, each for `peoplePerForager`
 * people, from the water in reach (`range`, in tiles, Manhattan): it can make them ill (OutbreakCatalog.js). For the rest they live on the juice of what they eat. Days without enough to
 * drink weigh on the work as those without a meal (HUNGER_STAGES), and never kill.
 */
export const DRINKING = Object.freeze({ peoplePerForager: 6, range: 22 });

/** The type of a piece of raw water on the map. */
export const RAW_WATER_TYPE = 'Water-Piece';

/** What a meal of a food gives to drink, in percent of a day's need: what the catalogs of the goods and of the wild foods say (`juicePercent`), for those that give any. */
export const JUICE_PERCENT = Object.freeze(Object.fromEntries(
  Object.entries({ ...RESOURCE_CATEGORY_PRESENTATION, ...WILD_FOODS }).filter(([, { juicePercent }]) => juicePercent > 0).map(([kind, { juicePercent }]) => [kind, juicePercent])
));

/** Under this many days of meals held, the city's food is shown as tight (FoodAtHandPolicy.js). */
export const FOOD_SAFE_DAYS = 3;

/** The days of hunger a meal makes up for. */
export const DAYS_A_MEAL_ERASES = 3;

/** The dépêche of a founder about to die comes when he has this many days left. */
export const STARVATION_ALERT_DAYS_LEFT = Object.freeze([15, 10, 5, 1]);

/** What the player reads of the city's last day of meals (`mealsOfLastDay`, HouseMealPolicy.js). */
export const CITY_MEAL_WORDS = Object.freeze({
  needed: Object.freeze({ emoji: '🍽️', label: 'Repas nécessaires par jour' }),
  wild: Object.freeze({ emoji: SKILL_CATALOG[FORAGING_SKILL].emoji, label: 'Repas de la cueillette et de la chasse' }),
  market: Object.freeze({ emoji: '🛒', label: 'Repas achetés aux marchés' }),
  missing: Object.freeze({ emoji: '❗', label: 'Repas qui manquent' }),
  kept: Object.freeze({ emoji: '🧺', label: 'Repas de cueillette gardés dans les maisons' }),
});

/** What a house drank on the last day, as the player reads it. */
export const DRINK_WORDS = Object.freeze({
  clean: Object.freeze({ emoji: '🚰', label: 'Eau filtrée' }),
  raw: Object.freeze({ emoji: '💧', label: 'Eau brute, peut rendre malade' }),
  juice: Object.freeze({ emoji: '🍎', label: 'Jus des fruits et légumes' }),
});

/** What the player reads about it. */
export const MEAL_LABELS = Object.freeze({
  fed: 'Bien nourri',
  reserve: 'Paniers entamés',
  fresh: 'Cueillette en réserve',
  foragers: 'Cueillent et chassent',
  lastBrought: 'Rapporté au dernier jour',
  inReach: 'Paniers sauvages à portée',
  nothingInReach: 'Rien en cette saison',
  work: 'Forme au travail',
  days: 'Sans manger',
  drink: 'Boisson',
  thirst: 'Sans boire',
  nothingToDrink: 'Rien à boire',
});
