/**
 * The dépêches of the city's stages (docs/gameplay/FIRST_STAGES.md): the goals it reaches (a stable city, a month that earns money, a first trade, a first bank), and before them the first wages, the first illness of the raw water, too few people left to gather, the envy of those without a
 * wage, a house nobody has work for, the first contributions. Each is told when it happens, whoever computed the day; the reading is pure and the announcing apart.
 */
import { isTent } from '../shared/building-identity/houseLevel.js';
import { skillsAskedBy } from '../shared/building-catalog/siteCrewQueries.js';
import { COLD_RISKS, WATER_RISKS } from '../shared/population/OutbreakCatalog.js';
import { CASTLE_ILLNESSES, CASTLE_STORES_WARNING_MONTHS, CASTLE_SUPPLY_MONTHS } from '../shared/construction-catalog/CastleCatalog.js';
import { FIREWOOD_MAKER, FIRST_CHAIN, FIRST_TANK, FIRST_WORKPLACES } from '../shared/construction-catalog/ConstructionSiteCatalog.js';
import { formatEuro } from '../contexts/accounting/presentation/formatMoney.js';
import { gatherersIn, SUGGESTED_GATHERING_AID } from '../shared/accounting-catalog/GatheringAidCatalog.js';
import { monthOf } from '../shared/resource-catalog/CropCalendarPolicy.js';
import { MONTHS_PER_YEAR } from '../shared/time/TimeCalendar.js';
import { harvestEntryOf } from '../shared/building-catalog/openPosts.js';
import { DEPARTURE_CAUSES, drivesPeopleAway } from '../shared/population/DepartureCauseCatalog.js';
import { hungerStagesOf, longestHunger } from '../shared/population/HouseMealPolicy.js';
import { groupGrantsSkill, houseIsOutsideHealth } from '../shared/population/workforceQueries.js';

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

/** A stable city has lost nobody to a departure for this many months. */
const QUIET_MONTHS = 3;

/**
 * How far the city is from the first goal of the game, on the first day of a month; null until its first chain works (a field, a granary and a market with their hands, two homes or more that earn
 * a wage). A chain that works is not enough: a field harvests once a year, and hiring takes the hands that gathered. A city is stable once a harvest is in, what it holds and what it gathers
 * feed everybody until the next one is sold, hunger keeps nobody from working, and nobody wants to leave nor has left for `QUIET_MONTHS` months.
 * @param {{ houses: ReadonlyArray<object>, rows: ReadonlyArray<{ type: string, employees?: object, harvestWork?: { gave: number | null } | null }>, time: number,
 *   month: { monthIndex: number, daysPerMonth: number, food: { categories: ReadonlyArray<string>, people: number, held: number, gathered: number } } }} city `food`: in meals, one a day each
 * @returns {null | { stable: boolean, harvested: boolean, saleMonth: number, foodDays: number, neededDays: number, calm: boolean }} `saleMonth`: the month (0 to 11) the next harvest is sold in;
 *   `foodDays`: how long the food lasts, Infinity when gathering alone feeds everybody
 */
export function stabilityOf({ houses, rows, time, month: { monthIndex, daysPerMonth, food } }) {
  const homes = houses.filter(({ type, pop }) => !houseIsOutsideHealth(type) && pop > 0);
  const earners = earnersOf(rows);
  const works = (type) => rows.some((row) => row.type === type && earnersOf([row]).size > 0);
  const fields = rows.map((row) => ({ row, crop: harvestEntryOf(row.type) })).filter(({ crop }) => crop && crop.categories.some((good) => food.categories.includes(good)));
  if (fields.length === 0 || !works(FIRST_CHAIN.granary) || !works(FIRST_CHAIN.market) || homes.filter(({ id }) => earners.has(id)).length < 2) return null;

  const harvested = fields.some(({ row }) => row.harvestWork?.gave > 0);
  // The sale of this month is under way: the next one is a month away at least.
  const monthsLeft = Math.min(...fields.map(({ crop }) => ((monthOf(crop.sale.schedule) - monthIndex - 1 + MONTHS_PER_YEAR) % MONTHS_PER_YEAR) + 1));
  const neededDays = monthsLeft * daysPerMonth;
  const eatenFromStock = food.people - food.gathered;
  const foodDays = eatenFromStock > 0 ? Math.floor(food.held / eatenFromStock) : Infinity;
  const calm = houses.every(({ mealTable }) => hungerStagesOf(mealTable).every(({ unfed }) => !unfed))
    && !homes.some(({ departures }) => drivesPeopleAway(departures))
    && !houses.some(({ movedOut }) => movedOut && movedOut.turn > time - QUIET_MONTHS * daysPerMonth);
  return { stable: harvested && foodDays >= neededDays && calm, harvested, saleMonth: (monthIndex + monthsLeft) % MONTHS_PER_YEAR, foodDays, neededDays, calm };
}

/**
 * The goals reached and the moments that open a new part of the game, whatever the houses are made of.
 * @param {object} city
 * @param {number} city.time
 * @param {null | { first: boolean, cities: object[], staffed: boolean }} city.tradeOpening the neighbouring cities that start to trade today, null when none does
 * @param {null | { key: string | number, treasury: { aids: Array<{ id: string, label: string, cost: number }>, income: number, spending: number, monthsLeft: number | null } | null, unemployment: number, bankType: string | null, monthIndex: number, daysPerMonth: number, food: object, firstEconomy: null | { months: number, gdp: number, population: number, publicDebt: { gross: number } } }} city.month
 *   the figures of the month just closed, on the first day of the next one only; `key`: the year, for what is told once a year; `monthIndex`, `daysPerMonth`, `food`: see stabilityOf;
 *   `firstEconomy`: the economy, the month it is measured for the first time (getHamletEconomy), null in the others
 */
function readGoals({ houses, rows, time, tradeOpening, month }) {
  const goals = [];
  if (tradeOpening !== null) {
    const { first, cities, staffed } = tradeOpening;
    goals.push(first ? { milestoneId: 'first-trade', params: { cities, staffed } } : { milestoneId: 'trade-opens', occurrence: time, params: { cities } });
  }
  if (month === null) return goals;

  const { key, treasury, unemployment, bankType, firstEconomy } = month;
  const stability = stabilityOf({ houses, rows, time, month });
  const stable = stability?.stable === true;
  if (stable) goals.push({ milestoneId: 'stable-city', params: { quietMonths: QUIET_MONTHS } });
  else if (stability) goals.push({ milestoneId: 'chain-works', params: { chain: FIRST_CHAIN, quietMonths: QUIET_MONTHS, ...stability } });
  if (firstEconomy !== null) {
    const { months, gdp, population, publicDebt } = firstEconomy;
    goals.push({
      milestoneId: 'first-statistics',
      params: { months, losing: gdp < 0, productLabel: formatEuro(gdp), perInhabitantLabel: population > 0 ? formatEuro(gdp / population) : null, debtLabel: publicDebt.gross > 0 ? formatEuro(publicDebt.gross) : null },
    });
  }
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
 * The first workplaces before the residents (FounderPostPolicy.js): the granary, which waits for the people of its trade, the tank the founder of the trade can hold, and the first residents who take a
 * post from them.
 */
function readFoundersWork({ houses, rows, founderWorkplaces }) {
  const told = [];
  const inhabited = houses.filter(({ type, pop }) => !houseIsOutsideHealth(type) && pop > 0);
  const waits = (type) => {
    const standing = rows.filter((row) => row.type === type);
    return standing.length > 0 && standing.every(({ employees }) => employees.worker === 0) && !inhabited.some((home) => worksFor(home.type)(type));
  };
  if (waits(FIRST_CHAIN.granary)) told.push({ milestoneId: 'granary-stands', params: { granaryType: FIRST_CHAIN.granary } });
  if (waits(FIRST_TANK)) told.push({ milestoneId: 'tank-stands', params: { tankType: FIRST_TANK } });
  const taken = founderWorkplaces.filter((type) => rows.some((row) => row.type === type) && inhabited.some((home) => worksFor(home.type)(type)));
  if (taken.length > 0) told.push({ milestoneId: 'residents-take-over', params: { workplaces: taken } });
  return told;
}

/**
 * What the city has to be told today.
 * @param {object} city
 * @param {ReadonlyArray<object>} city.houses the dwellings of the hamlet, the founders' included, after the moves of the day
 * @param {ReadonlyArray<{ type: string, employees?: object }>} city.rows the buildings that stand
 * @param {number} city.time
 * @param {boolean} city.moneyStarted whether who works is paid: false while the city lives on gifts
 * @param {boolean} city.tutorial whether the tutorial guides this game
 * @param {boolean} city.taxesCollected whether a founder collects the taxes
 * @param {object | null} city.tradeOpening the cities that start to trade today (readGoals), null when none does
 * @param {object | null} city.month the figures of the month just closed (readGoals), null on the other days
 * @param {{ aid: number, treasury: number, homes: { count: number, cost: number } }} city.gathering what the city pays those who gather, in euros a month for each, what its Treasury holds, and what the real
 *   houses in the place of its tents would take out of it
 * @param {ReadonlyArray<string>} city.founderWorkplaces the types of workplace the player opened to the founders
 * @param {null | { days: number, daysPerMonth: number }} city.castle the days since the player had the castle taken down, null when it was not
 * @returns {Array<{ milestoneId: string, occurrence?: string | number, params?: object }>}
 */
export function readCityStages({ houses, rows, time, moneyStarted, tutorial, taxesCollected, tradeOpening, month, gathering, founderWorkplaces, castle }) {
  const told = [...readGoals({ houses, rows, time, tradeOpening, month }), ...readFoundersWork({ houses, rows, founderWorkplaces })];
  const stands = (type) => rows.some((row) => row.type === type);
  // The city drinks from the castle's well: its illnesses come on their own days, and have their own story.
  const sinceCastle = (months) => castle !== null && castle.days === months * castle.daysPerMonth;
  const fromWell = (house) => CASTLE_ILLNESSES.some(({ afterMonths, illness }) => sinceCastle(afterMonths) && house.outbreak.illness === illness);
  const caughtToday = houses.filter(({ outbreak }) => outbreak?.since === time);
  const poisoned = caughtToday.filter(fromWell);
  if (poisoned.length > 0) {
    told.push({ milestoneId: 'castle-water-illness', occurrence: time, params: { illness: poisoned[0].outbreak.illness, houses: poisoned.length, people: poisoned.reduce((sum, { outbreak }) => sum + outbreak.sick.length, 0) } });
  }
  if (sinceCastle(CASTLE_SUPPLY_MONTHS - CASTLE_STORES_WARNING_MONTHS)) told.push({ milestoneId: 'castle-stores-low', params: { months: CASTLE_STORES_WARNING_MONTHS } });
  const ill = caughtToday.filter((house) => !fromWell(house));
  const caught = (milestoneId, illnesses, params) => {
    const homes = ill.filter(({ outbreak }) => illnesses.includes(outbreak.illness));
    if (homes.length === 0) return;
    // The worst of those caught today gives its name to the news.
    const illness = illnesses.findLast((one) => homes.some(({ outbreak }) => outbreak.illness === one));
    told.push({ milestoneId, occurrence: time, params: { illness, houses: homes.length, people: homes.reduce((sum, { outbreak }) => sum + outbreak.sick.length, 0), ...params } });
  };
  caught('raw-water-illness', WATER_RISKS.map(({ illness }) => illness), { tankType: FIRST_TANK, tankStands: stands(FIRST_TANK) });
  caught('cold-illness', COLD_RISKS.map(({ illness }) => illness), { makerStands: stands(FIREWOOD_MAKER) });

  // The rest speaks to a city that begins: a city without a tent has gone past it.
  const settlers = houses.filter(({ type }) => !houseIsOutsideHealth(type));
  if (!settlers.some(isTent)) return told;

  for (const houseType of new Set(settlers.map(({ type }) => type))) {
    const works = worksFor(houseType);
    if (!rows.some(({ type }) => works(type))) told.push({ milestoneId: 'home-without-work', occurrence: houseType, params: { houseType, workplaces: FIRST_WORKPLACES.filter(works) } });
  }

  const earners = earnersOf(rows);
  const homes = settlers.filter(({ pop }) => pop > 0);
  // People who gather for nothing begin to complain: the city may share its treasure with them.
  const gatherers = homes.reduce((sum, home) => sum + gatherersIn(home), 0);
  if (gathering.aid === 0 && gatherers > 0 && homes.some(({ id, departures }) => !earners.has(id) && complains({ departures }))) {
    const cost = gatherers * SUGGESTED_GATHERING_AID;
    const { treasury, homes: toBuild } = gathering;
    told.push({
      milestoneId: 'share-treasure',
      params: {
        gatherers, aidLabel: formatEuro(SUGGESTED_GATHERING_AID), costLabel: formatEuro(cost), treasuryLabel: formatEuro(treasury), tents: toBuild.count, homesLabel: formatEuro(toBuild.cost),
        // What is left to share once the houses are paid; null when the Treasury cannot even pay them.
        months: toBuild.cost > treasury ? null : Math.floor((treasury - toBuild.cost) / cost),
      },
    });
  }
  if (earners.size === 0 || !moneyStarted) return told;
  told.push({ milestoneId: 'first-wages' });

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
