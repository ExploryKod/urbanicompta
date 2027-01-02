import { takeDownBuilding } from './takeDownBuilding.js';

/**
 * Application service — what the server's day says of the fires (fires.rs, docs/gameplay/FIRES.md): the buildings lost are taken down with those who died in them, and each fire that breaks out or goes out is announced.
 * How a fire grows, who fights it and who dies are decided by the server alone; what burns now is on the rows (`blaze`).
 *
 * A building that cannot be taken down does not stop the others: it is reported, and stays on fire, so the server gives it again the next day.
 */
export class SettleFires {
  /**
   * @param {object} deps
   * @param {() => Promise<Array<object>>} deps.listAllBuildingRows
   * @param {(row: object) => string} deps.instanceIdFromHouseRow
   * @param {(row: object) => string} deps.nameOfRow
   * @param {(citizens: Array<{ id: string }>, turn: number) => Promise<void>} deps.killCitizens
   * @param {(count: number) => void} deps.recordAccidentDeaths
   * @param {(params: object) => Promise<{ buildingId?: string, refused?: string }>} deps.bulldozeBuildingAtTile
   * @param {() => object | null} deps.getGameCity
   * @param {(event: { type: 'gameplay.fireStarted' | 'gameplay.fireOut' | 'gameplay.buildingBurnt', instanceId: string, buildingType: string, name: string, [fact: string]: unknown }) => void} deps.announce
   * @param {(failure: { instanceId: string, name: string, reason: string }) => void} deps.reportFailure
   */
  constructor(deps) {
    for (const [name, dep] of Object.entries(deps)) {
      if (typeof dep !== 'function') throw new Error(`[fire] the service needs its ${name}`);
    }
    this.deps = deps;
  }

  /**
   * @param {{ fires: { started: Array<{ id: string, from: string | null }>, out: string[], burnt: Array<{ id: string, dead: string[] }> }, turn: number }} day
   * @returns {Promise<{ lost: number, broke: number }>} how many buildings are gone, and how many fires broke out
   */
  async execute({ fires, turn }) {
    if (!fires) throw new Error('[fire] the day does not say what burnt: the server is older than the page');
    const { started, out, burnt } = fires;
    if (started.length + out.length + burnt.length === 0) return { lost: 0, broke: 0 };
    const rows = new Map((await this.deps.listAllBuildingRows()).map((row) => [this.deps.instanceIdFromHouseRow(row), row]));
    const said = (instanceId) => {
      const row = rows.get(instanceId);
      if (!row) throw new Error(`[fire] the server speaks of a building the game does not have: ${instanceId}`);
      return { instanceId, buildingType: row.type, name: this.deps.nameOfRow(row) };
    };
    for (const { id, from } of started) this.deps.announce({ type: 'gameplay.fireStarted', ...said(id), from: from === null ? null : said(from).name });
    for (const id of out) this.deps.announce({ type: 'gameplay.fireOut', ...said(id) });
    let lost = 0;
    for (const { id, dead } of burnt) {
      const building = said(id);
      try {
        await takeDownBuilding(this.deps, { row: rows.get(id), instanceId: id, dead: dead.map((citizenId) => ({ id: citizenId })), turn });
        lost += 1;
        this.deps.announce({ type: 'gameplay.buildingBurnt', ...building, deaths: dead.length });
      } catch (error) {
        console.error(`[fire] ${building.name} (${id}) burnt and could not be taken down, it is tried again tomorrow:`, error);
        this.deps.reportFailure({ ...building, reason: error instanceof Error ? error.message : String(error) });
      }
    }
    return { lost, broke: started.length };
  }
}
