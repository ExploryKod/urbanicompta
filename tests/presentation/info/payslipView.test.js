/**
 * @jest-environment jsdom
 */
import { describe, test, expect } from '@jest/globals';
import { payslipViewOf, yearToDateOf } from '../../../src/contexts/accounting/domain/policies/PayslipReadingPolicy.js';
import { payslipElement } from '../../../src/presentation/dom/info/views/payslipView.js';

const wage = (type, gross, contribution, tax, extra = {}) => ({
  type,
  accountBuildingId: type === 'household_wage' ? 'house' : 'bank',
  counterpartyBuildingId: type === 'household_wage' ? 'bank' : 'house',
  payslip: { late: false, employeeRate: 0.1, employerRate: 0.25, people: [{ citizenId: 'lea', skill: 'finance', wage: 3000, absent: false, gross, contribution, tax, ...extra }] },
});

const figures = (root) => root.textContent.replace(/\s/g, ' ');
const rowsOf = (root) => Object.fromEntries([...root.querySelectorAll('tbody tr:not(.payslip__part)')].map((row) => [row.querySelector('th').firstChild.textContent, row.children[3].textContent]));

// The screen reads the journal's shares: what it shows must add up from the gross to the net, whatever the month was.
describe('the payslip of a citizen', () => {
  const partly = payslipViewOf([wage('household_wage', 2000, 200, 90), wage('od_payable_wage', 1000, 0, 0)], 'lea');
  const sick = payslipViewOf([
    wage('household_wage', 0, 0, 0, { absent: true }),
    { type: 'household_sickness_benefit', accountBuildingId: 'house', counterpartyBuildingId: null, payslip: { late: false, employeeRate: 0.1, employerRate: 0.25, people: [{ citizenId: 'lea', skill: 'finance', wage: 3000, absent: true, gross: 1400, contribution: 0, tax: 0 }] } },
  ], 'lea');
  const months = Array(12).fill(null);
  months[1] = { estimated: false, view: partly, yearToDate: yearToDateOf([partly]) };
  months[2] = { estimated: true, view: sick, yearToDate: yearToDateOf([partly]) };
  const root = payslipElement({ firstName: '<b>Léa</b>', houseType: 'House-Blue', buildings: { bank: { type: 'Bank' } }, years: [{ year: 1, regularisation: 0, months }] });

  test('the running month is shown first, as an estimate: the absence is taken off, the city pays the allowance', () => {
    expect(root.querySelector('.payslip__net').textContent).toContain('Net estimé');
    expect(rowsOf(root)).toMatchObject({ 'Absence pour maladie': '-30,00€', 'Indemnité maladie (versée par la ville)': '14,00€', Brut: '14,00€', 'Impôt retenu': '0,00€', 'Net estimé': '14,00€' });
    expect(root.querySelector('b')).toBeNull();
  });

  test('a month paid in part goes from the gross to the net, and says what the company still owes', () => {
    root.querySelectorAll('.payslip__month')[1].click();

    expect(rowsOf(root)).toMatchObject({ 'Salaire · Finance': '30,00€', 'Non versé par l’entreprise': '-10,00€', Brut: '20,00€', 'Cotisations sociales': '-2,00€', 'Net avant impôt': '18,00€', 'Impôt retenu': '-0,90€', 'Net payé': '17,10€' });
    expect(figures(root)).toContain('Reste dû par l’entreprise : 10,00€');
    expect(root.querySelectorAll('.payslip__month:disabled')).toHaveLength(10);
  });
});
