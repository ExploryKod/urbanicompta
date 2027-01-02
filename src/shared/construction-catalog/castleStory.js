import { BUILDER_POST, FOUNDER_POSTS } from '../population/FounderPostCatalog.js';
import { LEVEL_FACTORS } from '../population/CityLevelCatalog.js';
import { featOf } from '../population/FeatCatalog.js';
import { getResourceCategoryPresentation } from '../resource-catalog/ResourceCategoryCatalog.js';
import { CASTLE_GRAIN, CASTLE_SITE_KIND, CASTLE_SITE_TYPE, CASTLE_SUPPLY_MONTHS } from './CastleCatalog.js';
import { SITE_KINDS } from './ConstructionSiteCatalog.js';

/** What the player reads of the abandoned castle, in the dépêche that asks what to do with it and on its own sheet: blocks of a text of richText.js. */

/** What is found there. @returns {string[]} */
export const castleFinds = () => [
  'Il y a ici de quoi **construire** sans toucher au bois ni à la pierre de la nature.',
  `On y trouve même du **${getResourceCategoryPresentation(CASTLE_GRAIN).label.toLowerCase()}** resté dans un vieux grenier : est-ce encore bon, ou avarié ? Un vieux **puits** semble rempli d’une eau nauséabonde… mais vous avez soif.`,
];

/** What to take it down asks for, and what it gives. @returns {string} */
export function castleWorks() {
  const { emoji, plural } = FOUNDER_POSTS[BUILDER_POST];
  return [
    '## Le déconstruire : tout, tout de suite',
    'Une chose est sûre : vous aurez besoin de **bras**, c’est un long chantier.',
    `- ${emoji} **${plural}** : jusqu’à **${SITE_KINDS[CASTLE_SITE_KIND].maxBuilders}** à la fois\n- 🏰 **${CASTLE_SUPPLY_MONTHS} mois** de vivres et d’eau pour **toute la ville**, dès votre décision`,
  ].join('\n');
}

/** What to keep it gives, later. @returns {string} */
export const castleKeeps = () => [
  '## Le garder : un atout pour plus tard',
  `- ⭐ **Prestige** : un bâtiment remarquable, **+${featOf(CASTLE_SITE_TYPE).points}${LEVEL_FACTORS.feats.unit}** d’${LEVEL_FACTORS.feats.label.toLowerCase()} tant qu’il est debout\n- 🧳 **Tourisme** : un jour, des voyageurs pourraient venir le voir`,
].join('\n');

export const CASTLE_CHANGE_WORDS = 'Gardé, il pourra toujours être déconstruit. Déconstruit, il ne reviendra **jamais**.';
