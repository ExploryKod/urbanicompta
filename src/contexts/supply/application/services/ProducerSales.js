import { listDirectBuyerTypes } from '../../../../shared/building-catalog/clientQueries.js';

/**
 * What a producer keeps of a sale, whoever bought: the flag that lights its sprite, when and how much of the good left it, and its sales of the year (`salesToHub`, `salesToDistributor`).
 */
export class ProducerSales {
  /**
   * @param {import('../ports/SupplyBuildingRepository.js').SupplyBuildingRepository} supplyBuildingRepository
   * @param {import('../commands/surplus/MarkSourceCollectedByHub.js').MarkSourceCollectedByHub} markSourceCollectedByHub the flag says the harvest left the producer: sold to a hub, or straight to a market
   * @param {import('./HubServing.js').HubServing | null} hubServing keeps what each buyer asked for, which the Clients tab shows
   */
  constructor(supplyBuildingRepository, markSourceCollectedByHub, hubServing = null) {
    this.supplyBuildingRepository = supplyBuildingRepository;
    this.markSourceCollectedByHub = markSourceCollectedByHub;
    this.hubServing = hubServing;
  }

  /**
   * @param {{ sourceId: string, category: string, amount: number, year: number, period: { turn?: number } | null, hubId?: string, distributorId?: string }} sale exactly one of `hubId`, `distributorId`
   */
  async record({ sourceId, category, amount, year, period, hubId, distributorId }) {
    if (Boolean(hubId) === Boolean(distributorId)) throw new Error(`[sales] a sale of ${category} by ${sourceId} must name one buyer, a hub or a distributor`);
    const turn = period?.turn ?? null;
    await this.markSourceCollectedByHub.execute({ sourceId, collected: true });

    // What the Activité tab shows next to "Produit fini": when this good left the producer, and how much.
    const source = await this.supplyBuildingRepository.findById(sourceId);
    await this.supplyBuildingRepository.updateBuildingFields(sourceId, {
      activityCollected: { ...(source?.activityCollected ?? {}), [category]: { amount, turn } },
    });

    const sale = { year, productType: category, quantity: amount };
    if (distributorId) await this.supplyBuildingRepository.recordSourceSaleToDistributor(sourceId, { ...sale, distributorId });
    else {
      await this.supplyBuildingRepository.recordSourceSaleToHub(sourceId, { ...sale, hubId });
      // Where some buy straight from the producer, a hub is one of its clients: the board shows what it took.
      if (this.hubServing && listDirectBuyerTypes(category).length > 0) {
        await this.hubServing.recordDemand({ hubId: sourceId, category, client: hubId, turn, wanted: amount, served: amount });
      }
    }
  }
}
