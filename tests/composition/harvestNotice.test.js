import { describe, expect, test } from '@jest/globals';
import { missingHandsOf } from '../../src/composition/harvestNotice.js';
import { createEmploymentContext } from '../../src/composition/createEmploymentContext.js';
import { createEmploymentBuildingSnapshot } from '../../src/contexts/employment/domain/EmploymentBuildingSnapshot.js';

const JULY = 6;

describe('the hands a coming harvest will miss', () => {
  test('counts the posts left empty, by type of field, and leaves out a field whose first harvest is next year', () => {
    const rows = [
      { instanceId: 'w1', type: 'Farm-Wheat', firstHarvestYear: 1 },
      { instanceId: 'w2', type: 'Farm-Wheat', firstHarvestYear: 1 },
      { instanceId: 'w3', type: 'Farm-Wheat', firstHarvestYear: 2 },
      { instanceId: 'c1', type: 'Farm-Carrot', firstHarvestYear: 1 },
    ];
    const params = { rows, now: { year: 1, monthIndex: 5 }, monthIndex: JULY, year: 1 };
    expect(missingHandsOf({ ...params, assignments: [{ buildingId: 'w1', workers: 3 }, { buildingId: 'w2', workers: 1 }] })).toEqual([{ type: 'Farm-Wheat', missing: 2 }]);
    expect(missingHandsOf({ ...params, assignments: [{ buildingId: 'w1', workers: 3 }, { buildingId: 'w2', workers: 3 }] })).toEqual([]);
  });

  // Regression: who no longer builds for nothing is hired by the construction company, which opened no post for a site the founders may build.
  test('the company hires for a site of level 0 only once nobody builds for nothing', async () => {
    const yard = createEmploymentBuildingSnapshot({
      id: 'y1', type: 'BuildersYard', workerNeed: 2, worker: 1, sector: 1, roadCount: 1,
      crews: [{ role: 'organiser', skill: 'construction-simple', posts: 2, sources: { h1: 1 }, absent: {}, weakened: 0, founders: 0 }], crewFloor: {},
    });
    const site = { id: 's1', type: 'WaterTank', replaces: null, width: 2, height: 2, workDone: 0, waiting: 'builders', withCompany: false, amateurs: true };
    const hiredWith = async (build) => {
      const house = createEmploymentBuildingSnapshot({ id: 'h1', type: 'House-Red', pop: 6, roadCount: 1, level: 1, freeTime: { forage: 0, build, explore: 0 } });
      const employment = createEmploymentContext({
        employmentBuildingRepository: { listLaborSources: async () => [house], listWorkplaces: async () => [yard], listAllSnapshots: async () => [house, yard] },
        staffingRepository: { choices: () => ({}) }, citizenProvidesSkillAtLevel: () => true,
        citizens: { byHouse: async () => new Map(), statusOf: () => 'fit', assign: async () => {} }, listSites: async () => [site],
      });
      return (await employment.forecastWorkers({ monthIndex: 1 })).assignments[0].workers;
    };
    const kept = await hiredWith(1);
    expect(await hiredWith(0)).toBeGreaterThan(kept);
  });

  test('the forecast opens the seasonal posts of that month and writes nothing', async () => {
    const field = createEmploymentBuildingSnapshot({ id: 'w1', type: 'Farm-Wheat', workerNeed: 1, worker: 1, sector: 1, roadCount: 1 });
    const house = createEmploymentBuildingSnapshot({ id: 'h1', type: 'House-Red', pop: 5, roadCount: 1, level: 1 });
    // A repository that can only be read: a write would throw.
    const employment = createEmploymentContext({
      employmentBuildingRepository: { listLaborSources: async () => [house], listWorkplaces: async () => [field], listAllSnapshots: async () => [house, field] },
      staffingRepository: { choices: () => ({}) },
      citizenProvidesSkillAtLevel: () => true,
      citizens: { byHouse: async () => new Map(), statusOf: () => 'fit', assign: async () => { throw new Error('written'); } },
      listSites: async () => [],
    });
    expect((await employment.forecastWorkers({ monthIndex: JULY })).assignments).toEqual([{ buildingId: 'w1', workers: 3 }]);
    expect((await employment.forecastWorkers({ monthIndex: 1 })).assignments).toEqual([{ buildingId: 'w1', workers: 1 }]);
  });
});
