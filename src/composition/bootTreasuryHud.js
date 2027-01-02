/**
 * Boot treasury + HUD funds of the hamlet that is played.
 */

import { getOrCreateAccountingContext } from './createAccountingContext.js';
import { holdBudgetReadyForOpening, setBudgetReadyPromise } from './budgetReadyGate.js';

/**
 * @param {object} params
 * @param {{ updateFunds: (n: number) => void }} params.gameUI
 * @param {() => Promise<void>} [params.restoreClock] Restores the game clock before the treasury is read: the turn is the clock's.
 * @param {boolean} params.freshGame True only when the hamlet begins (a new game, or the first time the player goes there): its
 *   treasury and journal are then reset. Any other page load (returning from the map, a refresh)
 *   keeps what the save already has.
 */
export function bootTreasuryHud({ gameUI, freshGame, restoreClock = async () => {} }) {
  const accounting = getOrCreateAccountingContext();
  // The capital of an empty journal is the one of the game's difficulty.
  const setup = freshGame ? accounting.forceReinitializeTreasury() : accounting.ensureTreasury();

  // A new game opens on a dépêche: its clock stays at its first day until the opening is over (GameSessionBootstrap ends it).
  if (freshGame) holdBudgetReadyForOpening();
  setBudgetReadyPromise(
    setup.then(async () => {
      await restoreClock();
      const initialBudget = await accounting.getTreasurySnapshot();
      console.log('[Game] Budget initialized, current budget:', initialBudget);
      // A new game shows its funds only when its opening says where they come from (the mayor's gift, see GameSessionBootstrap).
      if (!freshGame) gameUI.updateFunds((await accounting.getSpendableFunds()).funds);
      return initialBudget;
    })
  );
}
