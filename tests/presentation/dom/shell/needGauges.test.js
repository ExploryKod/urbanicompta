/** @jest-environment jsdom */
import { expect, test } from '@jest/globals';
import { needGauges, needsMetOf } from '../../../../src/presentation/dom/shell/needGauges.js';
import { listQuantityConsumerNeeds } from '../../../../src/shared/building-catalog/resourceRoleQueries.js';
import { foodCoverOf, heatCoverOf, waterCoverOf } from '../../../../src/shared/population/CityNeedPolicy.js';

const { categories } = listQuantityConsumerNeeds().find((need) => need.mealByMeal);
const burnt = listQuantityConsumerNeeds().find((need) => need.amountBySeason);
/** The heating in August, for the houses given. */
const heatOf = (homes, inHubs) => ({
  categories: burnt.categories, amountBySeason: burnt.amountBySeason, inHouses: 0, inMarkets: 0, inHubs,
  ...heatCoverOf({ homes, held: inHubs, monthlyNeeds: homes.length === 0 ? Array(13).fill(0) : [0, 10, 10, 10, 20, 20, 20, 0, 0, 0, 0, 0, 0], daysPerMonth: 5, daysLeft: 2 }),
});
const needs = {
  food: { categories, gathering: { foragers: 0, idle: 0 }, ...foodCoverOf({ houses: [], people: 72, inHouses: 330.5, inMarkets: 30, inHubs: 210, atProducers: 8640, gathered: 0 }) },
  water: waterCoverOf({ people: 72, held: 0, perDay: 9, houses: [{ mealTable: { hunger: { a: 0, b: 0 }, drank: { clean: 0, raw: 0, juice: 0 } } }] }),
  heat: heatOf([], 0),
};

test('each need says its reserve and who goes without; one nobody has yet is not judged', () => {
  const [food, water, heat] = needGauges(needs).children;
  expect(food.textContent).toContain('réserve de 7 jours');
  expect(water.textContent).toContain('2 habitants sur 72 n’ont pas assez bu hier.');
  expect(heat.querySelector('.need-gauge__bar')).toBeNull();
  expect(needsMetOf(needs)).toEqual({ met: 1, asked: 2 });
});

test('in summer the heating shows what is put aside for the cold, and is not judged', () => {
  const summer = { ...needs, heat: heatOf([{ people: 72, demand: 0, held: 0, served: 0 }], 45) };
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
