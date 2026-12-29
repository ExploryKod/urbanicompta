import { reconcileLots, addToLot, takeFromLots, lotOrigin, lotKeyMovedThrough } from '../../domain/policies/HubLotsPolicy.js';
import { availableToClient, allocateToClient } from '../../domain/policies/HubClientAllocationPolicy.js';
import { recordClientDemand, othersWanted } from '../../domain/policies/HubClientDemandPolicy.js';
import { isOperational } from '../../domain/policies/OperationalGatePolicy.js';
import { sellableOf } from '../../domain/policies/ProducerSalePolicy.js';
import { hasResourceRole } from '../../domain/policies/ResourceRolePolicy.js';
import { eligibleClientTypes, hasOnlyListedClients, resolveInstanceClientPriorities } from '../../../../shared/building-catalog/clientQueries.js';

/**
 * How a hub serves its clients: what each client INSTANCE may take of a good given who delivered it (that
 * producer instance's own priorities — see GetClientPriorityBoardForBuilding, set from its own info panel) and
 * who else is waiting, and the bookkeeping that keeps that true (lots by provenance, what each client wanted).
 * The stock itself is still written by whoever moves it; this only says how much and from which lots, and keeps
 * the breakdown in step.
 *
 * A building that makes the good and is no hub of it serves whoever buys straight from it (a recipe that says so, a construction site) by the same rule: what it made is one lot, its own.
 */
export class HubServing {
  /** @type {Promise<object[]> | null} One fetch shared by every call within a tick — see invalidateCache. */
  #rowsCache = null;

  /**
   * @param {import('../ports/SupplyBuildingRepository.js').SupplyBuildingRepository} supplyBuildingRepository
   * @param {{
   *   listExternalClients?: (category: string) => Array<{ id: string, type: string }>,
   *   lotUnitPrice?: (lot: { lotKey: string, category: string, turn: number }) => Promise<number | null>,
   * }} [deps]
   *   `listExternalClients` names client candidates that are not a building row at all — an external
   *   trade city buying a merchant's deal good (see createSupplyContext.js: the composition root is
   *   the one place supply is allowed to reach into geography's trade catalog for this).
   *   `lotUnitPrice` says what a lot's unit costs at the hub (the producer's price, or the landed price of an import): the cheapest lot is served first, so a good made
   *   here and the same good imported compete on price. Without it the lots are served in key order (a harness that prices nothing).
   */
  constructor(supplyBuildingRepository, { listExternalClients, lotUnitPrice } = {}) {
    this.supplyBuildingRepository = supplyBuildingRepository;
    this.listExternalClients = listExternalClients ?? (() => []);
    this.lotUnitPrice = lotUnitPrice ?? null;
  }

  /**
   * The unit price of each lot of a good, asked once per call: a lookup the allocation reads, or nothing when no pricing was given.
   * @param {ReadonlyArray<string>} lotKeys
   * @param {string} category
   * @param {number} turn
   * @returns {Promise<((lotKey: string) => number | null) | undefined>}
   */
  async #priceOf(lotKeys, category, turn) {
    if (!this.lotUnitPrice) return undefined;
    const prices = new Map();
    for (const lotKey of lotKeys) prices.set(lotKey, await this.lotUnitPrice({ lotKey, category, turn }));
    return (lotKey) => prices.get(lotKey) ?? null;
  }

  /**
   * Call once per tick, before any take/availableTo/deposit run (see createSupplyContext.js's
   * runMonthlyResourceCycle). #priorityOf used to call listAllBuildingRows() — a full building-table
   * scan — on EVERY single draw a producer makes from a hub, which for a city with many producers
   * meant dozens of redundant full scans per tick (a real, measured cause of ticks overrunning
   * their own interval). Now one scan is shared by the whole tick; this clears it so the next tick
   * sees fresh data instead of an ever-growing stale snapshot.
   */
  invalidateCache() {
    this.#rowsCache = null;
  }

  /** @returns {Promise<object[]>} */
  #listAllBuildingRowsCached() {
    this.#rowsCache ??= this.supplyBuildingRepository.listAllBuildingRows();
    return this.#rowsCache;
  }

  /**
   * The priority profile of every producer instance a set of lot keys names, FOR ONE GOOD — a
   * producer making several goods ranks each independently (a merchant house's wood clients have
   * nothing to do with its book clients), so the good being served must scope which of its saved
   * rankings applies. Resolved fresh (a producer's own setting, and which client instances
   * currently exist, both change as the game is played) — one building-wide fetch for every lot at
   * once, not one per lot.
   * @param {ReadonlyArray<string>} lotKeys
   * @param {string} category
   * @returns {Promise<(lotKey: string) => { order: string[], disabled: string[] }>}
   */
  async #priorityOf(lotKeys, category) {
    const producerIds = [...new Set(lotKeys.map((key) => lotOrigin(key).producerId).filter(Boolean))];
    if (producerIds.length === 0) return () => ({ order: [], disabled: [] });

    const rows = await this.#listAllBuildingRowsCached();
    const byId = new Map(rows.map((row) => [row.id, row]));
    const externalClients = this.listExternalClients(category);
    const profiles = new Map();
    for (const producerId of producerIds) {
      const producer = byId.get(producerId);
      if (!producer) {
        profiles.set(producerId, { order: [], disabled: [] });
        continue;
      }
      const saved = producer.clientPriorityByGood?.[category] ?? null;
      const clientTypes = eligibleClientTypes(producer.type, category, saved);
      const candidates = [
        ...rows.filter((row) => row.id !== producerId && clientTypes.includes(row.type)).map((row) => ({ id: row.id, type: row.type })),
        ...(hasOnlyListedClients(producer.type, category, saved) ? [] : externalClients),
      ];
      profiles.set(
        producerId,
        resolveInstanceClientPriorities({ producerType: producer.type, candidates, saved })
      );
    }

    return (lotKey) => profiles.get(lotOrigin(lotKey).producerId) ?? { order: [], disabled: [] };
  }

  /** A hub's lots of one good, in step with its stock. */
  lotsOf(hub, category) {
    return reconcileLots(hub.lots?.[category], hub.stocks?.[category] ?? 0);
  }

  /** What a seller has for its clients, by lot: a hub's lots, or what a maker made itself. */
  #lotsForSale(seller, category) {
    if (hasResourceRole(seller.type, 'hub', category)) return this.lotsOf(seller, category);
    const made = sellableOf(seller, category);
    return made > 0 ? { [seller.id]: made } : {};
  }

  /**
   * Who sells a good to those who buy it where it is: the hubs that hold it and, with `makers`, the buildings that make it. Only those at work (a road, staff).
   * @param {string} category
   * @param {{ makers: boolean }} options
   * @returns {Promise<object[]>}
   */
  async listSellers(category, { makers }) {
    const hubs = await this.supplyBuildingRepository.findByResourceRole('hub', category);
    const producers = makers ? (await this.supplyBuildingRepository.findByResourceRole('producer', category)).filter(({ type }) => !hasResourceRole(type, 'hub', category)) : [];
    return [...hubs, ...producers].filter((seller) => isOperational(seller));
  }

  /** What a client instance can take of a good from this seller at most, right now. */
  async availableTo(hub, category, client, turn) {
    const lots = this.#lotsForSale(hub, category);
    return availableToClient({
      lots,
      priorityOf: await this.#priorityOf(Object.keys(lots), category),
      othersWanted: othersWanted(hub.clientDemand?.[category], client, turn),
      client,
      priceOf: await this.#priceOf(Object.keys(lots), category, turn),
    });
  }

  /**
   * Take `amount` of a good from a hub's lots for a client, and write the lots back. The stock is the
   * caller's to write.
   * @returns {Promise<Array<{ key: string, amount: number }>>} What was taken, per lot.
   */
  async take({ hubId, category, client, amount, turn }) {
    if (!(amount > 0)) return [];
    const hub = await this.supplyBuildingRepository.findById(hubId);
    if (!hub) return [];
    const lots = this.#lotsForSale(hub, category);
    const takes = allocateToClient({
      lots,
      priorityOf: await this.#priorityOf(Object.keys(lots), category),
      othersWanted: othersWanted(hub.clientDemand?.[category], client, turn),
      client,
      want: amount,
      priceOf: await this.#priceOf(Object.keys(lots), category, turn),
    });
    // A maker keeps no lots of what it makes: it keeps what it sold, as when a hub collects it (ProducerSales.js).
    await this.supplyBuildingRepository.updateBuildingFields(hubId, hasResourceRole(hub.type, 'hub', category)
      ? { lots: { ...(hub.lots ?? {}), [category]: takeFromLots(lots, takes) } }
      : { collectedByHub: true, activityCollected: { ...(hub.activityCollected ?? {}), [category]: { amount, turn } } });
    return takes;
  }

  /** A hub took goods in: the lot of the producer instance that delivered grows. */
  async deposit({ hubId, category, producerId, amount, stockAfter }) {
    const hub = await this.supplyBuildingRepository.findById(hubId);
    if (!hub) return;
    // The lots as they were before this delivery (against the stock as it was), plus what came in.
    const before = reconcileLots(hub.lots?.[category], Math.max(0, stockAfter - amount));
    await this.supplyBuildingRepository.updateBuildingFields(hubId, {
      lots: { ...(hub.lots ?? {}), [category]: addToLot(before, producerId, amount) },
    });
  }

  /**
   * A market drew goods from a hub: the lots they left (see `take`) come to it, told to come through that hub. Call it once the stock is written.
   * @param {{ buildingId: string, category: string, takes: ReadonlyArray<{ key: string, amount: number }>, hubType: string }} params
   */
  async depositFromHub({ buildingId, category, takes, hubType }) {
    const amount = takes.reduce((sum, take) => sum + take.amount, 0);
    if (amount === 0) return;
    const building = await this.supplyBuildingRepository.findById(buildingId);
    let lots = reconcileLots(building.lots?.[category], building.stocks[category] - amount);
    for (const { key, amount: units } of takes) lots = addToLot(lots, lotKeyMovedThrough(key, hubType), units);
    await this.supplyBuildingRepository.updateBuildingFields(buildingId, { lots: { ...(building.lots ?? {}), [category]: lots } });
  }

  /**
   * Goods move from one hub to another: the lots that carry them move too, so that where the goods came from
   * (and the priorities that go with it) is not lost. Call it BEFORE the stocks are written: the receiving hub's
   * lots are brought in step with the stock it still holds.
   * @returns {Promise<Array<{ key: string, amount: number }>>} What moved, per lot.
   */
  async moveLots({ fromId, toId, category, amount }) {
    const from = await this.supplyBuildingRepository.findById(fromId);
    const to = await this.supplyBuildingRepository.findById(toId);
    if (!from || !to || !(amount > 0)) return [];

    const fromLots = this.lotsOf(from, category);
    const moved = [];
    let left = amount;
    for (const key of Object.keys(fromLots).sort()) {
      const take = Math.min(fromLots[key], left);
      if (take <= 0) continue;
      moved.push({ key, amount: take });
      left -= take;
      if (left <= 0) break;
    }

    let toLots = this.lotsOf(to, category);
    // They arrive told to come through the hub they left: "olive field — warehouse", not just "olive field".
    for (const { key, amount: units } of moved) toLots = addToLot(toLots, lotKeyMovedThrough(key, from.type), units);
    await this.supplyBuildingRepository.updateBuildingFields(fromId, { lots: { ...(from.lots ?? {}), [category]: takeFromLots(fromLots, moved) } });
    await this.supplyBuildingRepository.updateBuildingFields(toId, { lots: { ...(to.lots ?? {}), [category]: toLots } });
    return moved;
  }

  /** Remember what a client wanted of a good and how much it got, for the clients served after it. */
  async recordDemand({ hubId, category, client, turn, wanted, served }) {
    const hub = await this.supplyBuildingRepository.findById(hubId);
    if (!hub) return;
    await this.supplyBuildingRepository.updateBuildingFields(hubId, {
      clientDemand: {
        ...(hub.clientDemand ?? {}),
        [category]: recordClientDemand(hub.clientDemand?.[category], client, turn, wanted, served),
      },
    });
  }
}
