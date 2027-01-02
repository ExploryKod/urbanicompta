import { describe, expect, test } from '@jest/globals';
import { createCastleDesk } from '../../src/composition/castleDesk.js';
import { castleDecisionOf } from '../../src/contexts/accounting/domain/policies/CastleDecisionPolicy.js';
import { DeliverFinishedSites } from '../../src/contexts/construction/application/services/DeliverFinishedSites.js';
import { OrderConstructionSite } from '../../src/contexts/construction/application/services/OrderConstructionSite.js';
import { milestoneDraft } from '../../src/contexts/intelligence/domain/catalogs/NewsDraftCatalog.js';
import { castleSheetOf } from '../../src/presentation/dom/info/presenters/formats/castleInfoFormat.js';
import { CASTLE_KEPT_TYPE, CASTLE_DISMANTLED_TYPE, CASTLE_STAGE_TYPE, CASTLE_STAGE_WORK } from '../../src/shared/construction-catalog/CastleCatalog.js';
import { castlePace } from '../../src/shared/construction-catalog/castleStory.js';
import { SITE_KINDS } from '../../src/shared/construction-catalog/ConstructionSiteCatalog.js';
import { CASTLE_PIECE_COUNT, CASTLE_RUBBLE_TYPE, CASTLE_RUIN_TYPE, shownAssetOf } from '../../src/shared/editor-catalog/castleRuin.js';

const SIZE = 16;

/** A hamlet whose castle stands, its journal and its sites. */
function hamlet() {
  const rows = Array.from({ length: CASTLE_PIECE_COUNT }, () => ({ type: CASTLE_RUIN_TYPE }));
  const sites = new Map();
  const journal = [];
  const news = [];
  const facts = { stage: 0, daysLeft: 0, given: 0, illness: null };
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
        // (the journal is read the last line first)
        if (castleDecisionOf(journal).choice !== choice) journal.unshift({ type: choice === 'dismantled' ? CASTLE_DISMANTLED_TYPE : CASTLE_KEPT_TYPE, turn });
      },
    }),
    intelligence: () => ({ announceMilestone: async ({ milestoneId, params }) => { news.push(milestoneDraft(milestoneId, params)); } }),
    sites: repository, orderSite: (params) => order.execute(params), cancelSite: async ({ id }) => { sites.delete(id); }, listRows: async () => rows, readFacts: async () => facts,
  });
  /** What the server writes the day a stage is reached. */
  const reachStage = (turn) => { journal.unshift({ type: CASTLE_STAGE_TYPE, turn, days: 5 }); };
  return { desk, rows, sites, city, news, repository, reachStage };
}

test('the more take it down, the sooner and the more: the player reads it before choosing', () => {
  const [fewest, , most] = castlePace().split('\n');
  expect(fewest).toContain('**À 2** : 6 mois de travail, **6 mois** de vivres');
  expect(most).toContain('**À 6** : 2 mois de travail, **10,8 mois** de vivres');
});

describe('the abandoned castle, and what the player makes of it', () => {
  test('kept, it can still be taken down, and a site given up is taken up again from the last stage it had reached', async () => {
    const { desk, sites, city, news, reachStage } = hamlet();
    expect(await desk.describe()).toEqual({ standing: CASTLE_PIECE_COUNT, choice: null, underway: false, stage: 0, daysLeft: 0 });
    await desk.keep({ city, turn: 0 });
    expect(news[0].body).toContain('Tourisme');

    const id = await desk.dismantle({ city, turn: 20 });
    expect(await desk.dismantle({ city, turn: 21 })).toBe(id);
    expect(await desk.describe()).toMatchObject({ choice: 'dismantled', underway: true, stage: 0 });
    expect(sites.get(id)).toMatchObject({ workDone: 0, stageGain: 0, price: 0, amateurs: true, withCompany: false });
    expect(city.tiles[SIZE - 2][SIZE - 2].site).toMatchObject({ id });

    reachStage(25);
    sites.clear();
    const again = await desk.dismantle({ city, turn: 30 });
    expect(sites.get(again)).toMatchObject({ workDone: CASTLE_STAGE_WORK, stageGain: 0 });
  });

  test('until its first stage it can be kept after all, and its site goes; afterwards it is too late: nobody gets its stores and its prestige', async () => {
    const { desk, sites, city, reachStage } = hamlet();
    await desk.dismantle({ city, turn: 10 });
    expect(await desk.keep({ city, turn: 10 })).toBe(true);
    expect(sites.size).toBe(0);
    expect(await desk.describe()).toMatchObject({ choice: 'kept', underway: false });

    await desk.dismantle({ city, turn: 20 });
    reachStage(25);
    expect(await desk.keep({ city, turn: 26 })).toBe(false);
    expect(await desk.describe()).toMatchObject({ choice: 'dismantled', underway: true, stage: 1 });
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
    const answers = (castle) => castleSheetOf({ story: 'Un château.', castle: { underway: false, stage: 1, daysLeft: 0, ...castle } }).answers.map(({ answer }) => answer);
    expect(answers({ choice: null })).toEqual(['dismantle', 'keep']);
    expect(answers({ choice: 'kept' })).toEqual(['dismantle']);
    expect(answers({ choice: 'dismantled', underway: true })).toEqual([]);
    expect(answers({ choice: 'dismantled' })).toEqual(['dismantle']);
    expect(answers({ choice: 'dismantled', underway: true, stage: 0 })).toEqual(['keep']);
    expect(answers({ choice: 'dismantled', stage: 0 })).toEqual(['dismantle', 'keep']);
    const piece = { assetId: 'nature-prop:castle' };
    expect(shownAssetOf({ type: CASTLE_RUIN_TYPE, maxStocks: { rock: 6, wood: 3 }, piece })).toBe(piece.assetId);
    expect(shownAssetOf({ type: CASTLE_RUBBLE_TYPE, maxStocks: { rock: 6, wood: 3 }, piece })).toContain('stone');
    expect(shownAssetOf({ type: CASTLE_RUBBLE_TYPE, maxStocks: { wood: 6 }, piece })).toContain('log');
  });
});
