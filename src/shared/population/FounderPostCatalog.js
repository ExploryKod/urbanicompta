import { FIRST_HOUSES_SKILL, FORAGING_SKILL, SOCIAL_CATEGORY } from './socialCategoryCatalog.js';
import { SKILL_CATALOG } from './skillCatalog.js';
import { EXPLORER_WORDS } from './ImmigrationCatalog.js';
import { WOOD_GATHERING_WORDS } from './MealCatalog.js';

/**
 * What the founders of a hamlet can be put to (the Travail screen, their own tab). These are not posts of the labour market: no building asks for them, nobody is
 * paid a wage for them, and an empty one is no vacancy. The player shares the founders out over them with the same priority boxes and open posts as a workplace
 * (FounderPostPolicy.js), kept with the rest of the hamlet's staffing plan.
 *
 * `priority` is the box a post is in until the player moves it, `limit` how many founders it takes until he changes it (null: all of them): a new game has every founder gathering
 * and hunting. `seats` is how many can hold it, all of them when it says nothing. Whoever finds no other post gathers.
 *
 * The explorer's is for one journey: none until the player asks for one, in the first box, so that one of them leaves the rest at once; when he is home the post closes, and he takes back what he did
 * (src/composition/houseMoves.js).
 *
 * The diggers take the abandoned castle down, stage by stage (CastleCatalog.js), and nobody else does: none until the player opens their posts, in the first box. The post is there only as long as the castle is
 * being taken down; it closes with the works, and its founders take back what they did.
 *
 * The founders can also hold the free posts of the workplaces whose trade one of them has (founderWorkplaces.js), one post of theirs by type of building (`founderWorkPost`). They are not paid for it, and
 * do it as long as they eat and drink enough. None is open until the player says so (`FOUNDER_WORK`): in the first box, so that opening one takes a founder from the gathering at once.
 */
export const TAX_COLLECTOR_POST = 'founder-collector';
export const FORAGER_POST = 'founder-forager';
export const WOOD_GATHERER_POST = 'founder-wood';

export const BUILDER_POST = 'founder-builder';
export const EXPLORER_POST = 'founder-explorer';
export const DIGGER_POST = 'founder-digger';

export const FOUNDER_POSTS = Object.freeze({
  [FORAGER_POST]: Object.freeze({ label: SKILL_CATALOG[FORAGING_SKILL].label, plural: 'Chasseurs-cueilleurs', emoji: SKILL_CATALOG[FORAGING_SKILL].emoji, detail: 'Nourrit les fondateurs, avec la nourriture sauvage', priority: 1, limit: null }),
  [WOOD_GATHERER_POST]: Object.freeze({ ...WOOD_GATHERING_WORDS, detail: 'Chauffe les fondateurs et bout leur eau, avec le bois des arbres sauvages', priority: 3, limit: null }),
  [BUILDER_POST]: Object.freeze({ label: SKILL_CATALOG[FIRST_HOUSES_SKILL].label, plural: 'Bâtisseurs-amateurs', emoji: SKILL_CATALOG[FIRST_HOUSES_SKILL].emoji, detail: 'Bâtit gratuitement les tentes et le niveau 0 ; sans personne, l’entreprise s’en charge', priority: 3, limit: null }),
  [TAX_COLLECTOR_POST]: Object.freeze({ label: 'Percepteur', plural: 'Percepteurs', emoji: '🧾', detail: 'Sans lui, ni impôts, ni cotisations, ni allocations', priority: 3, limit: null }),
  [EXPLORER_POST]: Object.freeze({ ...EXPLORER_WORDS, detail: 'Part chercher de nouveaux habitants, payé par la ville', priority: 1, limit: 0, seats: 1 }),
  [DIGGER_POST]: Object.freeze({ label: 'Fouilleur', plural: 'Fouilleurs', emoji: '⛏️', detail: 'Vide et démonte le château : vivres, eau, pierre et bois, palier par palier', priority: 1, limit: 0 }),
});

/** What the name of a founders' post in a workplace begins with, before the type of the building. */
export const FOUNDER_WORK_PREFIX = 'founder-work:';
export const FOUNDER_WORK = Object.freeze({ priority: 1, limit: 0 });

/** @param {string} buildingType @returns {string} the founders' post in this type of workplace */
export const founderWorkPost = (buildingType) => `${FOUNDER_WORK_PREFIX}${buildingType}`;

/** @param {string} post @returns {string | null} the type of workplace a founders' post is in; null for those of their own (`FOUNDER_POSTS`) */
export const workplaceOfPost = (post) => (post.startsWith(FOUNDER_WORK_PREFIX) ? post.slice(FOUNDER_WORK_PREFIX.length) : null);

/** The most founders one post can hold: all those a hamlet can have. */
export const FOUNDER_POST_SEATS = SOCIAL_CATEGORY.administrators.tiers[1].maxPopulation;
