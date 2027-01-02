/**
 * What the abandoned castle gives the hamlet at the end of its last day, as the server told it (`castle_facts`, castle.rs): written with each day, read by the screens, never computed here. It is one of
 * the game's settings, so it goes and is saved with the game.
 */
import db from '../dexie/db.js';
import { requireActiveHamletId } from './hamletSession.js';

const settingOf = (hamletId) => `castle:${hamletId}`;

/**
 * @typedef {object} CastleFacts
 * @property {number} stage how many stages of its works were reached
 * @property {number} daysLeft how long its stores still feed the city
 * @property {number} given the days of them gained on that day
 * @property {string | null} illness the one its water gave on that day
 */

/** @param {CastleFacts} facts */
export async function writeHamletCastle({ stage, daysLeft, given, illness }) {
  if (![stage, daysLeft, given].every(Number.isInteger)) throw new Error(`[castle] the day does not say what the castle gives: stage ${stage}, ${daysLeft} days left, ${given} given`);
  await db.gameSettings.put({ name: settingOf(requireActiveHamletId()), stage, daysLeft, given, illness });
}

/** @returns {Promise<CastleFacts>} nothing given yet before the hamlet's first day */
export async function readHamletCastle() {
  const row = await db.gameSettings.get(settingOf(requireActiveHamletId()));
  return row ? { stage: row.stage, daysLeft: row.daysLeft, given: row.given, illness: row.illness } : { stage: 0, daysLeft: 0, given: 0, illness: null };
}
