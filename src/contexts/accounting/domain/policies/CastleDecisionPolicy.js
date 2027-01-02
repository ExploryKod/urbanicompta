import { CASTLE_DISMANTLED_TYPE, CASTLE_KEPT_TYPE } from '../../../../shared/construction-catalog/CastleCatalog.js';

/**
 * What the player made of the abandoned castle (CastleCatalog.js), read from the informative lines of the journal, which the server reads too (castle.rs): nothing else stores it.
 * A castle that was kept can still be taken down; one that was taken down stays so.
 * @param {ReadonlyArray<{ type: string, turn: number }>} entries the hamlet's journal
 * @returns {null | { choice: 'dismantled' | 'kept', turn: number }} null as long as nothing is decided
 */
export function castleDecisionOf(entries) {
  const line = (wanted) => entries.find(({ type }) => type === wanted);
  const dismantled = line(CASTLE_DISMANTLED_TYPE);
  if (dismantled) return { choice: 'dismantled', turn: dismantled.turn };
  const kept = line(CASTLE_KEPT_TYPE);
  return kept ? { choice: 'kept', turn: kept.turn } : null;
}
