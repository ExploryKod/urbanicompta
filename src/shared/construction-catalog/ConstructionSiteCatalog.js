import { CASTLE_PIECE_COUNT } from '../editor-catalog/castleRuin.js';
import { FIRST_HOUSES_SKILL } from '../population/socialCategoryCatalog.js';
import { CASTLE_PIECE_LEAVES, CASTLE_SITE_KIND, CASTLE_SITE_TYPE, CASTLE_STAGES, CASTLE_STAGE_WORK } from './CastleCatalog.js';

/**
 * The construction sites: who builds what, how long it takes and with which goods. Data only, first values to tune by playing; every delay and amount of a site is
 * here and nowhere else. The rule is SiteWorkPolicy.js, and the server's (urbanicompta-rs/urbanicompta-core/src/sites.rs) reads the same figures from the exported catalogs.
 *
 * Work is counted in points, whole numbers, so that both sides find the same figures.
 */

/** The points of work a well-fed builder gives in a day. The founders' hunger leaves a share of it (MealCatalog.js). */
export const BUILDER_DAILY_WORK = 100;

/** The points of work it takes a builder to bring one unit of a good to the site: fetching wood and stone is part of the building time. A day's work: a builder is seen bringing one a day. */
export const HAUL_WORK_PER_UNIT = 100;

/** The priority boxes a site can be put in, the first served first, as the workplaces'; and the one it is in until the player moves it. */
export const SITE_PRIORITY_BOXES = 5;
export const DEFAULT_SITE_PRIORITY = 3;

/** How far from the site its builders cut wood and pick up stone on the map, in tiles (Manhattan). Beyond, the goods are bought, from who makes them or from a warehouse. */
export const SITE_GATHERING_RANGE = 12;

/** What a unit taken from the map is worth in the city's books, in euros (it costs no money): the value it brings to the building. Only what is found on the map is here: planks are always bought. */
export const SITE_GOOD_VALUES = Object.freeze({ wood: 1, rock: 1 });

/** The works anybody of the trade can do. */
const SIMPLE_WORKS = Object.freeze({
  maxBuilders: 4,
  work: 400,
  workPerTile: 100,
  goods: Object.freeze({}),
  goodsPerTile: Object.freeze({ wood: 1, rock: 1 }),
  monthlyRate: 14,
});

/**
 * The kinds of site. `skills`: a builder must hold one of them (each belongs to one social category), and those who hold different ones work together. `maxBuilders`: the most that can work there on a day. `work`: the points of
 * building, `workPerTile` more for each tile of the footprint. `goods` and `goodsPerTile`: the same for the goods.
 *
 * `monthlyRate`: what the company bills the city for a builder's month of work, in euros, on top of the price of the building; its wages come out of it.
 *
 * `tent`: put up by the founders and those of the free time only, with what they have: two well-fed founders take two days. It costs nothing.
 * `house`: the real house that takes the place of a tent, by paid builders only: 8 units to bring (800 points) and 5200 to build, sixty builder's days, ten for a crew of six. It is the one
 * kind that takes planks: they are made in the city (TIMBER_CHAIN), from the time its people live in tents.
 * `dismantling`: the one that builds nothing. It takes the abandoned castle down (`bringsDown`), stage by stage (CASTLE_STAGES): at each, some of its pieces become what it `leaves`, for the other sites to use. Only the founders put to dig work on it (DIGGER_POST, FounderPostCatalog.js), never those who build.
 */
export const SITE_KINDS = Object.freeze({
  tent: Object.freeze({
    skills: Object.freeze([FIRST_HOUSES_SKILL]),
    maxBuilders: 6,
    work: 400,
    workPerTile: 0,
    goods: Object.freeze({}),
    goodsPerTile: Object.freeze({}),
    monthlyRate: 0,
  }),
  house: Object.freeze({
    skills: Object.freeze(['construction-simple']),
    maxBuilders: 6,
    work: 5200,
    workPerTile: 0,
    goods: Object.freeze({ plank: 6, rock: 2 }),
    goodsPerTile: Object.freeze({}),
    monthlyRate: 14,
  }),
  // The builders' yard: fences and a few stones. The founders can set up the first one.
  yard: Object.freeze({
    skills: Object.freeze([FIRST_HOUSES_SKILL, 'construction-simple']),
    maxBuilders: 6,
    work: 200,
    workPerTile: 0,
    goods: Object.freeze({ wood: 6, rock: 2 }),
    goodsPerTile: Object.freeze({}),
    monthlyRate: 14,
  }),
  simple: Object.freeze({ skills: Object.freeze(['construction-simple']), ...SIMPLE_WORKS }),
  // The workplaces of level 0, those the people of a tent can work in: the same works, that the founders can do too, as many as the player wants. Their time is the limit: a founder who
  // collects the taxes builds nothing.
  vital: Object.freeze({ skills: Object.freeze([FIRST_HOUSES_SKILL, 'construction-simple']), ...SIMPLE_WORKS }),
  large: Object.freeze({
    skills: Object.freeze(['btp']),
    maxBuilders: 8,
    work: 1200,
    workPerTile: 200,
    goods: Object.freeze({}),
    goodsPerTile: Object.freeze({ wood: 1, rock: 3 }),
    monthlyRate: 20,
  }),
  [CASTLE_SITE_KIND]: Object.freeze({
    skills: Object.freeze([FIRST_HOUSES_SKILL]),
    maxBuilders: 6,
    work: CASTLE_STAGES.count * CASTLE_STAGE_WORK,
    workPerTile: 0,
    goods: Object.freeze({}),
    goodsPerTile: Object.freeze({}),
    monthlyRate: 0,
    bringsDown: Object.freeze({ ...CASTLE_STAGES, type: CASTLE_SITE_TYPE, pieces: CASTLE_PIECE_COUNT, leaves: CASTLE_PIECE_LEAVES }),
  }),
});

/** The kind of site of a building, by the category of its catalog entry. `null`: it is put up at once, with no site (a road, a piece of decoration). */
export const SITE_KIND_BY_CATEGORY = Object.freeze({
  houses: 'simple',
  farms: 'vital',
  markets: 'simple',
  industry: 'simple',
  public: 'simple',
  decoration: null,
  infrastructure: null,
  nature: null,
  zones: null,
});

/** The kind of a site that turns a tent into a real house. */
export const HOUSE_SITE_KIND = 'house';
/** The kind of a site the first inhabitants live on: put up for nothing by those who have no trade. */
export const TENT_SITE_KIND = 'tent';

/** The buildings that are not of their category's kind: the founders' camp, set up at once, the houses, which begin as tents, the builders' yard, that the founders can build too, and the big works. */
export const SITE_KIND_BY_TYPE = Object.freeze({
  'House-Mayor': null,
  'House-Red': 'tent',
  'House-Blue': 'tent',
  'House-Purple': 'tent',
  BuildersYard: 'yard',
  WaterTank: 'vital',
  'Windmill-001': 'vital',
  'Market-Stall-Red': 'vital',
  Lumberjack: 'vital',
  'Lumberjack-Industry': 'vital',
  Sawmill: 'vital',
  CoalPlant: 'large',
  PetrolPlant: 'large',
  NuclearPlant: 'large',
  Hospital: 'large',
  Theatre: 'large',
  Cinema: 'large',
  CentralBank: 'large',
  TradeWarehouse: 'large',
  [CASTLE_SITE_TYPE]: CASTLE_SITE_KIND,
});

/**
 * The upkeep of the city's buildings, done by the construction companies: how much of it one of their workers does in a month, in euros, and the trade hired for it. It must stay above what such a
 * worker costs (wage and contributions). What no worker is there to do goes to craftsmen from outside, and the money leaves the city (docs/gameplay/PLAN_CITY_ECONOMY.plan.md). A first value.
 */
export const YARD_UPKEEP = Object.freeze({ skill: 'construction-simple', eurosPerWorker: 15 });

/** What filters the water. */
export const FIRST_TANK = 'WaterTank';

/** The first food a city produces, sells and keeps, in the order it is built: the field, the market, the granary. */
export const FIRST_CHAIN = Object.freeze({ field: 'Farm-Wheat', market: 'Market-Stall-Red', granary: 'Windmill-001' });

/** What makes the planks of the real houses, in the order it is built: who fells the trees, then who saws them. The builders come after (docs/gameplay/TENTS_AND_HOUSES.md). */
export const TIMBER_CHAIN = Object.freeze({ logs: 'Lumberjack-Industry', planks: 'Sawmill' });

/** Who splits the firewood that heats the homes, tents included, and boils their water. */
export const FIREWOOD_MAKER = 'Lumberjack';

/** Who makes what the houses are equipped with (EquipmentCatalog.js). */
export const EQUIPMENT_MAKER = 'Factory-Equipment';

/**
 * The first workplaces of a city, each after what it needs to exist: the yard that builds the others, the water, the food, then the planks of the real houses. The dépêches and the
 * construction bar follow this order.
 * @type {ReadonlyArray<string>}
 */
export const FIRST_WORKPLACES = Object.freeze([
  ...Object.keys(SITE_KIND_BY_TYPE).filter((type) => SITE_KIND_BY_TYPE[type] === 'yard'), FIRST_TANK, ...Object.values(FIRST_CHAIN), ...Object.values(TIMBER_CHAIN),
]);

/** Why a site did not move on the last day played. */
export const SITE_WAITS = Object.freeze({
  builders: 'builders',
  goods: 'goods',
  money: 'money',
});
