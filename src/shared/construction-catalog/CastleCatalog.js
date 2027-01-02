import { CASTLE_RUBBLE_TYPE, CASTLE_RUIN_TYPE } from '../editor-catalog/castleRuin.js';

/**
 * What the abandoned castle of the story is worth to the city, and the choice the player makes of it, on the first day or any day after: to take it down, or to keep it. Data only, first values to
 * tune by playing; the rule is the server's (urbanicompta-rs/urbanicompta-core/src/castle.rs), which reads the same figures. What each piece holds is in castleRuin.js.
 *
 * It is a resource now against one for later, and nobody gets both. Taken down, it comes down by stages (`CASTLE_STAGES`): each gives the whole city days of food and water, out of an old granary and an
 * old well, and stones and beams. Nothing is given before the first one, and the castle can be kept until then. Only the founders' diggers do it (DIGGER_POST): the more, the sooner and the more; but who digs neither gathers,
 * nor builds, nor explores. The water is bad: it makes some people ill in every house that drinks it. Kept, it is the greatest feat of a young city (FeatCatalog.js), so a prestige that comes sooner.
 */

/** The lines of the journal that hold the choice (informative, no money): the day it was made is the line's. */
export const CASTLE_DISMANTLED_TYPE = 'info_castle_dismantled';
export const CASTLE_KEPT_TYPE = 'info_castle_kept';
/** ... and a stage that was reached, written by the server: `days`, how long it feeds the city. */
export const CASTLE_STAGE_TYPE = 'info_castle_stage';

/** The kind of site that takes it down (SITE_KINDS), and the building type the site bears. */
export const CASTLE_SITE_KIND = 'dismantling';
export const CASTLE_SITE_TYPE = CASTLE_RUIN_TYPE;

/**
 * How it comes down. `count` stages; `builders`: the fewest it takes, for whom a stage is a month of work (`monthlyWork`: the points a builder gives it in a month, whatever its days). A stage feeds the
 * city `supplyMonths` and leaves its walls' stones and beams, and `morePercent` more of it all for each builder above the fewest, in proportion to the work they did.
 */
export const CASTLE_STAGES = Object.freeze({ count: 6, builders: 2, monthlyWork: 3000, supplyMonths: 1, morePercent: 20 });

/** The points of work of a stage. */
export const CASTLE_STAGE_WORK = CASTLE_STAGES.builders * CASTLE_STAGES.monthlyWork;

/** What a piece becomes once it is down: the builders take its stones and its beams before those of the nature, however far. */
export const CASTLE_PIECE_LEAVES = CASTLE_RUBBLE_TYPE;

/** What they eat there. */
export const CASTLE_GRAIN = 'wheat';

/** The dépêche that says the stores run out comes this many months before the end, once nobody takes the castle down any more: time to gather again. */
export const CASTLE_STORES_WARNING_MONTHS = 1;

/** Those the water of the well makes ill (OutbreakCatalog.js) in each house that drinks it, after so many months of drinking from it (filtered water spares a house); never the same people twice while there are others. */
export const CASTLE_ILLNESSES = Object.freeze([
  Object.freeze({ afterMonths: 1, illness: 'dysentery', people: 2 }),
  Object.freeze({ afterMonths: 3, illness: 'dysentery', people: 2 }),
]);
