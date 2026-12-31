/**
 * Whether the game in the browser changed other than by a day the server played: a building placed, a setting, a loan. The server holds its own
 * copy of the game, so it is then sent again before the next day.
 */

/** The tables the server's game is read from (`rustGameInputs.js`). */
const TABLES = [
  'houses', 'citizens', 'journal', 'supplyTraceability', 'cityRelations', 'relationEvents', 'tradeVolumeLimits', 'tradePolicyEvents',
  'wageRates', 'gameSettings', 'hamlets', 'constructionSites', 'monetaryDecisions',
];

/** @param {import('dexie').Dexie} db */
export function watchGame(db) {
  let changed = false;
  let applying = false;
  const mark = () => {
    if (!applying) changed = true;
  };
  for (const name of TABLES) {
    const table = db.table(name);
    table.hook('creating', () => { mark(); });
    table.hook('deleting', () => { mark(); });
    table.hook('updating', (modifications) => {
      // A row written again as it was changes nothing.
      if (Object.keys(modifications).length === 0) return;
      mark();
    });
  }
  return {
    changed: () => changed,
    /** The game reached a day that changes what the server holds: a decision of the capital, already written. */
    mark,
    reset: () => {
      changed = false;
    },
    /** Runs the writing of a server day, which is not a change of the player's. */
    async applying(work) {
      applying = true;
      try {
        return await work();
      } finally {
        applying = false;
      }
    },
  };
}
