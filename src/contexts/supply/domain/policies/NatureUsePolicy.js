import { depositKindsOf } from '../../../../shared/building-catalog/depositQueries.js';
import { MONTHS_PER_YEAR } from '../../../../shared/time/TimeCalendar.js';
import { listRoleEntries } from './ResourceRolePolicy.js';
import { yearlyUnitsOf } from './SupplyBalancePolicy.js';

/**
 * What the city takes of nature in a year, by kind of deposit: what the workplaces that stand would take with all their posts filled (`industry`), and what the houses burn (`houses`, in wood). Whoever
 * makes the logs takes that wood for the houses: it is counted there only.
 * @param {{ rows: ReadonlyArray<{ type: string }>, logs: ReadonlyArray<string>, yearlyLogs: number, wood: string, woodPerLog: number }} city
 * @returns {Record<string, { industry: number, houses: number }>} the kinds somebody takes
 */
export function yearlyUseOfNature({ rows, logs, yearlyLogs, wood, woodPerLog }) {
  const use = {};
  const add = (kind, who, units) => {
    use[kind] ??= { industry: 0, houses: 0 };
    use[kind][who] += units;
  };
  for (const { type } of rows) {
    for (const entry of listRoleEntries(type, 'producer')) {
      if (!entry.source || entry.categories.some((good) => logs.includes(good))) continue;
      add(entry.source.resource, 'industry', yearlyUnitsOf(entry) * entry.source.perUnit);
    }
  }
  if (yearlyLogs > 0) add(wood, 'houses', yearlyLogs * woodPerLog);
  return use;
}

/** The units of a kind that nature still holds. @param {ReadonlyArray<{ type: string, stocks?: Record<string, number> }>} rows @param {string} kind */
export const leftInNature = (rows, kind) => rows.reduce((sum, { type, stocks }) => sum + (depositKindsOf(type).includes(kind) ? stocks?.[kind] ?? 0 : 0), 0);

/** How many whole months what is left lasts at that pace; null when nobody takes any. @param {number} left @param {{ industry: number, houses: number } | undefined} use */
export function monthsLeftOf(left, use) {
  const yearly = use ? use.industry + use.houses : 0;
  return yearly > 0 ? Math.floor((left * MONTHS_PER_YEAR) / yearly) : null;
}
