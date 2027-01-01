/**
 * Where what the city uses up comes from, by need (the coloured bar under each need, originBar.js): the food by who brings it, the water by how it is drunk, the logs by who made them.
 * The colours are told apart by a colour-blind eye too (Okabe and Ito's palette). Data, and the reading of the catalog that files a good under its origin.
 */
import { buildingCatalog } from '../building-catalog/buildingCatalog.js';
import { getResourceRoles, typesHoldingRole } from '../building-catalog/resourceRoleQueries.js';
import { FIREWOOD_MAKER } from '../construction-catalog/ConstructionSiteCatalog.js';
import { WILD_FOODS } from '../resource-catalog/WildFoodCatalog.js';
import { DRINK_WORDS, WOOD_GATHERING_WORDS } from './MealCatalog.js';

const origin = (emoji, label, color) => Object.freeze({ emoji, label, color });

export const NEED_ORIGINS = Object.freeze({
  food: Object.freeze({
    crops: origin('🌾', 'Fermes', '#e69f00'),
    livestock: origin('🐄', 'Élevages', '#cc79a7'),
    cooked: origin('🥖', 'Plats préparés', '#f0e442'),
    hunting: origin('🏹', 'Chasse', '#d55e00'),
    fishing: origin('🎣', 'Pêche', '#0072b2'),
    gathering: origin('🧺', 'Cueillette', '#009e73'),
  }),
  water: Object.freeze({
    clean: origin(DRINK_WORDS.clean.emoji, DRINK_WORDS.clean.label, '#0072b2'),
    boiled: origin(DRINK_WORDS.boiled.emoji, DRINK_WORDS.boiled.label, '#e69f00'),
    raw: origin(DRINK_WORDS.raw.emoji, DRINK_WORDS.raw.label, '#56b4e9'),
    juice: origin(DRINK_WORDS.juice.emoji, DRINK_WORDS.juice.label, '#009e73'),
  }),
  heat: Object.freeze({
    maker: origin('🔥', buildingCatalog[FIREWOOD_MAKER].displayName, '#e69f00'),
    byHand: origin(WOOD_GATHERING_WORDS.emoji, WOOD_GATHERING_WORDS.label, '#009e73'),
  }),
});

/** The wild foods that are not picked. */
const CAUGHT = Object.freeze({ game: 'hunting', fish: 'fishing' });

/** @param {string} food @returns {keyof typeof NEED_ORIGINS.food} */
export function foodOriginOf(food) {
  if (Object.hasOwn(WILD_FOODS, food)) return CAUGHT[food] ?? 'gathering';
  const maker = typesHoldingRole('producer', [food])[0];
  if (!maker) throw new Error(`[needs] no building of the catalog makes "${food}": its origin is not known`);
  if (buildingCatalog[maker].construction.category !== 'farms') return 'cooked';
  // A field asks for nothing, an animal is fed.
  return getResourceRoles(maker).some(({ role, categories, inputs }) => role === 'producer' && categories.includes(food) && inputs?.length > 0) ? 'livestock' : 'crops';
}
