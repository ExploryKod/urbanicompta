import { afterEach, expect, test } from '@jest/globals';
import { capitalNote, freeWorkNote, priceLabelOf } from '../../../src/presentation/dom/construction/siteCost.js';
import { getRequiredSkillForBuilding, isAppointedWorkplace } from '../../../src/contexts/employment/domain/policies/WorkplaceSkillRequirementPolicy.js';
import { buildingCatalog } from '../../../src/shared/building-catalog/buildingCatalog.js';
import { amateursCanBuild } from '../../../src/shared/construction-catalog/constructionSiteQueries.js';
import { lowestHouseTierForWorkers } from '../../../src/shared/population/workforceQueries.js';
import { refreshSupplyPlacementIndex, resetSupplyPlacementIndexForTests } from '../../../src/contexts/supply/infrastructure/presentation/SupplyPlacementIndex.js';

afterEach(resetSupplyPlacementIndexForTests);

// Regression: what the founders put up for nothing was announced at the price a company would ask.
test('a tent is free, and what the founders cannot build has a price', () => {
  expect(priceLabelOf('House-Red', 0, 0)).toBe('Gratuit');
  expect(priceLabelOf('Hospital', 178.2, 2)).toMatch(/178,20/);
  refreshSupplyPlacementIndex([{ type: 'BuildersYard', instanceId: 'yard', x: 0, y: 0 }]);
  expect(freeWorkNote('House-Red', 0, 0)).toBe('Bâti sans salaire par vos fondateurs.');
  expect(freeWorkNote('Hospital', 178.2, 2)).toBeNull();
});

// The rule: who builds for nothing puts up every workplace of level 0, and none above.
test('the founders can build the workplaces the people of a tent can work in, and no other', () => {
  const workplaces = Object.keys(buildingCatalog).filter((type) => getRequiredSkillForBuilding(type));
  const ofLevel0 = workplaces.filter((type) => lowestHouseTierForWorkers(getRequiredSkillForBuilding(type), 1, isAppointedWorkplace(type)) === 0);
  expect(ofLevel0).toEqual(expect.arrayContaining(['BuildersYard', 'WaterTank', 'Farm-Cows']));
  expect(workplaces.filter(amateursCanBuild)).toEqual(ofLevel0);
});

// The rule: free as long as somebody builds for nothing; the company, once one stands, takes over when nobody does.
test('a workplace of level 0 has a price only when nobody builds for nothing and a company stands', () => {
  expect(priceLabelOf('WaterTank', 79.6, 0)).toBe('Gratuit');
  refreshSupplyPlacementIndex([{ type: 'BuildersYard', instanceId: 'yard', x: 0, y: 0 }]);
  expect(priceLabelOf('WaterTank', 79.6, 2)).toBe('Gratuit');
  expect(priceLabelOf('WaterTank', 79.6, 0)).toMatch(/79,60/);
});

test('the capital told before building is the one the city pays: two months of the rent of the workshop', () => {
  expect(capitalNote('House-Red', 'house')).toMatch(/3,60/);
  expect(capitalNote('House-Red', 'tent')).toBeNull();
  expect(capitalNote('Farm-Wheat', 'house')).toBeNull();
});
