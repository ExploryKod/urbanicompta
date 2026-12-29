import { MONTHS_PER_YEAR } from '../../../../../shared/time/TimeCalendar.js';
import { externalBalanceOf } from '../../../domain/policies/ExternalBalancePolicy.js';

/** What comes into the city and what leaves it (ExternalBalancePolicy.js), read from the fold of the journal's legs like the treasury: no line is read a second time, nothing is stored. */
export class GetExternalBalance {
  /**
   * @param {{ getLegsFold: () => Promise<import('../../../domain/policies/LegsFold.js').LegsFold> }} journalRepository
   * @param {import('../../ports/GameTimePort.js').GameTimePort} gameTimePort
   */
  constructor(journalRepository, gameTimePort) {
    this.journalRepository = journalRepository;
    this.gameTimePort = gameTimePort;
  }

  /**
   * The twelve months of a year and the year. A year closed by a purge keeps its total, not its months (`monthsKnown`: false).
   * @param {{ hamletId: string, year: number }} params
   */
  async ofYear({ hamletId, year }) {
    const fold = await this.journalRepository.getLegsFold();
    const months = Array.from({ length: MONTHS_PER_YEAR }, (_, monthIndex) => fold.cashByType({ hamletId, year, month: monthIndex + 1 }));
    const total = fold.cashByType({ hamletId, year });
    return { months: months.map(externalBalanceOf), total: externalBalanceOf(total), monthsKnown: total.size === 0 || months.some((month) => month.size > 0) };
  }

  /**
   * The last months, the running one included.
   * @param {{ months: number }} params
   */
  async ofLastMonths({ months }) {
    const fold = await this.journalRepository.getLegsFold();
    const { year, monthIndex } = this.gameTimePort.getTimeInfo(this.gameTimePort.currentTurn());
    const last = year * MONTHS_PER_YEAR + monthIndex;
    const sum = new Map();
    for (let index = last - months + 1; index <= last; index += 1) {
      const moved = fold.cashByType({ year: Math.floor(index / MONTHS_PER_YEAR), month: (((index % MONTHS_PER_YEAR) + MONTHS_PER_YEAR) % MONTHS_PER_YEAR) + 1 });
      for (const [type, centimes] of moved) sum.set(type, (sum.get(type) ?? 0) + centimes);
    }
    return externalBalanceOf(sum);
  }
}
