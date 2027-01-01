/**
 * @jest-environment jsdom
 */
import { expect, test } from '@jest/globals';
import { formatHouseResourcesModel } from '../../../src/presentation/dom/info/presenters/formats/houseInfoFormat.js';
import { renderHouseResourcesView } from '../../../src/presentation/dom/info/views/houseInfoView.js';

// The service says how many people drank only filtered water; picking it shows what the house keeps of it, square by square, as for its food.
test('picking the filtered water of a house opens its squares, in cubic metres, with nothing to keep nor to close', () => {
  const container = document.createElement('div');
  const filteredWater = { good: 'water', units: 12, room: 24, days: 15 };
  renderHouseResourcesView(container, formatHouseResourcesModel({
    buildingType: 'House-Red', houseLevel: 0, buildingPop: 6, lastConsumption: null, houseMeals: { filteredWater }, outcomes: { lastWaterConsumption: { taken: 6, demand: 6 } },
  }));
  const button = (label) => [...container.querySelectorAll('button')].find(({ textContent }) => textContent.includes(label));

  button('Services').click();
  expect(container.querySelector('.stock-square')).toBeNull();
  button('Eau').click();
  const squares = [...container.querySelectorAll('.stock-square')];
  expect(squares).toHaveLength(12);
  expect(squares.filter(({ childElementCount }) => childElementCount > 0)).toHaveLength(6);
  expect(container.querySelector('.house-squares').textContent).toContain('12 / 24 mètres cubes');
  expect(container.querySelector('.house-squares button')).toBeNull();

  button('Eau').click();
  expect(container.querySelector('.stock-square')).toBeNull();
});
