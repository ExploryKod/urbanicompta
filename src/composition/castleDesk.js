import { CASTLE_SITE_TYPE, CASTLE_SUPPLY_MONTHS, CASTLE_WORK_PER_PIECE } from '../shared/construction-catalog/CastleCatalog.js';
import { SITE_PRIORITY_BOXES } from '../shared/construction-catalog/ConstructionSiteCatalog.js';
import { CASTLE_PIECE_COUNT, CASTLE_RUIN, landmarkCornerOf } from '../shared/editor-catalog/castleRuin.js';
import { createBuildingInstanceId } from '../shared/building-identity/index.js';

/**
 * The abandoned castle and what the player makes of it: to take it down, which is a construction site like the others, or to keep it. What it gives to eat and to drink meanwhile, the illnesses of its
 * water and the walls that come down are the server's (castle.rs); the choice is a line of the journal.
 * @param {object} deps
 * @param {() => object} deps.accounting
 * @param {() => object} deps.intelligence
 * @param {{ list: () => Promise<object[]>, update: (id: string, fields: object) => Promise<boolean> }} deps.sites
 * @param {(params: object) => Promise<{ ordered: boolean }>} deps.orderSite
 * @param {() => Promise<object[]>} deps.listRows
 * @param {() => number} deps.daysPerMonth
 */
export function createCastleDesk({ accounting, intelligence, sites, orderSite, listRows, daysPerMonth }) {
  const findSite = async () => (await sites.list()).find(({ type }) => type === CASTLE_SITE_TYPE) ?? null;
  const countStanding = async () => (await listRows()).filter(({ type }) => type === CASTLE_SITE_TYPE).length;

  return {
    /**
     * @param {{ turn: number }} params
     * @returns {Promise<{ standing: number, choice: null | 'dismantled' | 'kept', underway: boolean, monthsLeft: number }>} `standing`: the pieces still up; `monthsLeft`: how long the city
     *   still lives on its stores, a month begun counting for one
     */
    async describe({ turn }) {
      const decision = await accounting().getCastleDecision();
      const dismantled = decision?.choice === 'dismantled';
      const daysLeft = dismantled ? Math.max(0, decision.turn + CASTLE_SUPPLY_MONTHS * daysPerMonth() - turn) : 0;
      return { standing: await countStanding(), choice: decision?.choice ?? null, underway: (await findSite()) !== null, monthsLeft: Math.ceil(daysLeft / daysPerMonth()) };
    },

    /** The day of the decision, null as long as it is not taken down. @returns {Promise<number | null>} */
    async dismantledOn() {
      const decision = await accounting().getCastleDecision();
      return decision?.choice === 'dismantled' ? decision.turn : null;
    },

    /**
     * Takes it down: the choice is written the first time, and the site is ordered, or ordered again after it was given up, with what is already down counted as done.
     * It waits in the last box: the first tents go before it, unless the player says otherwise.
     * @param {{ city: object, turn: number }} params
     * @returns {Promise<string>} the site
     */
    async dismantle({ city, turn }) {
      const standing = await countStanding();
      if (standing === 0) throw new Error('[castle] there is no castle to take down in this hamlet');
      const open = await findSite();
      if (open) return open.id;
      const id = createBuildingInstanceId();
      const corner = landmarkCornerOf(CASTLE_RUIN, city.size);
      const { ordered } = await orderSite({
        city, instanceId: id, buildingType: CASTLE_SITE_TYPE, x: corner, y: corner, width: CASTLE_RUIN.side, height: CASTLE_RUIN.side, rotationStep: 0, price: 0, turn,
      });
      if (!ordered) throw new Error('[castle] its site asks for no money, and was refused for want of it');
      await sites.update(id, { priority: SITE_PRIORITY_BOXES, workDone: (CASTLE_PIECE_COUNT - standing) * CASTLE_WORK_PER_PIECE });
      await accounting().recordCastleDecision({ turn, choice: 'dismantled' });
      return id;
    },

    /** Keeps it, for now: a dépêche says what it could become. @param {{ turn: number }} params */
    async keep({ turn }) {
      await accounting().recordCastleDecision({ turn, choice: 'kept' });
      await intelligence().announceMilestone({ milestoneId: 'castle-kept', turn });
    },
  };
}
