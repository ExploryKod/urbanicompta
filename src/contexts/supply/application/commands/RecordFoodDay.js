import { harvestMonthOf } from '../../../../shared/building-catalog/openPosts.js';
import { getBuildingDefinition } from '../../../../shared/building-catalog/buildingCatalog.js';
import { seasonNumberOf, withDay } from '../../domain/policies/FoodSeasonPolicy.js';

/** The harvests that came in on the last day of a month, by type of field. */
function harvestsIn(rows, { year, monthIndex, daysPerMonth }) {
  const harvests = {};
  for (const { type, harvestWork } of rows) {
    if (harvestMonthOf(type) !== monthIndex || harvestWork?.year !== year || harvestWork.gave === null) continue;
    const sum = (harvests[type] ??= { year, count: 0, gave: 0, days: 0, full: 0 });
    sum.count += 1;
    sum.gave += harvestWork.gave;
    sum.days += harvestWork.days;
    sum.full += getBuildingDefinition(type).employment.workerNeed * daysPerMonth;
  }
  return harvests;
}

/** Command: adds a day that has been played to the history of the seasons, whoever computed it: read from what the houses and the fields keep of it. */
export class RecordFoodDay {
  /**
   * @param {object} deps
   * @param {{ find: Function, save: Function }} deps.seasons
   * @param {{ listAllBuildingRows: () => Promise<ReadonlyArray<object>> }} deps.buildings
   * @param {import('./FeedHouses.js').FeedHouses} deps.feedHouses
   */
  constructor({ seasons, buildings, feedHouses }) {
    this.seasons = seasons;
    this.buildings = buildings;
    this.feedHouses = feedHouses;
  }

  /** @param {{ hamletId: string, turn: number, year: number, monthIndex: number, dayInMonth: number, season: string, daysPerMonth: number }} day */
  async execute({ hamletId, turn, year, monthIndex, dayInMonth, season, daysPerMonth }) {
    const gathered = await this.feedHouses.gatheredToday({ season });
    const harvests = dayInMonth === daysPerMonth ? harvestsIn(await this.buildings.listAllBuildingRows(), { year, monthIndex, daysPerMonth }) : {};
    const before = await this.seasons.find(hamletId, seasonNumberOf({ year, monthIndex }));
    const after = withDay(before, { hamletId, turn, year, monthIndex, ...gathered, harvests });
    if (after) await this.seasons.save(after);
  }
}
