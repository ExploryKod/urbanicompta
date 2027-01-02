import { beforeEach, describe, expect, test } from '@jest/globals';
import 'fake-indexeddb/auto';
import db from '../../../src/core/persistence/dexie/db.js';
import { listHamletsWithAccess, unlockHamlet, HAMLET_ACCESS } from '../../../src/core/persistence/hamlet/hamletAccess.js';
import {
  ensureHamletCatalog,
  getActiveHamletId,
  setActiveHamletId,
} from '../../../src/core/persistence/hamlet/hamletSession.js';
import { buildWorldMapView } from '../../../src/contexts/geography/application/queries/buildWorldMapView.js';
import { hexDistance } from '../../../src/shared/geography/hexCoordinates.js';
import { H, setupHamlets } from '../../helpers/hamletIds.js';

describe('buildWorldMapView', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await setupHamlets();
    await ensureHamletCatalog();
  });

  test('counts the unlocked hamlets of the kingdom', async () => {
    const view = await buildWorldMapView({ listHamletsWithAccess, getActiveHamletId });

    expect(view.kingdom.id).toBe('urbanicompta');
    expect(view.kingdom.unlockedHamlets).toBe(1);
    expect(view.kingdom.totalHamlets).toBe(4);
    expect(view.cities.length).toBeGreaterThan(0);
  });

  test('counts more unlocked hamlets once they are unlocked', async () => {
    await unlockHamlet(H['clairiere']);
    await unlockHamlet(H['pont-saules']);

    const view = await buildWorldMapView({ listHamletsWithAccess, getActiveHamletId });

    expect(view.kingdom.unlockedHamlets).toBe(3);

    const unlocked = view.hamlets.filter((hamlet) => hamlet.access !== HAMLET_ACCESS.locked);
    expect(unlocked.map((hamlet) => hamlet.id).sort()).toEqual([H.eraanurbs, H['clairiere'], H['pont-saules']].sort());
  });

  test('a hamlet that opens takes the wild land around it, and a country nobody has visited keeps its names to itself', async () => {
    const held = (view) => view.tiles.filter((tile) => tile.holder === 'player').length;
    const before = await buildWorldMapView({ listHamletsWithAccess, getActiveHamletId });
    expect(held(before)).toBe(7);
    await unlockHamlet(H['clairiere']);
    expect(held(await buildWorldMapView({ listHamletsWithAccess, getActiveHamletId }))).toBeGreaterThan(7);

    expect(before.cities.find((city) => city.id === 'vexlor')).toMatchObject({ visited: false, name: 'Ville inconnue', country: 'Pays inconnu' });
    expect(JSON.stringify(before.countries)).not.toContain('Vexlor');
  });

  test('the castle is the starting hamlet, and every other hamlet stands around its land', async () => {
    const view = await buildWorldMapView({ listHamletsWithAccess, getActiveHamletId });

    const castle = view.hamlets.find((hamlet) => hamlet.isCastle);
    expect(castle.id).toBe(H.eraanurbs);
    for (const hamlet of view.hamlets.filter((other) => other !== castle)) expect(hexDistance(castle.map.hex, hamlet.map.hex)).toBe(2);
  });
});
