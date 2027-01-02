import { EQUIPMENT, EQUIPMENT_NEEDS, equipmentOf, hearthOf, orderStateOf } from '../shared/equipment/EquipmentCatalog.js';
import { instanceIdFromHouseRow } from '../shared/building-identity/BuildingRecord.js';
import { BUILDING_KIND_HOUSE, resolveBuildingKind } from '../shared/building-identity/BuildingKind.js';
import { hearthIdOf, isUnderCanvas } from '../shared/equipment/houseHearth.js';
import { heatNeedOf, woodRoomOf } from '../shared/equipment/winterWood.js';

const SENT = 'sent';

/** The logs a house keeps and the room it has for them. @param {object} row @returns {{ good: string, held: number, room: number }} */
export function woodKeptBy(row) {
  const { categories: [good] } = heatNeedOf(row.type);
  return { good, held: row.stocks?.[good] ?? 0, room: woodRoomOf(row) };
}

/** The equipment ordered since the last day, which the server's figures do not count yet. @param {object} row */
const justSent = (row) => Object.entries(row.equipmentOrders ?? {}).filter(([, state]) => state === SENT).map(([id]) => id);

/**
 * What the houses are equipped with and what the player has them buy (docs/gameplay/HOUSE_EQUIPMENT.md). The rule is the server's (equipment.rs): the prices, what a household can spend and what an order waits for are
 * read from what it wrote; only the order is written here, on the house's row.
 * @param {object} deps
 * @param {() => Promise<object[]>} deps.listRows
 * @param {(houseId: string, fields: object) => Promise<unknown>} deps.updateFields
 * @param {() => Promise<import('../core/persistence/hamlet/hamletEquipment.js').EquipmentFacts | null>} deps.readFacts
 */
export function createEquipmentDesk({ listRows, updateFields, readFacts }) {
  const readHouses = async () => (await listRows()).filter((row) => resolveBuildingKind(row.type) === BUILDING_KIND_HOUSE);

  /** What a household may still spend, in centimes; nothing before the first day. */
  const spendOf = (row, facts) => {
    const spend = facts?.spend[instanceIdFromHouseRow(row)];
    return spend === undefined ? 0 : spend - justSent(row).reduce((sum, id) => sum + (facts.prices[id] ?? 0), 0);
  };

  const canBuy = (row, id, facts) => facts?.spend[instanceIdFromHouseRow(row)] !== undefined && facts.prices[id] !== undefined
    && row.equipment?.[id] === undefined && row.equipmentOrders?.[id] === undefined && spendOf(row, facts) >= facts.prices[id];

  const requireHouse = (rows, houseId) => {
    const row = rows.find((one) => instanceIdFromHouseRow(one) === houseId);
    if (!row) throw new Error(`[equipment] there is no house ${houseId}`);
    return row;
  };

  /** The logs of a house and the room it has for them; null for a fire that burns none. */
  function woodOf(row, hearth) {
    if (hearth.woodPercent === 0) return null;
    return woodKeptBy(row);
  }

  /**
   * @typedef {{ id: string, state: 'owned' | 'idle' | 'ordered' | 'affordable' | 'dear' | 'unmade', why: string | null, price: number | null, buyers: number }} EquipmentItem
   *   `idle`: it lacks what it runs on; `dear`: the household cannot pay it; `unmade`: no workshop makes any; `why`: what an order waits for, or what is missing; `price`: in centimes, null when nobody sells it;
   *   `buyers`: how many houses of the city could buy it now
   */
  return {
    /** @param {string} houseId @returns {Promise<{ hearth: object, wood: { good: string, held: number, room: number } | null, items: EquipmentItem[], spend: number }>} no item for a tent */
    async describe(houseId) {
      const [rows, facts] = await Promise.all([readHouses(), readFacts()]);
      const row = requireHouse(rows, houseId);
      const hearth = hearthOf(hearthIdOf(row));
      const spend = spendOf(row, facts);
      const itemOf = (id) => {
        const price = facts?.prices[id] ?? null;
        const item = { id, price, buyers: rows.filter((one) => canBuy(one, id, facts)).length, why: null };
        if (row.equipment?.[id] !== undefined) {
          // Bought today or yesterday: the day has not said yet whether it works.
          const idle = row.equipped ? !row.equipped.working.includes(id) : false;
          return { ...item, state: idle ? 'idle' : 'owned', why: idle ? equipmentOf(id).needs.map((need) => EQUIPMENT_NEEDS[need].missing).join(', ') : null };
        }
        const order = row.equipmentOrders?.[id];
        if (order !== undefined) return { ...item, state: 'ordered', why: orderStateOf(order) };
        if (price === null) return { ...item, state: 'unmade' };
        return { ...item, state: canBuy(row, id, facts) ? 'affordable' : 'dear' };
      };
      return { hearth, wood: woodOf(row, hearth), items: isUnderCanvas(row) ? [] : Object.keys(EQUIPMENT).map(itemOf), spend };
    },

    /** Orders an equipment for a house, or for every house that can pay it. @param {{ id: string, houseId: string | null }} order `houseId`: null for all @returns {Promise<number>} how many were ordered */
    async order({ id, houseId }) {
      equipmentOf(id);
      const [rows, facts] = await Promise.all([readHouses(), readFacts()]);
      const buyers = (houseId === null ? rows : [requireHouse(rows, houseId)]).filter((row) => canBuy(row, id, facts));
      for (const row of buyers) await updateFields(instanceIdFromHouseRow(row), { equipmentOrders: { ...row.equipmentOrders, [id]: SENT } });
      return buyers.length;
    },

    /** Gives up what has not been delivered yet. @param {{ id: string, houseId: string }} order */
    async cancel({ id, houseId }) {
      const { [id]: given, ...left } = requireHouse(await readHouses(), houseId).equipmentOrders ?? {};
      if (given !== undefined) await updateFields(houseId, { equipmentOrders: left });
    },
  };
}
