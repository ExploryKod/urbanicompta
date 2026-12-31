/**
 * What a market buys, when it can buy both straight from the producers and from its hubs. Straight: enough to sell before the goods go bad, each good within its share of the stall. From
 * its hubs: what its houses still need today, with the variety the stall lacks. Whole units only: the server plays the same rule (stall.rs).
 */

/**
 * The most units of a good a market still buys straight from a producer.
 * @param {object} params
 * @param {number} params.deficit what the houses it reaches would take now
 * @param {ReadonlyArray<number>} params.monthlyNeeds what they use up in each month of the year to come, the current one first: the firewood bought in spring is burnt in winter
 * @param {number} params.lifeLeftTurns the turns the producer's oldest units have left on the stall (`Infinity`: they never go bad)
 * @param {number} params.daysPerMonth
 * @param {number} params.heldByStalls what every working market already holds for these houses, all goods of the need together
 * @param {number} params.room the units it may still take straight from the producers, all goods of the need together
 * @param {number} params.heldOfGood what this market holds of this good
 * @param {number} params.maxStock
 * @param {number} params.maxShare the share of `maxStock` one good may fill
 * @returns {number}
 */
export function directPurchaseCap({ deficit, monthlyNeeds, lifeLeftTurns, daysPerMonth, heldByStalls, room, heldOfGood, maxStock, maxShare }) {
  const usedInTime = lifeLeftTurns === Infinity ? Infinity : deficit + Math.floor(usedUpWithin(monthlyNeeds, Math.max(0, lifeLeftTurns), daysPerMonth));
  return Math.max(0, Math.min(usedInTime - heldByStalls, room, Math.floor(maxStock * maxShare) - heldOfGood));
}

const PRECISION = 1e6;

/** What is used up in so many turns: a year after another of the months to come, a month begun counting for its days. */
function usedUpWithin(monthlyNeeds, turns, daysPerMonth) {
  const months = Math.floor(turns / daysPerMonth);
  const needOf = (ahead) => monthlyNeeds[ahead % monthlyNeeds.length];
  let used = 0;
  for (let ahead = 0; ahead < months; ahead += 1) used += needOf(ahead);
  // Without the noise of decimals: 0.9 and 1.5 a few times over are whole units.
  return Math.round((used + (needOf(months) * (turns - months * daysPerMonth)) / daysPerMonth) * PRECISION) / PRECISION;
}

/**
 * What a market asks of a hub for its houses. A good it already holds counts for its equal share of what they need, no more: a stall full of one harvest still asks for the other foods, and a
 * good it holds enough of is not asked for.
 * @param {object} params
 * @param {number} params.demand
 * @param {ReadonlyArray<number>} params.held units of each good on the stall before this draw
 * @param {ReadonlyArray<number>} params.offered units of each good in the hub
 * @param {number} params.drawn units already drawn from the hubs before this one, for the same demand
 * @returns {{ wanted: number, asks: boolean[] }} the units still wanted in all, and which goods to ask for
 */
export function askOfHub({ demand, held, offered, drawn }) {
  const kinds = held.filter((units, index) => units > 0 || offered[index] > 0).length;
  const share = kinds > 0 ? Math.ceil(demand / kinds) : 0;
  const counted = held.reduce((sum, units) => sum + Math.min(units, share), 0);
  return { wanted: Math.max(0, demand - counted - drawn), asks: held.map((units) => units < share) };
}
