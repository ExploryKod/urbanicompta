import { isWithinRange, manhattanDistance } from '../../../domain/policies/ResourceRangePolicy.js';
import { hasResourceRole } from '../../../domain/policies/ResourceRolePolicy.js';
import { compareIds } from '../../../../../shared/ordering/compareIds.js';

/**
 * Where a buyer would draw a recipe's input declared with `from`: the nearest sellers at work (the hubs, and who makes it when the recipe `buysFromProducers`) within range, each for
 * what it lets this buyer have. Nothing is taken here.
 * @param {{ hubServing: import('../../services/HubServing.js').HubServing, buyer: object, input: { category: string, from: { range?: number, buysFromProducers?: boolean } }, need: number, turn: number, roomFrom?: (source: 'direct' | 'hub', bought: Record<string, number>) => number }} params
 *   `roomFrom`: the units its stock still takes from a source, given what is already planned from each; no limit when what is bought goes straight into the recipe
 * @returns {Promise<{ draws: Array<{ holderId: string, category: string, amount: number }>, left: number }>} `left`: what they cannot cover
 */
export async function planDraws({ hubServing, buyer, input, need, turn, roomFrom = () => Infinity }) {
  const { range = Infinity, buysFromProducers = false } = input.from;
  const { category } = input;
  const holders = (await hubServing.listSellers(category, { makers: buysFromProducers }))
    .filter((holder) => holder.id !== buyer.id && holder.x != null && holder.y != null && isWithinRange(buyer, holder, range))
    .sort((a, b) => manhattanDistance(buyer, a) - manhattanDistance(buyer, b) || compareIds(a.id, b.id));

  // What the buyer wants is remembered at the nearest, so a client ranked below it does not take the stock from under it (what it gets is added when it is taken).
  if (holders[0]) await hubServing.recordDemand({ hubId: holders[0].id, category, client: buyer.id, turn, wanted: need, served: 0 });

  const draws = [];
  const planned = {};
  let left = need;
  for (const holder of holders) {
    const source = hasResourceRole(holder.type, 'hub', category) ? 'hub' : 'direct';
    const room = roomFrom(source, planned);
    if (room <= 0) continue;
    const amount = Math.min(await hubServing.availableTo(holder, category, buyer.id, turn), left, room);
    if (amount <= 0) continue;
    planned[source] = (planned[source] ?? 0) + amount;
    draws.push({ holderId: holder.id, category, amount });
    left -= amount;
    if (left <= 0) break;
  }
  return { draws, left };
}
