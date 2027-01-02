/**
 * The dépêches that guide the player from the tents to the real houses (docs/gameplay/TENTS_AND_HOUSES.md): each is told once, when it can be of use. What the player sees every month
 * (an instalment missed) is a departure cause like the others (houseMoves.js).
 */
import { isTent } from '../shared/building-identity/houseLevel.js';
import { siteCompanyTypes } from '../shared/building-catalog/siteCrewQueries.js';
import { FIREWOOD_MAKER, HOUSE_SITE_KIND, TIMBER_CHAIN } from '../shared/construction-catalog/ConstructionSiteCatalog.js';
import { skillsToBuild } from '../shared/construction-catalog/constructionSiteQueries.js';
import { isUnderCanvas } from '../shared/equipment/houseHearth.js';
import { winterLogsOf } from '../shared/equipment/winterWood.js';
import { MONTH_IDS, MONTHS_PER_YEAR } from '../shared/time/TimeCalendar.js';
import { woodKeptBy } from './equipmentDesk.js';
import { houseIsOutsideHealth } from '../shared/population/workforceQueries.js';

/** The last month of the summer: a month is left to put wood aside before the houses are heated. */
const WINTER_TOLD_IN = MONTH_IDS.indexOf('august');

/** What the cold season asks of the homes that have not put their wood aside; null when all have. @param {ReadonlyArray<object>} houses the founders' camp included */
export function winterWoodShortfall(houses) {
  const homes = houses.filter(({ pop }) => pop > 0).map((house) => ({ ...woodKeptBy(house), needed: winterLogsOf(house, house.pop) })).filter(({ needed }) => needed > 0);
  const short = homes.filter(({ held, room, needed }) => held < Math.min(room, needed));
  return short.length === 0 ? null : { homes: homes.length, short: short.length, held: homes.reduce((sum, { held }) => sum + held, 0), needed: homes.reduce((sum, { needed }) => sum + needed, 0) };
}

/**
 * @param {object} params
 * @param {ReadonlyArray<object>} params.houses the dwellings, after the moves of the day
 * @param {number} params.time
 * @param {number} params.monthNumber the month being played, counted from the first of year 0 (1)
 * @param {boolean} params.monthStarts the readings that ask more work are made once a month
 * @param {(announcement: { milestoneId: string, occurrence?: string | number, params?: object }) => Promise<unknown>} params.announce
 * @param {{ describeCompany: () => Promise<object> }} params.desk housingDesk.js
 * @param {() => Promise<ReadonlyArray<{ type: string }>>} params.listRows the buildings that stand
 */
export async function guideHousing({ houses, time, monthNumber, monthStarts, announce, desk, listRows }) {
  const settlers = houses.filter(({ type }) => !houseIsOutsideHealth(type));
  if (settlers.some(({ wealthy, movedIn }) => wealthy && movedIn?.turn === time)) await announce({ milestoneId: 'wealthy-arrived' });
  const lost = settlers.filter(({ movedOut }) => movedOut?.turn === time && movedOut.causes.includes('mortgageUnpaid')).length;
  if (lost > 0) await announce({ milestoneId: 'mortgage-lost', occurrence: time, params: { houses: lost } });

  if (monthStarts && (monthNumber - 1) % MONTHS_PER_YEAR === WINTER_TOLD_IN) {
    const shortfall = winterWoodShortfall(houses);
    if (shortfall) await announce({ milestoneId: 'winter-coming', occurrence: monthNumber, params: shortfall });
  }

  const lived = settlers.filter(({ pop }) => pop > 0);
  if (lived.some((house) => !isUnderCanvas(house))) await announce({ milestoneId: 'first-equipment' });
  const tents = lived.filter(isTent);
  if (tents.length > 0) await announce({ milestoneId: 'first-tent' });
  if (!monthStarts || lived.length === 0) return;

  const standing = new Set((await listRows()).map(({ type }) => type));
  if (!standing.has(FIREWOOD_MAKER)) await announce({ milestoneId: 'homes-without-firewood' });
  if (tents.length === 0) return;
  if (Object.values(TIMBER_CHAIN).some((type) => !standing.has(type))) await announce({ milestoneId: 'tents-without-planks' });
  const yards = new Set(skillsToBuild(HOUSE_SITE_KIND).flatMap(siteCompanyTypes));
  if (![...yards].some((type) => standing.has(type))) await announce({ milestoneId: 'tents-without-yard', params: { yardType: [...yards][0] } });
  const { company, tents: plots, fund, costOfMoney, settings } = await desk.describeCompany();
  const free = plots.filter(({ building }) => !building);
  if (company && free.some(({ rentable }) => rentable)) await announce({ milestoneId: 'company-can-build' });
  if (fund.fund === 0 && free.some(({ creditworthy }) => creditworthy)) await announce({ milestoneId: 'loan-ready' });
  if (fund.fund > 0 && costOfMoney !== null && costOfMoney > settings.mortgageRate) await announce({ milestoneId: 'lending-at-a-loss', params: { paid: costOfMoney, received: settings.mortgageRate } });
}
