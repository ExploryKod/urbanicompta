import { describe, expect, jest, test } from '@jest/globals';
import { SettleFires } from '../../../src/contexts/gameplay/application/services/SettleFires.js';

describe('what the day says of the fires', () => {
  test('a building lost is taken down, then those who were in it die; one that cannot be kills nobody and is reported', async () => {
    const told = [];
    const failures = [];
    const killCitizens = jest.fn(async () => {});
    const settle = new SettleFires({
      listAllBuildingRows: async () => ['mill', 'camp', 'house'].map((instanceId) => ({ instanceId, type: 'Sawmill', x: 1, y: 2 })),
      instanceIdFromHouseRow: (row) => row.instanceId,
      nameOfRow: (row) => row.instanceId,
      killCitizens,
      recordAccidentDeaths: () => {},
      bulldozeBuildingAtTile: async ({ meshInstanceId }) => (meshInstanceId === 'camp' ? { refused: 'undemolishable' } : {}),
      getGameCity: () => ({}),
      announce: ({ type, instanceId }) => told.push([type, instanceId]),
      reportFailure: ({ instanceId }) => failures.push(instanceId),
    });
    const fires = { started: [{ id: 'house', from: 'mill' }], out: [], burnt: [{ id: 'camp', dead: ['a'] }, { id: 'mill', dead: ['b'] }] };
    jest.spyOn(console, 'error').mockImplementationOnce(() => {});
    expect(await settle.execute({ fires, turn: 9 })).toEqual({ lost: 1, broke: 1 });
    expect(told).toEqual([['gameplay.fireStarted', 'house'], ['gameplay.buildingBurnt', 'mill']]);
    expect(failures).toEqual(['camp']);
    expect(killCitizens.mock.calls).toEqual([[[{ id: 'b' }], 9]]);
    await expect(settle.execute({ fires: undefined, turn: 9 })).rejects.toThrow(/older than the page/);
  });
});
