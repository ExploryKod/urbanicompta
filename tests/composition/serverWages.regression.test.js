import { expect, test } from '@jest/globals';
import { readSettings } from '../../src/composition/rustGameInputs.js';
import db from '../../src/core/persistence/dexie/db.js';
import { requireActiveHamletId } from '../../src/core/persistence/hamlet/hamletSession.js';
import { startPrefabBench } from '../helpers/prefabBench.js';

// The server was sent the last wage written by any hamlet, not the one of the hamlet it plays.
test('the server is given the wages of the hamlet it plays, not those of another one', async () => {
  const bench = await startPrefabBench('urbanicompta-tour-107');
  try {
    const wage = { skill: 'artisanat', level: 1, turn: 107, year: 1, month: 1 };
    await db.wageRates.add({ ...wage, amount: 12, hamletId: requireActiveHamletId() });
    await db.wageRates.add({ ...wage, amount: 99, hamletId: 'another-hamlet' });
    expect((await readSettings()).wageRates['artisanat:1']).toBe(12);
  } finally {
    bench.stop();
  }
}, 30000);
