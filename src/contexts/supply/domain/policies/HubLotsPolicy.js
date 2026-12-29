/**
 * A hub's stock, told by where it came from: for each good, how much each producer INSTANCE delivered. The
 * stock itself stays what it was (per good, and its aggregate); the lots are the breakdown of it, so the hub
 * can serve its clients in the order each producer instance asks for (its own setting, see
 * GetClientPriorityBoardForBuilding).
 *
 * A stock the lots do not account for (a save from before lots, goods added by a cheat) is the
 * "unattributed" lot: it belongs to nobody in particular and serves every client alike.
 */

/** The key of the unattributed lot. */
export const UNATTRIBUTED = '';

/** Separates the producer id from the hub type a lot came through, in a lot key. */
const VIA_SEPARATOR = '|';

/**
 * A lot key says who made the goods and, when they were moved from another hub, which type of hub they came
 * through: `<producer id>` or `<producer id>|<hub type>`. A lot of unknown origin that was moved is `|<hub type>`.
 * @param {string} key
 * @returns {{ producerId: string, via: string }} Empty strings when unknown / not moved.
 */
export function lotOrigin(key) {
  const [producerId, via = ''] = String(key).split(VIA_SEPARATOR);
  return { producerId, via };
}

/**
 * The key of goods that leave a hub: same producer, now told to have come through that hub's type (once: goods
 * that were already moved keep the hub they first came through).
 * @param {string} key
 * @param {string} hubType
 * @returns {string}
 */
export function lotKeyMovedThrough(key, hubType) {
  const { producerId, via } = lotOrigin(key);
  return `${producerId}${VIA_SEPARATOR}${via || hubType}`;
}

/** What the id of an outside partner (a trade city that delivers an import) starts with, in a lot key. */
const PARTNER_PREFIX = 'city:';

/**
 * The circuit a lot came by: `import` (from a trade city), `hub` (through a granary), `direct` (straight from its producer: the short circuit), or `unknown` when nobody can say.
 * @param {string} key
 * @returns {'import' | 'hub' | 'direct' | 'unknown'}
 */
export function circuitOf(key) {
  const { producerId, via } = lotOrigin(key);
  if (producerId.startsWith(PARTNER_PREFIX)) return 'import';
  if (via) return 'hub';
  return producerId ? 'direct' : 'unknown';
}

/**
 * The units of each circuit in what was taken from lots.
 * @param {ReadonlyArray<{ key: string, amount: number }>} takes
 * @param {{ madeHere?: boolean }} [options] `madeHere`: the building makes the good itself, so its unattributed lot is its own output, which went through nobody
 * @returns {Record<string, number>}
 */
export function circuitsOf(takes, { madeHere = false } = {}) {
  const circuits = {};
  for (const { key, amount } of takes) {
    const circuit = madeHere && key === UNATTRIBUTED ? 'direct' : circuitOf(key);
    circuits[circuit] = (circuits[circuit] ?? 0) + amount;
  }
  return circuits;
}

/**
 * Which lots `amount` units leave from when nobody chooses (a basket sold to a house, a meal): unit after unit from the largest lot, the first key on a tie, so what leaves is made like what stays.
 * @param {Record<string, number>} lots
 * @param {number} amount
 * @returns {Array<{ key: string, amount: number }>} in key order
 */
export function drawFromLots(lots, amount) {
  const left = { ...lots };
  const keys = Object.keys(left).sort();
  const taken = {};
  for (let units = 0; units < amount; units += 1) {
    const largest = keys.reduce((best, key) => (left[key] > left[best] ? key : best), keys[0]);
    if (!(left[largest] > 0)) throw new Error(`[lots] ${amount} units were asked of lots that hold ${units}`);
    left[largest] -= 1;
    taken[largest] = (taken[largest] ?? 0) + 1;
  }
  return keys.filter((key) => taken[key] > 0).map((key) => ({ key, amount: taken[key] }));
}

/**
 * What is left of the lots of a building once it has used up these units, and the circuit each unit came by. Read before its stocks are written.
 * @param {{ lots?: Record<string, Record<string, number>> | null, stocks: Record<string, number> }} holder
 * @param {Record<string, number>} usedUp units by good
 * @param {(good: string) => boolean} isMadeHere see `circuitsOf`
 * @returns {{ lots: Record<string, Record<string, number>>, circuits: Record<string, Record<string, number>> }}
 */
export function lotsOnceUsedUp({ lots: before, stocks }, usedUp, isMadeHere) {
  const lots = { ...(before ?? {}) };
  const circuits = {};
  for (const [good, units] of Object.entries(usedUp)) {
    const held = reconcileLots(lots[good], stocks[good]);
    const takes = drawFromLots(held, units);
    lots[good] = takeFromLots(held, takes);
    circuits[good] = circuitsOf(takes, { madeHere: isMadeHere(good) });
  }
  return { lots, circuits };
}

/**
 * Make lots agree with the stock they break down: what the lots miss goes to the unattributed lot, what they
 * overshoot is trimmed (unattributed first, then the other lots in key order).
 * @param {Record<string, number> | null | undefined} lots
 * @param {number} stockAmount What the hub holds of the good.
 * @returns {Record<string, number>}
 */
export function reconcileLots(lots, stockAmount) {
  const stock = Math.max(0, Math.floor(Number(stockAmount) || 0));
  const next = {};
  for (const [key, amount] of Object.entries(lots ?? {})) {
    const whole = Math.max(0, Math.floor(Number(amount) || 0));
    if (whole > 0) next[key] = whole;
  }

  let sum = Object.values(next).reduce((total, amount) => total + amount, 0);
  if (sum < stock) {
    next[UNATTRIBUTED] = (next[UNATTRIBUTED] ?? 0) + (stock - sum);
    return next;
  }
  for (const key of [UNATTRIBUTED, ...Object.keys(next).filter((k) => k !== UNATTRIBUTED).sort()]) {
    if (sum <= stock) break;
    const trim = Math.min(next[key] ?? 0, sum - stock);
    if (trim <= 0) continue;
    next[key] -= trim;
    sum -= trim;
    if (next[key] === 0) delete next[key];
  }
  return next;
}

/**
 * @param {Record<string, number>} lots
 * @param {string} key The producer type that delivered.
 * @param {number} amount
 * @returns {Record<string, number>}
 */
export function addToLot(lots, key, amount) {
  return { ...lots, [key]: (lots[key] ?? 0) + Math.max(0, Math.floor(amount)) };
}

/**
 * @param {Record<string, number>} lots
 * @param {Array<{ key: string, amount: number }>} takes
 * @returns {Record<string, number>}
 */
export function takeFromLots(lots, takes) {
  const next = { ...lots };
  for (const { key, amount } of takes) {
    next[key] = Math.max(0, (next[key] ?? 0) - amount);
    if (next[key] === 0) delete next[key];
  }
  return next;
}
