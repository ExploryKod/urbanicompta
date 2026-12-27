/**
 * The dépêches of the city's first stages (docs/gameplay/FIRST_STAGES.md): the first wages, the first illness of the raw water, too few people left to gather, the envy of those without a
 * wage, a house nobody has work for, the first contributions. Each is told when it happens, whoever computed the day; the reading is pure and the announcing apart.
 */
import { isTent } from '../shared/building-identity/houseLevel.js';
import { skillsAskedBy } from '../shared/building-catalog/siteCrewQueries.js';
import { FIRST_CHAIN, FIRST_TANK, SITE_KIND_BY_TYPE } from '../shared/construction-catalog/ConstructionSiteCatalog.js';
import { DEPARTURE_CAUSES } from '../shared/population/DepartureCauseCatalog.js';
import { longestHunger } from '../shared/population/HouseMealPolicy.js';
import { groupGrantsSkill, houseIsOutsideHealth } from '../shared/population/workforceQueries.js';

/** The workplaces those who build for nothing can put up ahead of the people: the first yard, then the first of each vital building. */
const FIRST_WORKPLACES = Object.freeze([...Object.keys(SITE_KIND_BY_TYPE).filter((type) => SITE_KIND_BY_TYPE[type] === 'yard'), FIRST_TANK, FIRST_CHAIN.granary, FIRST_CHAIN.market, FIRST_CHAIN.field]);

const worksFor = (houseType) => (type) => skillsAskedBy(type).some((skill) => groupGrantsSkill(houseType, skill));

/** The homes whose people have had neither a paid job nor an income for long enough to complain. */
const complains = ({ departures }) => ['jobless', 'noIncome'].some((cause) => (departures?.[cause]?.count ?? 0) >= DEPARTURE_CAUSES[cause].warnFrom);

/**
 * What the city has to be told today.
 * @param {object} city
 * @param {ReadonlyArray<object>} city.houses the dwellings of the hamlet, the founders' included, after the moves of the day
 * @param {ReadonlyArray<{ type: string, employees?: object }>} city.rows the buildings that stand
 * @param {number} city.time
 * @param {boolean} city.taxesCollected whether a founder collects the taxes
 * @returns {Array<{ milestoneId: string, occurrence?: string | number, params?: object }>}
 */
export function readCityStages({ houses, rows, time, taxesCollected }) {
  const told = [];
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

  const earners = new Map();
  for (const { employees } of rows) {
    for (const [houseId, count] of Object.entries(employees?.workerSources ?? {})) if (count > 0) earners.set(houseId, (earners.get(houseId) ?? 0) + count);
  }
  if (earners.size === 0) return told;
  told.push({ milestoneId: 'first-wages' });

  const homes = settlers.filter(({ pop }) => pop > 0);
  if (homes.some(({ id, departures }) => !earners.has(id) && complains({ departures }))) told.push({ milestoneId: 'homes-without-wage' });
  const people = homes.reduce((sum, { pop }) => sum + pop, 0);
  const paid = [...earners.values()].reduce((sum, count) => sum + count, 0);
  const hungryWorkers = homes.some(({ id, mealTable }) => earners.has(id) && longestHunger(mealTable) > 0);
  if (!stands(FIRST_CHAIN.market) && (2 * paid >= people || hungryWorkers)) told.push({ milestoneId: 'first-chain', params: { paid, people, chain: Object.values(FIRST_CHAIN) } });
  if (!taxesCollected && homes.filter(({ id }) => earners.has(id)).length > 1) told.push({ milestoneId: 'wages-without-collector' });
  return told;
}

/** Tells them, in that order; what was told once is not told again (AnnounceMilestone.js). */
export async function guideFirstStages({ announce, ...city }) {
  for (const announcement of readCityStages(city)) await announce(announcement);
}
