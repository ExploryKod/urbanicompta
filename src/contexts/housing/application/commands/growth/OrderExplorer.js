import { bagFor, bagOf, lackingIn } from '../../../../../shared/population/ExpeditionPolicy.js';

/** Command: what the player decides for the explorer of a house (docs/gameplay/IMMIGRATION_AND_PRESTIGE.md): how many groups he prepares for, and when he leaves. SendExplorers.js acts on it on the next day. */
export class OrderExplorer {
  /** @param {{ findResidentialHouses: () => Promise<ReadonlyArray<object>>, saveArrivals: (houseId: string, fields: object) => Promise<void> }} repository */
  constructor(repository) {
    this.repository = repository;
  }

  /** @param {{ houseId: string, groups: number }} params */
  async prepare({ houseId, groups }) {
    await this.repository.saveArrivals(houseId, { explorerBag: bagFor(await this.#bag(houseId), groups) });
  }

  /** @param {{ houseId: string, leaves: boolean }} params `leaves`: false takes the order back @returns {Promise<boolean>} false when his bag is not full */
  async order({ houseId, leaves }) {
    const bag = await this.#bag(houseId);
    if (leaves && lackingIn(bag) > 0) return false;
    await this.repository.saveArrivals(houseId, { explorerBag: { ...bag, ordered: leaves } });
    return true;
  }

  async #bag(houseId) {
    const house = (await this.repository.findResidentialHouses()).find(({ id }) => id === houseId);
    if (!house) throw new Error(`[explorer] there is no house ${houseId}`);
    return bagOf(house);
  }
}
