import { travellerOf } from '../../../../shared/population/ExpeditionPolicy.js';
import { statusInHouse } from './WorkforceAssignmentPolicy.js';

/**
 * Where the people of a house are today, each one counted once: on a journey first, then on leave (ill or invalid, whatever their work), at work, and without a job. Everything after `people` adds up
 * to it. Whoever is away or on leave still lives there: only a death or a departure frees a place.
 *
 * At work: a paid post, gathering when the Treasury pays for it, and whatever the founders do, who look for no job. Gathering for nothing is no job.
 * `living`: those a fortune spares from looking for one. `elderly` and `children` are always nobody: nobody grows old nor is born yet.
 *
 * @param {object} household
 * @param {{ id: string, type: string, wealthy?: boolean }} household.home
 * @param {ReadonlyArray<{ id: string, workplaceId: string | null }>} household.citizens
 * @param {(citizen: object, houseType: string) => 'fit' | 'sick' | 'invalid'} household.statusOf by the scores alone
 * @param {number} household.paidGatherers how many of those without a job the Treasury pays to gather
 * @param {number | null} household.idleFounders the founders with nothing to do; null in any other house
 * @returns {{ people: number, away: number, onLeave: number, atWork: number, unemployed: number, living: number, elderly: number, children: number }}
 */
export function householdPresenceOf({ home, citizens, statusOf, paidGatherers, idleFounders }) {
  const traveller = travellerOf(home);
  const here = citizens.filter(({ id }) => id !== traveller);
  const able = here.filter((citizen) => statusInHouse(citizen, home, statusOf) === 'fit');
  const hired = able.filter(({ workplaceId }) => workplaceId !== null).length;
  const free = able.length - hired;
  const idle = idleFounders === null ? free - Math.min(free, paidGatherers) : Math.min(free, idleFounders);
  return {
    people: citizens.length,
    away: citizens.length - here.length,
    onLeave: here.length - able.length,
    atWork: able.length - idle,
    unemployed: home.wealthy ? 0 : idle,
    living: home.wealthy ? idle : 0,
    elderly: 0,
    children: 0,
  };
}
