import {
  COST_WINDOW_MONTHS,
  openingUnitCost,
  priceFromCost,
  stageOfBuildingType,
  unitPriceAtStage,
} from '../../../../shared/resource-catalog/ValueChainCatalog.js';
import { MONTHS_PER_YEAR } from '../../../../shared/time/TimeCalendar.js';
import { getResourceBaseValue, getServiceCategories, marketPriceOf, unsoldRiskDiscount } from '../../../../shared/resource-catalog/ResourceCategoryCatalog.js';
import { buildingCatalog } from '../../../../shared/building-catalog/buildingCatalog.js';
import { getResourceRoles } from '../../../../shared/building-catalog/resourceRoleQueries.js';
import { shelfLifeMonthsAt } from '../../domain/policies/ResourceRolePolicy.js';
import { standardUnitCostOf } from '../../domain/policies/StandardUnitCostPolicy.js';
import { roundToCentime } from '../../../../shared/money/roundToCentime.js';
import { scaleEuros } from '../../../../shared/money/fixedPoint.js';

/** How many months' costs are kept: the month being played and the ones a settlement still prices. */
const MONTHS_KEPT = 4;

const monthKeyOf = (period) => (period.year || 0) * MONTHS_PER_YEAR + (period.monthIndex || 0);

/**
 * The prices the chain sells at, built on what each stage's goods cost it.
 *
 * - A crop sells at the price of the market (`marketPrice` in ResourceCategoryCatalog.js), whatever its field's work cost and with no discount for the unsold.
 * - Any other **producer** sells at its standard cost plus its margin: its month at full staffing (workers at the labour market's wage, upkeep, the
 *   inputs it draws at the price its warehouse sells them at, or who makes them when it buys there and no warehouse trades them) over the units it makes (see StandardUnitCostPolicy). So a wage, a minimum wage, a
 *   customs duty on its fuel reach its price. The energy and the water its plant or tank makes are priced the same way.
 * - A **warehouse** and a **market** sell at the average price they paid for the good over the last `COST_WINDOW_MONTHS` months of deliveries,
 *   marked up by their own margin: a change upstream reaches the shelves as the new deliveries replace the old (the timing effect of a weighted
 *   average cost). It is read from the deliveries logged (nothing is stored), so it is the average price of what came in, not of the exact units
 *   still on the shelf.
 * - Who buys to sell on (a warehouse, a granary, a market) cuts its price by the risk of its stock going bad unsold, derived from how long its place keeps the good
 *   (see unsoldRiskDiscount): a stall earns less than a granary. A producer does not: it bought nothing, sells as it makes, and what rots at its place is already its
 *   loss. A stock is still valued at cost (`stockUnitCost`), not at this price.
 * - A service no producer makes (a school's lessons) is priced at its base value, outside the chain.
 *
 * A market that starts selling a good is priced on what it pays for it this very month (`noteDelivery`): a stall supplied straight from the fields is cheaper from its first day.
 *
 * What has no cost to read yet keeps the reference chain: a building with no delivery at all values its stock at the opening cost, a producer
 * with no workforce declared (a house's own business, until it pays a wage) or a good with no reference value sells at the reference chain's price.
 *
 * While the city lives on gifts nothing has a price nor a cost (docs/gameplay/GIFT_TO_MONEY.md), and what was given then counts in no average afterwards.
 *
 * A month's costs are read once, when the month opens (`ensure(period)`); `sellingPrice(building, category, period)` is then a plain lookup of that
 * month, so a price can be asked in the middle of a distribution loop, and a settlement can price the month it settles.
 */
export class PriceBook {
  /**
   * @param {object} deps
   * @param {(range: { fromKey: number, toKey: number }) => Promise<Array<{ buyerId: string, category: string, stage: 'hub' | 'distributor', quantity: number, amount: number }>>} deps.sumInflowCosts
   *   the deliveries logged over a range of months (a month's key is `year × MONTHS_PER_YEAR + monthIndex`), summed per buyer and good
   * @param {() => Promise<{ wageRateOf: (skill: string, level: number) => number, maintenanceCostOf: (buildingType: string) => number, employerContributionRate: number }>} deps.loadProducerCosting
   *   what a producer's month costs apart from its inputs: the labour market's wages, the employer's contribution on them and the buildings' upkeep (accounting's)
   * @param {() => Promise<number | null>} deps.loadMoneyStart the key of the month money started in, null while the city lives on gifts
   */
  constructor({ sumInflowCosts, loadProducerCosting, loadScarcity, loadMoneyStart }) {
    if (typeof loadMoneyStart !== 'function') throw new Error('[supply] the price book needs the month money started in (loadMoneyStart): without it what is given would have a price');
    this.loadMoneyStart = loadMoneyStart;
    if (typeof loadScarcity !== 'function') throw new Error('[supply] the price book needs the scarcity of the goods (loadScarcity): without it the price ignores supply and demand');
    this.loadScarcity = loadScarcity;
    if (typeof sumInflowCosts !== 'function') throw new Error('[supply] the price book needs the deliveries logged (sumInflowCosts)');
    if (typeof loadProducerCosting !== 'function') throw new Error('[supply] the price book needs the producers\' costing (loadProducerCosting): without wages and upkeep a producer\'s price is not its cost');
    this.sumInflowCosts = sumInflowCosts;
    this.loadProducerCosting = loadProducerCosting;
    /** A month of gifts is `{ free: true }` alone. @type {Map<number, { free?: boolean, averageCosts: Map<string, number>, boughtNow: Map<string, { quantity: number, amount: number }>, hubCostByGood: Map<string, number>, costing: object, standardCosts: Map<string, number | null>, scarcity: Map<string, number> }>} */
    this.months = new Map();
  }

  /**
   * Reads the costs of the window before a month, once per month.
   * @param {{ year?: number, monthIndex?: number }} period
   */
  async ensure(period) {
    const key = monthKeyOf(period);
    // A month found free is read again: money may have started since, on its first day.
    if (this.months.has(key) && !this.months.get(key).free) return;
    const moneyStart = await this.loadMoneyStart();
    if (moneyStart === null || key < moneyStart) {
      this.months.set(key, { free: true });
      this.#dropOldMonths(key);
      return;
    }
    const rows = await this.sumInflowCosts({ fromKey: Math.max(key - COST_WINDOW_MONTHS, moneyStart), toKey: key - 1 });
    const averageCosts = new Map();
    const hubTotals = new Map();
    for (const row of rows) {
      if (!(row.quantity > 0)) continue;
      averageCosts.set(`${row.buyerId}|${row.category}`, roundToCentime(row.amount / row.quantity));
      if (row.stage === 'hub') {
        const total = hubTotals.get(row.category) ?? { quantity: 0, amount: 0 };
        total.quantity += row.quantity;
        total.amount += row.amount;
        hubTotals.set(row.category, total);
      }
    }
    const hubCostByGood = new Map([...hubTotals].map(([category, total]) => [category, roundToCentime(total.amount / total.quantity)]));
    const boughtNow = new Map((await this.sumInflowCosts({ fromKey: key, toKey: key }))
      .filter((row) => row.stage === 'distributor')
      .map((row) => [`${row.buyerId}|${row.category}`, { quantity: row.quantity, amount: row.amount }]));
    this.months.set(key, { averageCosts, boughtNow, hubCostByGood, costing: await this.loadProducerCosting(), standardCosts: new Map(), scarcity: await this.loadScarcity(period) });
    this.#dropOldMonths(key);
  }

  #dropOldMonths(key) {
    // Only the latest months are kept, but never the one just prepared: a past month asked for (a year read back) is older than the kept ones and would delete itself,
    // leaving `sellingPrice` to find it missing right after `ensure` returned.
    for (const dropped of [...this.months.keys()].sort((a, b) => a - b).slice(0, -MONTHS_KEPT)) {
      if (dropped !== key) this.months.delete(dropped);
    }
  }

  /**
   * A market bought goods this month. It only counts for a good it had not bought over the months before: its price is then what it has just paid, straight from the field or from a granary.
   * @param {{ year?: number, monthIndex?: number }} period a month prepared with `ensure`
   * @param {{ buyerId: string, category: string, quantity: number, amount: number }} delivery `amount` in euros
   */
  noteDelivery(period, { buyerId, category, quantity, amount }) {
    const { free, boughtNow } = this.#stateOf(period, 'the delivery of a market');
    if (free) return;
    const key = `${buyerId}|${category}`;
    const before = boughtNow.get(key) ?? { quantity: 0, amount: 0 };
    boughtNow.set(key, { quantity: before.quantity + quantity, amount: before.amount + amount });
  }

  /** Whether a month was prepared (`ensure`): one that was not reads its deliveries from the log when it opens. @param {{ year?: number, monthIndex?: number }} period */
  isOpen(period) {
    return this.months.has(monthKeyOf(period));
  }

  #stateOf(period, what) {
    const state = this.months.get(monthKeyOf(period));
    if (!state) throw new Error(`[supply] the price book was asked ${what} for a month that was not prepared (ensure): year ${period.year}, month ${period.monthIndex}`);
    return state;
  }

  /** What a unit cost a building that resells it: the average of the past months, of this month for a good it is only starting to sell, or the reference chain before any delivery. */
  #paidCost(state, building, stage, category) {
    const key = `${building.id}|${category}`;
    const past = state.averageCosts.get(key);
    if (past !== undefined) return past;
    const now = state.boughtNow.get(key);
    return now ? roundToCentime(now.amount / now.quantity) : openingUnitCost(stage, category);
  }

  /**
   * What a producer pays for an input: what the warehouses paid for it plus their margin. Before any delivery to a warehouse, the reference chain, or the price of who makes it for a
   * recipe that buys there (`fromMaker`): no middleman stands between them yet.
   */
  #inputPriceOf(state, category, fromMaker) {
    const paid = state.hubCostByGood.get(category);
    if (paid !== undefined) return priceFromCost('hub', paid);
    return fromMaker ? this.#makerPriceOf(state, category) : unitPriceAtStage('hub', category);
  }

  /** The price who makes a good asks for it; the dearest when several types make it, so that the buyer's own price covers it whoever sold. */
  #makerPriceOf(state, category) {
    const market = marketPriceOf(category);
    if (market !== null) return market;
    const costs = Object.keys(buildingCatalog)
      .filter((type) => getResourceRoles(type).some((entry) => entry.role === 'producer' && entry.categories.includes(category)))
      .map((type) => this.#standardCost(state, type, category))
      .filter((cost) => cost !== null);
    return costs.length === 0 ? unitPriceAtStage('producer', category) : priceFromCost('producer', Math.max(...costs));
  }

  /** @returns {number | null} the standard cost of a unit a producer type makes, null when its catalog entry declares no workforce */
  #standardCost(state, buildingType, category) {
    const key = `${buildingType}|${category}`;
    if (!state.standardCosts.has(key)) {
      state.standardCosts.set(
        key,
        standardUnitCostOf({
          buildingType,
          category,
          wageRateOf: state.costing.wageRateOf,
          maintenanceCostOf: state.costing.maintenanceCostOf,
          employerContributionRate: state.costing.employerContributionRate,
          inputPriceOf: (input, fromMaker) => this.#inputPriceOf(state, input, fromMaker),
        }),
      );
    }
    return state.standardCosts.get(key);
  }

  /**
   * What a unit of a good in a building's stock cost it, for the balance sheet: a producer's standard cost (what it costs to make), a warehouse's or a
   * market's average cost of its deliveries. No margin: a stock is valued at cost, never at its selling price.
   * @param {{ id: string, type: string }} building
   * @param {string} category a good (not a service)
   * @param {{ year?: number, monthIndex?: number }} period the month whose costs are used (prepared with `ensure`)
   * @returns {number} the unit cost HT, in euros
   */
  stockUnitCost(building, category, period) {
    const state = this.#stateOf(period, `${building.type}'s stock cost`);
    if (state.free) return 0;
    const stage = stageOfBuildingType(building.type);
    const makesIt = getResourceRoles(building.type).some((entry) => entry.role === 'producer' && entry.categories.includes(category));
    if (stage === 'producer' || makesIt) {
      const cost = getResourceBaseValue(category) > 0 ? this.#standardCost(state, building.type, category) : null;
      return cost === null ? unitPriceAtStage('producer', category) : cost;
    }
    return this.#paidCost(state, building, stage, category);
  }

  /** What a unit of a raw material a workplace keeps cost it: what it buys it at now, the price its own product is costed on. @param {{ category: string, from: { buysFromProducers?: boolean } }} material */
  materialUnitCost({ category, from }, period) {
    const state = this.#stateOf(period, `the cost of ${category} kept by a workplace`);
    return state.free ? 0 : this.#inputPriceOf(state, category, from.buysFromProducers === true);
  }

  /**
   * What a hub will sell a good at next month, once this month's deliveries count in its average cost, and what it would be with more units bought: the forecast of a
   * purchase on the price its own clients pay.
   * @param {{ id: string, type: string }} hub
   * @param {string} category
   * @param {{ year: number, monthIndex: number }} period the month being played
   * @returns {Promise<(purchase: { quantity: number, amount: number }) => number>} the unit price after a purchase of `quantity` units for `amount` euros in all (none: 0 and 0)
   */
  async nextPriceOf(hub, category, period) {
    const key = monthKeyOf(period);
    const moneyStart = await this.loadMoneyStart();
    if (moneyStart === null) return () => 0;
    const rows = await this.sumInflowCosts({ fromKey: Math.max(key + 1 - COST_WINDOW_MONTHS, moneyStart), toKey: key });
    const before = rows.find((row) => row.buyerId === hub.id && row.category === category) ?? { quantity: 0, amount: 0 };
    const stage = stageOfBuildingType(hub.type);
    return ({ quantity, amount }) => {
      const units = before.quantity + quantity;
      const cost = units > 0 ? roundToCentime((before.amount + amount) / units) : openingUnitCost(stage, category);
      return this.#withUnsoldRisk(hub, category, priceFromCost(stage, cost));
    };
  }

  /** A good's price less the risk its reseller carries of the stock going bad unsold; a service keeps its price. */
  #withUnsoldRisk(building, category, price) {
    if (getServiceCategories().includes(category)) return price;
    return scaleEuros(price, 1 - unsoldRiskDiscount(shelfLifeMonthsAt(building.type, category)));
  }

  /**
   * @param {{ id: string, type: string }} building the seller
   * @param {string} category the good or service
   * @param {{ year?: number, monthIndex?: number }} period the month whose price is asked (it must have been prepared with `ensure`)
   * @returns {number} the unit price HT, in euros
   */
  sellingPrice(building, category, period) {
    const state = this.#stateOf(period, `${building.type}'s price`);
    if (state.free) return 0;
    const stage = stageOfBuildingType(building.type);
    const makesIt = getResourceRoles(building.type).some((entry) => entry.role === 'producer' && entry.categories.includes(category));
    if (getServiceCategories().includes(category) && !makesIt) return unitPriceAtStage(stage, category);
    if (stage === 'producer' || makesIt) {
      const market = marketPriceOf(category);
      if (market !== null) return market;
      // A good with no reference value (a service-like one) has nothing to be marked up from: it stays at the reference chain.
      const cost = getResourceBaseValue(category) > 0 ? this.#standardCost(state, building.type, category) : null;
      return cost === null ? unitPriceAtStage(stage, category) : priceFromCost('producer', cost);
    }
    const cost = this.#paidCost(state, building, stage, category);
    const price = this.#withUnsoldRisk(building, category, priceFromCost(stage, cost));
    // At the shelf, the price follows supply and demand: a good that is short sells dearer, one that is plentiful cheaper (ScarcityCatalog.js). The stages before it do not,
    // so the factor is applied once and the middlemen's margin is what a shortage pays.
    if (stage !== 'distributor') return price;
    const scarcity = state.scarcity.get(category);
    if (!(scarcity > 0)) throw new Error(`[supply] the scarcity of "${category}" was not given for ${monthKeyOf(period)}: loadScarcity must name a factor for every good (1 for a good that is not scarce)`);
    return scaleEuros(price, scarcity);
  }
}
