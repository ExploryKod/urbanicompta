import { describe, expect, test } from '@jest/globals';
import { createCastleDesk } from '../../src/composition/castleDesk.js';
import { castleDecisionOf } from '../../src/contexts/accounting/domain/policies/CastleDecisionPolicy.js';
import { DeliverFinishedSites } from '../../src/contexts/construction/application/services/DeliverFinishedSites.js';
import { OrderConstructionSite } from '../../src/contexts/construction/application/services/OrderConstructionSite.js';
import { milestoneDraft } from '../../src/contexts/intelligence/domain/catalogs/NewsDraftCatalog.js';
import { castleSheetOf } from '../../src/presentation/dom/info/presenters/formats/castleInfoFormat.js';
import { CASTLE_KEPT_TYPE, CASTLE_DISMANTLED_TYPE, CASTLE_SUPPLY_MONTHS, CASTLE_WORK_PER_PIECE } from '../../src/shared/construction-catalog/CastleCatalog.js';
import { SITE_KINDS } from '../../src/shared/construction-catalog/ConstructionSiteCatalog.js';
import { CASTLE_PIECE_COUNT, CASTLE_RUBBLE_TYPE, CASTLE_RUIN_TYPE, shownAssetOf } from '../../src/shared/editor-catalog/castleRuin.js';

const SIZE = 16;

/** A hamlet whose castle stands, its journal and its sites. */
function hamlet() {
  const rows = Array.from({ length: CASTLE_PIECE_COUNT }, () => ({ type: CASTLE_RUIN_TYPE }));
  const sites = new Map();
  const journal = [];
  const news = [];
  const city = { size: SIZE, tiles: Array.from({ length: SIZE }, () => Array.from({ length: SIZE }, () => ({}))) };
  const repository = {
    list: async () => [...sites.values()], save: async (site) => { sites.set(site.id, site); }, remove: async (id) => { sites.delete(id); },
    update: async (id, fields) => { sites.set(id, { ...sites.get(id), ...fields }); return true; },
  };
  const order = new OrderConstructionSite({ sites: repository, readBilling: async () => () => false, cityCash: async () => 0, daysPerMonth: () => 5, activeHamletId: () => 'h1' });
  const desk = createCastleDesk({
    accounting: () => ({
      getCastleDecision: async () => castleDecisionOf(journal),
      recordCastleDecision: async ({ turn, choice }) => {
        const type = choice === 'dismantled' ? CASTLE_DISMANTLED_TYPE : CASTLE_KEPT_TYPE;
        if (!journal.some((line) => line.type === type)) journal.push({ type, turn });
      },
    }),
    intelligence: () => ({ announceMilestone: async ({ milestoneId, params }) => { news.push(milestoneDraft(milestoneId, params)); } }),
    sites: repository, orderSite: (params) => order.execute(params), listRows: async () => rows, daysPerMonth: () => 5,
  });
  return { desk, rows, sites, city, news, repository };
}

describe('the abandoned castle, and what the player makes of it', () => {
  test('kept, it can still be taken down; taken down, it feeds six months from that day, and a site given up is taken up again where it was', async () => {
    const { desk, rows, sites, city, news } = hamlet();
    expect(await desk.describe({ turn: 0 })).toEqual({ standing: CASTLE_PIECE_COUNT, choice: null, underway: false, monthsLeft: 0 });
    await desk.keep({ turn: 0 });
    expect(news[0].body).toContain('Tourisme');
    expect(await desk.dismantledOn()).toBeNull();

    const id = await desk.dismantle({ city, turn: 20 });
    expect(await desk.dismantle({ city, turn: 21 })).toBe(id);
    expect(await desk.describe({ turn: 20 })).toMatchObject({ choice: 'dismantled', underway: true, monthsLeft: CASTLE_SUPPLY_MONTHS });
    expect(await desk.describe({ turn: 46 })).toMatchObject({ monthsLeft: 1 });
    expect(await desk.describe({ turn: 50 })).toMatchObject({ monthsLeft: 0 });
    expect(city.tiles[SIZE - 2][SIZE - 2].site).toMatchObject({ id });

    sites.clear();
    rows[0].type = CASTLE_RUBBLE_TYPE;
    const again = await desk.dismantle({ city, turn: 30 });
    expect(sites.get(again)).toMatchObject({ workDone: CASTLE_WORK_PER_PIECE, price: 0, amateurs: true, withCompany: false });
    expect(await desk.dismantledOn()).toBe(20);
  });

  test('once it is down no building stands in its place, and its ground is free', async () => {
    const { desk, sites, city, repository } = hamlet();
    const id = await desk.dismantle({ city, turn: 1 });
    sites.set(id, { ...sites.get(id), workDone: SITE_KINDS.dismantling.work });
    const nothing = () => { throw new Error('no building is to be written'); };
    const deliver = new DeliverFinishedSites({ sites: repository, buildings: { addRecord: nothing, listAllRows: nothing }, recordDelivery: nothing, getDefaultEmployees: nothing, assetCatalog: {} });
    expect(await deliver.execute({ city, turn: 9 })).toEqual([expect.objectContaining({ instanceId: id, dismantled: true })]);
    expect(sites.size).toBe(0);
    expect(city.tiles.flat().some((tile) => tile.site)).toBe(false);
  });

  test('its sheet offers what can still be done, and a fallen piece shows a heap', () => {
    const answers = (castle) => castleSheetOf({ story: 'Un château.', castle: { underway: false, monthsLeft: 0, ...castle } }).answers.map(({ answer }) => answer);
    expect(answers({ choice: null })).toEqual(['dismantle', 'keep']);
    expect(answers({ choice: 'kept' })).toEqual(['dismantle']);
    expect(answers({ choice: 'dismantled', underway: true })).toEqual([]);
    expect(answers({ choice: 'dismantled' })).toEqual(['dismantle']);
    const piece = { assetId: 'nature-prop:castle' };
    expect(shownAssetOf({ type: CASTLE_RUIN_TYPE, maxStocks: { rock: 6, wood: 3 }, piece })).toBe(piece.assetId);
    expect(shownAssetOf({ type: CASTLE_RUBBLE_TYPE, maxStocks: { rock: 6, wood: 3 }, piece })).toContain('stone');
    expect(shownAssetOf({ type: CASTLE_RUBBLE_TYPE, maxStocks: { wood: 6 }, piece })).toContain('log');
  });
});
