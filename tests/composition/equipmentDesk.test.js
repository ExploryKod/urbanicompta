import { describe, expect, test } from '@jest/globals';
import { createEquipmentDesk } from '../../src/composition/equipmentDesk.js';
import { winterWoodShortfall } from '../../src/composition/housingGuidance.js';
import { milestoneDraft } from '../../src/contexts/intelligence/domain/catalogs/NewsDraftCatalog.js';

const ID = Object.fromEntries(['rich', 'poor', 'owner', 'tent'].map((name, index) => [name, `00000000-0000-4000-8000-00000000000${index + 1}`]));
const house = (id, fields = {}) => ({ instanceId: id, type: 'House-Blue', level: 1, pop: 4, stocks: { firewood: 0 }, ...fields });

/** A desk over some rows, with what the server said of the last day. */
function deskOf(rows, facts) {
  return createEquipmentDesk({
    listRows: async () => rows,
    updateFields: async (id, fields) => Object.assign(rows.find(({ instanceId }) => instanceId === id), fields),
    readFacts: async () => facts,
  });
}
const itemOf = async (desk, houseId, id) => (await desk.describe(houseId)).items.find((item) => item.id === id);

describe('the equipment of the houses', () => {
  test('a house orders what it can pay, and so does every house that can', async () => {
    const rows = [house(ID.rich), house(ID.poor), house(ID.owner, { equipment: { stove: 3 } }), house(ID.tent, { level: 0 })];
    const desk = deskOf(rows, { prices: { stove: 6000, bed: 3000 }, spend: { [ID.rich]: 8000, [ID.poor]: 1000, [ID.owner]: 9000 } });
    expect(await itemOf(desk, ID.rich, 'stove')).toMatchObject({ state: 'affordable', buyers: 1 });
    expect(await itemOf(desk, ID.poor, 'stove')).toMatchObject({ state: 'dear' });
    expect(await itemOf(desk, ID.owner, 'stove')).toMatchObject({ state: 'owned' });
    expect(await itemOf(desk, ID.rich, 'fridge')).toMatchObject({ state: 'unmade', price: null });
    expect((await desk.describe(ID.tent)).items).toEqual([]);

    expect(await desk.order({ id: 'stove', houseId: null })).toBe(1);
    // What was ordered today is not for spending twice, though the server has not counted it yet.
    expect(await itemOf(desk, ID.rich, 'bed')).toMatchObject({ state: 'dear' });
    await desk.cancel({ id: 'stove', houseId: ID.rich });
    expect(rows[0].equipmentOrders).toEqual({});
  });

  test('the winter is told to those who have not put their wood aside, the founders under canvas first', () => {
    const camp = { instanceId: 'camp', type: 'House-Mayor', level: 1, pop: 6, stocks: { firewood: 0 } };
    const shortfall = winterWoodShortfall([camp, house('b', { stocks: { firewood: 10 } })]);
    expect(shortfall).toMatchObject({ homes: 2, short: 1, held: 10 });
    expect(winterWoodShortfall([{ ...camp, stocks: { firewood: 5 } }])).toBeNull();
    for (const [id, params] of [['winter-coming', shortfall], ['first-equipment', {}], ['first-fire', {}]]) expect(milestoneDraft(id, params).body).not.toMatch(/undefined|NaN/);
  });
});
