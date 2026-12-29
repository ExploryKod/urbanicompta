import { rateOfCentimes } from '../../../../shared/money/fixedPoint.js';
import { MONTHS_PER_YEAR } from '../../../../shared/time/TimeCalendar.js';
import { YEAR_CLOSING_TYPE } from './YearClosingPolicy.js';
import { PAYSLIP_TYPES, withheldOf } from './WithholdingPolicy.js';

/**
 * The payslips of a citizen, read from the lines that name them (PayslipPolicy.js): nothing is computed again, the shares are the ones the journal kept.
 * A month is paid on the first day of the next one, so the lines dated in May are April's payslip. Sums are in centimes.
 *
 * @typedef {object} PayslipView
 * @property {Array<{ employerId: string, skill: string, wage: number, absent: boolean, paid: number, owed: number }>} jobs the wage of the month: `paid`, and what the company still `owed` of it
 * @property {Array<{ employerId: string, skill: string, paid: number }>} late wages of earlier months, paid with this one
 * @property {Array<{ type: string, paid: number, wage: number, absent: boolean }>} publicPays what the city pays: benefit, allowance, stipend
 * @property {{ base: number, rate: number, amount: number, employerBase: number, employerRate: number, employerAmount: number }} contributions the employee's and the employer's
 * @property {number} gross @property {number} netBeforeTax @property {number} tax @property {number} net
 */

const WAGE = 'household_wage';
const WAGE_OWED = 'od_payable_wage';

/** @param {{ year: number, month: number }} written the month a line is dated in (1 to 12) @returns {{ year: number, monthIndex: number }} the month it pays */
const paidMonthOf = ({ year, month }) => (month === 1 ? { year: year - 1, monthIndex: MONTHS_PER_YEAR - 1 } : { year, monthIndex: month - 2 });

/** What a household was paid in a month, net of the contribution: a wage paid late is taxed on top of it. @param {{ year: number, month: number }} written */
export function receivedInMonth(entries, houseId, { year, month }) {
  return entries
    .filter((entry) => PAYSLIP_TYPES.has(entry.type) && entry.accountBuildingId === houseId && entry.year === year && entry.month === month)
    .reduce((sum, entry) => sum + Math.round(entry.amount * 100) - withheldOf(entry).contribution, 0);
}

/**
 * The payslip of a citizen out of the lines of one month, null when none is for them.
 * @param {ReadonlyArray<{ type: string, accountBuildingId?: string | null, counterpartyBuildingId?: string | null, payslip?: import('./PayslipPolicy.js').Payslip }>} lines
 * @param {string} citizenId
 * @returns {PayslipView | null}
 */
export function payslipViewOf(lines, citizenId) {
  const rows = lines.flatMap(({ type, accountBuildingId, counterpartyBuildingId, payslip }) => (payslip?.people ?? [])
    .filter((person) => person.citizenId === citizenId)
    .map((person) => ({ ...person, type, late: payslip.late, employeeRate: payslip.employeeRate, employerRate: payslip.employerRate, employerId: type === WAGE_OWED ? accountBuildingId : counterpartyBuildingId })));
  if (rows.length === 0) return null;
  const sum = (list, field) => list.reduce((total, row) => total + row[field], 0);
  const paid = rows.filter(({ type }) => type !== WAGE_OWED);
  const wages = rows.filter(({ type, late }) => (type === WAGE || type === WAGE_OWED) && !late);
  const jobs = new Map();
  for (const { type, employerId, skill, wage, absent, gross } of wages) {
    const key = `${employerId}|${skill}`;
    const job = jobs.get(key) ?? { employerId, skill, wage, absent, paid: 0, owed: 0 };
    job[type === WAGE ? 'paid' : 'owed'] += gross;
    jobs.set(key, job);
  }
  const taxedWages = paid.filter(({ type }) => type === WAGE);
  const gross = sum(paid, 'gross');
  const contribution = sum(paid, 'contribution');
  const tax = sum(paid, 'tax');
  return {
    jobs: [...jobs.values()],
    late: rows.filter(({ late }) => late).map((row) => ({ employerId: row.employerId, skill: row.skill, paid: row.gross })),
    publicPays: paid.filter(({ type }) => type !== WAGE).map((row) => ({ type: row.type, paid: row.gross, wage: row.wage, absent: row.absent })),
    contributions: {
      base: sum(taxedWages, 'gross'), rate: taxedWages[0]?.employeeRate ?? 0, amount: contribution,
      // The employer's is due on the whole wage of the month, paid or not.
      employerBase: sum(wages, 'gross'), employerRate: wages[0]?.employerRate ?? 0, employerAmount: wages.reduce((total, row) => total + rateOfCentimes(row.gross, row.employerRate), 0),
    },
    gross,
    netBeforeTax: gross - contribution,
    tax,
    net: gross - contribution - tax,
  };
}

/** What the payslips of a year add up to, from January to a month. @param {ReadonlyArray<PayslipView | null>} months */
export function yearToDateOf(months) {
  const totals = { gross: 0, contribution: 0, tax: 0, net: 0 };
  for (const view of months) {
    if (!view) continue;
    totals.gross += view.gross;
    totals.contribution += view.contributions.amount;
    totals.tax += view.tax;
    totals.net += view.net;
  }
  return totals;
}

/**
 * Every payslip of a citizen the journal still holds, by year, the latest first. A purged year is left out: only the pay of its December, written in the next one, is left of it.
 * @param {ReadonlyArray<object>} entries the journal
 * @param {{ citizenId: string, houseId: string }} citizen
 * @returns {Array<{ year: number, months: Array<PayslipView | null>, regularisation: number }>} twelve months a year; `regularisation`: what the household owed (above nothing) or was given
 *   back (below) when its tax of the year was worked out
 */
export function payslipYearsOf(entries, { citizenId, houseId }) {
  const closed = new Set(entries.filter(({ type }) => type === YEAR_CLOSING_TYPE).map(({ year }) => year));
  const linesByMonth = new Map();
  const regularisations = new Map();
  for (const entry of entries) {
    if (entry.accountBuildingId === houseId && (entry.type === 'income_tax' || entry.type === 'income_tax_refund')) {
      const amount = Math.round(entry.amount * 100) * (entry.type === 'income_tax' ? 1 : -1);
      regularisations.set(entry.year, (regularisations.get(entry.year) ?? 0) + amount);
    }
    if (!entry.payslip || (entry.accountBuildingId !== houseId && entry.counterpartyBuildingId !== houseId)) continue;
    const { year, monthIndex } = paidMonthOf(entry);
    if (closed.has(year)) continue;
    const key = year * MONTHS_PER_YEAR + monthIndex;
    linesByMonth.set(key, [...(linesByMonth.get(key) ?? []), entry]);
  }
  const years = new Map();
  for (const [key, lines] of linesByMonth) {
    const view = payslipViewOf(lines, citizenId);
    if (!view) continue;
    const year = Math.floor(key / MONTHS_PER_YEAR);
    if (!years.has(year)) years.set(year, Array(MONTHS_PER_YEAR).fill(null));
    years.get(year)[key % MONTHS_PER_YEAR] = view;
  }
  return [...years].sort(([a], [b]) => b - a).map(([year, months]) => ({ year, months, regularisation: regularisations.get(year) ?? 0 }));
}
