import { eligibleClientTypes, listDirectBuyerTypes, resolveSaleOrder } from '../../../../../shared/building-catalog/clientQueries.js';
import { isRoadNeedMet } from '../../../../../shared/building-catalog/resourceRoleQueries.js';
import { roundToCentime } from '../../../../../shared/money/roundToCentime.js';
import { compareIds } from '../../../../../shared/ordering/compareIds.js';
import { MONTHS_PER_YEAR } from '../../../../../shared/time/TimeCalendar.js';
import { TimeManager } from '../../../../../shared/time/TimeManager.js';
import { addToLot, circuitsOf, reconcileLots } from '../../../domain/policies/HubLotsPolicy.js';
import { hubRoomFor } from '../../../domain/policies/HubStorageOrdersPolicy.js';
import { isOperational } from '../../../domain/policies/OperationalGatePolicy.js';
import { affordableUnits, saleBlockOf, sellableOf } from '../../../domain/policies/ProducerSalePolicy.js';
import { isWithinRange } from '../../../domain/policies/ResourceRangePolicy.js';
import {
  computeConsumerDeficit,
  computeConsumerDemand,
  getAllCategoriesForRole,
  getCategoriesForRole,
  getRangeForRole,
  getTotalKeyForRole,
  directPurchaseOf,
  listRoleEntries,
  shelfLifeTurnsAt,
  stockShapeFor,
} from '../../../domain/policies/ResourceRolePolicy.js';
import { directPurchaseCap } from '../../../domain/policies/StallStockPolicy.js';
import { stallRoomFor } from '../../../domain/policies/StockRoomPolicy.js';
import { movedAgeBooks, reconcileAges } from '../../../domain/policies/StockAgingPolicy.js';
import { addCategoryAmount, takeCategoryAmount } from '../../../domain/value-objects/ResourceStock.js';

const works = ({ type, roadCount, worker, workerNeed }) => isOperational({ type, roadCount, worker, workerNeed });

/**
 * Command: the short circuit. A producer on sale sells to the markets that buy straight from it (`buysFromProducers`), in the order of its clients, before the hubs collect what is left. A
 * hub the player ranks before a market takes the good first: the market then buys nothing from that producer while the hub has room for it and pays. Each market buys what it can sell before
 * the good spoils (StallStockPolicy.js), at the producer's price, within its purchasing power.
 */
export class BuyFromProducers {
  /**
   * @param {import('../../ports/SupplyBuildingRepository.js').SupplyBuildingRepository} supplyBuildingRepository
   * @param {import('../../services/HubServing.js').HubServing} hubServing
   * @param {{ priceBook: object, purchasingPower: (params: { buyerId: string, period: object }) => Promise<number> }} pricing
   * @param {import('../../services/ProducerSales.js').ProducerSales} producerSales
   */
  constructor(supplyBuildingRepository, hubServing, pricing, producerSales) {
    this.supplyBuildingRepository = supplyBuildingRepository;
    this.hubServing = hubServing;
    this.pricing = pricing;
    this.producerSales = producerSales;
  }

  /**
   * @param {{ period: { year: number, monthIndex: number, turn: number }, collecting: ReadonlyArray<object> }} params `collecting`: the hubs in their collection period
   * @returns {Promise<Array<{ distributorId: string, transfers: Array<{ sourceId: string, category: string, amount: number, unitPrice: number, circuits: Record<string, number> }> }>>} what each market bought
   */
  async execute({ period, collecting }) {
    const offers = await this.#offers(period);
    if (offers.length === 0) return [];
    const stalls = await this.#stalls(period.monthIndex);
    if (stalls.length === 0) return [];
    await this.pricing.priceBook.ensure(period);

    for (const { producer, category } of offers) {
      const saved = producer.clientPriorityByGood?.[category] ?? null;
      const clientTypes = eligibleClientTypes(producer.type, category, saved);
      const buyers = new Map(stalls
        .filter((stall) => stall.entry.categories.includes(category) && clientTypes.includes(stall.type) && stall.id !== producer.id && isWithinRange(stall, producer, directPurchaseOf(stall.type, category).range))
        .map((stall) => [stall.id, stall]));
      const hubs = new Map(collecting.filter((hub) => getCategoriesForRole(hub.type, 'collector').includes(category)).map((hub) => [hub.id, hub]));
      const { order, disabled } = resolveSaleOrder({ producerType: producer.type, category, clients: [...buyers.values()], hubs: [...hubs.values()], saved });

      let left = sellableOf(producer, category);
      // What a market wants while a hub ranked before it takes the good is still written down: the Clients tab says it was not served.
      let heldForHub = false;
      for (const id of order) {
        if (disabled.includes(id)) continue;
        const hub = hubs.get(id);
        if (hub) {
          heldForHub ||= takesNow(hub, producer, category);
          continue;
        }
        const stall = buyers.get(id);
        const cap = this.#capOf(stall, stalls, producer, category, period.turn);
        if (cap <= 0) continue;
        const amount = heldForHub ? 0 : await this.#sell({ producer, stall, category, wanted: Math.min(cap, left), period });
        left -= amount;
        await this.hubServing.recordDemand({ hubId: producer.id, category, client: id, turn: period.turn, wanted: cap, served: amount });
      }
    }
    return [...new Set(stalls.map(({ place }) => place))].filter(({ transfers }) => transfers.length > 0).map(({ id, transfers }) => ({ distributorId: id, transfers }));
  }

  /** The producers on sale now with goods a market buys straight, one entry per good, in the order of their ids. */
  async #offers(period) {
    const goods = new Set(getAllCategoriesForRole('distributor').filter((category) => this.#boughtDirectly(category)));
    const producers = (await this.supplyBuildingRepository.findByResourceRole('producer', [...goods])).sort((a, b) => compareIds(a.id, b.id));
    return producers.flatMap((producer) =>
      [...new Set(listRoleEntries(producer.type, 'producer').flatMap((entry) => entry.categories))]
        .filter((category) => goods.has(category) && sellableOf(producer, category) > 0 && saleBlockOf(producer, category, period) === null)
        .map((category) => ({ producer, category })));
  }

  #direct = new Map();

  /** Whether the catalog has a building that buys this good straight from its producers (the catalog does not change while the game runs). */
  #boughtDirectly(category) {
    if (!this.#direct.has(category)) this.#direct.set(category, listDirectBuyerTypes(category).length > 0);
    return this.#direct.get(category);
  }

  /**
   * The working markets that buy straight, with what they hold and what the houses they reach need, one per entry of the catalog that does. `place` is the building itself, what it holds and
   * what it can still spend: the entries of one building share it.
   */
  async #stalls(monthIndex) {
    const stalls = [];
    const distributors = (await this.supplyBuildingRepository.findByResourceRole('distributor')).filter(works).sort((a, b) => compareIds(a.id, b.id));
    for (const { id, type, x, y, stocks, stockAges, lots, stockPlaces } of distributors) {
      const place = { id, stocks, stockAges, lots, budget: null, transfers: [] };
      for (const entry of listRoleEntries(type, 'distributor').filter(({ buysFromProducers }) => buysFromProducers)) {
        const category = entry.categories[0];
        const houses = (await this.supplyBuildingRepository.findByResourceRole('consumer', entry.categories))
          .filter((house) => isRoadNeedMet(house.type, house.roadCount) && isWithinRange({ x, y }, house, getRangeForRole(type, 'distributor', category)));
        const total = (figureOf, month) => houses.reduce((sum, house) => sum + figureOf(house, category, month), 0);
        stalls.push({
          id, type, x, y, place, entry, stockPlaces,
          totalKey: getTotalKeyForRole(type, 'distributor', category),
          deficit: total(computeConsumerDeficit, monthIndex),
          monthlyNeeds: Array.from({ length: MONTHS_PER_YEAR }, (_, ahead) => total(computeConsumerDemand, (monthIndex + ahead) % MONTHS_PER_YEAR)),
        });
      }
    }
    return stalls;
  }

  #capOf(stall, stalls, producer, category, turn) {
    const daysPerMonth = TimeManager.DAYS_PER_MONTH;
    const life = shelfLifeTurnsAt(stall.type, category, daysPerMonth);
    const [oldest] = reconcileAges(producer.stockAges?.[category], producer.stocks[category], turn);
    return directPurchaseCap({
      deficit: stall.deficit,
      monthlyNeeds: stall.monthlyNeeds,
      lifeLeftTurns: life - (turn - oldest[0]),
      daysPerMonth,
      heldByStalls: stalls.filter(({ totalKey }) => totalKey === stall.totalKey).reduce((sum, { place, totalKey }) => sum + (place.stocks[totalKey] ?? 0), 0),
      room: stallRoomFor({ type: stall.type, stockPlaces: stall.stockPlaces, stocks: stall.place.stocks, lots: stall.place.lots }, stall.totalKey, 'direct'),
      heldOfGood: stall.place.stocks[category] ?? 0,
      maxStock: stall.entry.maxStock,
      maxShare: directPurchaseOf(stall.type, category).maxShare,
    });
  }

  /** @returns {Promise<number>} the units sold: what the market can pay of what it wants */
  async #sell({ producer, stall, category, wanted, period }) {
    if (wanted <= 0) return 0;
    const unitPrice = this.pricing.priceBook.sellingPrice(producer, category, period);
    if (!(unitPrice > 0)) throw new Error(`[supply] ${producer.type} sells ${category} at ${unitPrice}: ${stall.type} cannot buy it`);
    const { place } = stall;
    // Read once a day: what it buys here is not in its books yet.
    place.budget ??= await this.pricing.purchasingPower({ buyerId: stall.id, period });
    const amount = affordableUnits({ wanted, budget: place.budget, price: unitPrice });
    if (amount <= 0) return 0;
    place.budget = roundToCentime(place.budget - amount * unitPrice);

    // Read again: the same producer may have sold another of its goods just before.
    const source = await this.supplyBuildingRepository.findById(producer.id);
    const held = place.stocks[category] ?? 0;
    const books = movedAgeBooks({
      category,
      amount,
      turn: period.turn,
      from: { book: source.stockAges, stock: source.stocks[category] },
      to: { book: place.stockAges, stock: held },
    });
    const shape = stockShapeFor(category);
    await this.supplyBuildingRepository.saveStocks(source.id, { ...source.stocks, ...takeCategoryAmount(source.stocks, category, amount, shape.categories, shape.totalKey) });
    if (books.from !== source.stockAges) await this.supplyBuildingRepository.updateBuildingFields(source.id, { stockAges: books.from });

    place.lots = { ...(place.lots ?? {}), [category]: addToLot(reconcileLots(place.lots?.[category], held), source.id, amount) };
    place.stocks = { ...place.stocks, ...addCategoryAmount(place.stocks, category, amount, stall.entry.categories, stall.totalKey) };
    place.stockAges = books.to;
    await this.supplyBuildingRepository.saveStocks(stall.id, place.stocks);
    await this.supplyBuildingRepository.updateBuildingFields(stall.id, {
      lots: place.lots,
      ...(books.to === undefined ? {} : { stockAges: books.to }),
      lastTransaction: { year: period.year, monthIndex: period.monthIndex },
    });
    place.transfers.push({ sourceId: source.id, category, amount, unitPrice, circuits: circuitsOf([{ key: source.id, amount }]) });
    await this.producerSales.record({ sourceId: source.id, category, amount, year: period.year, period, distributorId: stall.id });
    return amount;
  }
}

/** Whether a hub ranked before a market takes the producer's good today: it works, reaches it, has room for it, and has not left it unpaid. */
const takesNow = (hub, producer, category) =>
  works(hub)
  && isWithinRange(hub, producer, getRangeForRole(hub.type, 'collector') ?? Infinity)
  && producer.unpaidByHub !== true
  && hubRoomFor(hub, category, hub.stocks, 'direct') > 0;
