import { describe, test, expect } from '@jest/globals';
import { EXPLORER_POST, FOUNDER_POSTS,FOUNDER_POST_SEATS, founderWorkPost, TAX_COLLECTOR_POST, workplaceOfPost } from '../../../src/shared/population/FounderPostCatalog.js';
import { getFoundingCamp } from '../../../src/shared/gameplay/foundingCamp.js';
import { founderPlanOf, foundersByPost, foundersToShare } from '../../../src/contexts/employment/domain/policies/FounderPostPolicy.js';
import { withStaffingRule } from '../../../src/contexts/employment/domain/policies/StaffingPlanPolicy.js';

const { founders } = getFoundingCamp();
const campOf = (away) => ({ type: getFoundingCamp().buildingType, pop: founders, appointedFrom: {}, expedition: away ? { citizenId: 'c1' } : null, mealTable: null });
/** The founders at the posts of their own. */
const shared = (choices, away = 0) => Object.fromEntries(Object.entries(foundersByPost([campOf(away)], founderPlanOf(choices))).filter(([post]) => workplaceOfPost(post) === null));

describe('Employment — the founders\' posts', () => {
  test('a new game has every founder gathering, and each post can hold them all', () => {
    expect(shared({})).toEqual({ 'founder-forager': founders, 'founder-builder': 0, [TAX_COLLECTOR_POST]: 0, [EXPLORER_POST]: 0 });
    expect(FOUNDER_POST_SEATS).toBe(founders);
  });

  test('a founder on a journey holds the explorer\'s post until he is back, whatever the plan becomes', () => {
    expect(shared({}, 1)).toEqual({ 'founder-forager': founders - 1, 'founder-builder': 0, [TAX_COLLECTOR_POST]: 0, [EXPLORER_POST]: 1 });
    expect(shared(withStaffingRule({}, EXPLORER_POST, { priority: 1, limit: 1 }), 1)[EXPLORER_POST]).toBe(1);
  });

  test('the boxes are served in order, a box in turn, up to the open posts', () => {
    const collector = withStaffingRule({}, TAX_COLLECTOR_POST, { priority: 1 });
    expect(shared(collector)).toEqual({ 'founder-forager': 3, 'founder-builder': 0, [TAX_COLLECTOR_POST]: 3, [EXPLORER_POST]: 0 });
    expect(shared(withStaffingRule(collector, TAX_COLLECTOR_POST, { limit: 1 }))).toEqual({ 'founder-forager': 5, 'founder-builder': 0, [TAX_COLLECTOR_POST]: 1, [EXPLORER_POST]: 0 });
    const closed = Object.keys(FOUNDER_POSTS).reduce((choices, post) => withStaffingRule(choices, post, { limit: 0 }), {});
    expect(Object.values(shared(closed))).toEqual([0, 0, 0, 0]);
  });

  test('those named to a workplace are at its post, and the others share out the rest', () => {
    const granary = founderWorkPost('Windmill-001');
    const at = foundersByPost([campOf(0), { type: 'Windmill-001', pop: 0, appointedFrom: { camp: 2 } }], founderPlanOf({ [granary]: { limit: 2 } }));
    expect(at).toMatchObject({ [granary]: 2, 'founder-forager': founders - 2 });
  });

  test('those named to the central bank are not shared out, nor are the other houses\' residents', () => {
    const camp = { type: getFoundingCamp().buildingType, pop: founders, appointedFrom: {} };
    expect(foundersToShare([camp, { type: 'House-Red', pop: 9, appointedFrom: {} }, { type: 'CentralBank', pop: 0, appointedFrom: { camp: 2 } }])).toBe(founders - 2);
  });
});
