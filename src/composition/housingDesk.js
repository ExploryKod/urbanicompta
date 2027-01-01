import { isTent } from '../shared/building-identity/houseLevel.js';
import { BUILDING_KIND_HOUSE, BUILDING_KIND_ROAD, resolveBuildingKind } from '../shared/building-identity/BuildingKind.js';
import { houseIsOutsideHealth } from '../shared/population/workforceQueries.js';
import { residentsCountOf } from '../shared/population/residentsCount.js';
import { rentalValueOf } from '../shared/population/rentalValue.js';
import { compareIds } from '../shared/ordering/compareIds.js';
import { MORTGAGE_DEFERRAL_MONTHS } from '../shared/accounting-catalog/HousingFinanceCatalog.js';
import { dueOf, scheduleOf } from '../contexts/accounting/domain/policies/MortgagePolicy.js';
import { canTakeGroup } from '../contexts/housing/domain/policies/HouseCallPolicy.js';

/** How a household lives in its home: under a tent, as a tenant of the property company, in the city's, or in its own with a loan running or nothing owed. */
const statusOf = ({ tent, owner, loan }) => {
  if (tent) return 'tent';
  if (owner === 'household') return loan ? 'loan' : 'owned';
  return owner === 'company' ? 'rented' : 'city';
};

/**
 * Composition: what the player reads and orders about the real houses (docs/gameplay/TENTS_AND_HOUSES.md), whether from the property company's screen, from the sheet of a house or for
 * the guiding dépêches. Amounts are centimes, but for the settings (euros and fractions, as they are kept).
 * @param {object} deps
 * @param {() => object} deps.accounting
 * @param {() => object} deps.housing
 * @param {ReturnType<import('./housingWorks.js').createHousingWorks>} deps.housingWorks
 * @param {() => Promise<ReadonlyArray<object>>} deps.listRows the buildings of the hamlet
 * @param {() => number} deps.currentTurn
 * @param {() => Promise<void>} deps.shareWorkers shares the workers out again, after an order that took somebody away
 * @param {() => Promise<void>} deps.showFunds shows what the city can spend, after an order that may have moved it
 */
export function createHousingDesk({ accounting, housing, housingWorks, listRows, currentTurn, shareWorkers, showFunds }) {
  const books = () => accounting().housing;
  const ordered = async (order) => {
    const result = await order;
    await showFunds();
    return result;
  };
  const dwellings = async () => (await listRows())
    .filter(({ type }) => resolveBuildingKind(type) === BUILDING_KIND_HOUSE && !houseIsOutsideHealth(type))
    .sort((a, b) => compareIds(a.instanceId, b.instanceId));

  /** The yearly rate the city pays on what it borrowed, weighted by what each loan was; null when it owes nothing. */
  async function costOfMoney() {
    const loans = await accounting().getActiveLoans();
    const amount = loans.reduce((sum, loan) => sum + loan.amount, 0);
    return amount > 0 ? loans.reduce((sum, loan) => sum + loan.amount * loan.interestRate, 0) / amount : null;
  }

  /** How the loans to the households stand: how many run, how many are late, how many households live on a single wage. */
  async function riskOf(loans) {
    const running = [...loans.values()];
    const wages = await Promise.all(running.map(async ({ houseId }) => (await accounting().getHouseResidents(houseId)).filter(({ status }) => status === 'worker').length));
    return { running: running.length, late: running.filter(({ missedInARow }) => missedInARow > 0).length, singleWage: wages.filter((count) => count <= 1).length, owed: running.reduce((sum, { owed }) => sum + owed, 0) };
  }

  return {
    /** How many tents wait for a real house, and what they would all cost the Treasury. @returns {Promise<{ count: number, cost: number }>} */
    describeHomesToBuild: async () => housingWorks.costOfHomes((await dwellings()).filter(isTent)),

    /** The homes as the screen lays them out on its plan of the city, with the roads to find them by. */
    async describeHomes() {
      const rows = await listRows();
      const [loans, ownerOf, boughtWithLoan] = [await books().openLoans(), await books().ownersOf(), await books().boughtWithLoan()];
      const homes = [];
      for (const row of await dwellings()) {
        const { instanceId: houseId, type, level, x, y, footprintWidth: width, footprintHeight: height } = row;
        if (![x, y, width, height].every(Number.isInteger)) throw new Error(`[housing] the house ${houseId} does not say where it stands`);
        const [tent, loan] = [isTent(row), loans.get(houseId) ?? null];
        homes.push({
          houseId, type, level, x, y, width, height, inhabitants: residentsCountOf(row), booked: Boolean(row.booking), status: statusOf({ tent, owner: ownerOf(houseId), loan }),
          repaid: boughtWithLoan.has(houseId), becoming: tent ? await housingWorks.becomingOf(houseId) : null, missedInARow: loan?.missedInARow ?? 0,
        });
      }
      return { homes, roads: rows.filter(({ type }) => resolveBuildingKind(type) === BUILDING_KIND_ROAD).map(({ x, y }) => ({ x, y })) };
    },

    /** What the property company and the city have to pay houses with, and what each tent could do. */
    async describeCompany() {
      const [rows, account, settings, fund, loans] = [await dwellings(), await books().companyAccount(), await books().getSettings(), await books().fund(), await books().openLoans()];
      const tents = [];
      for (const row of rows.filter(isTent)) {
        const { works, price, company, offers } = await housingWorks.describe(row.instanceId);
        tents.push({ houseId: row.instanceId, price, missing: company?.missing ?? null, building: works !== null, rentable: offers?.rent.refusal === null,
          // The money alone may be missing: the household itself could repay.
          creditworthy: offers !== null && (offers.city.refusal === null || offers.city.refusal === 'fund') });
      }
      return {
        company: account && { cash: await books().cashOf(account), origins: await books().companyOrigins() },
        settings, fund, costOfMoney: await costOfMoney(), risk: await riskOf(loans), tents,
      };
    },

    /** All the file of a house says: how its household lives there, what it holds, what happened, and each way to a house of its own. @param {string} houseId */
    async describeHouse(houseId) {
      const found = await housingWorks.describe(houseId);
      const { loan, house, tent } = found;
      const due = loan && loan.instalment !== null ? dueOf(loan) : null;
      const [inhabitants, money] = [residentsCountOf(house), await books().householdMoney(houseId)];
      const cash = await books().cashOf({ buildingId: houseId, accountKind: 'particulier' });
      return {
        ...found, ...(await books().journalOf(houseId)), status: statusOf(found), inhabitants, wealthy: house.wealthy === true && inhabitants > 0,
        wealth: { cash, savings: money - cash, income: await books().incomeOf(houseId) },
        rentalValue: rentalValueOf(house.type, tent ? 1 : house.level) * 100, deferralMonths: MORTGAGE_DEFERRAL_MONTHS,
        loan: loan && { ...loan, due, schedule: due ? scheduleOf(loan) : [] },
        canSearch: !tent && found.owner === 'company' && found.company !== null && inhabitants === 0 && !house.booking && canTakeGroup({ ...house, pop: 0 }, currentTurn()),
        canSpend: await accounting().stateCash(),
      };
    },

    /** @param {number} amount in euros @returns {Promise<boolean>} false when the Treasury cannot */
    giveCapital: (amount) => ordered(books().giveCapital({ turn: currentTurn(), amount })),
    setSettings: (partial) => ordered(books().setSettings(partial)),
    /** More of the city's money is kept aside to lend. @param {number} amount in euros @returns {Promise<boolean>} false when the Treasury cannot */
    async reserveForLoans(amount) {
      const { fund, free } = await books().fund();
      if (Math.round(amount * 100) > free) return false;
      await ordered(books().setSettings({ mortgageFund: Math.round(fund / 100) + amount }));
      return true;
    },
    /** The household rents, and the property company has the house built. @param {string} houseId */
    rent: (houseId) => ordered(housingWorks.rent({ houseId, turn: currentTurn() })),
    /** @param {string} houseId @param {'city' | 'bank'} lender */
    borrow: (houseId, lender) => ordered(housingWorks.borrow({ houseId, lender, turn: currentTurn() })),
    /** The household pays its house at once. @param {string} houseId */
    buy: (houseId) => ordered(housingWorks.buy({ houseId, turn: currentTurn() })),
    /** @param {string} houseId */
    defer: (houseId) => books().book.defer({ turn: currentTurn(), houseId }),
    /** @param {{ houseId: string, centimes: number }} params */
    cede: ({ houseId, centimes }) => ordered(books().cede({ turn: currentTurn(), houseId, centimes })),
    /** Whoever leaves gives up what he was doing at once: he is in one place only. @param {string} houseId */
    async searchTenants(houseId) {
      const result = await housing().searchTenants({ turn: currentTurn(), houseId });
      if (result.sent) await shareWorkers();
      return result;
    },
  };
}
