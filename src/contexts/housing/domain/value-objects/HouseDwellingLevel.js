/**
 * Player-facing names for house dwelling levels.
 *
 * Technical `level` stays in persisted house state and policies; these labels
 * are the shared vocabulary for UI and player messages. Same names for every
 * residential group and house color. Add a tier here to give it its own
 * label — nothing else in this module is hardcoded to a specific count.
 */

import { HOUSE_LEVEL_AUTARKY, HOUSE_LEVEL_TENT } from '../policies/HouseLevelPolicy.js';

/** @typedef {number} HouseDwellingLevel */

export const HOUSE_DWELLING_LEVELS = Object.freeze({
  0: Object.freeze({ level: 0, label: 'tente' }),
  1: Object.freeze({ level: 1, label: 'cabane' }),
  2: Object.freeze({ level: 2, label: 'masure' }),
  3: Object.freeze({ level: 3, label: 'logis' }),
  4: Object.freeze({ level: 4, label: 'demeure' }),
  5: Object.freeze({ level: 5, label: 'manoir' }),
  6: Object.freeze({ level: 6, label: 'palais' }),
});

const MAX_DWELLING_LEVEL = Math.max(...Object.keys(HOUSE_DWELLING_LEVELS).map(Number));

/**
 * The name of a dwelling level. A level this table does not name is refused, never called by another's name.
 * @param {HouseDwellingLevel} level
 * @returns {string}
 */
export function getHouseDwellingLevelLabel(level) {
  const named = HOUSE_DWELLING_LEVELS[level];
  if (!named) throw new Error(`[housing] no dwelling name for the house level ${level}`);
  return named.label;
}

/**
 * @param {HouseDwellingLevel} level
 * @returns {string}
 */
export function getHouseDwellingLevelAriaLabel(level) {
  return `${getHouseDwellingLevelLabel(level)} (niveau ${level})`;
}

/**
 * Foyer status copy for a grouped house at a given dwelling level.
 *
 * @param {HouseDwellingLevel} level
 * @param {number} pop
 * @param {boolean} hasRoadAccess
 * @returns {string}
 */
export function resolveHouseDwellingStatusMessage(level, pop, hasRoadAccess) {
  const currentLabel = getHouseDwellingLevelLabel(level);
  const nextLabel = level < MAX_DWELLING_LEVEL ? getHouseDwellingLevelLabel(level + 1) : null;
  const previousLabel = level > HOUSE_LEVEL_AUTARKY ? getHouseDwellingLevelLabel(level - 1) : null;
  const safePop = Math.max(0, Math.floor(pop) || 0);

  if (level === HOUSE_LEVEL_TENT) {
    return safePop <= 0
      ? 'Tente vide. Des habitants s\'y installeront avec le temps.'
      : 'On y vit et on y travaille un peu. Une vraie maison doit être bâtie et payée par quelqu\'un.';
  }

  if (level === HOUSE_LEVEL_AUTARKY) {
    if (safePop <= 0) {
      return 'Maison vide. Des habitants s\'y installeront avec le temps.';
    }
    if (!hasRoadAccess) {
      return `Cette maison vit en autarcie. Une route et des habitants permettront le passage à la ${nextLabel}.`;
    }
    return `Les conditions sont réunies : la maison peut passer à la ${nextLabel}.`;
  }

  if (!hasRoadAccess && previousLabel) {
    return `Route coupée : la maison risque de redescendre en ${previousLabel}.`;
  }

  if (!nextLabel) {
    return `Foyer établi en ${currentLabel}, au sommet de son évolution.`;
  }

  return 'Foyer intégré à l\'économie de la ville.';
}
