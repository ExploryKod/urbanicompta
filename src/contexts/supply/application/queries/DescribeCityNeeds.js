import { isTent } from '../../../../shared/building-identity/houseLevel.js';
import { listQuantityConsumerNeeds, monthlyAmountOf } from '../../../../shared/building-catalog/resourceRoleQueries.js';
import { CITY_NEEDS } from '../../../../shared/population/CityNeedCatalog.js';
import { foodCoverOf, heatCoverOf, waterCoverOf } from '../../../../shared/population/CityNeedPolicy.js';
import { awayFrom } from '../../../../shared/population/ExpeditionPolicy.js';
import { freshPortions, portionsIn } from '../../../../shared/population/HouseMealPolicy.js';
import { mealsInReserve } from '../../../../shared/population/WildReservePolicy.js';
import { PORTIONS_PER_MEAL } from '../../../../shared/population/MealCatalog.js';
import { aheadOf, monthlyDemandOf, usedUpOf } from '../../../../shared/population/MonthlyNeedPolicy.js';
import { residentsCountOf } from '../../../../shared/population/residentsCount.js';
import { MONTHS_PER_YEAR } from '../../../../shared/time/TimeCalendar.js';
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
      // A house is given its water and its wood for a whole month at once: the part of it that is for the days to come.
      left: (daysPerMonth - dayInMonth) / daysPerMonth,
      servedTo: (house, outcomeField) => (house[outcomeField]?.month === monthNumber ? house[outcomeField] : null),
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

/** The filtered water of the houses and of the tanks. A house that was not given its whole month drinks something else: what it got is no reserve. */
function waterOf(holding, { daysPerMonth, left, servedTo }) {
  const { categories, amount, outcomeField } = houseNeedOf(CITY_NEEDS.water);
  const houses = holding('consumer', categories).filter(isInhabited);
  const people = sum(houses.map(peopleOf));
  const served = sum(houses.map((house) => servedTo(house, outcomeField)).map((outcome) => (outcome?.totalUnfed === 0 ? outcome.taken : 0)));
  return waterCoverOf({ houses, people, held: unitsIn([...houses, ...holding('distributor', categories)], categories) + served * left, perDay: (people * amount) / daysPerMonth });
}

/** What there is to burn in the houses, the markets and the warehouses, where the wood cut all year waits for the cold, against what the months to come ask for. */
function heatOf(holding, { daysPerMonth, left, servedTo, monthIndex }) {
  const need = houseNeedOf(CITY_NEEDS.heat);
  const { categories, outcomeField } = need;
  const houses = holding('consumer', categories).filter((house) => isInhabited(house) && !isTent(house));
  const residents = sum(houses.map(residentsCountOf));
  const amountIn = (month) => monthlyAmountOf(need, month % MONTHS_PER_YEAR);
  const homes = houses.map((house) => {
    const outcome = servedTo(house, outcomeField);
    return { people: peopleOf(house), demand: monthlyDemandOf(residentsCountOf(house), amountIn(monthIndex)), held: unitsIn([house], categories), served: outcome === null ? 0 : usedUpOf(outcome) };
  });
  const opened = sum(houses.map((house) => aheadOf(house[outcomeField], `${outcomeField} of ${house.instanceId}`)));
  const inHouses = unitsIn(houses, categories) + opened + sum(homes.map(({ served }) => served)) * left;
  const inMarkets = unitsIn(holding('distributor', categories), categories);
  const inHubs = unitsIn(holding('hub', categories), categories);
  return {
    categories,
    amountBySeason: need.amountBySeason,
    inHouses,
    inMarkets,
    inHubs,
    ...heatCoverOf({
      homes,
      held: inHouses + inMarkets + inHubs,
      monthlyNeeds: Array.from({ length: MONTHS_PER_YEAR + 1 }, (_, ahead) => residents * amountIn(monthIndex + ahead)),
      daysPerMonth,
      daysLeft: Math.round(left * daysPerMonth),
    }),
  };
}
