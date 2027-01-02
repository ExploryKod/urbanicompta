/** Writes a day the Rust server played into the game's database (`urbanicompta-server/src/export.rs`): all of it, or nothing. */
import db from '../core/persistence/dexie/db.js';
import { MONEY_AGREED_TYPE } from '../contexts/accounting/domain/policies/MoneyStagePolicy.js';
import sessionJournalStore from '../contexts/accounting/infrastructure/session/SessionJournalStore.js';
import { sessionLedgerBuffer } from '../contexts/accounting/infrastructure/session/SessionLedgerBuffer.js';
import { journalCodeOf } from '../shared/accounting-catalog/PcgJournalCatalog.js';
import { getOrCreateCitizenRegistry } from './citizenRegistry.js';
import { writeHamletCastle } from '../core/persistence/hamlet/hamletCastle.js';
import { writeHamletEquipment } from '../core/persistence/hamlet/hamletEquipment.js';
import { writeHamletPrestige } from '../core/persistence/hamlet/hamletPrestige.js';
import { requireActiveHamletId } from '../core/persistence/hamlet/hamletSession.js';
import { WorldMarketRepository } from '../contexts/geography/infrastructure/dexie/WorldMarketRepository.js';
import { getOrCreateSupplyContext } from './createSupplyContext.js';
import { recordDeaths } from './gameplayMortalityState.js';
import { CASTLE_RUBBLE_TYPE } from '../shared/editor-catalog/castleRuin.js';
import { listResidentialTypes } from '../shared/building-identity/index.js';
import { TimeManager } from '../shared/time/TimeManager.js';

/** The yearly housing tax's line says its year and what each kind of house paid (`RecordHousingTaxIncome.js`). */
async function withTaxDetail(lines) {
  if (!lines.some((line) => line.type === 'housing_tax')) return lines;
  const houses = new Map((await db.houses.toArray()).map((row) => [row.instanceId, row]));
  const breakdown = { ...Object.fromEntries(listResidentialTypes().map((type) => [type, 0])), total: 0, houses: 0 };
  for (const paid of lines.filter((line) => line.type === 'housing_tax_paid')) {
    const house = houses.get(paid.accountBuildingId);
    if (!house) throw new Error(`[server] a house that paid the tax is not in the game: ${paid.accountBuildingId}`);
    breakdown[house.type] += paid.amount;
    breakdown.total += paid.amount;
    breakdown.houses += 1;
  }
  return lines.map((line) => (line.type === 'housing_tax' ? { ...line, taxYear: line.year, taxBreakdown: breakdown } : line));
}

async function writeBuildings(day) {
  await db.houses.bulkDelete(day.removed);
  for (const [id, patch] of Object.entries(day.buildings)) {
    const stored = await db.houses.get(id);
    if (!stored) throw new Error(`[server] the server changed a building the game does not have: ${id}`);
    // A house's residents are counted from the citizens, never stored.
    const { pop: _counted, ...row } = stored;
    const next = { ...row, ...patch };
    if (patch.employees) next.employees = { ...row.employees, ...patch.employees };
    // A heap the castle has just left: what it holds now is all there is in it, more than the wall it was when many took it down.
    if (patch.type === CASTLE_RUBBLE_TYPE && row.type !== CASTLE_RUBBLE_TYPE) next.maxStocks = { ...next.stocks };
    await db.houses.put(next);
  }
}

async function writeSites(day) {
  for (const [id, progress] of Object.entries(day.sites)) {
    if ((await db.constructionSites.update(id, progress)) === 0 && !(await db.constructionSites.get(id))) throw new Error(`[server] the server worked on a construction site the game does not have: ${id}`);
  }
}

async function writeDeliveries(day, hamletId) {
  if (day.deliveries.length === 0) return;
  const buildings = new Map((await db.houses.toArray()).map((row) => [row.instanceId, row]));
  const end = (side, id) => {
    const row = buildings.get(id);
    return { [`${side}Id`]: id ?? null, [`${side}Coords`]: row ? `${row.x},${row.y}` : null, [`${side}Type`]: row ? row.type : null };
  };
  await db.supplyTraceability.bulkAdd(day.deliveries.map((delivery) => {
    const exchange = delivery.transactionType !== 'game_event';
    const price = exchange ? delivery.price : 0;
    return {
      ...delivery,
      ...end('from', delivery.fromId),
      ...end('to', delivery.toId),
      hamletId,
      turn: day.turn,
      foodType: exchange ? delivery.foodType : null,
      price,
      totalPrice: delivery.quantity * price,
    };
  }));
}

async function writeTrade(day, hamletId) {
  if (day.relations) await db.cityRelations.bulkPut(day.relations.map((relation) => ({ ...relation, hamletId })));
  if (day.relationEvents?.length) await db.relationEvents.bulkAdd(day.relationEvents.map((event) => ({ ...event, hamletId })));
}

async function writeDrawn(day, hamletId, time) {
  const { year, monthIndex } = TimeManager.getTimeInfo(time);
  if (day.wages.length) {
    await db.wageRates.bulkAdd(day.wages.map((wage) => ({ ...wage, hamletId, turn: time, year, month: monthIndex + 1 })));
  }
  if (!day.drawn) return;
  await new WorldMarketRepository().save(day.drawn.worldMarket);
  for (const name of ['climate', 'worldClimate']) {
    const { year: drawnYear, phase, harvestFactor } = day.drawn[name];
    // No factor: that climate was not drawn anew.
    if (harvestFactor === null) continue;
    const row = await db.gameSettings.get(name);
    await db.gameSettings.put({ name, years: { ...row?.years, [drawnYear]: { phase, harvestFactor } } });
  }
}

/** @param {object} day the server's `day` message */
export async function applyServerDay(day) {
  const hamletId = requireActiveHamletId();
  // The journal's memory must hold the disk's lines before it is given new ones.
  await sessionJournalStore.ensureHydrated();
  const written = [];
  const tables = [db.houses, db.citizens, db.journal, db.supplyTraceability, db.cityRelations, db.relationEvents, db.wageRates, db.gameSettings, db.worldMarketMonths, db.constructionSites];
  await db.transaction('rw', tables, async () => {
    await writeBuildings(day);
    await writeSites(day);
    // Through the registry: it keeps the residents in memory, and the game is sent back to the server from that memory.
    await getOrCreateCitizenRegistry().replaceResidents(hamletId, day.citizens);
    for (const line of await withTaxDetail(day.lines)) {
      const row = line.legs ? { ...line, journal: journalCodeOf(line.type) } : line;
      written.push({ row, id: await db.journal.add(row) });
    }
    await writeDeliveries(day, hamletId);
    await writeTrade(day, hamletId);
    await writeDrawn(day, hamletId, day.turn);
    if (!day.prestige) throw new Error('[server day] the day does not say how well the city is known: the server is older than the page');
    await writeHamletPrestige(day.prestige);
    if (!day.castle) throw new Error('[server day] the day does not say what the castle gives: the server is older than the page');
    await writeHamletCastle(day.castle);
    if (!day.equipment) throw new Error('[server day] the day does not say what the households can buy: the server is older than the page');
    await writeHamletEquipment(day.equipment);
  });
  // Only after the commit: the memory never holds a line the disk refused.
  for (const { row, id } of written) sessionLedgerBuffer.appendPersisted(row, id);
  getOrCreateSupplyContext().noteServerPurchases(day.turn, day.deliveries);

  for (const [cause, count] of Object.entries(day.deaths)) if (count > 0) recordDeaths(count, cause);
}

/** Whether the newcomers and the founders agreed on a day that money starts next month. @returns {boolean} */
export const moneyAgreedOn = (day) => day.lines.some(({ type }) => type === MONEY_AGREED_TYPE);

const CAPITAL_RECEIVED_TYPES = ['company_capital_received', 'shareholder_capital_received', 'aid_loan_received'];

/** The first house whose business the city gave its capital to on a day, and how much, in euros; null when it founded none. @returns {Promise<{ houseType: string, capital: number } | null>} */
export async function cooperativeFoundedOn(day) {
  const received = day.lines.filter(({ type, accountKind }) => CAPITAL_RECEIVED_TYPES.includes(type) && accountKind);
  if (received.length === 0) return null;
  const { accountBuildingId, accountKind } = received[0];
  const house = await db.houses.get(accountBuildingId);
  if (!house) throw new Error(`[server day] the city founded the business of ${accountBuildingId}, a house that is not in the game`);
  const lines = received.filter((line) => line.accountBuildingId === accountBuildingId && line.accountKind === accountKind);
  return { houseType: house.type, capital: lines.reduce((sum, { amount }) => sum + amount, 0) };
}
