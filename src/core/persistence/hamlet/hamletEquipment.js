/**
 * What the households can buy today, as the server told it (`equipment_facts`, equipment.rs): the price of each equipment at the workshops, and what each house may spend without leaving itself short. Written with each day,
 * read by the screens, never computed here. It is one of the game's settings, so it goes and is saved with the game.
 */
import db from '../dexie/db.js';
import { requireActiveHamletId } from './hamletSession.js';

const settingOf = (hamletId) => `equipment:${hamletId}`;

/** @typedef {{ prices: Record<string, number>, spend: Record<string, number> }} EquipmentFacts in centimes; `prices` by good, `spend` by house */

/** @param {EquipmentFacts} facts */
export async function writeHamletEquipment({ prices, spend }) {
  if (!prices || !spend) throw new Error('[equipment] the day does not say what the households can buy');
  await db.gameSettings.put({ name: settingOf(requireActiveHamletId()), prices, spend });
}

/** @returns {Promise<EquipmentFacts | null>} null before the hamlet's first day */
export async function readHamletEquipment() {
  const row = await db.gameSettings.get(settingOf(requireActiveHamletId()));
  return row ? { prices: row.prices, spend: row.spend } : null;
}
