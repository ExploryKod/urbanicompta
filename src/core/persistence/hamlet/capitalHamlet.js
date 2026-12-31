/**
 * The capital: the one hamlet the federation's rates are decided from (docs/gameplay/HAMLET_CLOCKS.md). The player names it and may name another; it is the starting hamlet at first.
 */
import db from '../dexie/db.js';
import { getDefaultHamletId, isKnownHamletId } from './hamletSession.js';
import { isHamletUnlocked } from './hamletAccess.js';

const SETTING_NAME = 'capitalHamlet';

/** Boot: a new game has the starting hamlet for its capital; the one already named is kept. */
export async function ensureCapitalHamlet() {
  if (await db.gameSettings.get(SETTING_NAME)) return;
  await db.gameSettings.put({ name: SETTING_NAME, hamletId: getDefaultHamletId() });
}

/** @returns {Promise<string>} */
export async function readCapitalHamletId() {
  const row = await db.gameSettings.get(SETTING_NAME);
  if (!row || !isKnownHamletId(row.hamletId)) throw new Error('[capital] the game has no capital: it is written at boot (ensureCapitalHamlet)');
  return row.hamletId;
}

/** @param {string} hamletId a hamlet the player may go to */
export async function nameCapitalHamlet(hamletId) {
  if (!(await isHamletUnlocked(hamletId))) throw new Error(`[capital] the hamlet ${hamletId} is locked: it cannot be the capital`);
  await db.gameSettings.put({ name: SETTING_NAME, hamletId });
}
