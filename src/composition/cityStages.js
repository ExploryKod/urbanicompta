/**
 * The dépêches of the city's stages (docs/gameplay/FIRST_STAGES.md): the goals it reaches (a stable city, a month that earns money, a first trade, a first bank), and before them the first wages, the first illness of the raw water, too few people left to gather, the envy of those without a
 * wage, a house nobody has work for, the first contributions. Each is told when it happens, whoever computed the day; the reading is pure and the announcing apart.
 */
import { isTent } from '../shared/building-identity/houseLevel.js';
import { skillsAskedBy } from '../shared/building-catalog/siteCrewQueries.js';
import { FIRST_CHAIN, FIRST_TANK, SITE_KIND_BY_TYPE } from '../shared/construction-catalog/ConstructionSiteCatalog.js';
import { formatEuro } from '../contexts/accounting/presentation/formatMoney.js';
import { harvestEntryOf } from '../shared/building-catalog/openPosts.js';
import { DEPARTURE_CAUSES, drivesPeopleAway } from '../shared/population/DepartureCauseCatalog.js';
import { hungerStagesOf, longestHunger } from '../shared/population/HouseMealPolicy.js';
import { groupGrantsSkill, houseIsOutsideHealth } from '../shared/population/workforceQueries.js';

/** The workplaces those who build for nothing can put up ahead of the people: the first yard, then the first of each vital building. */
const FIRST_WORKPLACES = Object.freeze([...Object.keys(SITE_KIND_BY_TYPE).filter((type) => SITE_KIND_BY_TYPE[type] === 'yard'), FIRST_TANK, FIRST_CHAIN.field, FIRST_CHAIN.market, FIRST_CHAIN.granary]);

const worksFor = (houseType) => (type) => skillsAskedBy(type).some((skill) => groupGrantsSkill(houseType, skill));

/** The homes whose people have had neither a paid job nor an income for long enough to complain. */
const complains = ({ departures }) => ['jobless', 'noIncome'].some((cause) => (departures?.[cause]?.count ?? 0) >= DEPARTURE_CAUSES[cause].warnFrom);

/** How many people of each home have a paid job. @param {ReadonlyArray<{ employees?: object }>} rows @returns {Map<string, number>} by house id */
function earnersOf(rows) {
  const earners = new Map();
  for (const { employees } of rows) {
    for (const [houseId, count] of Object.entries(employees?.workerSources ?? {})) if (count > 0) earners.set(houseId, (earners.get(houseId) ?? 0) + count);
  }
  return earners;
}

/** From this share of people without a job, in percent, the player is told. */
const IDLE_HANDS_PERCENT = 30;
/** Under this many months left in the Treasury at the pace of the last one, the player is told. */
const TREASURY_WARNING_MONTHS = 4;

/**
 * The first goal of the game: the first chain feeds the city (a field, a granary and a market at work), two homes or more earn a wage, hunger keeps nobody from working and nobody wants to
 * leave. Hunger is read over the last days and a wish to leave takes days to come, so one good day is not enough.
 * @param {{ houses: ReadonlyArray<object>, rows: ReadonlyArray<{ type: string, employees?: object }> }} city
 */
export function isStableCity({ houses, rows }) {
  const homes = houses.filter(({ type, pop }) => !houseIsOutsideHealth(type) && pop > 0);
  const earners = earnersOf(rows);
  const works = (type) => rows.some((row) => row.type === type && earnersOf([row]).size > 0);
  return rows.some(({ type }) => harvestEntryOf(type)) && works(FIRST_CHAIN.granary) && works(FIRST_CHAIN.market)
    && homes.filter(({ id }) => earners.has(id)).length > 1
    && houses.every(({ mealTable }) => hungerStagesOf(mealTable).every(({ unfed }) => !unfed))
    && !homes.some(({ departures }) => drivesPeopleAway(departures));
}

/**
 * The goals reached and the moments that open a new part of the game, whatever the houses are made of.
 * @param {object} city
 * @param {number} city.time
 * @param {null | { first: boolean, cities: object[], staffed: boolean }} city.tradeOpening the neighbouring cities that start to trade today, null when none does
 * @param {null | { key: string | number, treasury: { aids: Array<{ id: string, label: string, cost: number }>, income: number, spending: number, monthsLeft: number | null } | null, unemployment: number, bankType: string | null }} city.month
 *   the figures of the month just closed, on its first day only; `key`: the year, for what is told once a year
 */
function readGoals({ houses, rows, time, tradeOpening, month }) {
  const goals = [];
  const stable = isStableCity({ houses, rows });
  if (stable) goals.push({ milestoneId: 'stable-city', params: { marketType: FIRST_CHAIN.market } });
  if (tradeOpening !== null) {
    const { first, cities, staffed } = tradeOpening;
    goals.push(first ? { milestoneId: 'first-trade', params: { cities, staffed } } : { milestoneId: 'trade-opens', occurrence: time, params: { cities } });
  }
  if (month === null) return goals;

  const { key, treasury, unemployment, bankType } = month;
  if (bankType !== null) goals.push({ milestoneId: 'first-bank', params: { bankType } });
  if (treasury !== null) {
    const { aids, income, spending, monthsLeft } = treasury;
    if (stable && income > spending) goals.push({ milestoneId: 'city-gains', params: { incomeLabel: formatEuro(income), spendingLabel: formatEuro(spending) } });
    if (monthsLeft !== null && monthsLeft < TREASURY_WARNING_MONTHS) {
      const paid = aids.filter(({ cost }) => cost > 0).sort((a, b) => b.cost - a.cost);
      goals.push({ milestoneId: 'treasury-melting', occurrence: key, params: { months: monthsLeft, aids: paid.map(({ label, cost }) => ({ label, costLabel: formatEuro(cost) })) } });
    }
    if (unemployment >= IDLE_HANDS_PERCENT && rows.some(({ type }) => type === FIRST_CHAIN.market)) {
      const { cost } = aids.find(({ id }) => id === 'unemployment');
      goals.push({ milestoneId: 'idle-hands', occurrence: key, params: { percent: unemployment, benefitsLabel: cost > 0 ? formatEuro(cost) : null } });
    }
  }
  return goals;
}

/**
 * What the city has to be told today.
 * @param {object} city
 * @param {ReadonlyArray<object>} city.houses the dwellings of the hamlet, the founders' included, after the moves of the day
 * @param {ReadonlyArray<{ type: string, employees?: object }>} city.rows the buildings that stand
 * @param {number} city.time
 * @param {boolean} city.tutorial whether the tutorial guides this game
 * @param {boolean} city.taxesCollected whether a founder collects the taxes
 * @param {object | null} city.tradeOpening the cities that start to trade today (readGoals), null when none does
 * @param {object | null} city.month the figures of the month just closed (readGoals), null on the other days
 * @returns {Array<{ milestoneId: string, occurrence?: string | number, params?: object }>}
 */
export function readCityStages({ houses, rows, time, tutorial, taxesCollected, tradeOpening, month }) {
  const told = readGoals({ houses, rows, time, tradeOpening, month });
  const stands = (type) => rows.some((row) => row.type === type);
  const ill = houses.filter(({ outbreak }) => outbreak?.since === time);
  if (ill.length > 0) {
    const people = ill.reduce((sum, { outbreak }) => sum + outbreak.sick.length, 0);
    told.push({ milestoneId: 'raw-water-illness', occurrence: time, params: { illness: ill[0].outbreak.illness, houses: ill.length, people, tankType: FIRST_TANK, tankStands: stands(FIRST_TANK) } });
  }

  // The rest speaks to a city that begins: a city without a tent has gone past it.
  const settlers = houses.filter(({ type }) => !houseIsOutsideHealth(type));
  if (!settlers.some(isTent)) return told;

  for (const houseType of new Set(settlers.map(({ type }) => type))) {
    const works = worksFor(houseType);
    if (!rows.some(({ type }) => works(type))) told.push({ milestoneId: 'home-without-work', occurrence: houseType, params: { houseType, workplaces: FIRST_WORKPLACES.filter(works) } });
  }

  const earners = earnersOf(rows);
  if (earners.size === 0) return told;
  told.push({ milestoneId: 'first-wages' });

  const homes = settlers.filter(({ pop }) => pop > 0);
  if (homes.some(({ id, departures }) => !earners.has(id) && complains({ departures }))) told.push({ milestoneId: 'homes-without-wage' });
  const people = homes.reduce((sum, { pop }) => sum + pop, 0);
  const paid = [...earners.values()].reduce((sum, count) => sum + count, 0);
  const hungryWorkers = homes.some(({ id, mealTable }) => earners.has(id) && longestHunger(mealTable) > 0);
  if (!stands(FIRST_CHAIN.market) && (2 * paid >= people || hungryWorkers)) told.push({ milestoneId: 'first-chain', params: { paid, people, chain: FIRST_CHAIN } });
  // The tutorial tells it with its own step ('reserve').
  if (!tutorial && stands(FIRST_CHAIN.field) && rows.some((row) => row.type === FIRST_CHAIN.market && earnersOf([row]).size > 0)) {
    told.push({ milestoneId: 'granary-needed', params: { chain: FIRST_CHAIN, granaryStands: stands(FIRST_CHAIN.granary) } });
  }
  if (!taxesCollected && homes.filter(({ id }) => earners.has(id)).length > 1) told.push({ milestoneId: 'wages-without-collector' });
  return told;
}

/** Tells them, in that order; what was told once is not told again (AnnounceMilestone.js). */
export async function guideFirstStages({ announce, ...city }) {
  for (const announcement of readCityStages(city)) await announce(announcement);
}
