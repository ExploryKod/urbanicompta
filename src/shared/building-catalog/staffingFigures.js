import { getBuildingDefinition } from './buildingCatalog.js';
import { isWorkplaceType } from './resourceRoleQueries.js';

/**
 * A staffing figure of a building's row. A workplace (the catalog gives it staff) must have it: a missing one is a defect, never "nobody". A building that
 * hires nobody has none.
 * @param {{ type?: string, instanceId?: string, employees?: { worker?: number, worker_need?: number } }} row
 * @param {'worker' | 'worker_need'} field
 * @returns {number}
 */
export function staffFigureOf(row, field) {
  const figure = row.employees?.[field];
  if (Number.isFinite(figure)) return figure;
  if (isWorkplaceType(row.type)) throw new Error(`[staffing] ${row.instanceId ?? 'a building'} (${row.type}) is a workplace without employees.${field}`);
  return 0;
}

/** The founders who hold a post of a workplace for nothing (FounderPostPolicy.js): those named to the central bank hold an office, and are paid. @param {object} row */
export const volunteersOf = (row) => (getBuildingDefinition(row.type)?.employment?.appointed ? 0 : Object.values(row.employees?.appointedFrom ?? {}).reduce((sum, count) => sum + count, 0));

/** The workers of a workplace who are sick at home, as the worker distribution counted them (`employees.absentSources`, by house); none before the first one. @param {object} row */
export const absentWorkersOf = (row) => Math.min(staffFigureOf(row, 'worker'), Object.values(row.employees?.absentSources ?? {}).reduce((sum, count) => sum + count, 0));

/** The workers missing today from hunger or thirst (`employees.weakened`, HouseMealPolicy.js `handsLost`); none before the first distribution. @param {object} row */
export const weakenedWorkersOf = (row) => row.employees?.weakened ?? 0;

/** The staff that actually works today, paid or not. @param {object} row */
export const presentWorkersOf = (row) => staffFigureOf(row, 'worker') - absentWorkersOf(row) - weakenedWorkersOf(row);
