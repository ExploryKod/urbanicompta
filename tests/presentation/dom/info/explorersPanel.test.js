/** @jest-environment jsdom */
import { expect, test } from '@jest/globals';
import { mountExplorersPanel } from '../../../../src/presentation/dom/info/views/explorersPanel.js';
import { bagFor, bagOf } from '../../../../src/shared/population/ExpeditionPolicy.js';
import { gatheringOf } from '../../../../src/shared/population/GatheringPolicy.js';

// The player prepares the explorer and sends him out from here: nothing else gives these orders.
test('the bag is prepared for more cities, and only a full one can be sent out', async () => {
  const explorer = { id: 'camp', type: 'House-Mayor', expedition: null, atHome: 1, wait: 'order', bag: { ...bagOf({}), meals: 2 } };
  const desk = {
    prepareExplorer: async ({ groups }) => { explorer.bag = bagFor(explorer.bag, groups); },
    orderExplorer: async ({ leaves }) => { explorer.bag = { ...explorer.bag, ordered: leaves }; return true; },
  };
  const gathering = gatheringOf({ table: null, foragers: 3, toFeed: 6, inReach: { game: 9 }, foragerPortions: 150 });
  await mountExplorersPanel(document.body, { load: async () => ({ explorers: [explorer], gathering, turn: 10 }), desk, homeId: 'camp' });
  const press = async (selector) => { document.querySelector(selector).click(); await new Promise((done) => { setTimeout(done); }); };

  expect(document.body.textContent).toMatch(/pas assez nombreux : 4,5 repas par jour au mieux pour 6 habitants, il en faut 4/);
  await press('[data-key="camp:3"]');
  expect(document.querySelector('.explorer-card').textContent).toMatch(/2 repas sur 6/);
  expect(document.querySelector('.explorer-card__order')).toBeNull();
  await press('[data-key="camp:1"]');
  await press('.explorer-card__order');
  expect(explorer.bag).toMatchObject({ groups: 1, ordered: true });
  expect(document.querySelector('.explorer-card').textContent).toMatch(/Part demain.*Annuler le départ/);
});
