import { RENT_DEPOSIT_ACCOUNT } from '../../../../shared/accounting-catalog/HousingFinanceCatalog.js';
import { PERSONAL_ACCOUNT, accountKeyOf } from '../../domain/policies/AccountKeyPolicy.js';

/**
 * The deposit of a tenant, when the player's own orders take it or give it back (a lease, a sale, works given up, a demolition). The server does it for those who move in or leave
 * (urbanicompta-rs/urbanicompta-core/src/mortgages.rs). What is held is the balance of the household's 2755, never stored.
 */
export class RentDeposits {
  /**
   * @param {object} deps
   * @param {() => string} deps.requireActiveHamletId
   * @param {() => Promise<import('../../domain/policies/LegsFold.js').LegsFold>} deps.getLegsFold
   * @param {() => Promise<{ buildingId: string, accountKind: string } | null>} deps.companyAccount
   * @param {(houseId: string) => Promise<string>} deps.nameOf
   * @param {(params: object) => Promise<{ recorded: boolean, reason?: string }>} deps.recordLedgerEntry
   */
  constructor(deps) {
    this.deps = deps;
  }

  /** @param {string} houseId @returns {Promise<number>} what the property company holds for this household, in centimes */
  async heldFor(houseId) {
    const accountKey = accountKeyOf({ accountBuildingId: houseId, accountKind: PERSONAL_ACCOUNT });
    return (await this.deps.getLegsFold()).balanceOf(RENT_DEPOSIT_ACCOUNT, { hamletId: this.deps.requireActiveHamletId(), accountKey });
  }

  /** @param {{ turn: number, houseId: string, centimes: number }} params */
  async take({ turn, houseId, centimes }) {
    const company = await this.deps.companyAccount();
    if (!company) throw new Error(`[deposit] no property company can take the deposit of ${houseId}`);
    await this.#both({ turn, houseId, centimes, company, types: ['rent_deposit_paid', 'rent_deposit_received'], label: 'Dépôt de garantie' });
  }

  /** @param {{ turn: number, houseId: string }} params */
  async giveBack({ turn, houseId }) {
    const [centimes, company] = [await this.heldFor(houseId), await this.deps.companyAccount()];
    // The founders' house is gone, and their company with it: nobody is left to give it back.
    if (centimes <= 0 || !company) return;
    await this.#both({ turn, houseId, centimes, company, types: ['rent_deposit_recovered', 'rent_deposit_returned'], label: 'Dépôt de garantie rendu' });
  }

  async #both({ turn, houseId, centimes, company, types: [ofHousehold, ofCompany], label }) {
    const key = `${houseId}:${turn}`;
    const common = { turn, amount: centimes / 100, description: `${label} - ${await this.deps.nameOf(houseId)}`, buildingInstanceId: houseId, transactionId: `${ofHousehold}:${key}` };
    for (const line of [
      { ...common, type: ofHousehold, accountBuildingId: houseId, accountKind: PERSONAL_ACCOUNT, counterpartyBuildingId: company.buildingId },
      { ...common, type: ofCompany, accountBuildingId: company.buildingId, accountKind: company.accountKind, counterpartyBuildingId: houseId },
    ]) {
      const result = await this.deps.recordLedgerEntry({ ...line, businessKey: `${line.type}:${key}` });
      if (!result.recorded) throw new Error(`[deposit] the ${line.type} line of ${houseId} was not recorded: ${result.reason}`);
    }
  }
}
