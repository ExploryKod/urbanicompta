import db from '../../../../core/persistence/dexie/db.js';
import { readDifficultyPreset } from './readDifficultyPreset.js';
import { DEFAULT_FEDERAL_MONETARY_POLICY, FEDERAL_MONETARY_POLICY_BOUNDS } from '../../domain/catalogs/FiscalRateCatalog.js';

const LEVERS = Object.freeze(Object.keys(DEFAULT_FEDERAL_MONETARY_POLICY));

/**
 * The federation's monetary policy (the policy rate and the reserve ratio of every State: docs/gameplay/PLAN_BANK_MONEY.md), as the player decided it from the capital:
 * one row per decision, dated by the capital's day, appended and never edited. A hamlet stands at its own day, so it follows the last decision taken among those dated of
 * its day or before (docs/gameplay/HAMLET_CLOCKS.md). The first row is the game's own, from its difficulty. Every read is strict: nothing stands in for a missing rate.
 */
export class FederalMonetaryPolicyRepository {
  /** @param {import('dexie').Dexie} [database] */
  constructor(database = db) {
    this.db = database;
  }

  /** Boot: writes what the game starts with, once. */
  async ensure() {
    if ((await this.db.monetaryDecisions.count()) > 0) return;
    const { monetaryPolicy } = await readDifficultyPreset(this.db);
    await this.db.monetaryDecisions.add({ turn: 0, decided: false, ...Object.fromEntries(LEVERS.map((lever) => [lever, assertInBounds(lever, monetaryPolicy[lever])])) });
  }

  /**
   * @param {number} turn the day the hamlet stands at
   * @returns {Promise<{ policyRate: number, reserveRatio: number, decided: { policyRate: boolean, reserveRatio: boolean } }>} the levers as set on that day; `decided`: by
   *   the player, not by the start of the game
   */
  async get(turn) {
    assertTurn(turn);
    // By the order they were taken in, not by their date: the capital may have moved to a hamlet that stands earlier.
    const decisions = (await this.db.monetaryDecisions.where('turn').belowOrEqual(turn).toArray()).sort((a, b) => a.id - b.id);
    const last = Object.fromEntries(LEVERS.map((lever) => [lever, decisions.findLast((decision) => decision[lever] !== undefined)]));
    for (const lever of LEVERS) if (!last[lever]) throw new Error(`[federal-bank] the game has no ${lever}: it is written at boot (ensure)`);
    return {
      ...Object.fromEntries(LEVERS.map((lever) => [lever, assertInBounds(lever, last[lever][lever])])),
      decided: Object.fromEntries(LEVERS.map((lever) => [lever, last[lever].decided])),
    };
  }

  /** @param {'policyRate' | 'reserveRatio'} lever @param {number} value @param {number} turn the capital's day @returns {Promise<number>} */
  async set(lever, value, turn) {
    assertInBounds(lever, value);
    assertTurn(turn);
    await this.db.monetaryDecisions.add({ turn, decided: true, [lever]: value });
    return value;
  }

  /** Whether a decision of the player takes effect on that day, for a hamlet that reaches it. @param {number} turn */
  async changesOn(turn) {
    assertTurn(turn);
    return (await this.db.monetaryDecisions.where('turn').equals(turn).filter(({ decided }) => decided).count()) > 0;
  }
}

/** @param {number} turn */
function assertTurn(turn) {
  if (!Number.isInteger(turn) || turn < 0) throw new Error(`[federal-bank] a decision is dated by a day, got ${turn}`);
}

/** @param {string} lever @param {unknown} value @returns {number} */
function assertInBounds(lever, value) {
  const bounds = FEDERAL_MONETARY_POLICY_BOUNDS[lever];
  if (!bounds) throw new Error(`[federal-bank] "${lever}" is not a lever of the monetary policy`);
  if (typeof value !== 'number' || !Number.isFinite(value) || value < bounds.min || value > bounds.max) {
    throw new Error(`[federal-bank] ${lever} must be a number between ${bounds.min} and ${bounds.max}, got ${value}`);
  }
  return value;
}
