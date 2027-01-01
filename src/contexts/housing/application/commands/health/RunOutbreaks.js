import { illnessRisksOf, outbreakOf } from '../../../../../shared/population/OutbreakCatalog.js';
import { travellerOf } from '../../../../../shared/population/ExpeditionPolicy.js';
import { houseIsOutsideHealth } from '../../../../../shared/population/workforceQueries.js';
import { compareIds } from '../../../../../shared/ordering/compareIds.js';

/**
 * Command: a day of the illnesses the water and the cold give (OutbreakCatalog.js), once the houses have drunk and lit their fire. In the order of the houses: an outbreak that has lasted its days
 * ends, and the frailest of the sick may die of it; a house that has none may catch one from what it drank, then from the cold. The house keeps it: `outbreak = { illness, workPercent, since, until, sick: [citizen
 * ids] }`, null without one. Those it keeps in bed neither work nor gather (DistributeCityWorkers.js, FounderPostPolicy.js, FeedHouses.js); the others work more slowly (`strengthOf`, HouseMealPolicy.js).
 */
export class RunOutbreaks {
  /**
   * @param {import('../../ports/HousingBuildingRepository.js').HousingBuildingRepository} repository
   * @param {() => Promise<Map<string, ReadonlyArray<import('../../../../../shared/citizens/Citizen.js').Citizen>>>} citizensByHouse
   * @param {() => number} random in [0, 1): the composition's to give
   */
  constructor(repository, citizensByHouse, random) {
    if (typeof random !== 'function') throw new Error('[outbreak] the illnesses need their random source');
    this.repository = repository;
    this.citizensByHouse = citizensByHouse;
    this.random = random;
  }

  /**
   * @param {{ turn: number, daysPerMonth: number, deathsEnabled: boolean }} params
   * @returns {Promise<{ deaths: Record<string, number> }>} by cause (DeathCauseCatalog.js)
   */
  async execute({ turn, daysPerMonth, deathsEnabled }) {
    if (typeof deathsEnabled !== 'boolean') throw new Error(`[outbreak] whether an illness kills must be told, got ${deathsEnabled}`);
    const people = await this.citizensByHouse();
    const houses = (await this.repository.findResidentialHouses()).sort((a, b) => compareIds(a.id, b.id));
    const deaths = {};
    for (const house of houses) {
      const before = house.outbreak ?? null;
      const present = (people.get(house.id) ?? []).filter(({ id }) => id !== travellerOf(house));
      let outbreak = before && { ...before, sick: before.sick.filter((id) => present.some((citizen) => citizen.id === id)) };
      if (outbreak?.sick.length === 0) outbreak = null;
      let dead = null;
      if (outbreak && outbreak.until <= turn) {
        const { deathChancePercent, deathCause } = outbreakOf(outbreak.illness);
        const [frailest] = outbreak.sick;
        const mayDie = deathsEnabled && deathChancePercent > 0 && !houseIsOutsideHealth(house.type);
        if (mayDie && this.random() * 100 < deathChancePercent) dead = { citizen: present.find(({ id }) => id === frailest), cause: deathCause };
        outbreak = null;
      } else if (!outbreak && present.length > 0 && house.mealTable) {
        // One draw for each risk, in order, until one is caught.
        const caught = illnessRisksOf(house.mealTable).find(({ monthlyChancePercent }) => this.random() * 100 * daysPerMonth < monthlyChancePercent);
        if (caught) {
          const { people: count, days, workPercent } = outbreakOf(caught.illness);
          const frailest = present.map((citizen, at) => ({ citizen, at })).sort((a, b) => a.citizen.health - b.citizen.health || a.at - b.at);
          outbreak = { illness: caught.illness, workPercent, since: turn, until: turn + days, sick: frailest.slice(0, count).map(({ citizen }) => citizen.id) };
        }
      }
      if (JSON.stringify(outbreak) !== JSON.stringify(before)) await this.repository.saveOutbreak(house.id, outbreak);
      if (dead) {
        await this.repository.removeDeadCitizens([dead.citizen], turn, dead.cause);
        deaths[dead.cause] = (deaths[dead.cause] ?? 0) + 1;
      }
    }
    return { deaths };
  }
}
