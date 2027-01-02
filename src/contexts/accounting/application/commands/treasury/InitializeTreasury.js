/**
 * Record the starting capital, the first line of the journal. The treasury is derived from it, so there is no other
 * record to create. Recording it twice is harmless: the capital's business key refuses the second line.
 */
export class InitializeTreasury {
  /**
   * @param {{ execute: Function }} recordCapitalFundsIncome
   * @param {() => Promise<number>} readStartingFunds the capital of the game's difficulty
   * @param {{ hasAnyEntry: () => Promise<boolean> }} journal Says whether the journal already holds a line (or a year closing).
   * @param {() => number} foundingTurn the hamlet's first day, which dates the capital
   */
  constructor(recordCapitalFundsIncome, readStartingFunds, journal, foundingTurn) {
    if (typeof readStartingFunds !== 'function') throw new Error('[treasury] InitializeTreasury needs readStartingFunds');
    if (!journal?.hasAnyEntry) throw new Error('[treasury] InitializeTreasury needs the journal port (hasAnyEntry)');
    if (typeof foundingTurn !== 'function') throw new Error('[treasury] InitializeTreasury needs foundingTurn: the day the capital is dated');
    this.recordCapitalFundsIncome = recordCapitalFundsIncome;
    this.readStartingFunds = readStartingFunds;
    this.journal = journal;
    this.foundingTurn = foundingTurn;
  }

  /**
   * The capital is recorded only into an empty journal: once a purge has folded it into a year closing its business key
   * is gone, and a second capital line would be a phantom gift closed again at every purge.
   * @param {number|null} [startingFunds] an amount imposed by the caller, in place of the difficulty's
   * @returns {Promise<{ recorded: boolean }>}
   */
  async execute(startingFunds = null) {
    if (await this.journal.hasAnyEntry()) return { recorded: false, skipped: true, reason: 'journal_not_empty' };
    const funds = startingFunds ?? (await this.readStartingFunds());
    return this.recordCapitalFundsIncome.execute({
      turn: this.foundingTurn(),
      amount: funds,
      description: `Capital de départ: ${funds}€`,
    });
  }
}
