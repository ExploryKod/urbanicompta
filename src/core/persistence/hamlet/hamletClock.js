/**
 * The clock of each hamlet: the day it stands at, and who died there. A hamlet moves on only while it is played, so each has its own (docs/gameplay/HAMLET_CLOCKS.md).
 * It is the only copy of the day that is saved; the accounting reads it live from the running game, never from a copy of its own. It has a table of its own: the hamlet's
 * row is read and written whole by its settings, which would put an older day back.
 */
import db from '../dexie/db.js';

function assertTurn(turn) {
  if (!Number.isInteger(turn) || turn < 0) throw new Error(`[hamlet-clock] a turn must be a whole number >= 0, got ${turn}`);
}

function assertHamlet(hamletId) {
  if (typeof hamletId !== 'string' || hamletId.length === 0) throw new Error('[hamlet-clock] a clock is a hamlet\'s: none was named');
}

/** @param {string} hamletId @returns {Promise<{ hamletId: string, turn: number, deaths: Record<string, number> }>} Throws when the hamlet was never played. */
export async function readHamletClock(hamletId) {
  assertHamlet(hamletId);
  const row = await db.hamletClocks.get(hamletId);
  if (!row) throw new Error(`[hamlet-clock] the hamlet ${hamletId} has no day: it was never founded`);
  assertTurn(row.turn);
  return row;
}

/** The day each hamlet that has begun stands at. @returns {Promise<Map<string, number>>} */
export async function listHamletDays() {
  return new Map((await db.hamletClocks.toArray()).map(({ hamletId, turn }) => [hamletId, turn]));
}

/** The day the hamlet stands at from now on. @param {string} hamletId @param {number} turn */
export async function writeHamletClock(hamletId, turn) {
  assertHamlet(hamletId);
  assertTurn(turn);
  await db.transaction('rw', db.hamletClocks, async () => {
    const row = await db.hamletClocks.get(hamletId);
    await db.hamletClocks.put({ hamletId, turn, deaths: row ? row.deaths : {} });
  });
}

/** Everybody who died in the hamlet since its first day, by cause. @param {string} hamletId @param {Record<string, number>} deaths */
export async function writeHamletDeaths(hamletId, deaths) {
  await db.transaction('rw', db.hamletClocks, async () => {
    const row = await readHamletClock(hamletId);
    await db.hamletClocks.put({ ...row, deaths: { ...deaths } });
  });
}

/**
 * Whether the hamlet has begun. One that has not starts as a new game does: its treasure, its founders, its first dépêches.
 * @param {string} hamletId
 */
export async function isHamletFounded(hamletId) {
  assertHamlet(hamletId);
  if (await db.hamletClocks.get(hamletId)) return true;
  const lived = (await db.journal.where('hamletId').equals(hamletId).count()) + (await db.houses.where('hamletId').equals(hamletId).count());
  if (lived > 0) throw new Error(`[hamlet-clock] the hamlet ${hamletId} has a city and no day: its game comes from another version, start a new one`);
  return false;
}
