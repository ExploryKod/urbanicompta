import { expect, test } from '@jest/globals';
import { awaitBudgetReady } from '../../src/composition/budgetReadyGate.js';
import { bootTreasuryHud } from '../../src/composition/bootTreasuryHud.js';
import { startPrefabBench } from '../helpers/prefabBench.js';

// The rates of the starter city were written after the game was created: its first reading of the funds found no `mortgageFund`, and every day failed on that one error.
test('the funds of the starter city are shown as soon as its game is created, and its days may start', async () => {
  const bench = await startPrefabBench('urbanicompta-tour-107');
  const shown = [];
  try {
    bootTreasuryHud({ gameUI: { updateFunds: (funds) => shown.push(funds) }, freshGame: false });
    await awaitBudgetReady();
    expect(shown).toEqual([expect.any(Number)]);
  } finally {
    bench.stop();
  }
});
