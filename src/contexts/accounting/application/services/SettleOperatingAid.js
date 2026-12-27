import { companyCoverageOf, operatingAidOf } from '../../domain/policies/CompanyCoveragePolicy.js';

/**
 * Application service — the monthly aid the player set for some companies (CompanyAidCatalog.js), paid on the first day of a month before its charges, so that it helps pay the wages. The amount
 * follows what each company missed over the last months settled. An empty Treasury pays nothing: the aid of the month is lost, and the player is told what stayed unpaid.
 */
export class SettleOperatingAid {
  /**
   * @param {object} deps
   * @param {() => string} deps.requireActiveHamletId
   * @param {(turn: number) => { year: number, monthIndex: number, month?: string }} deps.getTimeInfo
   * @param {() => number} deps.getDaysPerMonth
   * @param {() => Promise<Array<{ buildingId: string, name: string }>>} deps.listCompanies
   * @param {() => Promise<Array<object>>} deps.getJournalEntries
   * @param {() => Promise<Record<string, { percent: number, monthlyCap: number }>>} deps.getOperatingAids by building id
   * @param {(params: object) => Promise<{ recorded: boolean, reason?: string }>} deps.recordLedgerEntry
   */
  constructor(deps) {
    this.deps = deps;
  }

  /** @param {{ time: number }} params the first turn of the month @returns {Promise<{ stateUnpaid: Record<string, number> }>} euros the Treasury could not pay */
  async execute({ time }) {
    const aids = await this.deps.getOperatingAids();
    const helped = (await this.deps.listCompanies()).filter(({ buildingId }) => aids[buildingId]?.percent > 0);
    if (helped.length === 0) return { stateUnpaid: {} };
    const days = this.deps.getDaysPerMonth();
    const hamletId = this.deps.requireActiveHamletId();
    const { year, monthIndex, month } = this.deps.getTimeInfo(time);
    const entries = await this.deps.getJournalEntries();
    let unpaid = 0;
    for (const { buildingId, name } of helped) {
      const coverage = companyCoverageOf({ entries, buildingIds: [buildingId], turn: time - 1, days });
      if (!coverage) continue;
      const centimes = operatingAidOf({ aidBase: coverage.aidBase, ...aids[buildingId] });
      if (!(centimes > 0)) continue;
      const line = (type, label, ofCompany) => ({
        turn: time,
        type,
        amount: centimes / 100,
        description: `${label} ${name} - ${month} ${year}`,
        businessKey: `${type}:${hamletId}:${buildingId}:${year}:${monthIndex}`,
        buildingInstanceId: buildingId,
        transactionId: `operating_aid:${buildingId}:${year}:${monthIndex}`,
        ...(ofCompany ? { accountBuildingId: buildingId, counterpartyBuildingId: null } : { accountBuildingId: null, counterpartyBuildingId: buildingId }),
      });
      if (await this.#record(line('operating_aid', 'Aide mensuelle versée à', false))) await this.#record(line('operating_aid_received', 'Aide mensuelle de la ville reçue par', true));
      else unpaid += centimes;
    }
    return { stateUnpaid: unpaid > 0 ? { operating_aid: unpaid / 100 } : {} };
  }

  /** @returns {Promise<boolean>} false when the Treasury cannot pay; a month settled twice is no defect, any other refusal is */
  async #record(line) {
    const result = await this.deps.recordLedgerEntry(line);
    if (result.recorded || result.reason === 'duplicate_business_key') return true;
    if (result.reason === 'treasury_insufficient') return false;
    throw new Error(`[operating-aid] the ${line.type} line "${line.description}" was not recorded: ${result.reason}`);
  }
}
