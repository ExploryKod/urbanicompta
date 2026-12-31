import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, test } from '@jest/globals';
import sessionJournalStore, { resetSessionLedgerBufferForTests } from '../../../src/composition/accountingSessionJournal.js';
import { getTreasurySnapshot, resetAccountingContextForTests } from '../../../src/composition/accountingOps.js';
import { getOrCreateAccountingContext } from '../../../src/composition/createAccountingContext.js';
import { useGameTurnForTests } from '../../../src/composition/sessionRuntime.js';
import { FederalMonetaryPolicyRepository } from '../../../src/contexts/accounting/infrastructure/persistence/FederalMonetaryPolicyRepository.js';
import { DexieNewsItemRepository } from '../../../src/contexts/intelligence/infrastructure/dexie/DexieNewsItemRepository.js';
import db from '../../../src/core/persistence/dexie/db.js';
import { isHamletFounded, readHamletClock, writeHamletClock, writeHamletDeaths } from '../../../src/core/persistence/hamlet/hamletClock.js';
import { setActiveHamletId } from '../../../src/core/persistence/hamlet/hamletSession.js';
import { H, setupHamlets } from '../../helpers/hamletIds.js';

/** Goes to a hamlet as the page does: the memory starts again from what is stored. */
function travelTo(hamletId, turn) {
  setActiveHamletId(hamletId);
  resetSessionLedgerBufferForTests();
  resetAccountingContextForTests();
  getOrCreateAccountingContext({});
  useGameTurnForTests(turn);
}

// Each hamlet lives its own days (docs/gameplay/HAMLET_CLOCKS.md).
describe('two hamlets that do not stand at the same day', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await setupHamlets();
  });

  test('each keeps its day and its dead; one never played has neither, and is not read as day 0', async () => {
    await writeHamletClock(H.eraanurbs, 480);
    await writeHamletDeaths(H.eraanurbs, { famine: 2 });
    await writeHamletClock(H.eraanurbs, 481);
    expect(await isHamletFounded(H.clairiere)).toBe(false);
    await expect(readHamletClock(H.clairiere)).rejects.toThrow(/never founded/);
    await writeHamletClock(H.clairiere, 0);
    expect(await readHamletClock(H.eraanurbs)).toMatchObject({ turn: 481, deaths: { famine: 2 } });
    expect(await readHamletClock(H.clairiere)).toMatchObject({ turn: 0, deaths: {} });
  });

  test('the treasury is the one of the hamlet that is played, and its purge touches no line of the other', async () => {
    travelTo(H.clairiere, 5);
    await sessionJournalStore.addJournalEntry(0, 'capital_funds', 700, 'Capital', null, { businessKey: 'capital_funds:0' });
    await sessionJournalStore.addJournalEntry(5, 'payroll_tax', 50, 'impôt');
    const late = () => db.journal.where('hamletId').equals(H.clairiere).toArray();
    const before = await late();

    travelTo(H.eraanurbs, 8 * 12);
    // The same key as the other hamlet's: its own founding is not refused.
    await sessionJournalStore.addJournalEntry(0, 'capital_funds', 500, 'Capital', null, { businessKey: 'capital_funds:0' });
    for (let year = 0; year < 8; year += 1) await sessionJournalStore.addJournalEntry(year * 12 + 3, 'payroll_tax', 100, 'impôt');
    expect((await sessionJournalStore.cleanupOldJournalYears(5)).closed).toBeGreaterThan(0);
    expect((await getTreasurySnapshot()).funds).toBe(1300);

    expect(before).toHaveLength(2);
    expect(await late()).toEqual(before);
    travelTo(H.clairiere, 5);
    expect((await getTreasurySnapshot()).funds).toBe(750);
  });

  test('a hamlet follows the last decision taken for the federation among those dated of its day or before', async () => {
    await db.gameSettings.put({ name: 'difficulty', level: 'medium' });
    const policy = new FederalMonetaryPolicyRepository();
    await policy.ensure();
    const start = await policy.get(0);
    await policy.set('policyRate', 0.05, 40);
    // The capital moved to a hamlet that stands earlier: what it decides is the last word, there and after.
    await policy.set('policyRate', 0.01, 20);
    expect((await policy.get(19)).policyRate).toBe(start.policyRate);
    expect((await policy.get(20)).policyRate).toBe(0.01);
    expect((await policy.get(60))).toMatchObject({ policyRate: 0.01, reserveRatio: start.reserveRatio, decided: { policyRate: true, reserveRatio: false } });
    expect([await policy.changesOn(0), await policy.changesOn(20)]).toEqual([false, true]);
  });

  test('the same dépêche may be told in both, each reads its own', async () => {
    const news = new DexieNewsItemRepository();
    for (const hamletId of [H.eraanurbs, H.clairiere]) {
      setActiveHamletId(hamletId);
      expect(await news.getById('welcome')).toBeNull();
      await news.save({ id: 'welcome', turn: 0, sourceId: 'guide', lifecycle: 'incoming', title: hamletId });
      expect((await news.getById('welcome')).title).toBe(hamletId);
    }
  });
});
