import { describe, test, expect } from '@jest/globals';
import { requireActiveHamletId } from '../../../src/core/persistence/hamlet/hamletSession.js';
import { GetCitizenPayslips } from '../../../src/contexts/accounting/application/queries/GetCitizenPayslips.js';
import { namedPeopleIn, residentId, SettleProducerCharges } from '../../helpers/settleProducerCharges.js';
import { companyYearReaderOf } from '../../helpers/companyYearReader.js';
import { householdYearReaderOf } from '../../helpers/householdYearReader.js';
import { booked } from '../../helpers/booked.js';

// The rule the estimate stands on: it is the settlement's own computation, so a month where nothing changes is paid what was estimated, to the centime.
const HOUSE = 'house-1';
const BUILDINGS = [
  { id: 'bank-1', type: 'Bank', workerSources: { [HOUSE]: 3 }, absentSources: { [HOUSE]: 1 }, sickAbsentSources: { [HOUSE]: 1 } },
  { id: HOUSE, type: 'House-Blue', workerSources: {}, absentSources: {} },
];
const HOUSEHOLDS = [{ id: HOUSE, pop: 6, salaried: 0, gatherers: 1, invalid: 1 }];

function townWith(journal) {
  return {
    requireActiveHamletId,
    borrowFromBank: async () => 0,
    getTimeInfo: () => ({ year: 1, monthIndex: 5, month: 'Juin' }),
    listBuildings: async () => BUILDINGS,
    sumGoodsFlowsByPair: async () => [],
    sumServiceFlows: async () => [],
    getServiceSubsidies: async () => ({}),
    getHouseOwners: async () => () => 'company',
    getOwnerRetentionRate: async () => 0,
    getServicePrice: () => 0,
    fundsOf: async () => 0,
    companyFundsOf: async () => 1e9,
    getJournalEntries: async () => [...journal],
    getVatRates: async () => ({}),
    sumHouseSales: async () => [],
    sumBankInterestByBuilding: async () => [{ buildingId: 'bank-1', amountHT: 1000 }],
    sumOtherExpensesByBuilding: async () => [],
    listHouses: async () => HOUSEHOLDS,
    getPublicPay: async () => ({ benefitBase: 97.31, unemploymentBenefitRate: 0.7, employerContributionRate: 0.25, employeeContributionRate: 0.1, administratorStipend: 0, gatheringAid: 6, sicknessCover: 'secu' }),
    getWageRateOf: async () => () => 133.37,
    getSalaryTax: async () => ({ threshold1: 100, rate1: 0.1, threshold2: 300, rate2: 0.3 }),
    getCorporateTaxRate: async () => 0,
    getHouseMaintenanceSubsidyRate: async () => 1,
    listSpoilage: async () => [],
    recordServiceCutOff: async () => {},
    buildingMaintenanceCost: () => 0,
    readCompanyYear: companyYearReaderOf(journal),
    readHouseholdYear: householdYearReaderOf(journal),
    getNamedPeople: async () => namedPeopleIn(BUILDINGS, HOUSEHOLDS),
    recordLedgerEntry: async (line) => {
      // June is paid on the first day of July
      journal.push({ ...booked(line), year: 1, month: 7 });
      return { recorded: true };
    },
  };
}

describe('the payslips of a citizen', () => {
  test('the estimate of a month is what the settlement then pays: at work, sick, invalid, unemployed', async () => {
    const journal = [];
    const deps = townWith(journal);
    const payslips = new GetCitizenPayslips({ ...deps, isMoneyStarted: async () => true });
    const june = (citizenId, monthIndex) => payslips.execute({ citizenId, houseId: HOUSE, period: { year: 1, monthIndex } }).then(({ years }) => years[0].months[5]);
    const citizens = Array.from({ length: 6 }, (_, index) => residentId(HOUSE, index));
    const estimates = await Promise.all(citizens.map((id) => june(id, 5)));

    await new SettleProducerCharges(deps).execute({ time: 2, deliveredTime: 1 });
    const paid = await Promise.all(citizens.map((id) => june(id, 6)));

    expect(estimates.map(({ estimated }) => estimated)).toEqual(Array(6).fill(true));
    expect(paid.map(({ estimated }) => estimated)).toEqual(Array(6).fill(false));
    expect(paid.map(({ view }) => view)).toEqual(estimates.map(({ view }) => view));
    // Two at work, one off sick (named by the bank, paid by the city), one invalid, and two without a job: one gathers for the city's pay and draws no benefit, the other draws it.
    expect(paid.map(({ view }) => [view.jobs.length, view.publicPays.map(({ type }) => type).join()])).toEqual([
      [1, ''], [1, ''], [1, 'household_sickness_benefit'], [0, 'household_sickness_benefit'], [0, 'household_gathering_aid'], [0, 'household_benefit'],
    ]);
    expect(journal.find(({ type }) => type === 'gathering_aid')).toMatchObject({ amount: 6, accountBuildingId: null });
    // Nothing is lost between the citizens and their household's account.
    const received = journal.filter(({ payslip }) => payslip).flatMap(({ legs }) => legs).filter(({ account }) => account === '512').reduce((sum, { debit }) => sum + debit, 0);
    expect(paid.reduce((sum, { view }) => sum + view.net, 0)).toBe(received);
  });
});
