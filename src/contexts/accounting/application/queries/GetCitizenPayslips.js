import { payslipViewOf, payslipYearsOf, yearToDateOf } from '../../domain/policies/PayslipReadingPolicy.js';
import { buildingsAtWork, payeesOfMonth, paySlotsOf, planPublicPays } from '../../domain/policies/HouseholdPayPlanPolicy.js';
import { payrollCrewsOf } from '../../domain/policies/ProducerChargePolicy.js';
import { payslipOf } from '../../domain/policies/PayslipPolicy.js';
import { planWithholding } from '../../domain/policies/WithholdingPolicy.js';

/** The line each pay of the city is received on (SettleProducerCharges.js). */
const PUBLIC_LINES = Object.freeze({ benefit: 'household_benefit', gathering: 'household_gathering_aid', sickness: 'household_sickness_benefit', stipend: 'public_wage' });

/**
 * The payslips of one citizen: the months already paid, read from the journal, and the running month, estimated as the city stands today by the computation that will settle it.
 * The estimate is never written, and does not know what the days left will change: an illness, a rate, a company that runs out of money.
 */
export class GetCitizenPayslips {
  /** @param {object} deps the ones SettleProducerCharges reads the households' pays with: `listBuildings`, `listHouses`, `getPublicPay`, `getSalaryTax`, `getWageRateOf`, `getNamedPeople`, `getJournalEntries`, and `isMoneyStarted` */
  constructor(deps) {
    this.deps = deps;
  }

  /**
   * @param {{ citizenId: string, houseId: string, period: { year: number, monthIndex: number } }} params `period`: the running month
   * @returns {Promise<{ years: Array<{ year: number, regularisation: number, months: Array<{ estimated: boolean, view: import('../../domain/policies/PayslipReadingPolicy.js').PayslipView, yearToDate: object } | null> }> }>}
   *   the latest year first, the running one always there; a month without a payslip is null; the totals of the year count the months paid only
   */
  async execute({ citizenId, houseId, period }) {
    const paid = payslipYearsOf(await this.deps.getJournalEntries(), { citizenId, houseId });
    // Nobody is paid while the city lives on gifts: the running month has no payslip.
    const running = (await this.deps.isMoneyStarted()) ? await this.#estimate(citizenId, houseId) : null;
    if (paid[0]?.year !== period.year) paid.unshift({ year: period.year, months: Array(12).fill(null), regularisation: 0 });
    return {
      years: paid.map(({ year, months, regularisation }) => ({
        year,
        regularisation,
        months: months.map((view, monthIndex) => {
          const estimated = year === period.year && monthIndex === period.monthIndex;
          const shown = estimated ? running : view;
          return shown && { estimated, view: shown, yearToDate: yearToDateOf(months.slice(0, monthIndex + 1)) };
        }),
      })),
    };
  }

  async #estimate(citizenId, houseId) {
    const buildings = buildingsAtWork(await this.deps.listBuildings());
    const households = await this.deps.listHouses();
    const [publicPay, wageRateOf, taxRate, people] = [await this.deps.getPublicPay(), await this.deps.getWageRateOf(), await this.deps.getSalaryTax(), await this.deps.getNamedPeople()];
    const publicPays = planPublicPays({ buildings, households, publicPay, wageRateOf });
    const byId = new Map(buildings.map((building) => [building.id, building]));
    const slots = paySlotsOf({ buildings, crewsOf: (id) => payrollCrewsOf(byId.get(id), wageRateOf), publicPays }).filter((slot) => slot.houseId === houseId);
    const withholding = planWithholding({ slots, employeeRate: publicPay.employeeContributionRate, taxRate });
    const payees = payeesOfMonth({ buildings, publicPay, wageRateOf, people, gatherersByHouse: publicPays.gatherersByHouse });
    const rates = { employeeRate: publicPay.employeeContributionRate, employerRate: publicPay.employerContributionRate };
    const lines = slots.map(({ key, gross }) => {
      const [word, workplaceId] = key.split('|');
      const wage = word === 'wage';
      return {
        type: wage ? 'household_wage' : PUBLIC_LINES[word],
        accountBuildingId: houseId,
        counterpartyBuildingId: wage ? workplaceId : null,
        payslip: payslipOf({ payees: wage ? payees.ofWage(byId.get(workplaceId), houseId) : payees.ofPublic(word, houseId), gross, withheld: withholding.get(key), ...rates }),
      };
    });
    return payslipViewOf(lines, citizenId);
  }
}
