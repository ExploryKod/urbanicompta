import { MONTHS_PER_YEAR } from '../../../../shared/time/TimeCalendar.js';

/**
 * Where a city stands between gifts and money (docs/gameplay/GIFT_TO_MONEY.md), read from two informative lines the Rust server writes in its journal (gift.rs).
 * While it lives on gifts nothing has a price, nobody is paid and nothing is taxed.
 */
export const MONEY_AGREED_TYPE = 'info_money_agreed';
export const MONEY_STARTED_TYPE = 'info_money_started';

/**
 * @param {ReadonlyArray<{ type: string }>} entries the hamlet's journal
 * @returns {'gift' | 'agreed' | 'money'} `agreed`: still gifts, money starts when the next month opens
 */
export function moneyStageOf(entries) {
  let stage = 'gift';
  for (const { type } of entries) {
    if (type === MONEY_STARTED_TYPE) return 'money';
    if (type === MONEY_AGREED_TYPE) stage = 'agreed';
  }
  return stage;
}

/**
 * The month money started in, counted from the start of the game: what was given before it has no price, and is no cost of what is sold after it.
 * @param {ReadonlyArray<{ type: string, year: number, month: number }>} entries the hamlet's journal
 * @returns {number | null} null while the city lives on gifts
 */
export function moneyStartOf(entries) {
  const line = entries.find(({ type }) => type === MONEY_STARTED_TYPE);
  return line ? line.year * MONTHS_PER_YEAR + line.month - 1 : null;
}
