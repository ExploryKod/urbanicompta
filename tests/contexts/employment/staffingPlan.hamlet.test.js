import { describe, test, expect } from '@jest/globals';
import { createEmploymentContext } from '../../../src/composition/createEmploymentContext.js';
import { DexieHamletStaffingRepository } from '../../../src/contexts/employment/infrastructure/dexie/DexieHamletStaffingRepository.js';
import { createEmploymentBuildingSnapshot } from '../../../src/contexts/employment/domain/EmploymentBuildingSnapshot.js';
import { useHamletForTests } from '../../../src/core/persistence/hamlet/hamletSession.js';

/** A fake `hamlets` table: rows by id, with the two calls the repository makes. */
function fakeDatabase(rows) {
  return {
    rows,
    hamlets: {
      get: async (id) => rows[id],
      update: async (id, patch) => { rows[id] = { ...rows[id], ...patch }; },
    },
  };
}

describe('Employment — the staffing plan is a hamlet\'s own', () => {
  test('a rule set in one hamlet is kept on its row, read back from it, and leaves the others alone', async () => {
    const database = fakeDatabase({ a: { id: 'a' }, b: { id: 'b' } });
    const open = () => {
      const staffingRepository = new DexieHamletStaffingRepository(database);
      return { staffingRepository, employment: createEmploymentContext({ employmentBuildingRepository: {}, staffingRepository }) };
    };
    const { employment, staffingRepository } = open();
    useHamletForTests('a');
    // Not read yet: it throws rather than answer the defaults.
    expect(() => employment.getStaffingRule('Farm-Wheat')).toThrow(/a is not loaded/);
    await employment.loadStaffingPlan('a');
    employment.changeStaffingRule('Farm-Wheat', { priority: 1 });
    employment.changeStaffingRule('Farm-Wheat', { limit: 2 });
    await staffingRepository.save();

    useHamletForTests('b');
    await employment.loadStaffingPlan('b');
    expect(employment.getStaffingRule('Farm-Wheat')).toEqual({ type: 'Farm-Wheat', priority: 3, limit: null });
    expect(database.rows.b).toEqual({ id: 'b' });

    useHamletForTests('a');
    const reopened = open().employment;
    await reopened.loadStaffingPlan('a');
    expect(reopened.getStaffingRule('Farm-Wheat')).toEqual({ type: 'Farm-Wheat', priority: 1, limit: 2 });
  });

  test('the figures of the tabs add up to the hamlet\'s', async () => {
    const at = (id, type, row) => createEmploymentBuildingSnapshot({ id, type, roadCount: 1, ...row });
    const buildings = [
      at('red', 'House-Red', { pop: 5, level: 1 }),
      at('blue', 'House-Blue', { pop: 4, level: 1 }),
      // Bad water keeps a founder in bed, another is on a journey: only the first is on leave.
      at('camp', 'House-Mayor', { pop: 3, level: 1, outbreak: { illness: 'dysentery', workPercent: 0, sick: ['camp-0'] }, expedition: { citizenId: 'camp-1' } }),
      at('farm', 'Farm-Wheat', { workerNeed: 6, worker: 3, sector: 1, workerSources: { red: 3 } }),
      at('market', 'Market-Stall-Red', { workerNeed: 2, worker: 1, sector: 2, workerSources: { blue: 1 } }),
    ];
    const employment = createEmploymentContext({
      employmentBuildingRepository: { listAllSnapshots: async () => buildings },
      staffingRepository: new DexieHamletStaffingRepository(fakeDatabase({ a: { id: 'a' } })),
      citizens: { byHouse: async () => new Map(Object.entries({ red: ['fit', 'sick', 'fit', 'invalid', 'invalid'], blue: ['invalid', 'fit', 'fit', 'sick'], camp: ['fit', 'fit', 'fit'] })
        .map(([house, states]) => [house, states.map((status, at) => ({ id: `${house}-${at}`, status, workplaceId: house === 'blue' && at === 0 ? 'market' : null }))])), statusOf: ({ status }) => status, assign: async () => {} },
    });
    useHamletForTests('a');
    await employment.loadStaffingPlan('a');
    const { tabs, onLeave } = await employment.getStaffingBoard();
    const figuresOf = (id) => tabs.find((tab) => tab.id === id).figures;
    expect(figuresOf('artisans')).toEqual({ workers: 3, vacancies: 3, unemployed: { count: 0, percentage: 0 }, onLeave: { sick: 1, invalid: 2 } });
    expect(figuresOf('merchants')).toEqual({ workers: 1, vacancies: 1, unemployed: { count: 3, percentage: 75 }, onLeave: { sick: 1, invalid: 1 } });
    expect(figuresOf('administrators').onLeave).toEqual({ sick: 1, invalid: 0 });
    // Whoever their health keeps from work, paid or not, the founders included.
    expect(onLeave).toEqual({ sick: 3, invalid: 3 });
    // An invalid is not out of work; one who has just become so still has his post until the next distribution.
    const summary = await employment.getCityEmploymentSummary();
    expect([summary.totalAssigned, summary.lack, summary.unemployed]).toEqual([4, 4, 3]);
  });
});
