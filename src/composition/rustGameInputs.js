import { getOrCreateCitizenRegistry } from './citizenRegistry.js';
import { getOrCreateConstructionContext } from './createConstructionContext.js';
import { requireActiveHamletId } from '../core/persistence/hamlet/hamletSession.js';
import db from '../core/persistence/dexie/db.js';
import { getOrCreateAccountingContext } from './createAccountingContext.js';
import { getOrCreateSupplyContext } from './createSupplyContext.js';
import { getOrCreateTradeContext } from './createTradeContext.js';
import { getOrCreateEmploymentContext } from './createEmploymentContext.js';
import { DexieWageRateRepository } from '../contexts/accounting/infrastructure/persistence/DexieWageRateRepository.js';
import { HamletFiscalRateRepository } from '../contexts/accounting/infrastructure/persistence/HamletFiscalRateRepository.js';
import { DexieRelationEventRepository } from '../contexts/geography/infrastructure/dexie/DexieRelationEventRepository.js';
import { DexieTradeVolumeLimitRepository } from '../contexts/geography/infrastructure/dexie/DexieTradeVolumeLimitRepository.js';
import { WorldMarketRepository } from '../contexts/geography/infrastructure/dexie/WorldMarketRepository.js';
import { getGoodCategories } from '../shared/resource-catalog/ResourceCategoryCatalog.js';
import { getSuppliedCategories, listQuantityConsumerNeeds } from '../shared/building-catalog/resourceRoleQueries.js';
import { ClimateRepository } from '../contexts/supply/infrastructure/dexie/ClimateRepository.js';
import { MONTHS_PER_YEAR } from '../shared/time/TimeCalendar.js';
import { cropHarvestFactor, isClimateCrop } from '../shared/climate/ClimatePolicy.js';
import { TRADE_CATALOG } from '../shared/trade-catalog/TradeCatalog.js';
import { isLoseMode } from '../config/loseMode.js';
import { TimeManager } from '../shared/time/TimeManager.js';

/**
 * The running game as the Rust server takes it (urbanicompta-rs/): its city, journal and deliveries, what the month is played under and what the
 * player has chosen. The parity recordings (tests/parity/) read the game through the same functions.
 */

const importOffers = () => TRADE_CATALOG.flatMap((entry) => entry.offers);
const exportWants = () => TRADE_CATALOG.flatMap((entry) => entry.wants.filter((want) => want.merchantGood));

/** The hamlet's trade as it stands (`city_trade::TradeState`). */
export async function readTrade() {
  return {
    relations: await getOrCreateTradeContext().getAllRelations(),
    events: await new DexieRelationEventRepository().list(),
    volumeLimits: await new DexieTradeVolumeLimitRepository().list(),
  };
}

/** What one order takes of each deal's good, for those something would take: the Rust core tells itself which deals are open. */
export async function readDealVolumes() {
  const volumes = {};
  for (const good of new Set(TRADE_CATALOG.flatMap((entry) => [...entry.wants, ...entry.offers].map((line) => line.merchantGood).filter(Boolean)))) {
    const volume = await getOrCreateTradeContext().getDealVolumePerOrder(good);
    if (volume > 0) volumes[good] = volume;
  }
  return volumes;
}

/** What the month of a turn is played under (`game::Month`). */
export async function readConditions(turn) {
  const supply = getOrCreateSupplyContext();
  const accounting = getOrCreateAccountingContext();
  const info = TimeManager.getTimeInfo(turn);
  const climate = await supply.getClimateOfYear(info.year);
  const importDuty = {};
  for (const offer of importOffers()) importDuty[offer.good] = await accounting.getCustomsDutyInForce('urbanicompta', 'import', offer.good, turn);
  return {
    yieldFactors: Object.fromEntries(getGoodCategories().filter(isClimateCrop).map((category) => [category, cropHarvestFactor({ category, yearFactor: climate.harvestFactor })])),
    dealVolumes: await readDealVolumes(),
    vatRates: await accounting.getVatRates(),
    worldIndex: await getOrCreateTradeContext().getWorldPrices(info),
    importDuty,
    reachCategories: getSuppliedCategories(),
    needs: listQuantityConsumerNeeds().map((need) => need.categories),
    staffing: getOrCreateEmploymentContext().getStaffingPlan(),
    loseMode: isLoseMode(),
    difficulty: await accounting.getDifficultyLevel(),
  };
}

/** The settings a month is settled with, as the game finds them (`month_play::MonthSettings`). */
export async function readSettings() {
  const accounting = getOrCreateAccountingContext();
  const policy = await accounting.getPolicyRate();
  const housing = await accounting.housing.getSettings();
  const aid = (await accounting.getCompanyAid()).policy;
  return {
    housingTaxRate: await accounting.getHousingTaxRate(),
    // The share of each tax that is levied, in percent.
    taxCollection: await accounting.getTaxPercents(),
    depositRate: policy.savingsRate,
    salary: await accounting.getSalarySettings(),
    // The founders the hamlet pays: those who hold a public office.
    paidFounders: (await accounting.getAdministratorPayStatus()).paid,
    sicknessCover: await accounting.getSicknessCover(),
    insuranceMandatory: (await accounting.getInsuranceLaw()).mandatory,
    // The active hamlet's only: each hamlet has its own labour market.
    wageRates: Object.fromEntries([...(await new DexieWageRateRepository().latestRows())].map(([key, row]) => [key, row.amount])),
    subsidies: await accounting.getServiceSubsidies(),
    vatRates: await accounting.getVatRates(),
    // The bank and its supervisor.
    bank: {
      rate: policy.rate,
      reserveRatio: policy.reserveRatio,
      refinancingAvailable: policy.refinancingAvailable,
      frozen: ['frozen', 'insolvent'].includes((await accounting.getBankSolvency())?.capitalStatus),
    },
    payoutRate: aid.dividendPayoutRate,
    // What the city puts in the companies it founds.
    aidPolicy: aid,
    // The monthly aids to the companies, by building id.
    operatingAids: await accounting.getOperatingAids(),
    rentControl: await accounting.getRentControl(),
    houseSubsidyRate: await accounting.getHouseMaintenanceSubsidyRate(),
    housingAidRate: await accounting.getHousingAidRate(),
    // What the city keeps aside to lend for the houses, and what the property company keeps of its profit.
    mortgageFund: housing.mortgageFund,
    ownerRetentionRate: housing.ownerRetentionRate,
    corporateTaxRate: await accounting.getCorporateTaxRate(),
  };
}

/** A climate as this hamlet stands in it, and the years after that one that another hamlet has already lived (`ahead`): they are read again, never drawn anew. */
async function readClimate(query, settingName, turn) {
  const { year } = TimeManager.getTimeInfo(turn);
  const { phase } = await getOrCreateSupplyContext()[query](year);
  const drawn = Object.entries(await new ClimateRepository(settingName).get());
  return { year, phase, ahead: Object.fromEntries(drawn.filter(([other]) => Number(other) > year)) };
}

/** The world's prices in this hamlet's month, and the months after it that are already drawn. */
async function readWorldMarket(turn) {
  const info = TimeManager.getTimeInfo(turn);
  const monthKey = info.year * MONTHS_PER_YEAR + info.monthIndex;
  return { monthKey, indices: await getOrCreateTradeContext().getWorldPrices(info), ahead: await new WorldMarketRepository().after(monthKey) };
}

/** What the player has chosen, whatever is in force (`choices::Choices`): the Rust server opens its own months from it. */
export async function readChoices(turn) {
  const accounting = getOrCreateAccountingContext();
  const policy = await accounting.getPolicyRate();
  const rates = new HamletFiscalRateRepository(db);
  const duties = {};
  for (const offer of importOffers()) duties[offer.good] = await accounting.getCustomsDuty('urbanicompta', 'import', offer.good, turn);
  const exportDuty = {};
  for (const want of exportWants()) exportDuty[want.good] = await accounting.getCustomsDuty('urbanicompta', 'export', want.good, turn);
  return {
    vatRates: await rates.getVatRates(),
    importDuty: duties,
    exportDuty,
    corporateTaxRate: await accounting.getCorporateTaxRate(),
    policyRate: policy.setRate,
    reserveRatio: policy.setReserveRatio,
    defaultPolicyRate: policy.defaultRate,
    defaultReserveRatio: policy.defaultReserveRatio,
    founderPlan: getOrCreateEmploymentContext().getFounderPlan(),
    freeTime: getOrCreateEmploymentContext().getFreeTimePlan(),
    worldMarket: await readWorldMarket(turn),
    worldHarvest: (await getOrCreateSupplyContext().getWorldClimateOfYear(TimeManager.getTimeInfo(turn).year)).harvestFactor,
    // The climates a new year is drawn after.
    climate: await readClimate('getClimateOfYear', 'climate', turn),
    worldClimate: await readClimate('getWorldClimateOfYear', 'worldClimate', turn),
  };
}

/** The whole of the running game's hamlet, as the server opens it (`protocol.rs`, `open`). */
export async function readGame(turn) {
  const hamletId = requireActiveHamletId();
  const citizens = [...(await getOrCreateCitizenRegistry().forHamlet(hamletId)).values()].flat();
  return {
    hamletId,
    city: {
      config: { turn, daysPerMonth: TimeManager.DAYS_PER_MONTH, hamletId },
      buildings: await getOrCreateConstructionContext().listAllBuildingRows(),
      citizens,
    },
    transactions: await db.supplyTraceability.where('hamletId').equals(hamletId).sortBy('id'),
    entries: await db.journal.where('hamletId').equals(hamletId).sortBy('id'),
    conditions: await readConditions(turn),
    settings: await readSettings(),
    choices: await readChoices(turn),
    trade: await readTrade(),
    sites: await getOrCreateConstructionContext().listSites(),
  };
}
