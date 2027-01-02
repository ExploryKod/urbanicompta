import { CASTLE_RUIN_TYPE } from '../editor-catalog/castleRuin.js';

/**
 * What is remarkable enough in a city to be talked about far away: the "Exploits" bar of its prestige (PRESTIGE_LEVELS, ImmigrationCatalog.js). Data only, first values to tune by playing; the rule is
 * the server's (`feats_of`, immigration.rs), and the help of the prestige lists them all from here.
 *
 * Today they are buildings: each `type` gives its `points` once, as long as one of them stands (a second theatre impresses nobody more). `whileKept`: it counts only until the player decides to take it
 * down (castle.rs, `is_kept`), or one would have both the castle's stores and its fame. Another kind of feat is an entry of its own here, and its reading in the rule.
 */
export const FEATS = Object.freeze([
  { type: CASTLE_RUIN_TYPE, points: 40, emoji: '🏰', whileKept: true },
  { type: 'NuclearPlant', points: 20, emoji: '⚛️', whileKept: false },
  { type: 'Theatre', points: 15, emoji: '🎭', whileKept: false },
  { type: 'Hospital', points: 15, emoji: '🏥', whileKept: false },
  { type: 'CentralBank', points: 10, emoji: '🏛️', whileKept: false },
  { type: 'Library', points: 10, emoji: '📚', whileKept: false },
  { type: 'Cinema', points: 10, emoji: '🎬', whileKept: false },
].map(Object.freeze));

/** @param {string} type @returns {typeof FEATS[number]} */
export function featOf(type) {
  const feat = FEATS.find((one) => one.type === type);
  if (!feat) throw new Error(`[prestige] "${type}" is no feat (FeatCatalog.js)`);
  return feat;
}
