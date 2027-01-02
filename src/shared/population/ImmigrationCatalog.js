import { TRADE_CATALOG } from '../trade-catalog/TradeCatalog.js';

/**
 * How people hear of the city and come to live in it (docs/gameplay/IMMIGRATION_AND_PRESTIGE.md): the explorer the player sends out, and the city's prestige. How a group moves in is in
 * HouseMovesCatalog.js. Data only, first values to tune by playing; the rules are PrestigePolicy.js and WelcomeHouseGroups.js, and the server's `immigration.rs` reads the same figures.
 */

/** The explorer, as the player reads him: a founders' post (FounderPostCatalog.js) and an activity of the citizens without a job (FreeActivityCatalog.js). */
export const EXPLORER_WORDS = Object.freeze({ label: 'Explorateur', plural: 'Explorateurs', emoji: '🧭' });

/**
 * An explorer looks for one group after the other, a city for each. A group takes him this many days (turns, whatever the length of a month), so as many meals: he takes along one a day, and eats
 * nothing at home meanwhile. The player says how many groups he prepares for, up to the most below: his bag takes a meal a day off his house's table (HouseMealPolicy.js), and he leaves when he is
 * told to (ExpeditionPolicy.js).
 */
export const EXPEDITION_MEALS_PER_GROUP = 2;
export const EXPEDITION_MAX_GROUPS = 3;

/** He reaches a city this many days after he left home, or the city before. */
export const EXPEDITION_REACH_DAYS = 1;

/** What the city pays his household for a journey, however many groups he looks for, in euros, when he leaves. */
export const EXPEDITION_PAY = 10;

/** The cities he goes to, one after the other: those of the region the city can trade with. */
export const EXPLORER_DESTINATIONS = Object.freeze(TRADE_CATALOG.map(({ cityId }) => cityId));

/**
 * The levels of the city's prestige, the first being 1; below it the city is unknown and nobody comes by himself. A level holds as long as the city has `enough` of its assets and all its minimums, and those of the
 * levels before it. So a city is known for what it is good at, whatever it is: a poor one may be, or a small one, but not an empty nor a starving one. The server judges it (`prestige_of`, immigration.rs).
 * - `asks`: the assets, a threshold for each factor (their words are `LEVEL_FACTORS`, CityLevelCatalog.js): the inhabitants, the cities the hamlet really trades with (goods sold or bought within the last
 *   year), how the settlers live, in percent (`realHomes`: the share of them who do not sleep in a tent), and the points of its feats (FeatCatalog.js);
 * - `floors`: the minimums, always asked for, whatever the assets;
 * - `everyDays`: a group decides to come by itself every so many days;
 * - `waitingGroups`: how many groups may wait for a house to be built when every house is taken;
 * - `wealthyEvery`: one group out of so many that come by themselves is already rich (none at 0), when an empty real house can be bought where everything is there for it to reach `WEALTHY_HOME_LEVEL`;
 * - `nestEgg`: what each newcomer brings from abroad, in euros, to live on until the first pay: a city with a better name draws people who have more.
 */
export const PRESTIGE_LEVELS = Object.freeze([
  {
    label: 'On en parle', enough: 3, floors: { inhabitants: 18, food: 40 }, everyDays: 10, waitingGroups: 0, wealthyEvery: 0, nestEgg: 12,
    asks: { inhabitants: 24, feats: 20, partners: 1, food: 60, health: 55, jobs: 40, homes: 15, realHomes: 20 },
  },
  {
    label: 'Connue', enough: 3, floors: { inhabitants: 30, food: 40 }, everyDays: 6, waitingGroups: 0, wealthyEvery: 0, nestEgg: 16,
    asks: { inhabitants: 48, feats: 30, partners: 2, food: 70, health: 60, jobs: 50, homes: 20, realHomes: 30 },
  },
  {
    label: 'Réputée', enough: 3, floors: { inhabitants: 54, food: 50 }, everyDays: 4, waitingGroups: 0, wealthyEvery: 0, nestEgg: 24,
    asks: { inhabitants: 90, feats: 40, partners: 3, food: 80, health: 65, jobs: 60, homes: 30, realHomes: 45 },
  },
  {
    label: 'Attirante', enough: 3, floors: { inhabitants: 90, food: 50 }, everyDays: 3, waitingGroups: 3, wealthyEvery: 10, nestEgg: 32,
    asks: { inhabitants: 150, feats: 60, partners: 4, food: 85, health: 70, jobs: 70, homes: 40, realHomes: 60 },
  },
  {
    label: 'Recherchée', enough: 3, floors: { inhabitants: 144, food: 60 }, everyDays: 2, waitingGroups: 6, wealthyEvery: 7, nestEgg: 40,
    asks: { inhabitants: 240, feats: 80, partners: 5, food: 90, health: 75, jobs: 80, homes: 50, realHomes: 75 },
  },
  {
    label: 'Convoitée', enough: 3, floors: { inhabitants: 210, food: 60 }, everyDays: 1, waitingGroups: 10, wealthyEvery: 4, nestEgg: 48,
    asks: { inhabitants: 360, feats: 100, partners: 6, food: 95, health: 80, jobs: 90, homes: 65, realHomes: 90 },
  },
].map((level) => Object.freeze({ ...level, asks: Object.freeze(level.asks), floors: Object.freeze(level.floors) })));

/** What each newcomer brings to a city nobody has heard of (level 0), in euros: just what a month asks, the wage a trade starts at (`START_WAGE_BASE`, LabourMarketCatalog.js). */
export const UNKNOWN_CITY_NEST_EGG = 8;

/** What a group that comes already rich brings from abroad, in euros. Under the second figure (its account and its savings together) it cannot wait any longer for what it came for. */
export const WEALTHY_FORTUNE = 1500;
export const WEALTHY_FLOOR = 100;

/** The rich take only the noble trades: those a house grants from this level on. Until then they live on their fortune, with no benefit. */
export const WEALTHY_HOME_LEVEL = 3;

/** How far around an empty house, in tiles, its future comfort is read on the houses where somebody lives. */
export const WEALTHY_NEIGHBOURHOOD = 8;

/** What the player reads of a city nobody has heard of. */
export const UNKNOWN_CITY_LABEL = 'Inconnue';

/** Who told a group of the city, and what the player reads of it. */
export const BOOKING_ORIGINS = Object.freeze({
  explorer: Object.freeze({ emoji: '🧭', words: 'convaincus par l’explorateur' }),
  renown: Object.freeze({ emoji: '⭐', words: 'attirés par le prestige de la ville' }),
  wealth: Object.freeze({ emoji: '💎', words: 'déjà riches, attirés par le prestige de la ville : ils achètent leur maison' }),
});

/** Why an explorer at home does not leave. */
export const EXPEDITION_WAITS = Object.freeze({
  home: 'aucune maison n’a de place à proposer',
  food: 'son sac n’est pas encore plein',
  order: 'il attend votre ordre',
  money: 'le Trésor ne peut pas le payer',
});
