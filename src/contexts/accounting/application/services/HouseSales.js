import { PERSONAL_ACCOUNT, accountKeyOf } from '../../domain/policies/AccountKeyPolicy.js';

/** The account the grounds a company bought are held in. */
const GROUND_ACCOUNT = '211';

/**
 * Application service — a house that changes hands, its ground with it (docs/gameplay/TENTS_AND_HOUSES.md): the city sells one it took back, or the property company one of its own, to the
 * company or to a household that comes rich. The money, what leaves the seller's books and the title. The server plays the arrival of the rich too (urbanicompta-rs/urbanicompta-core/src/mortgages.rs).
 */
export class HouseSales {
  /**
   * @param {object} deps
   * @param {(houseId: string) => Promise<{ buildingId: string, accountKind: string } | null>} deps.ownerOf the account of who sells, null for the city
   * @param {(houseId: string) => Promise<string>} deps.nameOf
   * @param {() => Promise<Array<object>>} deps.getJournalEntries
   * @param {(params: { turn: number, houseId: string, owner: object | null }) => Promise<void>} deps.giveTitle
   * @param {(params: object) => Promise<{ recorded: boolean, reason?: string }>} deps.recordLedgerEntry
   */
  constructor(deps) {
    this.deps = deps;
  }

  /** @param {{ turn: number, houseId: string, centimes: number, buyer: { buildingId: string, accountKind: string } }} params `centimes`: the price, 0 for a house given away */
  async sell({ turn, houseId, centimes, buyer }) {
    const seller = await this.deps.ownerOf(houseId);
    const key = `${houseId}:${turn}`;
    const accountOf = (owner) => ({ accountBuildingId: owner?.buildingId ?? null, accountKind: owner?.accountKind ?? null });
    const common = { turn, amount: centimes / 100, buildingInstanceId: houseId };
    const name = await this.deps.nameOf(houseId);
    if (centimes > 0) {
      const flow = { ...common, description: `Maison vendue - ${name}`, transactionId: `house_sale:${key}` };
      await this.#must({ ...flow, ...accountOf(buyer), type: 'house_purchase', counterpartyBuildingId: seller?.buildingId ?? null, businessKey: `house_purchase:${key}` });
      await this.#must({ ...flow, ...accountOf(seller), type: 'house_sale', counterpartyBuildingId: buyer.buildingId, businessKey: `house_sale:${key}` });
      // The company holds what it paid for the house as its value; a household has no balance sheet.
      if (buyer.accountKind !== PERSONAL_ACCOUNT) await this.#must({ ...common, ...accountOf(buyer), type: 'od_house_delivered', description: `[OD] Maison achetée - ${name}`, businessKey: `od_house_delivered:bought:${key}` });
    }
    const ground = seller ? await this.#groundOf(houseId, seller) : 0;
    if (ground > 0) await this.#must({ ...common, ...accountOf(seller), amount: ground / 100, type: 'od_ground_sold', description: `[OD] Terrain vendu - ${name}`, businessKey: `od_ground_sold:${key}` });
    await this.deps.giveTitle({ turn, houseId, owner: buyer });
  }

  /**
   * The city sells a household the house it will have built in the place of its tent: the price is paid whole now, the title is given at once and says who the house is for.
   * @param {{ turn: number, houseId: string, centimes: number, buyer: { buildingId: string, accountKind: string } }} params `centimes`: the price of the works, the ground is sold apart
   */
  async sellOnPlan({ turn, houseId, centimes, buyer }) {
    const key = `${houseId}:${turn}`;
    const flow = { turn, amount: centimes / 100, buildingInstanceId: houseId, description: `Maison à bâtir vendue - ${await this.deps.nameOf(houseId)}`, transactionId: `house_sale:${key}` };
    await this.#must({ ...flow, type: 'house_purchase', accountBuildingId: buyer.buildingId, accountKind: buyer.accountKind, businessKey: `house_purchase:${key}` });
    await this.#must({ ...flow, type: 'house_sale', counterpartyBuildingId: buyer.buildingId, businessKey: `house_sale:${key}` });
    await this.deps.giveTitle({ turn, houseId, owner: buyer });
  }

  /** The house sold before it was built will not be: its household gets the whole price back, its ground included. @param {{ turn: number, houseId: string }} params */
  async refundPlan({ turn, houseId }) {
    const account = accountKeyOf({ accountBuildingId: houseId, accountKind: PERSONAL_ACCOUNT });
    const paid = (await this.deps.getJournalEntries()).filter((entry) => accountKeyOf(entry) === account && ['house_purchase', 'land_purchase'].includes(entry.type));
    const signed = Math.max(...paid.map((entry) => entry.turn));
    const centimes = paid.filter((entry) => entry.turn === signed).reduce((sum, { amount }) => sum + Math.round(amount * 100), 0);
    if (!(centimes > 0)) throw new Error(`[house-sale] the household of ${houseId} paid nothing for a house to build`);
    const key = `${houseId}:${turn}`;
    const flow = { turn, amount: centimes / 100, buildingInstanceId: houseId, description: `Maison jamais bâtie remboursée - ${await this.deps.nameOf(houseId)}`, transactionId: `house_refund:${key}` };
    const refund = { ...flow, type: 'house_refund_paid', counterpartyBuildingId: houseId, businessKey: `house_refund_paid:${key}` };
    const given = await this.deps.recordLedgerEntry(refund);
    if (given.reason === 'treasury_insufficient') throw new Error(`La ville doit d’abord rembourser cette maison à ses habitants, et n’a pas ${centimes / 100} €.`);
    if (!given.recorded) throw new Error(`[house-sale] the refund of ${houseId} was not recorded: ${given.reason}`);
    await this.#must({ ...flow, type: 'house_refund_received', accountBuildingId: houseId, accountKind: PERSONAL_ACCOUNT, businessKey: `house_refund_received:${key}` });
    await this.deps.giveTitle({ turn, houseId, owner: null });
  }

  /** A household comes rich: its fortune enters the city with it, and it buys its house. @param {{ turn: number, houseId: string, fortune: number, centimes: number }} params */
  async welcome({ turn, houseId, fortune, centimes }) {
    await this.#must({
      turn, type: 'immigration_fortune', amount: fortune / 100, description: `Fortune apportée de l’étranger - ${await this.deps.nameOf(houseId)}`,
      accountBuildingId: houseId, accountKind: PERSONAL_ACCOUNT, businessKey: `immigration_fortune:${houseId}:${turn}`,
    });
    await this.sell({ turn, houseId, centimes, buyer: { buildingId: houseId, accountKind: PERSONAL_ACCOUNT } });
  }

  /** What the ground of a house stands for in the books of who sells it, in centimes: a purge never folds these lines. */
  async #groundOf(houseId, seller) {
    const key = accountKeyOf({ accountBuildingId: seller.buildingId, accountKind: seller.accountKind });
    return (await this.deps.getJournalEntries())
      .filter((entry) => entry.buildingInstanceId === houseId && entry.legs && accountKeyOf(entry) === key)
      .flatMap(({ legs }) => legs)
      .filter(({ account }) => account === GROUND_ACCOUNT)
      .reduce((sum, { debit, credit }) => sum + debit - credit, 0);
  }

  async #must(line) {
    const result = await this.deps.recordLedgerEntry(line);
    if (!result.recorded) throw new Error(`[house-sale] the ${line.type} line "${line.description}" was not recorded: ${result.reason}`);
  }
}
