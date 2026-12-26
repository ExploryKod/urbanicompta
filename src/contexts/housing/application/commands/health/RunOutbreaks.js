import { outbreakOf, RAW_WATER_OUTBREAK } from '../../../../../shared/population/OutbreakCatalog.js';
import { travellerOf } from '../../../../../shared/population/ExpeditionPolicy.js';
import { houseIsOutsideHealth } from '../../../../../shared/population/workforceQueries.js';
import { compareIds } from '../../../../../shared/ordering/compareIds.js';

/**
 * Command: a day of the illnesses the raw water gives (OutbreakCatalog.js), once the houses have drunk. In the order of the houses: an outbreak that has lasted its days ends, and the
 * frailest of the sick may die of it; a house that drank raw water and has none may catch one. The house keeps it: `outbreak = { illness, since, until, sick: [citizen ids] }`, null
 * without one. The sick neither work nor gather (DistributeCityWorkers.js, FounderPostPolicy.js, FeedHouses.js).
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
   * @returns {Promise<{ deaths: number }>}
   */
  async execute({ turn, daysPerMonth, deathsEnabled }) {
    if (typeof deathsEnabled !== 'boolean') throw new Error(`[outbreak] whether an illness kills must be told, got ${deathsEnabled}`);
    const people = await this.citizensByHouse();
    const houses = (await this.repository.findResidentialHouses()).sort((a, b) => compareIds(a.id, b.id));
    let deaths = 0;
    for (const house of houses) {
      const before = house.outbreak ?? null;
      const present = (people.get(house.id) ?? []).filter(({ id }) => id !== travellerOf(house));
      let outbreak = before && { ...before, sick: before.sick.filter((id) => present.some((citizen) => citizen.id === id)) };
      if (outbreak?.sick.length === 0) outbreak = null;
      let dead = null;
      if (outbreak && outbreak.until <= turn) {
        const { deathChancePercent, deathCause } = outbreakOf(outbreak.illness);
        const [frailest] = outbreak.sick;
        const mayDie = deathsEnabled && !houseIsOutsideHealth(house.type);
        if (mayDie && this.random() * 100 < deathChancePercent) dead = { citizen: present.find(({ id }) => id === frailest), cause: deathCause };
        outbreak = null;
      } else if (!outbreak && present.length > 0 && house.mealTable?.drank.raw > 0) {
        const { monthlyChancePercent, people: count, days } = outbreakOf(RAW_WATER_OUTBREAK);
        if (this.random() * 100 * daysPerMonth < monthlyChancePercent) {
          const frailest = present.map((citizen, at) => ({ citizen, at })).sort((a, b) => a.citizen.health - b.citizen.health || a.at - b.at);
          outbreak = { illness: RAW_WATER_OUTBREAK, since: turn, until: turn + days, sick: frailest.slice(0, count).map(({ citizen }) => citizen.id) };
        }
      }
      if (JSON.stringify(outbreak) !== JSON.stringify(before)) await this.repository.saveOutbreak(house.id, outbreak);
      if (dead) {
        await this.repository.removeDeadCitizens([dead.citizen], turn, dead.cause);
        deaths += 1;
      }
    }
    return { deaths };
  }
}
