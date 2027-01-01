import { expect, test } from '@jest/globals';
import db from '../../src/core/persistence/dexie/db.js';
import { getOrCreateAccountingContext } from '../../src/composition/createAccountingContext.js';
import { getOrCreateConstructionContext } from '../../src/composition/createConstructionContext.js';
import { houseFoundingCapitalOf } from '../../src/contexts/accounting/domain/policies/FoundingCapitalPolicy.js';
import { houseFileModel } from '../../src/presentation/dom/housing/houseFileModel.js';
import { bindSessionRuntime } from '../../src/composition/sessionRuntime.js';
import { startPrefabBench } from '../helpers/prefabBench.js';

// The whole chain on the starter city, where two houses are put back under canvas: each way to a house of its own, from the household that signs to the books of who pays.
test('a household rents, borrows or pays at once, and the books of everybody agree', async () => {
  const bench = await startPrefabBench('urbanicompta-tour-107');
  const shown = [];
  bindSessionRuntime({ gameUI: { updateFunds: (funds) => shown.push(funds) } });
  try {
    const construction = getOrCreateConstructionContext();
    const desk = construction.housingDesk;
    const accounting = getOrCreateAccountingContext();
    const company = await accounting.housing.companyAccount();
    const bankId = (await db.houses.toArray()).find(({ type }) => type === 'Bank').instanceId;
    const booksBalance = async () => {
      await accounting.getBuildingBalanceSheet(company.buildingId, company.accountKind);
      await accounting.getBuildingBalanceSheet(bankId, null);
    };
    const waysOf = async (houseId) => Object.fromEntries(houseFileModel(await desk.describeHouse(houseId)).ways.map((way) => [way.id, way.action.enabled]));
    const homeOf = async (houseId) => (await desk.describeHomes()).homes.find((home) => home.houseId === houseId);
    const closest = async (wanted) => {
      for (const { houseId } of (await desk.describeHomes()).homes) if (wanted(await desk.describeHouse(houseId))) return houseId;
      throw new Error('the starter city has no such household');
    };
    // One household earns enough to rent, another could pay its house at once, a third only with a loan.
    const buyer = await closest(({ offers }) => offers.cash.refusal === null);
    const borrower = await closest(({ offers, house }) => offers.bank.refusal === null && house.instanceId !== buyer);
    const tenant = await closest(({ house, wealth }) => ![buyer, borrower].includes(house.instanceId) && wealth.income >= 1200 && wealth.cash >= 800);

    await db.houses.update(tenant, { level: 0 });
    const before = await desk.describeCompany();
    expect(before.tents).toMatchObject([{ houseId: tenant, price: 21800, building: false, rentable: false }]);
    // What the Treasury still has to find: the price less what the company has and the ground (40 €), paid back to the city, and the capital of the business the house opens.
    const { type } = await db.houses.get(tenant);
    const cost = Math.max(0, 21800 - before.company.cash) - 4000 + Math.round(houseFoundingCapitalOf(type) * 100);
    expect(await desk.describeHomesToBuild()).toEqual({ count: 1, cost: Math.max(0, cost) });

    // What is kept aside is not the city's to spend any more, and comes back when it is freed.
    const { funds } = await accounting.getSpendableFunds();
    expect(await desk.reserveForLoans(300)).toBe(true);
    expect(await accounting.getSpendableFunds()).toEqual({ funds: funds - 300, blocked: 300 });
    expect(await desk.reserveForLoans(Math.ceil(funds))).toBe(false);
    await desk.setSettings({ mortgageFund: 0 });
    expect(shown).toEqual([funds - 300, funds]);

    // To rent: the company must be able to build, and it keeps the deposit.
    expect((await waysOf(tenant)).rent).toBe(false);
    expect(await desk.giveCapital(600)).toBe(true);
    expect((await waysOf(tenant)).rent).toBe(true);
    const held = (await desk.describeCompany()).company;
    expect(Object.values(held.origins).reduce((sum, amount) => sum + amount, 0)).toBe(held.cash);
    expect(await desk.rent(tenant)).toEqual({ ordered: true });
    expect((await desk.describeCompany()).company.cash).toBe(held.cash - 4000 + 800);
    expect([await homeOf(tenant), (await desk.describeHouse(tenant)).deposit]).toMatchObject([{ status: 'tent', becoming: 'rented' }, 800]);
    expect(await desk.describeHomesToBuild()).toEqual({ count: 0, cost: 0 });
    await booksBalance();
    // The works given up, the deposit goes back.
    const siteOf = async (houseId) => (await construction.listSites()).find(({ replaces }) => replaces === houseId);
    await construction.cancelSite({ city: null, id: (await siteOf(tenant)).id, turn: 107 });
    expect((await desk.describeHouse(tenant)).deposit).toBe(0);

    // To pay at once for a house to build: the city has the price, builds, and gives it back if it gives up.
    await db.houses.update(buyer, { level: 0 });
    const [purse, treasury] = [(await desk.describeHouse(buyer)).wealth.cash, await accounting.stateCash()];
    expect(await desk.buy(buyer)).toEqual({ ordered: true });
    expect([(await desk.describeHouse(buyer)).wealth.cash, await accounting.stateCash()]).toEqual([purse - 21800, treasury + 21800]);
    expect(await homeOf(buyer)).toMatchObject({ status: 'tent', becoming: 'owned' });
    const site = await siteOf(buyer);
    await construction.housingWorks.recordDelivery({ turn: 107, site });
    await db.houses.update(buyer, { level: 1 });
    expect(await homeOf(buyer)).toMatchObject({ status: 'owned', repaid: false });
    await db.houses.update(buyer, { level: 0 });
    await construction.cancelSite({ city: null, id: site.id, turn: 107 });
    expect([(await desk.describeHouse(buyer)).wealth.cash, await accounting.stateCash()]).toEqual([purse, treasury]);

    // A tenant buys the house it lives in from the property company, with a loan of the bank: the city lends nothing.
    const sold = (await desk.describeHouse(borrower)).price;
    const seller = (await desk.describeCompany()).company.cash;
    expect(await desk.borrow(borrower, 'bank')).toEqual({ ordered: true });
    expect((await desk.describeCompany()).company.cash).toBe(seller + sold);
    expect(await accounting.stateCash()).toBe(treasury);
    const file = await desk.describeHouse(borrower);
    expect(file).toMatchObject({ status: 'loan', offers: null, loan: { lender: bankId, owed: sold } });
    expect(houseFileModel(file).orders.map(({ id }) => id)).toEqual(['defer']);
    await booksBalance();
  } finally {
    bench.stop();
  }
}, 60000);
