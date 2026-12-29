import { roundToCentime as centimes } from '../../../../shared/money/roundToCentime.js';
import { sumScaledEuros } from '../../../../shared/money/fixedPoint.js';
import { getBuildingDefinition } from '../../../../shared/building-catalog/buildingCatalog.js';
import { INVALIDITY_PENSION_RATE, SICKNESS_INDEMNITY_RATE, SICKNESS_WAITING_SHARE, assertSicknessCover } from '../../../../shared/accounting-catalog/SicknessCoverCatalog.js';
import { paidGatherersOf } from '../../../../shared/accounting-catalog/GatheringAidCatalog.js';
import { householdPublicPayOf } from './HouseholdPublicPayPolicy.js';
import { isLucrativeBuilding, wagePerWorkerOf, wageSplitLines } from './ProducerChargePolicy.js';
import { allowancePayees, equalPayees, wagePayees } from './PayslipPolicy.js';

/**
 * What a month pays the households, before anything is written: the wages by workplace, the benefit, the sickness allowance and the stipend. The settlement of the month
 * (SettleProducerCharges.js) books it, and the estimate of the running month (GetCitizenPayslips.js) reads it as the city stands: one computation for both.
 *
 * @typedef {object} NamedPeople who the counts of the rows are
 * @property {Map<string, Array<{ skill: string, byHouse: Record<string, string[]> }>>} staff the people of each workplace by crew and by house, those off sick last (one crew, but in a construction company)
 * @property {Map<string, { unemployed: string[], invalid: string[], founders: string[] }>} residents those of each house the city pays; `unemployed`: the fit first, since they are the ones who gather
 */

const toCentimes = (euros) => Math.round(euros * 100);

/**
 * The buildings of the hamlet with those who work apart from those who are off sick, without the houses that no longer stand.
 * @param {ReadonlyArray<object>} listed `workerSources`, `absentSources`, `sickAbsentSources`, and `crews` for a construction company
 */
export function buildingsAtWork(listed) {
  const standing = new Set(listed.map((building) => building.id));
  // `assignedSources` are the workers a house sends to a workplace (what the unemployment is counted from); `absentSources` those of them who are sick; `workerSources`
  // from here on the workers who actually work, the ones the payroll follows (the employer pays nobody for a day not worked).
  const ofStandingHouses = (sources) => Object.fromEntries(Object.entries(sources ?? {}).filter(([houseId]) => standing.has(houseId)));
  return listed.map((building) => {
    const assignedSources = ofStandingHouses(building.workerSources);
    const absentSources = ofStandingHouses(building.absentSources);
    const workerSources = Object.fromEntries(Object.entries(assignedSources).map(([houseId, workers]) => [houseId, workers - (absentSources[houseId] ?? 0)]));
    // A construction company's workers are told crew by crew: they are not paid the same.
    const crews = building.crews?.map(({ skill, sources, absent }) => {
      const [hired, away] = [ofStandingHouses(sources), ofStandingHouses(absent)];
      return { skill, absent: away, sources: Object.fromEntries(Object.entries(hired).map(([houseId, workers]) => [houseId, workers - (away[houseId] ?? 0)])) };
    }) ?? null;
    // Of the absent, the sick and the invalid apart (the social security pays them differently).
    return { ...building, assignedSources, absentSources, sickAbsentSources: ofStandingHouses(building.sickAbsentSources), workerSources, crews };
  });
}

/** The crews a company pays, each with its trade and the wage of one of its workers (centimes). @param {object} building from `buildingsAtWork` @param {Function} wageRateOf */
function paidCrewsOf({ type, workerSources, absentSources, crews }, wageRateOf) {
  if (crews !== null) return crews.map(({ skill, sources, absent }) => ({ skill, wage: toCentimes(centimes(wageRateOf(skill, 1))), sources, absent }));
  if (Object.keys(workerSources).length === 0) return [];
  return [{ skill: getBuildingDefinition(type).employment.requiredSkill, wage: toCentimes(wagePerWorkerOf({ type, wageRateOf })), sources: workerSources, absent: absentSources }];
}

/**
 * What the city pays the households in the month, by house and in euros.
 * @param {{ buildings: ReadonlyArray<object>, households: ReadonlyArray<{ id: string, pop: number, invalid: number, salaried: number, gatherers: number }>, publicPay: object, wageRateOf: (skill: string, level: number) => number }} month
 *   `buildings` from `buildingsAtWork`; `gatherers`: the residents who gather of their free time
 */
export function planPublicPays({ buildings, households, publicPay, wageRateOf }) {
  // A sick worker still has his job: he is not unemployed, so the unemployment counts the assigned workers, not the ones at work.
  const workersIn = (houseId) => buildings.reduce((sum, building) => sum + (building.assignedSources[houseId] ?? 0), 0);
  const benefitByHouse = new Map();
  const unemployedCountByHouse = new Map();
  // Those the city pays to gather (GatheringAidCatalog.js), and what their house receives for it: they draw no benefit besides.
  const gatherersByHouse = new Map();
  const gatheringByHouse = new Map();
  for (const household of households) {
    if (!Number.isInteger(household.gatherers) || household.gatherers < 0) {
      throw new Error(`[producer] house ${household.id} does not say how many of its residents gather (${household.gatherers}): the month cannot be settled`);
    }
    if (!Number.isInteger(household.invalid) || household.invalid < 0 || household.invalid > household.pop) {
      throw new Error(`[producer] house ${household.id} has no valid count of invalid residents (${household.invalid}): the month cannot be settled`);
    }
    // The invalid are no job seekers: they draw a pension (below), not the unemployment benefit.
    const seeking = household.pop - household.invalid;
    const workers = workersIn(household.id);
    const gatherers = paidGatherersOf({ gatherers: household.gatherers, unemployed: Math.max(0, seeking - workers), aid: publicPay.gatheringAid });
    if (gatherers > 0) {
      gatherersByHouse.set(household.id, gatherers);
      gatheringByHouse.set(household.id, centimes(gatherers * publicPay.gatheringAid));
    }
    const pay = householdPublicPayOf({
      pop: seeking,
      workers: workers + gatherers,
      benefitBase: publicPay.benefitBase,
      unemploymentBenefitRate: publicPay.unemploymentBenefitRate,
    });
    unemployedCountByHouse.set(household.id, pay.unemployed);
    if (pay.benefit > 0) benefitByHouse.set(household.id, pay.benefit);
  }

  // The administrators do not look for a job and have no workplace: the city pays them the stipend the player sets
  // (`administratorStipend`, apart from the minimum wage) per administrator and month. A direct charge on the city's funds; without
  // enough of it their house cannot pay its needs, its services are cut off and its tiers (so its skills) stay out of reach.
  const stipendByHouse = new Map();
  for (const household of households) {
    if (!Number.isInteger(household.salaried) || household.salaried < 0) {
      throw new Error(`[producer] house ${household.id} has no count of salaried residents (${household.salaried}): the month cannot be settled`);
    }
    const stipend = centimes(household.salaried * publicPay.administratorStipend);
    if (stipend > 0) stipendByHouse.set(household.id, stipend);
  }

  // The social security's allowance to the households of the sick workers, when the player has chosen it (see SicknessCoverCatalog.js): a share of the wage the absent
  // worker would have earned, less the waiting period. The cover is read only when somebody is absent, so a month with nobody sick settles as it always did.
  const sicknessByHouse = new Map();
  // The wages each house misses because its sick workers do not work (euros); the social security pays a sick worker his allowance after the waiting period, and an invalid
  // resident (who holds no post) a pension from the first day. The insurance companies measure their share on both.
  const someoneIsAway = buildings.some((building) => Object.keys(building.absentSources).length > 0);
  // The pension of the invalid is a flat share of the base of the benefits (the same for every invalid resident, whatever he earned), so it needs no wage.
  const invalidBaseByHouse = new Map(households.filter((household) => household.invalid > 0).map((household) => [household.id, household.invalid * publicPay.benefitBase]));
  const missedSick = new Map();
  for (const building of buildings) {
    if (!isLucrativeBuilding(building.type)) continue;
    const away = building.crews === null
      ? (Object.keys(building.sickAbsentSources).length > 0 ? [{ wage: wagePerWorkerOf({ type: building.type, wageRateOf }), absent: building.sickAbsentSources }] : [])
      : building.crews.map((crew) => ({ wage: centimes(wageRateOf(crew.skill, 1)), absent: crew.absent }));
    for (const { wage, absent } of away) {
      for (const [houseId, count] of Object.entries(absent)) missedSick.set(houseId, (missedSick.get(houseId) ?? 0) + count * wage);
    }
  }
  // What the insurers measure their indemnity on: the wages missed by the sick, and for the invalid the base of the benefits.
  const missedByHouse = new Map(missedSick);
  for (const [houseId, base] of invalidBaseByHouse) missedByHouse.set(houseId, (missedByHouse.get(houseId) ?? 0) + base);
  if ((someoneIsAway || invalidBaseByHouse.size > 0) && assertSicknessCover(publicPay.sicknessCover) === 'secu') {
    for (const houseId of new Set([...missedSick.keys(), ...invalidBaseByHouse.keys()])) {
      const allowance = sumScaledEuros([missedSick.get(houseId) ?? 0, SICKNESS_INDEMNITY_RATE, 1 - SICKNESS_WAITING_SHARE], [invalidBaseByHouse.get(houseId) ?? 0, INVALIDITY_PENSION_RATE]);
      if (allowance > 0) sicknessByHouse.set(houseId, allowance);
    }
  }
  return { benefitByHouse, unemployedCountByHouse, gatheringByHouse, gatherersByHouse, stipendByHouse, sicknessByHouse, missedByHouse };
}

/**
 * The pays of the month, one slot each: a wage per workplace and house, then what the city pays (see `planWithholding`).
 * @param {{ buildings: ReadonlyArray<{ id: string }>, crewsOf: (buildingId: string) => ReadonlyArray<object>, publicPays: ReturnType<typeof planPublicPays> }} month `crewsOf`: the payroll of a building (`payrollCrewsOf`)
 * @returns {Array<import('./WithholdingPolicy.js').PaySlot>}
 */
export function paySlotsOf({ buildings, crewsOf, publicPays: { benefitByHouse, gatheringByHouse, sicknessByHouse, stipendByHouse } }) {
  const slots = [];
  for (const building of buildings) {
    for (const line of wageSplitLines({ workplaceId: building.id, crews: crewsOf(building.id) })) {
      if (line.kind === 'household_wage') slots.push({ key: `wage|${building.id}|${line.holder}`, houseId: line.holder, kind: 'wage', gross: toCentimes(line.amount) });
    }
  }
  for (const [word, byHouse] of [['benefit', benefitByHouse], ['gathering', gatheringByHouse], ['sickness', sicknessByHouse], ['stipend', stipendByHouse]]) {
    for (const [houseId, amount] of byHouse) slots.push({ key: `${word}|${houseId}`, houseId, kind: 'public', gross: toCentimes(amount) });
  }
  return slots;
}

/**
 * Who each pay of the month is for.
 * @param {{ buildings: ReadonlyArray<object>, publicPay: { benefitBase: number }, wageRateOf: Function, people: NamedPeople, gatherersByHouse: Map<string, number> }} month
 * @returns {{ ofWage: (building: object, houseId: string) => import('./PayslipPolicy.js').Payee[], ofPublic: (word: 'benefit' | 'gathering' | 'sickness' | 'stipend', houseId: string) => import('./PayslipPolicy.js').Payee[] }}
 */
export function payeesOfMonth({ buildings, publicPay, wageRateOf, people, gatherersByHouse }) {
  const ofWage = (building, houseId) =>
    wagePayees({ workplaceId: building.id, houseId, crews: paidCrewsOf(building, wageRateOf), staff: people.staff.get(building.id) });
  const sickOf = (houseId) => buildings
    .filter((building) => isLucrativeBuilding(building.type) && (building.sickAbsentSources[houseId] ?? 0) > 0)
    .flatMap((building) => ofWage(building, houseId).filter(({ absent }) => absent).slice(0, building.sickAbsentSources[houseId]));
  const ofPublic = (word, houseId) => {
    const residents = people.residents.get(houseId);
    if (!residents) throw new Error(`[payslip] the city pays the house ${houseId} and nobody there is named`);
    if (word === 'sickness') return allowancePayees({ sick: sickOf(houseId), invalid: residents.invalid, benefitBase: toCentimes(publicPay.benefitBase) });
    if (word === 'stipend') return equalPayees(residents.founders);
    // Those who gather for pay come first among those without a job; the others draw the benefit.
    const gatherers = gatherersByHouse.get(houseId) ?? 0;
    return equalPayees(word === 'gathering' ? residents.unemployed.slice(0, gatherers) : residents.unemployed.slice(gatherers));
  };
  return { ofWage, ofPublic };
}
