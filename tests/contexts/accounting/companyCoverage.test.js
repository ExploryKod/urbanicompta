import { describe, expect, test } from '@jest/globals';
import { cityDealingsOf } from '../../../src/contexts/accounting/domain/policies/CityBuildingDealingsPolicy.js';
import { breakEvenPeopleOf, companyCoverageOf, operatingAidOf } from '../../../src/contexts/accounting/domain/policies/CompanyCoveragePolicy.js';
import { milestoneDraft } from '../../../src/contexts/intelligence/domain/catalogs/NewsDraftCatalog.js';

// The wages of a month are booked on the first day of the next one: the months are counted in turns, or a sale and the wages it pays for would fall apart.
const leg = (account, debit, credit) => ({ account, debit: debit * 100, credit: credit * 100 });
const line = (turn, type, amount, legs) => ({ turn, type, amount, legs, accountBuildingId: 'g', accountKind: null });
const wage = (turn) => line(turn, 'producer_wage', 60, [leg('6411', 60, 0), leg('512', 0, 60)]);
const sale = (turn, euros) => line(turn, 'producer_revenue', euros, [leg('512', euros, 0), leg('707', 0, euros)]);
const stock = (turn, euros) => line(turn, 'od_stock_down_merchandise', euros, [leg('6037', euros, 0), leg('37', 0, euros)]);
const of = (entries) => companyCoverageOf({ entries, buildingIds: ['g'], turn: 20, days: 10 });

describe('what the city carries of a company', () => {
  test('the share of its costs its sales do not pay, once it has paid two months of wages', () => {
    const entries = [wage(10), wage(20), sale(8, 90), stock(9, 75), sale(15, 45), stock(19, 30)];
    expect(of([wage(20), sale(15, 45)])).toBeNull();
    expect(of(entries)).toEqual({ costs: 60, margin: 15, missing: 45, cityPercent: 75, aidBase: 9000 });
    expect(of([...entries, stock(18, 900)])).toMatchObject({ missing: 60, cityPercent: 100 });
    expect(breakEvenPeopleOf({ costs: 60, margin: 15 }, 24)).toBe(100);
    expect(breakEvenPeopleOf({ costs: 60, margin: 1 }, 24)).toBeNull();
  });

  test('the monthly aid pays its share of what is missing, under its cap, and never counts itself as an income', () => {
    const entries = [wage(10), wage(20), sale(15, 20), line(20, 'operating_aid_received', 30, [leg('512', 30, 0), leg('741', 0, 30)]), line(20, 'subsidy_companies_received', 10, [leg('512', 10, 0), leg('741', 0, 10)])];
    const { aidBase } = of(entries);
    expect(aidBase).toBe(9000);
    expect(operatingAidOf({ aidBase, percent: 80, monthlyCap: 100 })).toBe(3600);
    expect(operatingAidOf({ aidBase, percent: 80, monthlyCap: 20 })).toBe(2000);
  });

  test('what the city builds is told apart from what a building costs it each month', () => {
    const city = (turn, type, amount, legs) => ({ ...line(turn, type, amount, legs), accountBuildingId: null, buildingInstanceId: 'g', year: 1 });
    const dealings = cityDealingsOf({ turn: 20, days: 10, year: 1, entries: [
      city(5, 'construction', 100, [leg('2131', 100, 0), leg('515', 0, 100)]),
      city(20, 'operating_aid', 30, [leg('65742', 30, 0), leg('515', 0, 30)]),
      { ...line(20, 'housing_tax_paid', 12, [leg('447', 12, 0), leg('512', 0, 12)]), accountBuildingId: 'house', year: 1 },
    ] });
    expect([...dealings.get('g').values()]).toEqual([
      { type: 'construction', investment: true, month: 0, year: -10000, total: -10000 },
      { type: 'operating_aid', investment: false, month: -3000, year: -3000, total: -3000 },
    ]);
    expect(dealings.get('house').get('housing_tax_paid').month).toBe(1200);
  });

  test('the dépêche asks for the market only while there is none', () => {
    const params = { granaryType: 'Windmill-001', marketType: 'Market-Stall-Red', marketStands: false, cityPercent: 75, missingLabel: '45 €', cashMonths: 0, treasuryMonths: null, people: 24, peopleNeeded: 100, tents: true };
    expect(milestoneDraft('granary-carried', params).action).toEqual({ kind: 'buildTool', toolId: 'Market-Stall-Red' });
    expect(milestoneDraft('granary-carried', { ...params, marketStands: true }).action).toBeUndefined();
  });
});
