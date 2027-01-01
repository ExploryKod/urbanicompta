import { FREE_ACTIVITIES, FREE_ACTIVITY_TYPES } from '../../../../shared/population/FreeActivityCatalog.js';
import { workPercentOf } from '../../../../shared/population/HouseMealPolicy.js';

/**
 * The free activities in the hamlet's staffing plan: one rule per activity and social category, set like a workplace's (StaffingPlanPolicy.js) and kept with them.
 * @typedef {import('./StaffingPlanPolicy.js').StaffingRule & { activity: string, group: string }} FreeTimeRule
 * @param {Record<string, { priority: number, limit: number | null }>} choices what the player changed
 * @returns {ReadonlyArray<FreeTimeRule>} in the catalog's order
 */
export function freeTimePlanOf(choices) {
  return FREE_ACTIVITY_TYPES.map(({ type, activity, group }) => ({ type, activity, group, priority: FREE_ACTIVITIES[activity].priority, limit: FREE_ACTIVITIES[activity].limit, ...choices[type] }));
}

/** Nobody does anything of his free time. */
export const NO_FREE_TIME = Object.freeze(Object.fromEntries(Object.keys(FREE_ACTIVITIES).map((activity) => [activity, 0])));

/**
 * The people who build without being paid: the founders at their builders' post and the citizens who do it of their free time, with what hunger leaves of their strength on average.
 * @param {{ founders: number, camp: object | null, rows: ReadonlyArray<object> }} params `camp`: the founders' house
 * @returns {{ builders: number, workPercent: number }}
 */
export function amateurBuilders({ founders, camp, rows }) {
  let builders = founders;
  let strength = founders * workPercentOf(camp);
  for (const house of rows) {
    if (!(house.freeTime?.build > 0)) continue;
    builders += house.freeTime.build;
    strength += house.freeTime.build * workPercentOf(house);
  }
  return { builders, workPercent: builders === 0 ? 100 : Math.floor(strength / builders) };
}
