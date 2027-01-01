import { listQuantityConsumerNeeds, monthlyAmountOf } from '../../../../shared/building-catalog/resourceRoleQueries.js';
import { CITY_NEEDS } from '../../../../shared/population/CityNeedCatalog.js';
import { drinkersOf, foodCoverOf, heatCoverOf, waterCoverOf } from '../../../../shared/population/CityNeedPolicy.js';
import { awayFrom } from '../../../../shared/population/ExpeditionPolicy.js';
import { burnOfDay, burnPerLog, drinkPerUnit, freshPortions, portionsIn, warmedBy } from '../../../../shared/population/HouseMealPolicy.js';
import { mealsInReserve } from '../../../../shared/population/WildReservePolicy.js';
import { PORTIONS_PER_MEAL } from '../../../../shared/population/MealCatalog.js';
import { residentsCountOf } from '../../../../shared/population/residentsCount.js';
import { MONTHS_PER_YEAR, seasonIdOfMonth } from '../../../../shared/time/TimeCalendar.js';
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
    return { food: foodOf(rows, holding, daysPerMonth), water: waterOf(holding, month), heat: heatOf(holding, month) };
  }
}

/** A basket feeds one person for a month: as many meals. The common reserve of wild food is at a granary, a hub. */
function foodOf(rows, holding, daysPerMonth) {
  const { categories } = houseNeedOf(CITY_NEEDS.food);
  const meals = (holders) => unitsIn(holders, categories) * daysPerMonth;
  const dwellings = holding('consumer', categories);
  const houses = dwellings.filter(isInhabited);
  const tables = houses.map(({ mealTable }) => mealTable).filter(Boolean);
  return {
    categories,
    ...foodCoverOf({
      houses,
      people: sum(houses.map(peopleOf)),
      inHouses: meals(houses) + sum(tables.map(({ fresh, reserve }) => portionsIn(freshPortions(fresh)) + portionsIn(reserve))) / PORTIONS_PER_MEAL,
      inMarkets: meals(holding('distributor', categories)),
      inHubs: meals(holding('hub', categories)) + mealsInReserve(rows),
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
function heatOf(holding, { daysPerMonth, left, monthIndex }) {
  const need = houseNeedOf(CITY_NEEDS.heat);
  const { categories } = need;
  const houses = holding('consumer', categories).filter(isInhabited);
  const people = sum(houses.map(peopleOf));
  const tables = houses.map(({ mealTable }) => mealTable).filter(Boolean);
  const boilers = people - sum(tables.map((table) => drinkersOf(table).clean));
  const months = Array.from({ length: MONTHS_PER_YEAR + 1 }, (_, ahead) => {
    const amount = monthlyAmountOf(need, (monthIndex + ahead) % MONTHS_PER_YEAR);
    const heats = amount > need.boiling;
    return { asked: Math.max(0, heats ? people : boilers) * amount, heats };
  });
  const { perPerson } = burnOfDay(need, seasonIdOfMonth(monthIndex));
  const inHouses = unitsIn(houses, categories) + sum(tables.map(({ fire }) => fire.hearth)) / burnPerLog(daysPerMonth);
  const inMarkets = unitsIn(holding('distributor', categories), categories);
  const inHubs = unitsIn(holding('hub', categories), categories);
  const ofLastDay = (key) => sum(tables.map(({ fire }) => fire[key]));
  return {
    categories,
    amountBySeason: need.amountBySeason,
    inHouses,
    inMarkets,
    inHubs,
    ...heatCoverOf({
      people,
      warmed: tables.length === 0 ? null : sum(tables.map(({ fire }) => warmedBy(fire, perPerson))),
      held: inHouses + inMarkets + inHubs,
      gathered: ofLastDay('asked') > 0 ? ofLastDay('brought') / ofLastDay('asked') : 0,
      months,
      daysPerMonth,
      daysLeft: Math.round(left * daysPerMonth),
    }),
  };
}
