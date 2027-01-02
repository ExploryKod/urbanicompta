/**
 * How well the hamlet is known at the end of its last day, as the server judged it (`prestige_of`, immigration.rs): written with each day, read by the screens, never computed here. It is one of the
 * game's settings, so it goes and is saved with the game.
 */
import db from '../dexie/db.js';
import { requireActiveHamletId } from './hamletSession.js';

const settingOf = (hamletId) => `prestige:${hamletId}`;

/** @param {{ level: number, measures: Record<string, number>, feats: string[] }} prestige */
export async function writeHamletPrestige({ level, measures, feats }) {
  if (!Number.isInteger(level) || !measures || !Array.isArray(feats)) throw new Error(`[prestige] the day does not say how well the city is known, got level ${level}`);
  await db.gameSettings.put({ name: settingOf(requireActiveHamletId()), level, measures, feats });
}

/** @returns {Promise<{ level: number | null, measures: Record<string, number> | null, feats: string[] | null }>} `level`: 0 for a city nobody has heard of; all null before the hamlet's first day */
export async function readHamletPrestige() {
  const row = await db.gameSettings.get(settingOf(requireActiveHamletId()));
  return row ? { level: row.level, measures: row.measures, feats: row.feats } : { level: null, measures: null, feats: null };
}
