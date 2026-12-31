import { isPaidToGather } from '../../../../../shared/accounting-catalog/GatheringAidCatalog.js';
import { departureCauses } from '../../../../../shared/population/DepartureCauseCatalog.js';
import { HOUSE_GROUP } from '../../../../../shared/population/HouseMovesCatalog.js';
import { daysBeforeLeaving, distressRate, strainAfter } from '../../../../../shared/population/DeparturePacePolicy.js';
import { longestHunger } from '../../../../../shared/population/HouseMealPolicy.js';
import { bedriddenOf } from '../../../../../shared/population/OutbreakCatalog.js';
import { awayFrom } from '../../../../../shared/population/ExpeditionPolicy.js';
import { isInvalid } from '../../../domain/policies/InvalidityPolicy.js';
import { houseInvalidityRule, houseIsOutsideHealth, residentsSeekingWork } from '../../../../../shared/population/workforceQueries.js';

/** The day the household that lives there began. */
function livedInSinceOf({ id, livedInSince }) {
  if (!Number.isInteger(livedInSince)) throw new Error(`[departure] the house ${id} is lived in and does not say since when (livedInSince)`);
  return livedInSince;
}

/**
 * Who left: how many, from how many houses, and from each house (`before`: how many lived there), for the money they take along (SettleEmigration.js).
 * @typedef {{ departed: number, houses: number, leavers: Array<{ houseId: string, left: number, before: number }> }} Departures
 */

/**
 * Command: judge every house against the causes of departure the catalog declares (see DepartureCauseCatalog.js), those counted in days every day and those counted in months once a
 * month, and let a group of its people leave. The engine knows no cause by name: a cause is a signal (how long a house has been in distress), a threshold and a penalty.
 *
 * What a house remembers, per cause, is its crisis: `house.departures[cause] = { left, of, count, settledAt, extra, remaining }`: `of` the inhabitants when the distress began (it only grows while no
 * one has left, so `left/of` never exceeds one), `left` how many left because of it since, `count` how long the distress has lasted at the last judgement (the house's warning),
 * `settledAt` the day or month judged last (each is judged once), `extra` what it counts for beyond its days because other distresses came with it (DeparturePacePolicy.js), `remaining`
 * what is left before the next departure (null for a distress nobody leaves for alone). The crisis is erased when the distress is over; while it lasts nobody moves in (see WelcomeHouseGroups.js). A house
 * emptied keeps its rent crisis until the owner has written off the debt the inhabitants left (WriteOffVacantRentDebts.js), which ends the distress the next month. A house that lost
 * people to a cause then serves its penalty: `house.repopulationBans[cause] = { until, remaining }` is the day or month until which nobody moves in (the catalog's `repopulationDelay`)
 * and what is left of it. `house.movedOut = { turn, count, cause, causes }` says who left last, for the map, the messages and the house they left empty:
 * `cause` is what made them go that day, `causes` every distress the house was in then (its crises, whatever unit they are counted in).
 */
export class RunDepartures {
  /**
   * @param {import('../../ports/HousingBuildingRepository.js').HousingBuildingRepository} housingBuildingRepository
   * @param {() => Promise<Map<string, ReadonlyArray<import('../../../../../shared/citizens/Citizen.js').Citizen>>>} citizensByHouse
   */
  constructor(housingBuildingRepository, citizensByHouse) {
    this.repository = housingBuildingRepository;
    this.citizensByHouse = citizensByHouse;
  }

  /**
   * The causes counted in days, read on how the day before ended:
   * - `jobless`: somebody of the house could work (a house of invalids is without a job for no fault of the city's) and nobody has a paid job, nor gathers for the city's pay (GatheringAidCatalog.js), nor is on an explorer's journey (`house.joblessSince`, the day it began);
   * - `noIncome`: no money has come in for more than a month (`house.incomeOn`, the day it last did: executeMonth), whatever the reason: a wage that is not paid is none. A rich household lives on its fortune;
   * - `hungry`, `thirsty`: the longest without a meal, the days without a drink; `sick`: somebody is ill.
   * @param {{ turn: number, daysPerMonth: number, patience: number, benefitPercent: number, gatheringAid: number }} params `patience`: in percent (patienceOf); `benefitPercent`: the rate of the unemployment benefit
   *   in force, which slows down those who are without a job; `gatheringAid`: what the city pays those who gather, in euros a month
   * @returns {Promise<Departures>}
   */
  async executeDay({ turn, daysPerMonth, patience, benefitPercent, gatheringAid }) {
    for (const [name, value] of Object.entries({ daysPerMonth, patience, benefitPercent, gatheringAid })) if (!Number.isInteger(value)) throw new Error(`[departure] ${name} is a whole number, got ${value}`);
    const residents = await this.citizensByHouse();
    const signals = { jobless: new Map(), noIncome: new Map(), hungry: new Map(), thirsty: new Map(), sick: new Map() };
    const joblessSince = new Map();
    const paidByCity = new Set();
    const houses = (await this.repository.findResidentialHouses()).filter((house) => !houseIsOutsideHealth(house.type));
    for (const house of houses) {
      const people = residents.get(house.id) ?? [];
      const rule = houseInvalidityRule(house.type);
      const jobless = residentsSeekingWork(house) > 0 && awayFrom(house) === 0 && !isPaidToGather(house, gatheringAid)
        && people.some((citizen) => !isInvalid(citizen, rule)) && !people.some((citizen) => citizen.workplaceId !== null);
      joblessSince.set(house.id, jobless ? house.joblessSince ?? turn : null);
      signals.jobless.set(house.id, jobless ? turn - joblessSince.get(house.id) : 0);
      const lived = house.pop > 0;
      const away = awayFrom(house) > 0;
      if (away) paidByCity.add(house.id);
      signals.noIncome.set(house.id, lived && !away && house.wealthy !== true ? Math.max(0, turn - Math.max(house.incomeOn ?? 0, livedInSinceOf(house)) - daysPerMonth) : 0);
      signals.hungry.set(house.id, lived && house.mealTable ? longestHunger(house.mealTable) : 0);
      signals.thirsty.set(house.id, lived && house.mealTable ? house.mealTable.thirst : 0);
      signals.sick.set(house.id, lived && (house.sickCount > 0 || bedriddenOf(house).length > 0) ? 1 : 0);
    }
    return this.#judge({ houses, unit: 'day', now: turn, turn, signals, joblessSince, paidByCity, patience, benefitPercent });
  }

  /**
   * The causes counted in months, once the month's accounts are closed.
   * @param {object} params
   * @param {number} params.monthKey the month being judged, counted from the first year
   * @param {number} params.turn
   * @param {Record<string, Map<string, number>>} params.signals each signal's months of distress by house id; a house absent from it is fine
   * @param {ReadonlySet<string>} params.paid the houses money came into that month (HOUSEHOLD_INCOME_TYPES)
   * @returns {Promise<Departures>}
   */
  async executeMonth({ monthKey, turn, signals, paid }) {
    if (!(paid instanceof Set)) throw new Error('[departure] the month does not say which houses had an income (paid)');
    for (const house of await this.repository.findResidentialHouses()) {
      if (paid.has(house.id) && house.incomeOn !== turn) await this.repository.saveDepartures(house.id, { incomeOn: turn });
    }
    return this.#judge({ houses: await this.repository.findResidentialHouses(), unit: 'month', now: monthKey, turn, signals, joblessSince: null });
  }

  /** @param {object} params the days' judgement gives `joblessSince`, `paidByCity`, `patience` and `benefitPercent`; the months' none of them */
  async #judge({ houses, unit, now, turn, signals, joblessSince, paidByCity, patience, benefitPercent }) {
    const causes = departureCauses().filter(([, cause]) => cause.unit === unit);
    let departed = 0;
    let housesAffected = 0;
    const leavers = [];

    for (const house of houses) {
      const before = house.departures ?? {};
      const after = { ...before };
      const bansBefore = house.repopulationBans ?? {};
      const bans = { ...bansBefore };
      let pop = house.pop;
      let left = 0;
      let why = null;
      // The distresses the house is in at once: those of the day, and those the last month left.
      const active = unit === 'day' ? departureCauses().filter(([causeId, cause]) => cause.accumulates
        && (cause.unit === unit ? (signals[cause.signal].get(house.id) ?? 0) >= cause.warnFrom : Object.hasOwn(before, causeId))).length : 0;

      for (const [causeId, cause] of causes) {
        const readings = signals[cause.signal];
        if (!(readings instanceof Map)) throw new Error(`[departure] cause "${causeId}" reads signal "${cause.signal}", which was not provided`);
        // `remaining` is what the house's message says: the engine alone knows the day and the month.
        if (bans[causeId]) {
          if (now < bans[causeId].until) bans[causeId] = { until: bans[causeId].until, remaining: bans[causeId].until - now };
          else delete bans[causeId];
        }
        const count = readings.get(house.id) ?? 0;
        const crisis = before[causeId];

        if (count < cause.warnFrom) {
          // Over: a house that lost people to it is not repopulated at once (the penalty), a mere warning leaves nothing behind.
          if (crisis?.left > 0) {
            const until = Math.max(bans[causeId]?.until ?? 0, now + cause.repopulationDelay);
            bans[causeId] = { until, remaining: until - now };
          }
          delete after[causeId];
          continue;
        }
        if (crisis?.settledAt === now) continue;

        const rate = unit === 'day' ? distressRate(active, causeId === 'jobless' && house.wealthy !== true ? benefitPercent : 0) : 100;
        const extra = unit === 'day' ? strainAfter(crisis?.extra ?? 0, count, rate) : 0;
        const remaining = cause.threshold === null ? null
          : unit === 'day' ? daysBeforeLeaving({ count, extra, limit: cause.threshold * patience, rate }) : Math.max(0, cause.threshold - count);
        const leaves = remaining === 0 ? (cause.wholeHouse ? pop : Math.min(HOUSE_GROUP, pop)) : 0;
        const leftBefore = crisis?.left ?? 0;
        after[causeId] = {
          // Until someone has left, the start follows the house's population (a group may still have come); after, it is fixed.
          of: leftBefore > 0 ? crisis.of : Math.max(crisis?.of ?? 0, pop),
          left: leftBefore + leaves,
          count,
          settledAt: now,
          extra,
          remaining,
        };
        pop -= leaves;
        left += leaves;
        if (leaves > 0) why = causeId;
      }

      // The city pays the explorer on his journey, and those who stay have their own time to find a job or an income.
      const income = paidByCity?.has(house.id) || (unit === 'day' && left > 0) ? turn : house.incomeOn ?? null;
      const incomeChanged = income !== (house.incomeOn ?? null);
      const since = joblessSince && left > 0 && joblessSince.get(house.id) !== null ? (pop > 0 ? turn : null) : joblessSince?.get(house.id);
      const sinceChanged = joblessSince !== null && since !== (house.joblessSince ?? null);
      // The month's judgement may follow the day's on the same turn: both groups left that day.
      const sameDay = house.movedOut?.turn === turn ? house.movedOut : null;
      if (JSON.stringify(after) === JSON.stringify(before) && JSON.stringify(bans) === JSON.stringify(bansBefore) && left === 0 && !sinceChanged && !incomeChanged) continue;
      await this.repository.saveDepartures(house.id, {
        departures: after,
        repopulationBans: bans,
        ...(joblessSince ? { joblessSince: since } : {}),
        ...(incomeChanged ? { incomeOn: income } : {}),
        ...(left > 0 ? { pop, movedOut: { turn, count: left + (sameDay?.count ?? 0), cause: why, causes: [...new Set([...(sameDay?.causes ?? []), ...Object.keys(after)])].sort() } } : {}),
      });
      if (left > 0) {
        departed += left;
        housesAffected += 1;
        leavers.push({ houseId: house.id, left, before: house.pop });
      }
    }
    return { departed, houses: housesAffected, leavers };
  }
}
