/**
 * What a market buys, when it can buy both straight from the producers and from its hubs. Straight: enough to sell before the goods go bad, each good within its share of the stall. From
 * its hubs: what its houses still need today, with the variety the stall lacks. Whole units only: the server plays the same rule (stall.rs).
 */

/**
 * The most units of a good a market still buys straight from a producer.
 * @param {object} params
 * @param {number} params.deficit what the houses it reaches would take now
 * @param {number} params.monthlyNeed what they eat in a month
 * @param {number} params.lifeLeftTurns the turns the producer's oldest units have left on the stall (`Infinity`: they never go bad)
 * @param {number} params.daysPerMonth
 * @param {number} params.heldByStalls what every working market already holds for these houses, all goods of the need together
 * @param {number} params.held what this market holds, all goods of the need together
 * @param {number} params.heldOfGood what this market holds of this good
 * @param {number} params.maxStock
 * @param {number} params.maxShare the share of `maxStock` one good may fill
 * @returns {number}
 */
export function directPurchaseCap({ deficit, monthlyNeed, lifeLeftTurns, daysPerMonth, heldByStalls, held, heldOfGood, maxStock, maxShare }) {
  const eatenInTime = lifeLeftTurns === Infinity ? Infinity : deficit + Math.floor((monthlyNeed * Math.max(0, lifeLeftTurns)) / daysPerMonth);
  return Math.max(0, Math.min(eatenInTime - heldByStalls, maxStock - held, Math.floor(maxStock * maxShare) - heldOfGood));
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
