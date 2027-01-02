import { describe, test, expect } from '@jest/globals';
import { DIGGER_POST, EXPLORER_POST, FOUNDER_POSTS,FOUNDER_POST_SEATS, founderWorkPost, TAX_COLLECTOR_POST, WOOD_GATHERER_POST, workplaceOfPost } from '../../../src/shared/population/FounderPostCatalog.js';
import { getFoundingCamp } from '../../../src/shared/gameplay/foundingCamp.js';
import { FOUNDER_TRADES } from '../../../src/shared/population/FounderTradeCatalog.js';
import { travellerAmong } from '../../../src/shared/population/founderTrades.js';
import { founderPlanOf, foundersByPost, foundersToShare, shareFounders } from '../../../src/contexts/employment/domain/policies/FounderPostPolicy.js';
import { withStaffingRule } from '../../../src/contexts/employment/domain/policies/StaffingPlanPolicy.js';

const { founders } = getFoundingCamp();
const campOf = (away) => ({ type: getFoundingCamp().buildingType, pop: founders, appointedFrom: {}, expedition: away ? { citizenId: 'c1' } : null, mealTable: null });
/** The founders at the posts of their own. */
const shared = (choices, away = 0) => Object.fromEntries(Object.entries(foundersByPost([campOf(away)], founderPlanOf(choices))).filter(([post]) => workplaceOfPost(post) === null));

describe('Employment — the founders\' posts', () => {
  test('a new game has every founder gathering, and each post can hold them all', () => {
    expect(shared({})).toEqual({ 'founder-forager': founders, [WOOD_GATHERER_POST]: 0, 'founder-builder': 0, [TAX_COLLECTOR_POST]: 0, [EXPLORER_POST]: 0, [DIGGER_POST]: 0 });
    expect(FOUNDER_POST_SEATS).toBe(founders);
  });

  test('a founder on a journey holds the explorer\'s post until he is back, whatever the plan becomes', () => {
    expect(shared({}, 1)).toEqual({ 'founder-forager': founders - 1, [WOOD_GATHERER_POST]: 0, 'founder-builder': 0, [TAX_COLLECTOR_POST]: 0, [EXPLORER_POST]: 1, [DIGGER_POST]: 0 });
    expect(shared(withStaffingRule({}, EXPLORER_POST, { priority: 1, limit: 1 }), 1)[EXPLORER_POST]).toBe(1);
  });

  test('the boxes are served in order, a box in turn, up to the open posts', () => {
    const collector = withStaffingRule({}, TAX_COLLECTOR_POST, { priority: 1 });
    expect(shared(collector)).toEqual({ 'founder-forager': 3, [WOOD_GATHERER_POST]: 0, 'founder-builder': 0, [TAX_COLLECTOR_POST]: 3, [EXPLORER_POST]: 0, [DIGGER_POST]: 0 });
    expect(shared(withStaffingRule(collector, TAX_COLLECTOR_POST, { limit: 1 }))).toEqual({ 'founder-forager': 5, [WOOD_GATHERER_POST]: 0, 'founder-builder': 0, [TAX_COLLECTOR_POST]: 1, [EXPLORER_POST]: 0, [DIGGER_POST]: 0 });
    const closed = Object.keys(FOUNDER_POSTS).reduce((choices, post) => withStaffingRule(choices, post, { limit: 0 }), {});
    // Whoever has nothing else to do gathers.
    expect(Object.values(shared(closed))).toEqual([founders, 0, 0, 0, 0, 0]);
  });

  test('those named to a workplace are at its post, and the others share out the rest', () => {
    const tank = founderWorkPost('WaterTank');
    const at = foundersByPost([campOf(0), { type: 'WaterTank', pop: 0, appointedFrom: { camp: 1 } }], founderPlanOf({ [tank]: { limit: 1 } }));
    expect(at).toMatchObject({ [tank]: 1, 'founder-forager': founders - 1 });
  });

  test('a workplace takes the founder of its trade and no other, who holds one post', () => {
    const open = Object.fromEntries(['WaterTank', 'Lumberjack-Industry'].map((type) => [founderWorkPost(type), { limit: null }]));
    const at = (trades) => shareFounders({ founders: trades.length, plan: founderPlanOf(open), away: 0, canWork: true, trades, seats: { WaterTank: 2, 'Lumberjack-Industry': 2 } });
    expect(at(FOUNDER_TRADES)).toMatchObject({ [founderWorkPost('WaterTank')]: 1, [founderWorkPost('Lumberjack-Industry')]: 1, 'founder-forager': founders - 2 });
    // The one who filters the water is away, or dead: the tank stops, whoever is left.
    expect(at(FOUNDER_TRADES.filter((trade) => trade !== 'hydraulique'))).toMatchObject({ [founderWorkPost('WaterTank')]: 0, [founderWorkPost('Lumberjack-Industry')]: 1 });
  });

  test('the one sent away is the one the city misses least', () => {
    const people = FOUNDER_TRADES.map((trade) => ({ trade }));
    expect(travellerAmong(people, new Map()).trade).toBe('bucheronnage');
    expect(travellerAmong(people, new Map([['bucheronnage', {}]])).trade).toBe('boisillage');
  });

  test('those named to the central bank are not shared out, nor are the other houses\' residents', () => {
    const camp = { type: getFoundingCamp().buildingType, pop: founders, appointedFrom: {} };
    expect(foundersToShare([camp, { type: 'House-Red', pop: 9, appointedFrom: {} }, { type: 'CentralBank', pop: 0, appointedFrom: { camp: 2 } }])).toBe(founders - 2);
  });
});
