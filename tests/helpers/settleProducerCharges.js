import { SettleProducerCharges as Settlement } from '../../src/contexts/accounting/application/services/SettleProducerCharges.js';

/** The id of the `index`th citizen of a house: the workers first (in the order of the buildings), then the invalid, then the unemployed. */
export const residentId = (houseId, index) => `${houseId}-citizen-${index}`;

/**
 * The people behind the counts of a drawn town: one citizen per worker and per resident, named the same every month.
 * @param {ReadonlyArray<object>} buildings `workerSources`, and `crews` for a construction company
 * @param {ReadonlyArray<{ id: string, pop: number, invalid: number, salaried: number }>} households
 * @returns {import('../../src/contexts/accounting/domain/policies/HouseholdPayPlanPolicy.js').NamedPeople}
 */
export function namedPeopleIn(buildings, households) {
  const taken = new Map();
  const take = (houseId, count) => {
    const from = taken.get(houseId) ?? 0;
    taken.set(houseId, from + count);
    return Array.from({ length: count }, (_, index) => residentId(houseId, from + index));
  };
  const staff = new Map(buildings.map(({ id, workerSources, crews }) => [
    id,
    (crews ?? [{ skill: null, sources: workerSources ?? {} }]).map(({ skill, sources }) => ({ skill, byHouse: Object.fromEntries(Object.entries(sources).map(([houseId, count]) => [houseId, take(houseId, count)])) })),
  ]));
  const residents = new Map(households.map(({ id, pop, invalid, salaried }) => {
    const workers = taken.get(id) ?? 0;
    const pensioners = take(id, invalid ?? 0);
    return [id, { unemployed: take(id, Math.max(0, pop - pensioners.length - workers)), invalid: pensioners, founders: Array.from({ length: salaried }, (_, index) => `${id}-founder-${index}`) }];
  }));
  return { staff, residents };
}

/** The settlement of a month, its people named from the counts its deps give. */
export class SettleProducerCharges extends Settlement {
  constructor(deps) {
    super({ ...deps, getNamedPeople: async () => namedPeopleIn(await deps.listBuildings(), await deps.listHouses()) });
  }
}
