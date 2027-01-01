import { CASH_PURCHASE_KEPT_MONTHS, RENT_DEPOSIT_MONTHS, RENT_INCOME_MULTIPLE } from '../../../../shared/accounting-catalog/HousingFinanceCatalog.js';
import { housingLoanOfferOf } from './HousingLoanOfferPolicy.js';

const firstThatHolds = (refusals) => refusals.find(([, holds]) => holds)?.[0] ?? null;

/**
 * What the property company asks to let a house to the household of a tent, and why it cannot. Amounts are centimes. Nobody in the tent: it can build for a group to come, and asks nothing of anybody.
 *   - `company`: the founders hold none; `income` and `deposit`: what the household lacks; `capital`: what the company lacks to have the house built.
 * @param {{ rent: number, company: { missing: number } | null, inhabitants: number, income: number, money: number }} params `rent`: a month's; `money`: what the household holds
 */
export function rentOfferOf({ rent, company, inhabitants, income, money }) {
  const [deposit, incomeNeeded] = inhabitants > 0 ? [rent * RENT_DEPOSIT_MONTHS, rent * RENT_INCOME_MULTIPLE] : [0, 0];
  return {
    rent, deposit, incomeNeeded, income, money, inhabitants, missing: company?.missing ?? 0,
    refusal: firstThatHolds([['company', company === null], ['income', income < incomeNeeded], ['deposit', money < deposit], ['capital', (company?.missing ?? 0) > 0]]),
  };
}

/**
 * What it takes to pay a house at once: its price, and some months of income left to live on.
 * @param {{ price: number, inhabitants: number, income: number, money: number }} params centimes
 */
export function cashOfferOf({ price, inhabitants, income, money }) {
  const kept = income * CASH_PURCHASE_KEPT_MONTHS;
  return { price, kept, needed: price + kept, money, refusal: firstThatHolds([['empty', inhabitants < 1], ['money', money < price + kept]]) };
}

/**
 * The loan the bank could make (the city's is housingLoanOfferOf): its own rules, and its own reasons, told once the household's hold no more.
 * @param {{ bank: { rate: number, refusal: 'capital' | 'reserves' | null } | null, principal: number, months: number, prudence: number, inhabitants: number, pays: ReadonlyArray<object | undefined> }} params
 *   `bank`: null when none stands
 */
export function bankLoanOfferOf({ bank, principal, months, prudence, inhabitants, pays }) {
  if (bank === null) return { principal, refusal: 'no_bank' };
  const offer = housingLoanOfferOf({ principal, rate: bank.rate, months, prudence, available: principal, inhabitants, pays });
  return { ...offer, bankRefusal: bank.refusal, refusal: offer.refusal ?? bank.refusal };
}
