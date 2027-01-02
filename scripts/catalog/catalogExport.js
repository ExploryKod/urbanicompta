/**
 * The catalogs the simulation reads, as one versioned JSON document the Rust core will load (docs/perf.language.plan.md §4). The catalogs stay written in JavaScript:
 * this only serializes their data. A module's exported functions are rules, not data, and are left out; a value JSON cannot carry throws, naming its path.
 */
import * as buildings from '../../src/shared/building-catalog/buildingCatalog.js';
import * as openPosts from '../../src/shared/building-catalog/openPosts.js';
import { costedPostsOf, harvestMonthOf, monthsToFirstSaleOf } from '../../src/shared/building-catalog/openPosts.js';
import { stockValueAtCapacity } from '../../src/shared/resource-catalog/ValueChainCatalog.js';
import { houseEnterprises } from '../../src/shared/population/workforceQueries.js';
import { isLucrativeBuilding } from '../../src/contexts/accounting/domain/policies/ProducerChargePolicy.js';
import { businessAccountOf } from '../../src/contexts/accounting/domain/policies/AccountKeyPolicy.js';
import { houseBusinessMonthlyNeedOf } from '../../src/contexts/accounting/domain/policies/FoundingCapitalPolicy.js';
import { goodsBoughtToBeMade, materialsOf } from '../../src/shared/building-catalog/materialStock.js';
import { stockZonesOf } from '../../src/shared/stock-squares/StockPlacesPolicy.js';
import { harvestScheduleOf, salesNatureOf } from '../../src/shared/building-catalog/resourceRoleQueries.js';
import { buildingMaintenanceCost, maintenanceCategoryOf } from '../../src/contexts/accounting/domain/policies/BuildingMaintenanceBreakdownPolicy.js';
import { kindHasSolidity, monthlyWearOf } from '../../src/shared/solidity/SolidityPolicy.js';
import { BUILDING_KIND_HOUSE, resolveBuildingKind } from '../../src/shared/building-identity/index.js';
import { wageFloorOf } from '../../src/contexts/accounting/domain/policies/WageRatePolicy.js';
import { createWorldReferencePrices } from '../../src/composition/createWorldReferencePrices.js';
import { MONTHS, MONTH_IDS, SEASON_IDS, getTimeInfo } from '../../src/shared/time/TimeCalendar.js';
import * as bank from '../../src/contexts/accounting/domain/catalogs/BankCatalog.js';
import * as benefactorGift from '../../src/contexts/accounting/domain/catalogs/BenefactorGiftCatalog.js';
import * as companyAid from '../../src/contexts/accounting/domain/catalogs/CompanyAidCatalog.js';
import * as depreciation from '../../src/contexts/accounting/domain/catalogs/DepreciationCatalog.js';
import * as externalLenders from '../../src/contexts/accounting/domain/catalogs/ExternalLenderCatalog.js';
import * as fiscalRates from '../../src/contexts/accounting/domain/catalogs/FiscalRateCatalog.js';
import * as labourMarket from '../../src/contexts/accounting/domain/catalogs/LabourMarketCatalog.js';
import * as objectives from '../../src/contexts/accounting/domain/catalogs/ObjectiveCatalog.js';
import * as payables from '../../src/contexts/accounting/domain/catalogs/PayableCatalog.js';
import * as producerCharges from '../../src/contexts/accounting/domain/catalogs/ProducerChargeCatalog.js';
import * as treasury from '../../src/contexts/accounting/domain/catalogs/TreasuryCatalog.js';
import * as yearClosing from '../../src/contexts/accounting/domain/policies/YearClosingPolicy.js';
import * as equipment from '../../src/shared/equipment/EquipmentCatalog.js';
import * as fires from '../../src/shared/fire/FireCatalog.js';
import * as employmentSectors from '../../src/contexts/employment/domain/catalogs/EmploymentSectorCatalog.js';
import * as disasters from '../../src/contexts/gameplay/domain/catalogs/DisasterEventCatalog.js';
import * as worldCities from '../../src/contexts/geography/domain/catalogs/WorldCityCatalog.js';
import * as demographics from '../../src/contexts/housing/domain/catalogs/CitizenDemographicsCatalog.js';
import * as insurance from '../../src/shared/accounting-catalog/InsuranceCatalog.js';
import * as legalForms from '../../src/shared/accounting-catalog/LegalFormCatalog.js';
import * as pcgJournal from '../../src/shared/accounting-catalog/PcgJournalCatalog.js';
import * as sicknessCover from '../../src/shared/accounting-catalog/SicknessCoverCatalog.js';
import * as socialFunds from '../../src/shared/accounting-catalog/SocialFundsCatalog.js';
import * as stateArrears from '../../src/shared/accounting-catalog/StateArrearsCatalog.js';
import * as climate from '../../src/shared/climate/ClimateCatalog.js';
import * as hamlets from '../../src/shared/hamlet-catalog/hamletCatalog.js';
import * as landUses from '../../src/shared/land-catalog/LandUseCatalog.js';
import * as citizens from '../../src/shared/population/CitizenCatalog.js';
import * as citizenStatuses from '../../src/shared/population/CitizenStatusCatalog.js';
import * as feats from '../../src/shared/population/FeatCatalog.js';
import * as immigration from '../../src/shared/population/ImmigrationCatalog.js';
import * as houseMoves from '../../src/shared/population/HouseMovesCatalog.js';
import * as departureCauses from '../../src/shared/population/DepartureCauseCatalog.js';
import * as outbreaks from '../../src/shared/population/OutbreakCatalog.js';
import * as householdIncome from '../../src/shared/accounting-catalog/HouseholdIncomeCatalog.js';
import * as development from '../../src/shared/population/DevelopmentCatalog.js';
import * as housingFinance from '../../src/shared/accounting-catalog/HousingFinanceCatalog.js';
import * as castle from '../../src/shared/construction-catalog/CastleCatalog.js';
import * as constructionSites from '../../src/shared/construction-catalog/ConstructionSiteCatalog.js';
import * as founderPosts from '../../src/shared/population/FounderPostCatalog.js';
import * as founderTrades from '../../src/shared/population/FounderTradeCatalog.js';
import * as meals from '../../src/shared/population/MealCatalog.js';
import * as healthFactors from '../../src/shared/population/HealthFactorCatalog.js';
import * as hungerCauses from '../../src/shared/population/HungerCauseCatalog.js';
import * as skills from '../../src/shared/population/skillCatalog.js';
import * as socialCategories from '../../src/shared/population/socialCategoryCatalog.js';
import * as collectionRefusals from '../../src/shared/resource-catalog/CollectionRefusalCatalog.js';
import * as wildFoods from '../../src/shared/resource-catalog/WildFoodCatalog.js';
import { lossMonthsByGood } from '../../src/shared/resource-catalog/LossCauseCatalog.js';
import * as resourceCategories from '../../src/shared/resource-catalog/ResourceCategoryCatalog.js';
import * as scarcity from '../../src/shared/resource-catalog/ScarcityCatalog.js';
import * as valueChain from '../../src/shared/resource-catalog/ValueChainCatalog.js';
import * as vatCategories from '../../src/shared/resource-catalog/VatCategoryCatalog.js';
import * as solidity from '../../src/shared/solidity/SolidityCatalog.js';
import * as terrain from '../../src/shared/terrain-catalog/terrainCatalog.js';
import * as trade from '../../src/shared/trade-catalog/TradeCatalog.js';

/** Raised when the shape of the document changes, so that a reader refuses a document it was not written for. */
export const CATALOG_EXPORT_VERSION = 1;

/** How one type of écriture is booked: its journal, whether another account books the other side, and its two legs in each chart of accounts that books it. */
function bookingOf(type) {
  const booked = { journal: pcgJournal.journalCodeOf(type), counterpart: pcgJournal.hasCounterpart(type) };
  // An opération diverse has the same two legs whoever books it.
  if (pcgJournal.isOperationDiverse(type)) {
    const { debit, credit } = pcgJournal.odLegsOf(type);
    return { ...booked, pcg: { debit, credit }, m57: { debit, credit } };
  }
  const { plans } = pcgJournal.pcgOfJournalType(type);
  return { ...booked, ...Object.fromEntries(Object.entries(plans).map(([plan, { legs }]) => [plan, { ...legs }])) };
}

/** The table the journal books by, resolved: the catalog keeps it behind functions. */
const ledgerTypes = Object.freeze({
  ENTRY_TYPES: Object.fromEntries([...pcgJournal.JOURNAL_TYPES, ...Object.keys(pcgJournal.OPERATIONS_DIVERSES)].map((type) => [type, bookingOf(type)])),
  // A prefix's family is read through the prefix itself: every type that starts with it is booked the same way.
  ENTRY_PREFIXES: Object.fromEntries(pcgJournal.JOURNAL_PREFIXES.map((prefix) => [prefix, bookingOf(prefix)])),
});

/** What the price book reads that the catalogs keep behind functions, for a city with its default settings. */
/** @param {string} type @returns {{ accountKind: string | null, monthlyNeed: number | null, months: number[], stockValue: number } | null} null for a building the city does not fund */
function foundingOf(type) {
  const everyMonth = MONTH_IDS.map(() => payables.FOUNDING_CAPITAL_MONTHS);
  if (resolveBuildingKind(type) === BUILDING_KIND_HOUSE) {
    const business = houseEnterprises(type).enterprises.find((enterprise) => enterprise.activity === 'recipes');
    const monthlyNeed = houseBusinessMonthlyNeedOf(type);
    return business && monthlyNeed > 0 ? { accountKind: businessAccountOf(business.id), monthlyNeed, months: everyMonth, stockValue: 0 } : null;
  }
  if (!isLucrativeBuilding(type)) return null;
  const months = harvestMonthOf(type) === null ? everyMonth : MONTH_IDS.map((_, month) => monthsToFirstSaleOf(type, month));
  return { accountKind: null, monthlyNeed: null, months, stockValue: stockValueAtCapacity(type) };
}

const derived = Object.freeze({
  // The goods that cross a border, in the order the world market draws them.
  tradedGoods: trade.listTradedGoodIds(),
  maintenanceByType: Object.fromEntries(Object.keys(buildings.buildingCatalog).map((type) => [type, buildingMaintenanceCost(type)])),
  maintenanceCategoryByType: Object.fromEntries(Object.keys(buildings.buildingCatalog).map((type) => [type, maintenanceCategoryOf(type)])),
  // Only the types that have a solidity bar.
  monthlyWearByType: Object.fromEntries(Object.keys(buildings.buildingCatalog).filter((type) => buildings.buildingCatalog[type].construction && kindHasSolidity(resolveBuildingKind(type)) && !['nature', 'zones', 'infrastructure'].includes(buildings.buildingCatalog[type].construction.category)).map((type) => [type, monthlyWearOf(type)])),
  // Null: the building sells nothing, so it carries no stock.
  salesNatureByType: Object.fromEntries(Object.keys(buildings.buildingCatalog).map((type) => [type, salesNatureOf(type)])),
  // The goods a workplace buys ahead, and those it buys to make others of them.
  materialsByType: Object.fromEntries(Object.keys(buildings.buildingCatalog).map((type) => [type, materialsOf(type)]).filter(([, materials]) => materials.length > 0)),
  boughtToBeMadeByType: Object.fromEntries(Object.keys(buildings.buildingCatalog).map((type) => [type, goodsBoughtToBeMade(type)]).filter(([, goods]) => goods.length > 0)),
  // The stocks the player may reserve squares of, with what can fill them.
  stockZonesByType: Object.fromEntries(Object.keys(buildings.buildingCatalog).map((type) => [type, stockZonesOf(type)]).filter(([, zones]) => zones.length > 0)),
  // How many months a loss of each good is told.
  lossMonthsByGood: lossMonthsByGood(),
  // The harvest month of each field that feeds the citizens.
  harvestScheduleByType: Object.fromEntries(Object.keys(buildings.buildingCatalog).map((type) => [type, harvestScheduleOf([type])]).filter(([, schedule]) => schedule.values.length > 0)),
  // The posts a company's month, and the unit it makes, are costed on.
  costedPosts: Object.fromEntries(Object.keys(buildings.buildingCatalog).filter((type) => buildings.buildingCatalog[type].employment?.workerNeed).map((type) => [type, costedPostsOf(type)])),
  // What the city puts in a company, or in the business of a house, to start it: the months it must hold without a sale (by month of the year it starts in) and what its stock is
  // worth when full. `monthlyNeed` is a house's only: a company's month is its wages and its upkeep.
  founding: Object.fromEntries(Object.keys(buildings.buildingCatalog).map((type) => [type, foundingOf(type)]).filter(([, founding]) => founding)),
  // What the world sells each good a city trades at, read from the catalogs alone.
  worldReferencePrices: Object.fromEntries(
    trade.TRADE_CATALOG.flatMap((city) => [...city.offers, ...city.wants.filter((want) => want.merchantGood)])
      .map((line) => [line.good, createWorldReferencePrices().referencePriceOf(line.good)])
  ),
  monthIds: [...MONTH_IDS],
  // What the journal's lines call each month.
  monthNames: [...MONTHS],
  // The season of each month, in the calendar's order.
  // With months of one day, a turn is a month.
  seasonByMonth: MONTH_IDS.map((_, month) => SEASON_IDS[getTimeInfo(month, 1).seasonIndex]),
  minimumWageFloor: wageFloorOf({ minimumWageMode: fiscalRates.DEFAULT_MINIMUM_WAGE_MODE, minimumWage: fiscalRates.DEFAULT_HAMLET_FISCAL_RATES.minimumWage }),
});

export const CATALOG_MODULES = Object.freeze({
  ledgerTypes,
  derived,
  openPosts,
  buildings, bank, benefactorGift, companyAid, depreciation, externalLenders, fiscalRates, labourMarket, objectives, payables, producerCharges, treasury,
  employmentSectors, disasters, worldCities, demographics, insurance, legalForms, pcgJournal, sicknessCover, socialFunds, stateArrears, climate, hamlets, landUses, citizens,
  citizenStatuses, departureCauses, outbreaks, householdIncome, houseMoves, feats, immigration, development, castle, constructionSites, housingFinance, founderPosts, founderTrades, meals, wildFoods, healthFactors, hungerCauses, skills, socialCategories, collectionRefusals, resourceCategories, scarcity, valueChain,
  vatCategories, solidity, equipment, fires, terrain, trade, yearClosing,
});

/**
 * A catalog value as JSON can carry it: a Set as an array, an unbounded figure as the string "Infinity". Anything else JSON would drop or turn into null throws.
 * @param {unknown} value
 * @param {string} path
 * @returns {unknown}
 */
export function toJsonValue(value, path) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (Number.isFinite(value)) return value;
    if (value === Infinity) return 'Infinity';
    throw new Error(`[catalog-export] ${path} is ${value}`);
  }
  if (Array.isArray(value)) return value.map((item, index) => toJsonValue(item, `${path}[${index}]`));
  if (value instanceof Set) return toJsonValue([...value], path);
  const prototype = typeof value === 'object' ? Object.getPrototypeOf(value) : undefined;
  if (prototype !== Object.prototype && prototype !== null) throw new Error(`[catalog-export] ${path} is a ${value?.constructor?.name ?? typeof value}, which JSON cannot carry`);
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, toJsonValue(item, `${path}.${key}`)]));
}

/** @returns {{ version: number, catalogs: Record<string, Record<string, unknown>> }} */
export function buildCatalogExport() {
  const catalogs = {};
  for (const [name, module] of Object.entries(CATALOG_MODULES)) {
    const data = Object.entries(module).filter(([, value]) => typeof value !== 'function');
    if (data.length === 0) throw new Error(`[catalog-export] the catalog "${name}" exports no data`);
    catalogs[name] = Object.fromEntries(data.map(([key, value]) => [key, toJsonValue(value, `${name}.${key}`)]));
  }
  return { version: CATALOG_EXPORT_VERSION, catalogs };
}
