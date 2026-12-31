import { TimeManager } from '../shared/time/TimeManager.js';
import { getOrCreateAccountingContext } from './createAccountingContext.js';
import { getOrCreateSupplyContext } from './createSupplyContext.js';
import { parityOf } from './purchasingPower.js';

/**
 * On a month's last day, whoever computed it: how many people live here and how the prices compare, which nothing could tell later (ProductHistoryPolicy.js).
 * @param {number} time the day that has just been played
 */
export async function recordEconomyReading(time) {
  const { year, monthIndex, dayInMonth } = TimeManager.getTimeInfo(time);
  if (dayInMonth !== TimeManager.DAYS_PER_MONTH) return;
  await getOrCreateAccountingContext().recordEconomyReading({ year, monthIndex, parity: parityOf(await getOrCreateSupplyContext().describeResidentBasket()) });
}
