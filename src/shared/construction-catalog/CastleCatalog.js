import { CASTLE_RUBBLE_TYPE, CASTLE_RUIN_TYPE } from '../editor-catalog/castleRuin.js';

/**
 * What the abandoned castle of the story is worth to the city, and the choice the player makes of it, on the first day or any day after: to take it down, or to keep it. Data only, first values to
 * tune by playing; the rule is the server's (urbanicompta-rs/urbanicompta-core/src/castle.rs), which reads the same figures. What each piece holds is in castleRuin.js.
 *
 * It is a resource now against one for later. Taken down, it feeds the whole city and gives it to drink from the day of the decision: an old granary and an old well, for `CASTLE_SUPPLY_MONTHS` months. The water
 * is bad: it makes some people ill in every house that drinks it. Kept, it is the greatest feat of a young city (FeatCatalog.js), so a prestige that comes sooner.
 */

/** The lines of the journal that hold the choice (informative, no money): the day it was made is the line's. */
export const CASTLE_DISMANTLED_TYPE = 'info_castle_dismantled';
export const CASTLE_KEPT_TYPE = 'info_castle_kept';

/** The kind of site that takes it down (SITE_KINDS), and the building type the site bears. */
export const CASTLE_SITE_KIND = 'dismantling';
export const CASTLE_SITE_TYPE = CASTLE_RUIN_TYPE;

/** The points of work a piece takes to come down: six days of a well-fed builder. */
export const CASTLE_WORK_PER_PIECE = 600;

/** What a piece becomes once it is down: the builders take its stones and its beams before those of the nature, however far. */
export const CASTLE_PIECE_LEAVES = CASTLE_RUBBLE_TYPE;

/** How long the city lives on what the castle holds, and what they eat there. */
export const CASTLE_SUPPLY_MONTHS = 6;
export const CASTLE_GRAIN = 'wheat';

/** The dépêche that says the stores run out comes this many months before the end: time to gather again. */
export const CASTLE_STORES_WARNING_MONTHS = 1;

/** Those the water of the well makes ill (OutbreakCatalog.js) in each house that drinks it, so many months after the decision (filtered water spares a house); never the same people twice while there are others. */
export const CASTLE_ILLNESSES = Object.freeze([
  Object.freeze({ afterMonths: 1, illness: 'dysentery', people: 2 }),
  Object.freeze({ afterMonths: 3, illness: 'dysentery', people: 2 }),
]);
