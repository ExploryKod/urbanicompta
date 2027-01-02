import { CASTLE_SITE_TYPE, CASTLE_STAGE_WORK } from '../shared/construction-catalog/CastleCatalog.js';
import { CASTLE_RUIN, landmarkCornerOf } from '../shared/editor-catalog/castleRuin.js';
import { createBuildingInstanceId } from '../shared/building-identity/index.js';

/**
 * The abandoned castle and what the player makes of it: to take it down, which is a construction site only the founders' diggers work on (DIGGER_POST), or to keep it. What it gives to eat and to drink meanwhile, the illnesses of its
 * water and the walls that come down are the server's (castle.rs); the choice and the stages reached are lines of the journal.
 * @param {object} deps
 * @param {() => object} deps.accounting
 * @param {() => object} deps.intelligence
 * @param {{ list: () => Promise<object[]>, update: (id: string, fields: object) => Promise<boolean> }} deps.sites
 * @param {(params: object) => Promise<{ ordered: boolean }>} deps.orderSite
 * @param {(params: { city: object, id: string, turn: number }) => Promise<void>} deps.cancelSite
 * @param {() => Promise<object[]>} deps.listRows
 * @param {() => Promise<import('../core/persistence/hamlet/hamletCastle.js').CastleFacts>} deps.readFacts what the server said of it on the last day
 */
export function createCastleDesk({ accounting, intelligence, sites, orderSite, cancelSite, listRows, readFacts }) {
  const findSite = async () => (await sites.list()).find(({ type }) => type === CASTLE_SITE_TYPE) ?? null;
  const countStanding = async () => (await listRows()).filter(({ type }) => type === CASTLE_SITE_TYPE).length;

  return {
    /**
     * @returns {Promise<{ standing: number, choice: null | 'dismantled' | 'kept', underway: boolean, stage: number, daysLeft: number }>} `standing`: the pieces still up; `stage`: how many stages of
     *   its works were reached, none as long as it can still be kept; `daysLeft`: how long its stores still feed the city
     */
    async describe() {
      const { choice, stage } = await accounting().getCastleDecision();
      return { standing: await countStanding(), choice, underway: (await findSite()) !== null, stage, daysLeft: (await readFacts()).daysLeft };
    },

    /** What it gives the city as the last day left it, and whether somebody works on it. @returns {Promise<import('../core/persistence/hamlet/hamletCastle.js').CastleFacts & { worked: boolean }>} */
    async today() {
      return { ...(await readFacts()), worked: ((await findSite())?.builders ?? 0) > 0 };
    },

    /**
     * Takes it down: the choice is written, and the site is ordered, or ordered again after it was given up, from the last stage it had reached.
     * Nobody digs until the player opens the diggers' posts.
     * @param {{ city: object, turn: number }} params
     * @returns {Promise<string>} the site
     */
    async dismantle({ city, turn }) {
      if ((await countStanding()) === 0) throw new Error('[castle] there is no castle to take down in this hamlet');
      const open = await findSite();
      if (open) return open.id;
      const id = createBuildingInstanceId();
      const corner = landmarkCornerOf(CASTLE_RUIN, city.size);
      const { ordered } = await orderSite({
        city, instanceId: id, buildingType: CASTLE_SITE_TYPE, x: corner, y: corner, width: CASTLE_RUIN.side, height: CASTLE_RUIN.side, rotationStep: 0, price: 0, turn,
      });
      if (!ordered) throw new Error('[castle] its site asks for no money, and was refused for want of it');
      await sites.update(id, { workDone: (await accounting().getCastleDecision()).stage * CASTLE_STAGE_WORK });
      await accounting().recordCastleDecision({ turn, choice: 'dismantled' });
      return id;
    },

    /**
     * Keeps it, for now: a dépêche says what it could become. The site that was to take it down is given up.
     * @param {{ city: object, turn: number }} params
     * @returns {Promise<boolean>} false: its first stage was reached, it is too late and nothing changed
     */
    async keep({ city, turn }) {
      if ((await accounting().getCastleDecision()).stage > 0) return false;
      const site = await findSite();
      if (site) await cancelSite({ city, id: site.id, turn });
      await accounting().recordCastleDecision({ turn, choice: 'kept' });
      await intelligence().announceMilestone({ milestoneId: 'castle-kept', turn });
      return true;
    },
  };
}
