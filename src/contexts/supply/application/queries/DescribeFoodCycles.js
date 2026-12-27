import { buildingCatalog } from '../../../../shared/building-catalog/buildingCatalog.js';
import { harvestEntryOf, harvestMonthOf } from '../../../../shared/building-catalog/openPosts.js';
import { MONTH_IDS, SEASON_IDS } from '../../../../shared/time/TimeCalendar.js';
import { declaredCalendarOf } from '../../domain/policies/SupplyBalancePolicy.js';
import { seasonNumberOf, seasonOfNumber } from '../../domain/policies/FoodSeasonPolicy.js';

/** Every kind of field of the game, in the catalog's order. */
const FIELD_TYPES = Object.freeze(Object.keys(buildingCatalog).filter((type) => harvestEntryOf(type)));

/** Query: what the last seasons gave, from nature and from the fields, and when each field grows, is harvested and sells: the « Cycles » screen. */
export class DescribeFoodCycles {
  /**
   * @param {object} deps
   * @param {{ listOf: (hamletId: string) => Promise<Array<object>> }} deps.seasons
   * @param {{ listAllBuildingRows: () => Promise<ReadonlyArray<object>> }} deps.buildings
   * @param {(year: number, good: string) => Promise<number>} deps.yieldOf the climate's factor on a crop, a year
   */
  constructor({ seasons, buildings, yieldOf }) {
    this.seasons = seasons;
    this.buildings = buildings;
    this.yieldOf = yieldOf;
  }

  /** @param {{ hamletId: string, year: number, monthIndex: number }} now */
  async execute({ hamletId, year, monthIndex }) {
    const seasons = await this.seasons.listOf(hamletId);
    const rows = await this.buildings.listAllBuildingRows();
    const current = seasonNumberOf({ year, monthIndex });
    return {
      monthIndex,
      year,
      // The current season and those of the year before it
      seasons: seasons
        .filter(({ seasonNumber }) => seasonNumber >= current - SEASON_IDS.length)
        .map((season) => ({ ...season, ...seasonOfNumber(season.seasonNumber), current: season.seasonNumber === current })),
      fields: await Promise.all(FIELD_TYPES.map((type) => this.#field(type, rows.filter((row) => row.type === type), seasons))),
    };
  }

  async #field(type, rows, seasons) {
    const entry = harvestEntryOf(type);
    const [good] = entry.categories;
    const { keepsMonths, keepsInStoreMonths, harvest, sale } = declaredCalendarOf(good);
    const harvests = seasons.filter(({ fields }) => fields[type]).map(({ fields }) => fields[type]);
    // A field that has never given: the year its first harvest comes, once it has been seen
    const firstYears = rows.map(({ firstHarvestYear }) => firstHarvestYear).filter((first) => Number.isInteger(first));
    return {
      type,
      good,
      count: rows.length,
      harvestMonth: harvestMonthOf(type),
      saleMonth: MONTH_IDS.indexOf(entry.sale.schedule.values[0]),
      calendar: { harvest, sale, keepsMonths, keepsInStoreMonths },
      perField: entry.amount,
      firstHarvestYear: firstYears.length > 0 ? Math.min(...firstYears) : null,
      harvests: await Promise.all(harvests.map(async (one) => ({ ...one, climate: await this.yieldOf(one.year, good) }))),
    };
  }
}
