import { listQuantityConsumerNeeds, monthlyAmountOf } from '../../../../shared/building-catalog/resourceRoleQueries.js';
import { ownDeliveryOf } from '../../../../shared/building-catalog/clientQueries.js';
import { CITY_NEEDS } from '../../../../shared/population/CityNeedCatalog.js';
import { drinkersOf, foodCoverOf, heatCoverOf, waterCoverOf } from '../../../../shared/population/CityNeedPolicy.js';
import { awayFrom } from '../../../../shared/population/ExpeditionPolicy.js';
import { woodPercentOf } from '../../../../shared/equipment/houseHearth.js';
import { burnOfDay, burnPerLog, drinkPerUnit, freshPortions, portionsIn, warmedBy, burntByEach } from '../../../../shared/population/HouseMealPolicy.js';
import { mealsInReserve } from '../../../../shared/population/WildReservePolicy.js';
import { PORTIONS_PER_MEAL } from '../../../../shared/population/MealCatalog.js';
import { residentsCountOf } from '../../../../shared/population/residentsCount.js';
import { presentWorkersOf, staffFigureOf } from '../../../../shared/building-catalog/staffingFigures.js';
import { MONTHS_PER_YEAR, monthNumberOf, seasonIdOfMonth } from '../../../../shared/time/TimeCalendar.js';
import { WOOD_PER_LOG, WOOD_RESOURCE } from '../../../../shared/resource-catalog/ResourceCategoryCatalog.js';
import { leftInNature, monthsLeftOf, yearlyUseOfNature } from '../../domain/policies/NatureUsePolicy.js';
import { isOperational } from '../../domain/policies/OperationalGatePolicy.js';
import { hasResourceRole } from '../../domain/policies/ResourceRolePolicy.js';

const sum = (values) => values.reduce((total, value) => total + value, 0);

/** What the houses ask for, for a need of the city. @param {{ outcomeField: string }} cityNeed */
function houseNeedOf({ outcomeField }) {
  const need = listQuantityConsumerNeeds().find((entry) => entry.outcomeField === outcomeField);
  if (!need) throw new Error(`[needs] no house of the catalog keeps what it got in "${outcomeField}"`);
  return need;
}

const unitsIn = (holders, categories) => sum(holders.map(({ stocks }) => sum(categories.map((good) => stocks?.[good] ?? 0))));
const peopleOf = (house) => residentsCountOf(house) - awayFrom(house);
const isInhabited = (house) => residentsCountOf(house) > 0;

/** Query (CQRS read): what the hamlet's people need every day against what is there: food, water, heating (CityNeedPolicy.js). Read from the rows, nothing is kept. */
export class DescribeCityNeeds {
  /** @param {{ listAllBuildingRows: () => Promise<ReadonlyArray<object>> }} buildings */
  constructor(buildings) {
    this.buildings = buildings;
  }

  /** @param {{ daysPerMonth: number, monthNumber: number, dayInMonth: number }} params the day being played; `monthNumber`: counted from the first month of the game */
  async execute({ daysPerMonth, monthNumber, dayInMonth }) {
    const rows = await this.buildings.listAllBuildingRows();
    const holding = (role, categories) => rows.filter(({ type }) => hasResourceRole(type, role, [...categories]));
    const month = {
      daysPerMonth,
      monthIndex: (monthNumber - 1) % MONTHS_PER_YEAR,
      left: (daysPerMonth - dayInMonth) / daysPerMonth,
    };
    return { food: foodOf(rows, holding, { daysPerMonth, monthNumber }), water: waterOf(holding, month), heat: heatOf(rows, holding, month) };
  }

  /**
   * What the city takes of nature in a year, by kind of deposit, and how many months what is left of it lasts (NatureUsePolicy.js).
   * @param {{ daysPerMonth: number, monthNumber: number, dayInMonth: number }} day
   * @returns {Promise<Record<string, { industry: number, houses: number, monthsLeft: number | null }>>}
   */
  async natureUse(day) {
    const { heat } = await this.execute(day);
    return heat.nature;
  }
}

const isOpen = (row) => isOperational({ type: row.type, roadCount: row.roads ?? 0, worker: presentWorkersOf(row), workerNeed: staffFigureOf(row, 'worker_need') });

/** Whether a house could not pay for some of a need this month. */
function couldNotPay({ supplyShortfall }, need, monthNumber) {
  const month = supplyShortfall?.current;
  return Boolean(month) && monthNumberOf(month) === monthNumber && month.byNeed[need]?.unpaid > 0;
}

/**
 * A basket feeds one person for a month: as many meals. The common reserve of wild food is at a granary, a hub: whoever lacks food eats from it. The baskets only reach the tables by a market that works:
 * without one, those of the granaries and of the closed markets feed nobody (`outOfReach`).
 */
function foodOf(rows, holding, { daysPerMonth, monthNumber }) {
  const { categories, totalKey } = houseNeedOf(CITY_NEEDS.food);
  const meals = (holders) => unitsIn(holders, categories) * daysPerMonth;
  const dwellings = holding('consumer', categories);
  const houses = dwellings.filter(isInhabited);
  const tables = houses.map(({ mealTable }) => mealTable).filter(Boolean);
  const markets = holding('distributor', categories);
  const closed = markets.filter((market) => !isOpen(market));
  const marketOpen = closed.length < markets.length;
  const inGranaries = meals(holding('hub', categories));
  return {
    categories,
    marketOpen,
    unpaid: houses.some((house) => couldNotPay(house, totalKey, monthNumber)),
    ...foodCoverOf({
      houses,
      people: sum(houses.map(peopleOf)),
      inHouses: meals(houses) + sum(tables.map(({ fresh, reserve }) => portionsIn(freshPortions(fresh)) + portionsIn(reserve))) / PORTIONS_PER_MEAL,
      inMarkets: meals(markets),
      inHubs: inGranaries + mealsInReserve(rows),
      outOfReach: meals(closed) + (marketOpen ? 0 : inGranaries),
      atProducers: meals(holding('producer', categories).filter((producer) => !dwellings.includes(producer))),
      gathered: sum(tables.map(({ brought }) => portionsIn(brought))) / PORTIONS_PER_MEAL,
    }),
  };
}

/** The filtered water of the houses, what is left of the cubic metre each has opened included, and of the tanks. */
function waterOf(holding, { daysPerMonth }) {
  const { categories, amount } = houseNeedOf(CITY_NEEDS.water);
  const houses = holding('consumer', categories).filter(isInhabited);
  const people = sum(houses.map(peopleOf));
  const opened = sum(houses.map(({ mealTable }) => (mealTable ? mealTable.tap : 0))) / drinkPerUnit({ amount, daysPerMonth });
  return waterCoverOf({ houses, people, held: unitsIn([...houses, ...holding('distributor', categories)], categories) + opened, perDay: (people * amount) / daysPerMonth });
}

/**
 * What there is to burn in the houses, the markets and the warehouses, where the wood cut all year waits for the cold, against what the months to come ask for. Out of the cold season only those without
 * filtered water light a fire.
 */
function heatOf(rows, holding, { daysPerMonth, left, monthIndex }) {
  const need = houseNeedOf(CITY_NEEDS.heat);
  const { categories } = need;
  const houses = holding('consumer', categories).filter(isInhabited);
  const people = sum(houses.map(peopleOf));
  const atTable = houses.filter(({ mealTable }) => mealTable);
  const tables = atTable.map(({ mealTable }) => mealTable);
  // A better fire burns less: each house counts for what its own asks of an open one.
  const fires = sum(houses.map((house) => peopleOf(house) * woodPercentOf(house))) / 100;
  const boilers = fires - sum(atTable.map((house) => drinkersOf(house.mealTable).clean * woodPercentOf(house))) / 100;
  const months = Array.from({ length: MONTHS_PER_YEAR + 1 }, (_, ahead) => {
    const amount = monthlyAmountOf(need, (monthIndex + ahead) % MONTHS_PER_YEAR);
    const heats = amount > need.boiling;
    return { asked: Math.max(0, heats ? fires : boilers) * amount, heats };
  });
  const { perPerson } = burnOfDay(need, seasonIdOfMonth(monthIndex));
  const warmedIn = (house) => (woodPercentOf(house) === 0 ? peopleOf(house) : warmedBy(house.mealTable.fire, burntByEach(perPerson, woodPercentOf(house))));
  const inHouses = unitsIn(houses, categories) + sum(tables.map(({ fire }) => fire.hearth)) / burnPerLog(daysPerMonth);
  const markets = holding('distributor', categories);
  const closed = markets.filter((market) => !isOpen(market));
  const marketOpen = closed.length < markets.length;
  const inMarkets = unitsIn(markets, categories);
  const inHubs = unitsIn(holding('hub', categories), categories);
  const outOfReach = unitsIn(closed, categories) + (marketOpen ? 0 : inHubs);
  // Who brings its logs itself to a house around it: they are as good as in a market.
  const deliverers = holding('producer', categories).filter((maker) => {
    const own = categories.map((good) => ownDeliveryOf(maker.type, good)).find(Boolean);
    return own && isOpen(maker) && houses.some((house) => Math.abs(house.x - maker.x) + Math.abs(house.y - maker.y) <= own.range);
  });
  const atMakers = unitsIn(deliverers, categories);
  const ofLastDay = (key) => sum(tables.map(({ fire }) => fire[key]));
  const use = yearlyUseOfNature({ rows, logs: categories, yearlyLogs: sum(months.slice(0, MONTHS_PER_YEAR).map(({ asked }) => asked)), wood: WOOD_RESOURCE, woodPerLog: WOOD_PER_LOG });
  const nature = Object.fromEntries(Object.entries(use).map(([kind, one]) => [kind, { ...one, monthsLeft: monthsLeftOf(leftInNature(rows, kind), one) }]));
  return {
    categories,
    nature,
    woodMonthsLeft: nature[WOOD_RESOURCE]?.monthsLeft ?? null,
    amountBySeason: need.amountBySeason,
    inHouses,
    inMarkets,
    inHubs,
    atMakers,
    outOfReach,
    marketOpen,
    ...heatCoverOf({
      people,
      warmed: tables.length === 0 ? null : sum(atTable.map(warmedIn)),
      held: inHouses + inMarkets + inHubs + atMakers - outOfReach,
      gathered: ofLastDay('asked') > 0 ? ofLastDay('brought') / ofLastDay('asked') : 0,
      months,
      daysPerMonth,
      daysLeft: Math.round(left * daysPerMonth),
    }),
  };
}
