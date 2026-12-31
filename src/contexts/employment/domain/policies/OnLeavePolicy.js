import { residentialGroupForType } from '../catalogs/HouseGroupSectorEligibilityPolicy.js';
import { isLaborSource } from './BuildingRolePolicy.js';
import { statusInHouse } from './WorkforceAssignmentPolicy.js';
import { travellerOf } from '../../../../shared/population/ExpeditionPolicy.js';
import { nobodyOnLeave } from '../../../../shared/population/LeaveCatalog.js';

/** @typedef {ReturnType<typeof nobodyOnLeave>} OnLeave how many are on leave, by reason (LeaveCatalog.js) */

/**
 * Why somebody of a house does not work for now, null when they do or could: one reason at most, so that nobody is counted twice.
 * @returns {keyof OnLeave | null}
 */
function leaveReasonOf(citizen, home, statusOf) {
  // The explorer on his journey is at work.
  if (travellerOf(home) === citizen.id) return null;
  const status = statusInHouse(citizen, home, statusOf);
  return status === 'fit' ? null : status;
}

/**
 * The invalids of each house, who can hold no post: they are not out of work, they draw a pension and no benefit. One who has just become so keeps the post he had until the next distribution of the
 * workers, so he is still counted among those who have one.
 * @param {Parameters<typeof onLeaveByGroup>[0]} hamlet
 * @returns {Map<string, number>} by house, the houses with none left out
 */
export function invalidsByHouseOf({ buildings, citizensByHouse, statusOf }) {
  const invalids = new Map();
  for (const home of buildings.filter(isLaborSource)) {
    const count = (citizensByHouse.get(home.id) ?? [])
      .filter((citizen) => citizen.workplaceId === null && travellerOf(home) !== citizen.id && statusOf(citizen, home.type) === 'invalid').length;
    if (count > 0) invalids.set(home.id, count);
  }
  return invalids;
}

/**
 * Who is on leave, by social category and by reason, whatever the work: a paid post, gathering, building, a founder's post. It explains a hamlet short of hands while the figures of the
 * employed and of the unemployed do not.
 * @param {object} hamlet
 * @param {ReadonlyArray<import('../EmploymentBuildingSnapshot.js').EmploymentBuildingSnapshot>} hamlet.buildings
 * @param {Map<string, ReadonlyArray<{ id: string }>>} hamlet.citizensByHouse
 * @param {(citizen: object, houseType: string) => 'fit' | 'sick' | 'invalid'} hamlet.statusOf by the scores alone; an illness that keeps in bed is read from the house
 * @returns {Record<string, OnLeave>} the categories that live there
 */
export function onLeaveByGroup({ buildings, citizensByHouse, statusOf }) {
  const byGroup = {};
  for (const home of buildings.filter(isLaborSource)) {
    const group = (byGroup[residentialGroupForType(home.type)] ??= nobodyOnLeave());
    for (const citizen of citizensByHouse.get(home.id) ?? []) {
      const reason = leaveReasonOf(citizen, home, statusOf);
      if (reason) group[reason] += 1;
    }
  }
  return byGroup;
}
