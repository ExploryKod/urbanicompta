import { isInvalid } from '../contexts/housing/domain/policies/InvalidityPolicy.js';
import { hiringOrderOf, staffNamesOf, statusInHouse } from '../contexts/employment/domain/policies/WorkforceAssignmentPolicy.js';
import { getRequiredSkillForBuilding } from '../contexts/employment/domain/policies/WorkplaceSkillRequirementPolicy.js';
import { crewFactsOf, crewsOfRow } from '../shared/building-catalog/siteCrewQueries.js';
import { BUILDING_KIND_HOUSE, resolveBuildingKind } from '../shared/building-identity/index.js';
import { HEALTH_SICK_BELOW } from '../shared/population/HealthFactorCatalog.js';
import { houseInvalidityRule, houseSeeksWork } from '../shared/population/workforceQueries.js';

/** What ails a citizen, by the rule of the house they live in. @param {object} citizen @param {string} houseType @returns {'fit' | 'sick' | 'invalid'} */
export function citizenStatusOf(citizen, houseType) {
  if (isInvalid(citizen, houseInvalidityRule(houseType))) return 'invalid';
  return citizen.health < HEALTH_SICK_BELOW || citizen.mentalHealth < HEALTH_SICK_BELOW ? 'sick' : 'fit';
}

/**
 * Who the workers and the residents counted on the rows are, for the payslips: read as the last distribution of the workers named them, never stored.
 * @param {ReadonlyArray<object>} rows the buildings of the hamlet
 * @param {Map<string, ReadonlyArray<object>>} citizensByHouse
 * @returns {import('../contexts/accounting/domain/policies/HouseholdPayPlanPolicy.js').NamedPeople}
 */
export function namedPeopleOf(rows, citizensByHouse) {
  const houses = rows.filter((row) => resolveBuildingKind(row.type) === BUILDING_KIND_HOUSE);
  const hired = new Map(houses.map((house) => [house.id, hiringOrderOf(citizensByHouse.get(house.id) ?? [], (citizen) => statusInHouse(citizen, house, citizenStatusOf))]));
  const workplaces = rows
    .filter((row) => Object.keys(row.employees?.workerSources ?? {}).length > 0)
    .map((row) => ({ id: row.id, crews: crewFactsOf(row.type) ? crewsOfRow(row) : [{ skill: getRequiredSkillForBuilding(row.type), sources: row.employees.workerSources }] }));
  const residents = new Map(houses.map((house) => {
    const citizens = citizensByHouse.get(house.id) ?? [];
    if (!houseSeeksWork(house.type)) return [house.id, { unemployed: [], invalid: [], founders: citizens.map(({ id }) => id) }];
    const idsOf = (status) => citizens.filter((citizen) => citizenStatusOf(citizen, house.type) === status);
    // The fit first: they are the ones who gather, whether or not the city pays them for it.
    const unemployed = [...idsOf('fit'), ...idsOf('sick')].filter(({ workplaceId }) => workplaceId === null).map(({ id }) => id);
    return [house.id, { unemployed, invalid: idsOf('invalid').map(({ id }) => id), founders: [] }];
  }));
  return { staff: staffNamesOf(workplaces, hired), residents };
}
