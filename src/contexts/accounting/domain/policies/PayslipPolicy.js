import { compareIds } from '../../../../shared/ordering/compareIds.js';
import { rateOfCentimes, toBasisPoints } from '../../../../shared/money/fixedPoint.js';
import { INVALIDITY_PENSION_RATE, SICKNESS_INDEMNITY_RATE, SICKNESS_WAITING_SHARE } from '../../../../shared/accounting-catalog/SicknessCoverCatalog.js';
import { withholdIncomeTax } from './ProducerChargePolicy.js';

/**
 * Who a pay is for. The journal books a household's pay as one line per payer; the line carries the `payslip` that says which of its citizens it pays, and how much each, written with
 * it and never recomputed: a citizen may since have fallen ill, changed jobs or left. The shares add up to the line, to the centime. The server writes the same (payslips.rs).
 *
 * Sums are in centimes.
 *
 * @typedef {{ citizenId: string, skill: string | null, wage: number, absent: boolean, gross: number, contribution: number, tax: number }} PaidCitizen
 *   `wage`: a full month of the trade (what an allowance is counted on, for the sick and the invalid; the share itself for the other pays of the city); `absent`: off sick, so not paid by
 *   the employer; `skill`: null for a pay that is no wage
 * @typedef {{ late: boolean, employeeRate: number, employerRate: number, people: PaidCitizen[] }} Payslip `late`: a wage of an earlier month, paid now
 * @typedef {{ citizenId: string, skill: string | null, wage: number, absent: boolean, weight: number | bigint }} Payee
 */

/** The lines that carry the payslip of a wage: what is paid of it, and what the company still owes of it. */
const WAGE_PAID = 'household_wage';
const WAGE_OWED = 'od_payable_wage';

/**
 * A whole sum shared by weights: the shares add up to it, and none is above its weight as long as the sum is not above theirs.
 * @param {number} total centimes
 * @param {ReadonlyArray<number | bigint>} weights whole
 * @returns {number[]}
 */
export function shareOut(total, weights) {
  const sum = weights.reduce((acc, weight) => acc + BigInt(weight), 0n);
  if (sum <= 0n) {
    if (total !== 0) throw new Error(`[payslip] ${total} centimes to share out and nobody to receive them`);
    return weights.map(() => 0);
  }
  let reached = 0n;
  let given = 0n;
  return weights.map((weight) => {
    reached += BigInt(weight);
    const upTo = (BigInt(total) * reached) / sum;
    const share = upTo - given;
    given = upTo;
    return Number(share);
  });
}

/**
 * The payslip of one line: its gross shared by the payees' weights, what it withholds by what each is paid.
 * @param {{ payees: Payee[], gross: number, withheld: { contribution: number, tax: number }, employeeRate: number, employerRate: number, late?: boolean }} pay
 * @returns {Payslip}
 */
export function payslipOf({ payees, gross, withheld, employeeRate, employerRate, late = false }) {
  const grosses = shareOut(gross, payees.map(({ weight }) => weight));
  const contributions = shareOut(withheld.contribution, grosses);
  const taxes = shareOut(withheld.tax, grosses.map((share, index) => share - contributions[index]));
  return {
    late,
    employeeRate,
    employerRate,
    people: payees.map(({ citizenId, skill, wage, absent }, index) => ({
      citizenId, skill, wage: wage ?? grosses[index], absent, gross: grosses[index], contribution: contributions[index], tax: taxes[index],
    })),
  };
}

/**
 * The citizens of a house a workplace pays, trade by trade: those at work for a full wage, the sick for nothing.
 * @param {{ workplaceId: string, houseId: string, crews: ReadonlyArray<{ skill: string, wage: number, sources: Record<string, number>, absent: Record<string, number> }>,
 *   staff: ReadonlyArray<{ byHouse: Record<string, string[]> }> | undefined }} workplace `crews`: who works (`sources`) and who is off sick (`absent`), the wage in centimes;
 *   `staff`: the names of the same crews, the sick last
 * @returns {Payee[]}
 */
export function wagePayees({ workplaceId, houseId, crews, staff }) {
  return crews.flatMap(({ skill, wage, sources, absent }, index) => {
    const names = staff?.[index]?.byHouse[houseId] ?? [];
    const working = sources[houseId] ?? 0;
    if (names.length !== working + (absent[houseId] ?? 0)) {
      throw new Error(`[payslip] ${workplaceId} employs ${working} + ${absent[houseId] ?? 0} (off sick) people of the house ${houseId} at "${skill}", and ${names.length} are named`);
    }
    return names.map((citizenId, position) => ({ citizenId, skill, wage, absent: position >= working, weight: position < working ? wage : 0 }));
  });
}

/** Those who share a pay of the city equally (the unemployed of a house, its founders). @param {ReadonlyArray<string>} citizenIds @returns {Payee[]} */
export const equalPayees = (citizenIds) => citizenIds.map((citizenId) => ({ citizenId, skill: null, wage: null, absent: false, weight: 1 }));

/**
 * Those the sickness allowance of a house is for: the sick workers on the wage they miss, the invalid on the base of the benefits.
 * @param {{ sick: ReadonlyArray<{ citizenId: string, skill: string, wage: number }>, invalid: ReadonlyArray<string>, benefitBase: number }} house centimes
 * @returns {Payee[]}
 */
export function allowancePayees({ sick, invalid, benefitBase }) {
  const points = (rate) => BigInt(toBasisPoints(rate));
  return [
    ...sick.map(({ citizenId, skill, wage }) => ({
      citizenId, skill, wage, absent: true, weight: BigInt(wage) * points(SICKNESS_INDEMNITY_RATE) * points(1 - SICKNESS_WAITING_SHARE),
    })),
    ...invalid.map((citizenId) => ({ citizenId, skill: null, wage: benefitBase, absent: false, weight: BigInt(benefitBase) * points(INVALIDITY_PENSION_RATE) * points(1) })),
  ];
}

/**
 * What a company still owes each citizen of a house, from the payslips of the wages it could not pay and of the late ones it has paid since.
 * @param {ReadonlyArray<object>} entries the journal lines
 * @param {{ debtorId: string, accountKind: string | null, creditorId: string }} debt
 * @returns {Payee[]} by citizen, then trade
 */
export function wagePayeesOwed(entries, { debtorId, accountKind, creditorId }) {
  const owed = new Map();
  for (const entry of entries) {
    const isOwed = entry.type === WAGE_OWED && entry.accountBuildingId === debtorId && (entry.accountKind ?? null) === accountKind && entry.counterpartyBuildingId === creditorId;
    const isPaid = entry.type === WAGE_PAID && entry.payslip?.late === true && entry.accountBuildingId === creditorId && entry.counterpartyBuildingId === debtorId;
    if (!isOwed && !isPaid) continue;
    if (!entry.payslip) throw new Error(`[payslip] the ${entry.type} line "${entry.description}" does not say who it is for`);
    for (const { citizenId, skill, gross } of entry.payslip.people) {
      const key = `${citizenId}|${skill}`;
      const row = owed.get(key) ?? { citizenId, skill, weight: 0 };
      row.weight += isOwed ? gross : -gross;
      owed.set(key, row);
    }
  }
  return [...owed.values()]
    .filter(({ weight }) => weight > 0)
    .sort((a, b) => compareIds(a.citizenId, b.citizenId) || compareIds(a.skill, b.skill))
    .map((row) => ({ ...row, wage: null, absent: false }));
}

/**
 * What a wage paid late withholds: the contribution at the rate in force, and the income tax this money adds to what the household already receives in the month.
 * @param {{ gross: number, received: number, employeeRate: number, taxRate: { threshold1: number, rate1: number, threshold2: number, rate2: number } }} pay `received`: what the
 *   household is paid that month besides, net of the contribution; centimes
 * @returns {{ contribution: number, tax: number }}
 */
export function withholdLateWage({ gross, received, employeeRate, taxRate }) {
  const contribution = rateOfCentimes(gross, employeeRate);
  const taxOn = (amount) => Math.round(withholdIncomeTax({ gross: amount / 100, ...taxRate }).incomeTax * 100);
  const net = gross - contribution;
  return { contribution, tax: Math.min(net, taxOn(received + net) - taxOn(received)) };
}
