import { DIGGER_POST, FOUNDER_POSTS } from '../population/FounderPostCatalog.js';
import { LEVEL_FACTORS } from '../population/CityLevelCatalog.js';
import { featOf } from '../population/FeatCatalog.js';
import { CASTLE_RUIN, castlePieceStocks, castleGlbName } from '../editor-catalog/castleRuin.js';
import { getResourceCategoryPresentation } from '../resource-catalog/ResourceCategoryCatalog.js';
import { CASTLE_GRAIN, CASTLE_SITE_KIND, CASTLE_SITE_TYPE, CASTLE_STAGES } from './CastleCatalog.js';
import { SITE_KINDS } from './ConstructionSiteCatalog.js';

/** What the player reads of the abandoned castle, in the dépêche that asks what to do with it, on its own sheet and on its site: blocks of a text of richText.js. */

/** What is found there. @returns {string[]} */
export const castleFinds = () => [
  'Il y a ici de quoi **construire** sans toucher au bois ni à la pierre de la nature.',
  `On y trouve même du **${getResourceCategoryPresentation(CASTLE_GRAIN).label.toLowerCase()}** resté dans un vieux grenier : est-ce encore bon, ou avarié ? Un vieux **puits** semble rempli d’une eau nauséabonde… mais vous avez soif.`,
];

/** The stone and the wood of all its walls. @returns {Record<string, number>} */
function castleGoods() {
  const prefix = `nature-prop:${castleGlbName('')}`;
  const goods = {};
  for (const { assetId } of CASTLE_RUIN.pieces.filter((piece) => piece.assetId.startsWith(prefix))) {
    for (const [good, units] of Object.entries(castlePieceStocks(assetId.slice(prefix.length)))) goods[good] = (goods[good] ?? 0) + units;
  }
  return goods;
}

const figure = (value) => value.toLocaleString('fr-FR', { maximumFractionDigits: 1 });

/** What taking it down gives from end to end, by how many work on it: the fewest, the most, and half-way. @returns {string} a list */
export function castlePace() {
  const { maxBuilders } = SITE_KINDS[CASTLE_SITE_KIND];
  const { count, builders: fewest, supplyMonths, morePercent } = CASTLE_STAGES;
  return [fewest, Math.round((fewest + maxBuilders) / 2), maxBuilders].map((builders) => {
    const share = 1 + ((builders - fewest) * morePercent) / 100;
    const goods = Object.entries(castleGoods()).map(([good, units]) => `**${Math.round(units * share)}** ${getResourceCategoryPresentation(good).label.toLowerCase()}`);
    return `- ${FOUNDER_POSTS[DIGGER_POST].emoji} **À ${builders}** : ${figure((count * fewest) / builders)} mois de travail, **${figure(count * supplyMonths * share)} mois** de vivres et d’eau, ${goods.join(', ')}`;
  }).join('\n');
}

/** What to take it down asks for, and what it gives. @returns {string} */
export function castleWorks() {
  const { emoji, plural } = FOUNDER_POSTS[DIGGER_POST];
  const { count, builders } = CASTLE_STAGES;
  return [
    '## Le déconstruire : palier par palier',
    `- ${emoji} **${builders} ${plural.toLowerCase()} au moins**, des **fondateurs** seulement : en dessous, rien n’avance\n- 🏰 **${count} paliers** : chacun donne à **toute la ville** des vivres et de l’eau, et à vos chantiers de la pierre et du bois\n- ⏳ **Rien avant le premier** : d’ici là, il faut se nourrir autrement`,
    '',
    '## Plus de bras, plus vite et davantage',
    castlePace(),
    '',
    'Mais qui fouille ne **cueille** pas, ne **bâtit** pas et n’**explore** pas.',
  ].join('\n');
}

/** What to keep it gives, later. @returns {string} */
export const castleKeeps = () => [
  '## Le garder : un atout pour plus tard',
  `- ⭐ **Prestige** : un bâtiment remarquable, **+${featOf(CASTLE_SITE_TYPE).points}${LEVEL_FACTORS.feats.unit}** d’${LEVEL_FACTORS.feats.label.toLowerCase()} tant qu’il est debout\n- 🧳 **Tourisme** : un jour, des voyageurs pourraient venir le voir`,
].join('\n');

export const CASTLE_CHANGE_WORDS = 'Gardé, il pourra toujours être déconstruit. Déconstruit, il pourra être gardé **tant qu’aucun mur n’est tombé**, donc avant le premier palier ; ensuite, il ne reviendra **jamais**.';

/** While it is to be taken down and its first stage is not reached. */
export const CASTLE_REGRET_WORDS = '## Encore temps de le garder\nAucun mur n’est tombé. Gardé, son prestige **revient** ; le travail déjà fait est **perdu**.';
