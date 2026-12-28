import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';
import { mkdtempSync, rmSync, unwatchFile } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { announceUpdate, watchUpdates, withdrawUpdate } from '../../desktop/updateSignal.mjs';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

describe('a new version that waits for the game to close', () => {
  let folder;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'urbanicompta-update-'));
  });
  afterEach(() => {
    unwatchFile(join(folder, 'update.json'));
    rmSync(folder, { recursive: true, force: true });
  });

  it('is told once, and one left by an interrupted update is not', async () => {
    announceUpdate(folder, '0.0.1');
    const told = [];
    watchUpdates(folder, (version) => told.push(version), 20);
    await wait(150);
    expect(told).toEqual([]);

    announceUpdate(folder, '0.0.2');
    await wait(150);
    expect(told).toEqual(['0.0.2']);

    withdrawUpdate(folder);
    await wait(150);
    expect(told).toEqual(['0.0.2']);
  });
});
