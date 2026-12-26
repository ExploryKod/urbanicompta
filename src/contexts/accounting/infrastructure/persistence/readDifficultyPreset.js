import { difficultyPresetOf } from '../../domain/catalogs/DifficultyPresetCatalog.js';
import { assertDifficulty, DIFFICULTY_SETTING_NAME } from '../../../../shared/gameplay/difficulty.js';

/**
 * The level of difficulty of the game. It is written when the game is created: a game without it throws.
 * @param {{ gameSettings: { get: (name: string) => Promise<{ level?: string } | undefined> } }} db
 * @returns {Promise<string>} an id of difficulty.js
 */
export async function readDifficultyLevel(db) {
  const row = await db.gameSettings.get(DIFFICULTY_SETTING_NAME);
  if (!row) throw new Error('[difficulty] the game has no difficulty level: it is written when the game is created');
  return assertDifficulty(row.level);
}

/** The preset of the game's difficulty, read when a setting is written for the first time. @param {Parameters<typeof readDifficultyLevel>[0]} db */
export const readDifficultyPreset = async (db) => difficultyPresetOf(await readDifficultyLevel(db));
