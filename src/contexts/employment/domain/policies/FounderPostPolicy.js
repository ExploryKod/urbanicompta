import { getBuildingDefinition } from '../../../../shared/building-catalog/buildingCatalog.js';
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
 * Those who hold a post in a workplace are named there by the worker distribution (`appointedFrom`, DistributeCityWorkers.js), once the residents of the trade have been hired: they are paid nothing. As
 * soon as one of the founders does not eat enough, or they are thirsty, they leave these posts, and whoever has nothing else to do gathers.
 */

/** The founders' social category (its house is the founders' camp). */
export const FOUNDERS_GROUP = 'administrators';

/**
 * @param {Record<string, { priority: number, limit: number | null }>} choices what the player changed in the hamlet's staffing plan
 * @returns {ReadonlyArray<import('./StaffingPlanPolicy.js').StaffingRule>} one rule per founders' post, in the catalog's order: their own, then those in the workplaces
 */
export function founderPlanOf(choices) {
  const posts = [...Object.entries(FOUNDER_POSTS), ...FOUNDER_WORKPLACES.map((type) => [founderWorkPost(type), FOUNDER_WORK])];
  return posts.map(([type, { priority, limit }]) => ({ type, priority, limit, ...choices[type] }));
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

const namedIn = (buildings) => buildings.flatMap(({ appointedFrom }) => Object.values(appointedFrom)).reduce((sum, count) => sum + count, 0);

/**
 * How many founders are at each post now: in the workplaces, those the last distribution named; the others are shared out over the posts of their own.
 * @param {ReadonlyArray<{ type: string, pop: number, appointedFrom: Record<string, number>, expedition?: object | null, outbreak?: object | null, mealTable?: object | null }>} buildings the buildings of ONE hamlet
 * @param {ReadonlyArray<import('./StaffingPlanPolicy.js').StaffingRule>} plan
 * @returns {Record<string, number>}
 */
export function foundersByPost(buildings, plan) {
  const at = shareFounders({ founders: foundersToShare(buildings), plan, away: foundersAway(buildings), canWork: foundersCanWork(buildings), seats: {} });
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
 * @param {boolean} hamlet.canWork whether they eat and drink enough to hold a post in a workplace; when they do not, those without a post gather
 * @param {Record<string, number>} hamlet.seats the free posts of each type of workplace; none for a type that is not there
 * @returns {Record<string, number>} the founders at each post
 */
export function shareFounders({ founders, plan, away, canWork, seats }) {
  if (!Number.isInteger(away)) throw new Error(`[founders] how many founders are on a journey is not told, got ${away}`);
  if (typeof canWork !== 'boolean') throw new Error('[founders] whether the founders eat and drink enough to work is not told');
  const roomAt = ({ type, limit }) => {
    const workplace = workplaceOfPost(type);
    return Math.min(limit ?? Infinity, workplace ? (canWork ? seats[workplace] ?? 0 : 0) : Infinity);
  };
  const at = Object.fromEntries(plan.map(({ type }) => [type, type === EXPLORER_POST ? away : 0]));
  let left = Math.max(0, founders - away);
  for (const box of [...new Set(plan.map((rule) => rule.priority))].sort((a, b) => a - b)) {
    let open = plan.filter((rule) => rule.priority === box);
    while (left > 0 && open.length > 0) {
      open = open.filter((rule) => at[rule.type] < roomAt(rule));
      for (const { type } of open) {
        if (left === 0) break;
        at[type] += 1;
        left -= 1;
      }
    }
  }
  if (!canWork) at[FORAGER_POST] += left;
  return at;
}
