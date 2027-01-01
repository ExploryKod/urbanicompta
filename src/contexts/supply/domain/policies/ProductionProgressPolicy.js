/**
 * How far a workplace is with what it makes, for its sheet: what it takes, what it will make, the days left, and what stops it. Pure: it reads the building and the same catalog facts as
 * ProduceResource, and changes nothing. Four rhythms:
 *   - `month`: one production a month (a sawmill, a mine, a pen);
 *   - `day`: a share of the month every day (a tank); `makes` is what the month gives at the pace of today;
 *   - `steps`: a chain of steps, each in its month (a workshop);
 *   - `harvest`: one harvest a year, worked for over its month (a field).
 */
import { MONTHS_PER_YEAR } from '../../../../shared/time/TimeCalendar.js';
import { roundQuotient } from '../../../../shared/money/fixedPoint.js';
import { getBuildingDefinition } from '../../../../shared/building-catalog/buildingCatalog.js';
import { firstHarvestYearOf, harvestMonthOf } from '../../../../shared/building-catalog/openPosts.js';
import { cycleOutputOf, outputRoomOf } from '../../../../shared/building-catalog/materialStock.js';
import { getMaxStockForBuilding, isRoadNeedMet } from '../../../../shared/building-catalog/resourceRoleQueries.js';
import { getCategoryAmount } from '../value-objects/ResourceStock.js';
import { inputTakenAt, madeByStaff, staffingShare } from './OperationalGatePolicy.js';
import { isLockedForPeriod } from './PeriodLockPolicy.js';
import { unitsInSources } from './ResourceRangePolicy.js';
import { matchesSchedule } from './ResourceSchedulePolicy.js';

/** @typedef {'road' | 'staff' | 'resource' | 'full' | 'input'} ProductionHalt */

/**
 * @typedef {object} ProductionProgress
 * @property {'month' | 'day' | 'steps' | 'harvest'} rhythm
 * @property {ReadonlyArray<string>} goods what is made, `makes` of each
 * @property {number} makes what the next production gives with the staff at work (a harvest: in an ordinary year, with all its hands)
 * @property {number} makesFullyStaffed the same with every post held
 * @property {ReadonlyArray<{ category: string, need: number, lacking: number }>} inputs what it takes, and how much of it is not there
 * @property {ReadonlyArray<{ id: string, label: string, icon: string, done: boolean }>} steps empty but for a chain
 * @property {number} done how far it is, out of `total` (days; for a harvest under way, days of work)
 * @property {number} total
 * @property {number | null} daysLeft days before it gives, 0 when it is due; null while it is stopped
 * @property {{ monthIndex: number, yearsAhead: number, underWay: boolean } | null} harvest
 * @property {number | null} gathered a harvest under way: what it has brought in so far, in an ordinary year
 * @property {ProductionHalt | null} halt
 */

/** The first month from `from` on (0: this one) that a schedule names, within a year. */
function firstMonthMatching(schedule, contextAhead, from, type) {
  for (let month = from; month <= from + MONTHS_PER_YEAR; month += 1) if (matchesSchedule(schedule, contextAhead(month))) return month;
  throw new Error(`[production] "${type}" declares a schedule that no month of the year matches: ${JSON.stringify(schedule)}`);
}

/** What holds the building itself back, whatever it makes. @returns {ProductionHalt | null} */
function haltOfBuilding(building, entry) {
  if (entry.requiresOperational === false) return null;
  if (!isRoadNeedMet(building.type, building.roadCount)) return 'road';
  return building.workerNeed > 0 && building.worker <= 0 ? 'staff' : null;
}

const inputsOf = (building, inputs, needOf) => inputs.map((input) => {
  const need = needOf(input);
  return { category: input.category, need, lacking: Math.max(0, need - getCategoryAmount(building.stocks, input.category)) };
});

const isLacking = (inputs) => inputs.some(({ lacking }) => lacking > 0);

function monthlyProgress({ building, entry, sources, contextAhead, day, daysPerMonth }) {
  const [category] = entry.categories;
  const month = firstMonthMatching(entry.schedule, contextAhead, isLockedForPeriod(building, entry.periodLock, contextAhead(0), category) ? 1 : 0, building.type);
  const stopped = haltOfBuilding(building, entry);
  const held = getCategoryAmount(building.stocks, category);
  // No ceiling declared: it is never full.
  const ceiling = outputRoomOf(building.type, category) ?? getMaxStockForBuilding(building.type) ?? Infinity;
  const available = entry.source ? unitsInSources(sources, entry.source) : Infinity;

  // With nobody at work the recipe is told as it is written: what stops it is said apart.
  const staffing = { worker: building.worker, workerNeed: building.workerNeed };
  const whole = entry.requiresOperational === false || stopped === 'staff';
  const makes = Math.min(whole ? entry.amount : madeByStaff(entry.amount, staffing), available);
  const inputs = inputsOf(building, (entry.inputs ?? []).filter((input) => !input.when || matchesSchedule(input.when, contextAhead(month))), (input) => inputTakenAt(input.amount, whole ? 1 : staffingShare(staffing)));

  let halt = stopped;
  if (!halt && available < 1) halt = 'resource';
  if (!halt && held >= ceiling) halt = 'full';
  // Short of a material for next month only: its seller has the days left to bring it.
  if (!halt && month === 0 && isLacking(inputs)) halt = 'input';

  const made = { makes, makesFullyStaffed: Math.min(entry.amount, available), inputs, steps: [], harvest: null, halt };
  // The month's share of each day, whatever was missed: how far the month is.
  if (entry.everyDay) return { ...made, rhythm: 'day', done: day, total: daysPerMonth, daysLeft: halt ? null : 0 };
  const daysLeft = month === 0 ? 0 : month * daysPerMonth - day;
  const total = Math.max(1, month) * daysPerMonth;
  return { ...made, rhythm: 'month', done: total - daysLeft, total, daysLeft: halt ? null : daysLeft };
}

function chainProgress({ building, entry, contextAhead, day, daysPerMonth }) {
  const [category] = entry.categories;
  const { index, value, opened } = building.cycleState?.[category] ?? { index: 0, value: 0, opened: false };
  // A step whose month went by is still to be done when it waits (`wait`).
  const overdue = opened && entry.cycle[index].wait === true;
  const first = overdue ? 0 : firstMonthMatching(entry.cycle[index].when, contextAhead, 0, building.type);
  const last = entry.cycle.slice(index + 1).reduce((month, step) => firstMonthMatching(step.when, contextAhead, month, building.type), first);
  const makes = index === 0 ? cycleOutputOf(entry) : entry.cycle.slice(index).reduce((made, step) => made * (step.factor ?? 1), value);
  // The inputs of a step already done are in what is being made: only those still to be taken can lack.
  const inputs = entry.cycle.flatMap((step, at) => inputsOf(building, step.inputs ?? [], (input) => input.amount).map((input) => (at < index ? { ...input, lacking: 0 } : input)));
  const room = outputRoomOf(building.type, category);

  let halt = haltOfBuilding(building, entry);
  if (!halt && index === 0 && room !== null && getCategoryAmount(building.stocks, category) + makes > room) halt = 'full';
  if (!halt && first === 0 && isLacking(inputsOf(building, entry.cycle[index].inputs ?? [], (input) => input.amount))) halt = 'input';

  const daysLeft = last === 0 ? 0 : last * daysPerMonth - day;
  const total = Math.max(entry.cycle.length * daysPerMonth, daysLeft);
  return {
    rhythm: 'steps', makes, makesFullyStaffed: makes, inputs,
    steps: entry.cycle.map(({ id, label, icon }, at) => ({ id, label, icon, done: at < index })),
    done: total - daysLeft, total, daysLeft: halt ? null : daysLeft, harvest: null, halt,
  };
}

function harvestProgress({ building, entry, contextAhead, day, daysPerMonth }) {
  const now = contextAhead(0);
  const [category] = entry.categories;
  const monthIndex = harvestMonthOf(building.type);
  // A field not seen yet learns its first harvest on its first day, by this same rule.
  const firstYear = building.firstHarvestYear ?? firstHarvestYearOf(building.type, now);
  const work = building.harvestWork?.year === now.year ? building.harvestWork : null;
  const over = isLockedForPeriod(building, entry.periodLock, now, category) || (work !== null && work.gave !== null);
  const underWay = monthIndex === now.monthIndex && now.year >= firstYear && !over;
  const year = Math.max(firstYear, monthIndex > now.monthIndex || underWay ? now.year : now.year + 1);
  const daysLeft = ((year - now.year) * MONTHS_PER_YEAR + monthIndex - now.monthIndex + 1) * daysPerMonth - 1 - day;
  const facts = { rhythm: 'harvest', makes: entry.amount, makesFullyStaffed: entry.amount, inputs: [], steps: [], harvest: { monthIndex, yearsAhead: year - now.year, underWay } };
  if (underWay) {
    const halt = building.worker <= 0 ? 'staff' : null;
    // No day of work yet: the harvest has just opened.
    const done = work === null ? 0 : work.days;
    const total = getBuildingDefinition(building.type).employment.workerNeed * daysPerMonth;
    return { ...facts, done, total, gathered: roundQuotient([entry.amount, done], [total]), daysLeft: halt ? null : daysLeft, halt };
  }
  const total = MONTHS_PER_YEAR * daysPerMonth;
  return { ...facts, done: Math.max(0, total - daysLeft), total, daysLeft, halt: null };
}

/**
 * @param {object} params
 * @param {import('../SupplyBuildingSnapshot.js').SupplyBuildingSnapshot} params.building its `worker` are the workers present
 * @param {object} params.entry one of its 'producer' entries
 * @param {ReadonlyArray<{ stocks: Record<string, number> }>} params.sources the natural resources in its range, when the entry takes from some
 * @param {number} params.turn
 * @param {number} params.daysPerMonth
 * @param {(monthsAhead: number) => object} params.contextAhead the time context of a month from now (0: this one)
 * @returns {ProductionProgress}
 */
export function productionProgressOf({ building, entry, sources, turn, daysPerMonth, contextAhead }) {
  const facts = { building, entry, sources, contextAhead, daysPerMonth, day: turn % daysPerMonth };
  const progress = entry.cycle ? chainProgress(facts) : entry.gatheredOverMonth ? harvestProgress(facts) : monthlyProgress(facts);
  return { goods: entry.categories, gathered: null, ...progress };
}
