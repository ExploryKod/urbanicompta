import { getBuildingDefinition } from '../../../../shared/building-catalog/buildingCatalog.js';
import { tradeAskedBy } from '../../../../shared/population/founderTrades.js';
import { EXPLORER_POST, FORAGER_POST, FOUNDER_POSTS, FOUNDER_WORK, founderWorkPost, TAX_COLLECTOR_POST, workplaceOfPost } from '../../../../shared/population/FounderPostCatalog.js';
import { FOUNDER_WORKPLACES } from '../../../../shared/population/founderWorkplaces.js';
import { eatsAndDrinksEnough } from '../../../../shared/population/HouseMealPolicy.js';
import { bedriddenOf } from '../../../../shared/population/OutbreakCatalog.js';
import { awayFrom } from '../../../../shared/population/ExpeditionPolicy.js';
import { isAppointedWorkplace } from './WorkplaceSkillRequirementPolicy.js';

/**
 * Who does what among the founders of a hamlet: derived from how many they are and from the player's plan, never stored. The server has the same rule
 * (urbanicompta-rs/urbanicompta-core/src/founders.rs). How well each works depends on what he ate: HouseMealPolicy.js.
 *
 * Those who hold a post in a workplace are named there by the worker distribution (`appointedFrom`, DistributeCityWorkers.js), once the residents of the trade have been hired: they are paid nothing. Only
 * the founder of the trade can (FounderTradeCatalog.js). As soon as one of the founders does not eat enough, or they are thirsty, they leave these posts. Whoever has nothing else to do gathers.
 */

/** The founders' social category (its house is the founders' camp). */
export const FOUNDERS_GROUP = 'administrators';

/**
 * @param {Record<string, { priority: number, limit: number | null }>} choices what the player changed in the hamlet's staffing plan
 * @returns {ReadonlyArray<import('./StaffingPlanPolicy.js').StaffingRule>} one rule per founders' post, in the catalog's order: their own, then those in the workplaces
 */
export function founderPlanOf(choices) {
  const posts = [...Object.entries(FOUNDER_POSTS), ...FOUNDER_WORKPLACES.map((type) => [founderWorkPost(type), FOUNDER_WORK])];
  return posts.map(([type, { priority, limit, seats = null }]) => {
    const rule = { type, priority, limit, ...choices[type] };
    // All its posts open: as many as it has.
    return { ...rule, limit: rule.limit ?? seats };
  });
}

const isFoundersHouse = ({ type }) => getBuildingDefinition(type)?.residentialGroup === FOUNDERS_GROUP;

/** Whether the founders eat and drink enough to hold a post in a workplace. @param {ReadonlyArray<{ type: string, mealTable?: object | null }>} buildings the buildings of ONE hamlet */
export const foundersCanWork = (buildings) => buildings.filter(isFoundersHouse).every(({ mealTable }) => eatsAndDrinksEnough(mealTable));

/**
 * The founders of a hamlet the plan shares out: its founders' residents, less those named to a post (the central bank's, a workplace's) and those an illness keeps in bed.
 * @param {ReadonlyArray<{ type: string, pop: number, appointedFrom: Record<string, number>, outbreak?: { sick: ReadonlyArray<string> } | null }>} buildings the buildings of ONE hamlet
 */
export function foundersToShare(buildings) {
  let founders = 0;
  for (const { type, pop, appointedFrom, outbreak } of buildings) {
    if (isFoundersHouse({ type })) founders += pop - bedriddenOf({ outbreak }).length;
    for (const named of Object.values(appointedFrom)) founders -= named;
  }
  return Math.max(0, founders);
}

/** The founders on an explorer's journey (none or one). @param {ReadonlyArray<{ type: string, expedition?: object | null }>} buildings the buildings of ONE hamlet */
export function foundersAway(buildings) {
  return buildings.filter(isFoundersHouse).reduce((sum, house) => sum + awayFrom(house), 0);
}

/**
 * The founders who hold a public office: the tax collectors and those named to the central bank. They alone are paid by the hamlet; the others, those who hold a post in a workplace included, live on
 * what they gather and on the rents.
 * @param {Parameters<typeof foundersByPost>[0]} buildings the buildings of ONE hamlet
 * @param {ReadonlyArray<import('./StaffingPlanPolicy.js').StaffingRule>} plan
 */
export function foundersInOffice(buildings, plan) {
  return namedIn(buildings.filter(({ type }) => isAppointedWorkplace(type))) + foundersByPost(buildings, plan)[TAX_COLLECTOR_POST];
}

/** Nobody left to hold a post in a workplace. */
const NO_TRADE = Object.freeze([]);

const namedIn = (buildings) => buildings.flatMap(({ appointedFrom }) => Object.values(appointedFrom)).reduce((sum, count) => sum + count, 0);

/**
 * How many founders are at each post now: in the workplaces, those the last distribution named; the others are shared out over the posts of their own.
 * @param {ReadonlyArray<{ type: string, pop: number, appointedFrom: Record<string, number>, expedition?: object | null, outbreak?: object | null, mealTable?: object | null }>} buildings the buildings of ONE hamlet
 * @param {ReadonlyArray<import('./StaffingPlanPolicy.js').StaffingRule>} plan
 * @returns {Record<string, number>}
 */
export function foundersByPost(buildings, plan) {
  const at = shareFounders({ founders: foundersToShare(buildings), plan, away: foundersAway(buildings), canWork: foundersCanWork(buildings), seats: {}, trades: NO_TRADE });
  for (const { type } of plan) {
    const workplace = workplaceOfPost(type);
    if (workplace) at[type] = namedIn(buildings.filter((building) => building.type === workplace));
  }
  return at;
}

/**
 * Box after box (1 first); in a box each post takes one founder in turn, up to its open posts: the same turns as the workplaces' (WorkerAllocationPolicy.js). Those who hold a post in a workplace
 * change nothing to the turns of the others: taken out, the rest is shared out the same (`foundersByPost`).
 * @param {object} hamlet
 * @param {number} hamlet.founders how many there are to share out
 * @param {ReadonlyArray<import('./StaffingPlanPolicy.js').StaffingRule>} hamlet.plan
 * @param {number} hamlet.away how many are on an explorer's journey (`foundersAway`): they hold that post until they are back
 * @param {boolean} hamlet.canWork whether they eat and drink enough to hold a post in a workplace
 * @param {Record<string, number>} hamlet.seats the free posts of each type of workplace; none for a type that is not there
 * @param {ReadonlyArray<string>} hamlet.trades the trades of those who are there and well: each holds one post at most, the busiest of his workplaces in a box (the field whose harvest it is)
 * @returns {Record<string, number>} the founders at each post; those the plan leaves without one gather
 */
export function shareFounders({ founders, plan, away, canWork, seats, trades }) {
  if (!Number.isInteger(away)) throw new Error(`[founders] how many founders are on a journey is not told, got ${away}`);
  if (typeof canWork !== 'boolean') throw new Error('[founders] whether the founders eat and drink enough to work is not told');
  if (!Array.isArray(trades)) throw new Error('[founders] the trades of the founders who are there are not told');
  const idle = new Set(trades);
  const at = Object.fromEntries(plan.map(({ type }) => [type, type === EXPLORER_POST ? away : 0]));
  let left = Math.max(0, founders - away);
  const seatsAt = (type) => seats[workplaceOfPost(type)] ?? 0;
  const takesOne = ({ type, limit }) => {
    if (limit !== null && at[type] >= limit) return false;
    const workplace = workplaceOfPost(type);
    return !workplace || (canWork && at[type] < seatsAt(type) && idle.has(tradeAskedBy(workplace)));
  };
  for (const box of [...new Set(plan.map((rule) => rule.priority))].sort((a, b) => a - b)) {
    let open = plan.filter((rule) => rule.priority === box);
    while (left > 0 && open.length > 0) {
      open = open.filter(takesOne);
      for (const rule of open) {
        if (left === 0) break;
        const { type } = rule;
        const workplace = workplaceOfPost(type);
        if (workplace) {
          const trade = tradeAskedBy(workplace);
          const busier = open.some((other) => workplaceOfPost(other.type) && tradeAskedBy(workplaceOfPost(other.type)) === trade && seatsAt(other.type) > seatsAt(type));
          // His founder went to another of his workplaces, or is about to.
          if (busier || !idle.delete(trade)) continue;
        }
        at[type] += 1;
        left -= 1;
      }
    }
  }
  at[FORAGER_POST] += left;
  return at;
}
