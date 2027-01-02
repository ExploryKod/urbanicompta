import { CASTLE_DISMANTLED_TYPE, CASTLE_KEPT_TYPE, CASTLE_STAGE_TYPE } from '../../../../shared/construction-catalog/CastleCatalog.js';

/**
 * What the player made of the abandoned castle (CastleCatalog.js), read from the informative lines of the journal, which the server reads too (castle.rs): nothing else stores it.
 * The last one holds: a castle that was kept can still be taken down, and one to be taken down can be kept until its first stage (castleDesk.js).
 * @param {ReadonlyArray<{ type: string, turn: number }>} entries the hamlet's journal, the last line first
 * @returns {{ choice: null | 'dismantled' | 'kept', stage: number }} null as long as nothing is decided; `stage`: how many stages of its works were reached
 */
export function castleDecisionOf(entries) {
  const last = entries.find(({ type }) => type === CASTLE_DISMANTLED_TYPE || type === CASTLE_KEPT_TYPE);
  const choices = { [CASTLE_DISMANTLED_TYPE]: 'dismantled', [CASTLE_KEPT_TYPE]: 'kept' };
  return { choice: last ? choices[last.type] : null, stage: entries.filter(({ type }) => type === CASTLE_STAGE_TYPE).length };
}
