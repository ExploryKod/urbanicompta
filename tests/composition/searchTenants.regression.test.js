import { describe, expect, test } from '@jest/globals';
import { createHousingDesk } from '../../src/composition/housingDesk.js';

// Whoever the property company sent out kept his post until the next day: he was in two places at once.
describe('somebody sent out to find tenants', () => {
  test('gives up what he was doing at once; nothing moves when nobody leaves', async () => {
    let shared = 0;
    const deskOf = (sent) => createHousingDesk({ housing: () => ({ searchTenants: async () => ({ sent }) }), currentTurn: () => 4, shareWorkers: async () => { shared += 1; } });
    expect(await deskOf(false).searchTenants('h1')).toEqual({ sent: false });
    expect(shared).toBe(0);
    expect(await deskOf(true).searchTenants('h1')).toEqual({ sent: true });
    expect(shared).toBe(1);
  });
});
