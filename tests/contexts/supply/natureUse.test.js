import { expect, test } from '@jest/globals';
import { leftInNature, monthsLeftOf, yearlyUseOfNature } from '../../../src/contexts/supply/domain/policies/NatureUsePolicy.js';
import { listQuantityConsumerNeeds, typesHoldingRole } from '../../../src/shared/building-catalog/resourceRoleQueries.js';
import { WOOD_PER_LOG, WOOD_RESOURCE } from '../../../src/shared/resource-catalog/ResourceCategoryCatalog.js';

const logs = listQuantityConsumerNeeds().find((need) => need.amountBySeason).categories;
const wood = { logs, wood: WOOD_RESOURCE, woodPerLog: WOOD_PER_LOG };

test('the wood the houses burn is counted once: theirs, and not also of who makes their logs', () => {
  const makers = typesHoldingRole('producer', logs).map((type) => ({ type }));
  expect(makers).not.toHaveLength(0);
  expect(yearlyUseOfNature({ rows: makers, yearlyLogs: 12, ...wood })).toEqual({ [WOOD_RESOURCE]: { industry: 0, houses: 12 * WOOD_PER_LOG } });
});

test('what is left lasts as long as the city’s needs let it, and no figure is given when nobody takes any', () => {
  const left = leftInNature([{ type: 'Tree-Chene', stocks: { [WOOD_RESOURCE]: 100 } }, { type: 'House-Red', stocks: { [WOOD_RESOURCE]: 50 } }], WOOD_RESOURCE);
  expect(left).toBe(100);
  expect(monthsLeftOf(left, { industry: 80, houses: 120 })).toBe(6);
  expect(monthsLeftOf(left, undefined)).toBeNull();
});
