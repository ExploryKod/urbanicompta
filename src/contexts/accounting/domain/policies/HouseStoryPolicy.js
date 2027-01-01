import { accountKeyOf } from './AccountKeyPolicy.js';
import { HOUSE_TITLE_TYPE } from './HouseTitlePolicy.js';

/** The lines of the household's own account that tell what happened to it and to its house. */
const OF_THE_HOUSEHOLD = Object.freeze({
  immigration_nest_egg: 'arrived',
  immigration_fortune: 'arrived',
  emigration_transfer: 'left',
  rent_deposit_paid: 'let',
  rent_deposit_recovered: 'depositBack',
  info_mortgage_signed: 'loanSigned',
  info_mortgage_started: 'loanStarted',
  info_mortgage_missed: 'missed',
  info_mortgage_deferred: 'deferred',
  od_mortgage_abandoned: 'loanLost',
  info_mortgage_closed: 'loanClosed',
  house_purchase: 'bought',
  house_refund_received: 'refunded',
});

/** The lines of who had the house built. */
const OF_THE_WALLS = Object.freeze({ od_house_delivered: 'built', od_site_delivered: 'built', od_site_sold: 'built', od_site_abandoned: 'worksAbandoned' });

/**
 * What happened in a house, read from the journal: who came, how the house was paid for, the instalments missed. Nothing is stored; what a purge folded is told no more, but the loans and the deposits.
 * @param {ReadonlyArray<object>} entries the journal lines, the latest first
 * @param {string} houseId
 * @returns {Array<{ kind: string, turn: number, year: number, month: number, centimes: number, byBank: boolean }>} the latest first
 */
export function houseStoryOf(entries, houseId) {
  const account = accountKeyOf({ accountBuildingId: houseId, accountKind: 'particulier' });
  const story = [];
  for (const entry of entries) {
    const kind = entry.buildingInstanceId === houseId && OF_THE_WALLS[entry.type]
      ? OF_THE_WALLS[entry.type]
      : accountKeyOf(entry) === account ? OF_THE_HOUSEHOLD[entry.type] : undefined;
    // Several instalments put off at once are one event.
    if (!kind || story.some((event) => event.kind === kind && event.turn === entry.turn)) continue;
    story.push({ kind, turn: entry.turn, year: entry.year, month: entry.month, centimes: Math.round(entry.amount * 100), byBank: kind === 'loanSigned' && Boolean(entry.counterpartyBuildingId) });
  }
  return story;
}

/** The houses whose owner bought them with a loan, running or repaid: it began after their last title. @param {ReadonlyArray<object>} entries the latest first @returns {Set<string>} */
export function housesBoughtWithLoan(entries) {
  const [withLoan, seen] = [new Set(), new Set()];
  for (const { type, buildingInstanceId: houseId } of entries) {
    if (seen.has(houseId) || (type !== HOUSE_TITLE_TYPE && type !== 'info_mortgage_started')) continue;
    seen.add(houseId);
    if (type !== HOUSE_TITLE_TYPE) withLoan.add(houseId);
  }
  return withLoan;
}

/**
 * The last rent asked of a house: all of it, and the city's share.
 * @param {ReadonlyArray<object>} entries the latest first
 * @param {string} houseId
 * @returns {{ asked: number, aid: number } | null} centimes; null while none was asked
 */
export function lastRentOf(entries, houseId) {
  const isRent = ({ type, counterpartyBuildingId }) => counterpartyBuildingId === houseId && ['info_rent_due', 'housing_aid_received'].includes(type);
  const last = entries.find(isRent);
  if (!last) return null;
  const ofMonth = entries.filter((entry) => entry.turn === last.turn && isRent(entry));
  const sum = (type) => ofMonth.filter((entry) => entry.type === type).reduce((total, { amount }) => total + Math.round(amount * 100), 0);
  const aid = sum('housing_aid_received');
  return { asked: sum('info_rent_due') + aid, aid };
}
