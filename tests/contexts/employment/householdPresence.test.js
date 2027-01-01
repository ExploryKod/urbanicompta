import { describe, expect, test } from '@jest/globals';
import { householdPresenceOf } from '../../../src/contexts/employment/domain/policies/HouseholdPresencePolicy.js';

const people = (...jobs) => jobs.map((workplaceId, index) => ({ id: `c${index}`, workplaceId }));
const presenceOf = (home, citizens, extra = {}) => householdPresenceOf({
  home: { id: 'home', type: 'House-Blue', expedition: null, outbreak: null, ...home }, citizens, statusOf: () => 'fit', paidGatherers: 0, idleFounders: null, ...extra,
});
const addUp = ({ people: all, ...places }) => Object.values(places).reduce((sum, count) => sum + count, 0) === all;

describe('where the people of a house are', () => {
  test('each is counted once: away before all, ill before at work', () => {
    const home = { expedition: { citizenId: 'c0' }, outbreak: { illness: 'dysentery', workPercent: 0, sick: ['c1'] } };
    const presence = presenceOf(home, people('mill', 'mill', 'mill', null, null, null), { paidGatherers: 1 });
    expect(presence).toMatchObject({ people: 6, away: 1, onLeave: 1, atWork: 2, unemployed: 2 });
    expect(addUp(presence)).toBe(true);
  });

  test('a founder is at work at any post of theirs, and a rich household looks for no job', () => {
    const founders = presenceOf({}, people(null, null, null), { idleFounders: 0 });
    expect(founders).toMatchObject({ atWork: 3, unemployed: 0 });
    const rich = presenceOf({ wealthy: true }, people('mill', null));
    expect(rich).toMatchObject({ atWork: 1, unemployed: 0, living: 1 });
    expect(addUp(rich)).toBe(true);
  });
});
