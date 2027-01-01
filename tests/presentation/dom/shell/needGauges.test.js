/** @jest-environment jsdom */
import { expect, test } from '@jest/globals';
import { needGauges, needsMetOf } from '../../../../src/presentation/dom/shell/needGauges.js';
import { listQuantityConsumerNeeds } from '../../../../src/shared/building-catalog/resourceRoleQueries.js';
import { foodCoverOf, heatCoverOf, waterCoverOf } from '../../../../src/shared/population/CityNeedPolicy.js';

const { categories } = listQuantityConsumerNeeds().find((need) => need.mealByMeal);
const burnt = listQuantityConsumerNeeds().find((need) => need.amountBySeason);
/** The fire in August, or in winter when `cold`. */
const heatOf = (inHubs, { cold = false, warmed = 0 } = {}) => ({
  categories: burnt.categories, amountBySeason: burnt.amountBySeason, inHouses: 0, inMarkets: 0, inHubs, atMakers: 0, outOfReach: 0, marketOpen: true, woodMonthsLeft: 30,
  ...heatCoverOf({
    people: 72, warmed, held: inHubs, gathered: 0, daysPerMonth: 5, daysLeft: 2,
    months: [0, 10, 10, 10, 20, 20, 20, 0, 0, 0, 0, 0, 0].slice(cold ? 4 : 0).map((asked) => ({ asked, heats: asked > 0 })),
  }),
});
const needs = {
  food: { categories, marketOpen: true, unpaid: false, gathering: { foragers: 0, idle: 0 }, ...foodCoverOf({ houses: [], people: 72, inHouses: 330.5, inMarkets: 30, inHubs: 210, outOfReach: 0, atProducers: 8640, gathered: 0 }) },
  water: waterCoverOf({ people: 72, held: 0, perDay: 9, houses: [{ mealTable: { hunger: { a: 0, b: 0 }, drank: { clean: 0, boiled: 0, raw: 0, juice: 0 } } }] }),
  heat: heatOf(0, { cold: true, warmed: 60 }),
};

test('each need says its reserve and who goes without', () => {
  const [food, water, heat] = needGauges(needs).children;
  expect(food.textContent).toContain('réserve de 7 jours');
  expect(water.textContent).toContain('2 habitants sur 72 n’ont pas assez bu hier.');
  expect(heat.textContent).toContain('12 habitants sur 72 n’ont pas eu assez de feu hier.');
  expect(needsMetOf(needs)).toEqual({ met: 1, asked: 3 });
});

test('in summer the heating shows what is put aside for the cold, and is not judged', () => {
  const summer = { ...needs, heat: heatOf(45) };
  const heat = needGauges(summer).lastChild;
  expect(heat.textContent).toContain('50 % du prochain froid');
  expect(heat.textContent).toContain('45 bûches, sur 90');
  expect(needsMetOf(summer)).toEqual({ met: 1, asked: 2 });
  document.body.innerHTML = '';
  heat.querySelector('.help-btn').click();
  expect(document.querySelector('.confirm-modal').textContent).toContain('6 mois dehors, 36 mois à l’abri');
});

// The detail is wired by hand to the catalog's text and to the real button of the yearly balance: nothing else opens it in a test.
test('the "?" of the food bar opens where the food is, stocks included', () => {
  document.body.innerHTML = '<button id="supply-balance-btn" title="Approvisionnement"><svg></svg></button>';
  needGauges(needs).querySelector('.help-btn').click();
  const words = document.querySelector('.confirm-modal').textContent;
  for (const figure of [330, 30, 210]) expect(words).toContain(`${figure} repas`);
  expect(words).toMatch(/8\s640 repas/);
  expect(document.querySelector('.confirm-modal .interface-path').textContent).toBe('Approvisionnement');
});
