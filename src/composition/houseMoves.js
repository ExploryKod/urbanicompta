/**
 * What the moves of the day bring about on the player's side, whoever computed the day: a line in the history of the house, a word for those who came, left or booked a place, a dépêche when people are about to leave, when
 * nobody knows the hamlet, and when its prestige grows.
 */
import { departureCauses, departureDelay } from '../shared/population/DepartureCauseCatalog.js';
import { deathCountOf } from '../shared/population/MourningPolicy.js';
import { bagOf, travellerOf } from '../shared/population/ExpeditionPolicy.js';
import { houseIsOutsideHealth } from '../shared/population/workforceQueries.js';
import { TimeManager } from '../shared/time/TimeManager.js';
import { TRADE_OPENING } from '../shared/trade-catalog/TradeCatalog.js';
import { getOrCreateCitizenRegistry } from './citizenRegistry.js';
import { CASTLE_STAGES } from '../shared/construction-catalog/CastleCatalog.js';
import { getSharedEventBus } from './sharedEventBus.js';
import { getOrCreateConstructionContext } from './createConstructionContext.js';
import { guideHousing } from './housingGuidance.js';
import { guideFirstStages } from './cityStages.js';
import { isTutorialMode } from '../shared/gameplay/gameMode.js';
import { getOrCreateAccountingContext } from './createAccountingContext.js';
import { getOrCreateEmploymentContext } from './createEmploymentContext.js';
import { getOrCreateHousingContext } from './createHousingContext.js';
import { getOrCreateIntelligenceContext } from './createIntelligenceContext.js';
import { getOrCreateSupplyContext } from './createSupplyContext.js';
import { getOrCreateTradeContext } from './createTradeContext.js';

/** What the goals of the city are read from, once a month. @param {{ year: number, monthIndex: number }} date */
async function monthFigures({ year, monthIndex }) {
  const accounting = getOrCreateAccountingContext();
  const [treasury, solvency, { unemploymentPercentage }, { food }, economy] = await Promise.all([
    accounting.getCityAidBoard(), accounting.getBankSolvency(), getOrCreateEmploymentContext().getCityEmploymentSummary(), getOrCreateSupplyContext().describeCityNeeds(), accounting.getHamletEconomy(),
  ]);
  const { categories, people, inHouses, inMarkets, inHubs, gathered } = food;
  return {
    key: year, treasury, unemployment: unemploymentPercentage, bankType: solvency === null ? null : solvency.bankType,
    monthIndex, daysPerMonth: TimeManager.DAYS_PER_MONTH, food: { categories, people, gathered, held: inHouses + inMarkets + inHubs },
    firstEconomy: economy.ready && economy.firstMeasure ? economy : null,
  };
}

/** @param {number} time the day that has just been played, its month settled */
export async function followHouseMoves(time) {
  const housing = getOrCreateHousingContext();
  const houses = await housing.housingBuildingRepository.findResidentialHouses();
  const publish = (event) => getSharedEventBus().publish(event);
  const announce = (announcement) => getOrCreateIntelligenceContext().announceMilestone({ turn: time, ...announcement });

  const { year, monthIndex, dayInMonth } = TimeManager.getTimeInfo(time);
  await housing.recordHouseMoves(houses.flatMap(({ id, movedIn, movedOut, lastDeaths }) => [
    ['in', movedIn], ['out', movedOut],
    ['dead', lastDeaths && { turn: lastDeaths.turn, count: deathCountOf(lastDeaths), causes: Object.keys(lastDeaths.causes).sort() }],
  ]
    .filter(([, move]) => move?.turn === time)
    .map(([way, { count, causes = [] }]) => {
      if (way === 'out' && causes.length === 0) throw new Error(`[house moves] people left the house ${id} without saying why`);
      return { houseId: id, turn: time, year, monthIndex, dayInMonth, way, count, causes };
    })));

  // Each says which houses it concerns, so that the player can go there.
  const places = (concerned) => concerned.map(({ id, type }) => ({ instanceId: id, type }));
  const joined = houses.filter(({ movedIn }) => movedIn?.turn === time);
  if (joined.length > 0) publish({ type: 'housing.populationArrived', count: joined.reduce((sum, { movedIn }) => sum + movedIn.count, 0), buildings: places(joined) });
  for (const house of houses) {
    const { type, booking } = house;
    if (booking?.by === 'explorer' && booking.since === time) publish({ type: 'housing.placeBooked', count: booking.count, houseType: type, cityId: booking.cityId, buildings: places([house]) });
  }

  const back = houses.filter(({ explorerBack }) => explorerBack?.turn === time);
  for (const house of back) {
    const { citizenId, cityId, groups, found } = house.explorerBack;
    const traveller = (await getOrCreateCitizenRegistry().forHouse({ houseId: house.id, hamletId: house.hamletId })).find(({ id }) => id === citizenId);
    if (!traveller) throw new Error(`[explorer] ${citizenId} came home to ${house.id}, where he does not live`);
    publish({ type: 'housing.explorerBack', firstName: traveller.firstName, cityId, groups, found, buildings: places([house]) });
  }
  // His errand is over: he takes back what he did, and the player decides of the next one. One sent for the tenants of a house held no explorer's post.
  const errands = back.filter(({ explorerBack }) => !explorerBack.placeId);
  if (errands.length > 0) await getOrCreateEmploymentContext().closeExplorerPosts(errands.map(({ type }) => type));

  const ready = houses.filter((house) => bagOf(house).readyOn === time);
  if (ready.length > 0) publish({ type: 'housing.explorerReady', count: ready.length, buildings: places(ready) });

  for (const [causeId, cause] of departureCauses()) {
    const deserted = houses.filter(({ movedOut }) => movedOut?.turn === time && movedOut.cause === causeId);
    if (deserted.length > 0) {
      publish({ type: 'housing.populationDeparted', count: deserted.reduce((sum, { movedOut }) => sum + movedOut.count, 0), reason: cause.reason, buildings: places(deserted) });
    }

    const warned = houses.map(({ departures }) => departures?.[causeId]).filter((crisis) => crisis?.left === 0);
    // An illness alone makes nobody leave: the dépêche of an outbreak tells it.
    if (warned.length === 0 || cause.threshold === null) continue;
    const left = Math.min(...warned.map((crisis) => crisis.remaining));
    await announce({
      milestoneId: 'group-leaving', occurrence: `${causeId}-${year}-${monthIndex}`,
      params: { houses: warned.length, label: cause.label, icon: cause.icon, delay: departureDelay(cause, left), advice: cause.advice },
    });
  }

  const construction = getOrCreateConstructionContext();
  await guideHousing({ houses, time, monthNumber: TimeManager.getTimeInfo(time).monthNumber, monthStarts: dayInMonth === 1, announce, desk: construction.housingDesk, listRows: () => construction.listAllBuildingRows() });
  const { housing: taxesCollected } = await getOrCreateAccountingContext().getTaxCollection();
  const rows = await construction.listAllBuildingRows();
  const opening = await getOrCreateTradeContext().describeOpenings(time);
  const tradeOpening = opening && { ...opening, staffed: rows.some(({ type, employees }) => type === TRADE_OPENING.building && employees.worker > 0) };
  const [{ gatheringAid: aid }, { funds: treasury }] = await Promise.all([getOrCreateAccountingContext().getSalarySettings(), getOrCreateAccountingContext().getSpendableFunds()]);
  const homes = await construction.housingDesk.describeHomesToBuild();
  const castle = await construction.castle.today();
  if (castle.given > 0) getSharedEventBus().publish({ type: 'construction.castleStage', stage: castle.stage, days: castle.given });
  // Nothing is left of it: its diggers take back what they did.
  if (castle.given > 0 && castle.stage === CASTLE_STAGES.count) await getOrCreateEmploymentContext().closeDiggerPost();
  await guideFirstStages({
    castle: { ...castle, daysPerMonth: TimeManager.DAYS_PER_MONTH },
    founderWorkplaces: getOrCreateEmploymentContext().listFounderWorkplaces(),
    moneyStarted: (await getOrCreateAccountingContext().getMoneyStage()) === 'money',
    houses, rows, time, tutorial: isTutorialMode(), taxesCollected, tradeOpening, gathering: { aid, treasury, homes: { count: homes.count, cost: homes.cost / 100 } }, month: dayInMonth === 1 ? await monthFigures({ year, monthIndex }) : null, announce,
  });

  const settlers = houses.filter(({ type }) => !houseIsOutsideHealth(type));
  const nobodyKnows = settlers.length > 0 && settlers.every(({ pop, booking }) => pop === 0 && !booking) && houses.every((house) => travellerOf(house) === null);
  if (nobodyKnows) await announce({ milestoneId: 'explorer-needed' });
  // The prestige is read from the whole hamlet: once a month is enough to tell it.
  if (dayInMonth === 1) {
    const { level } = await housing.describePrestige({ turn: time });
    if (level > 0) await announce({ milestoneId: 'prestige-level', occurrence: level, params: { level } });
  }
}
