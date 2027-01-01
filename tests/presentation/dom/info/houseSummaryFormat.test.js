import { describe, test, expect } from '@jest/globals';
import { formatHouseNeedCards } from '../../../../src/presentation/dom/info/presenters/formats/houseSummaryFormat.js';

const houseOf = (extra) => ({
  buildingType: 'House-Red', buildingPop: 6, houseLevel: 2, buildingRow: {}, periodKey: 3, servedFlags: { doctor: 3 }, outcomes: {},
  lastConsumption: { taken: 3, demand: 6, month: 3, takenByCategory: {}, takenByCircuit: {} },
  houseMeals: { table: { fresh: {}, reserve: {}, eaten: {}, drank: { clean: 600, boiled: 0, raw: 0, juice: 0 }, thirst: 0 } },
  ...extra,
});

describe('the needs on a house\'s summary', () => {
  test('what its own level lacks comes first and counts, what only the next level asks for is said and is no problem', () => {
    const cards = formatHouseNeedCards(houseOf());

    const problems = cards.filter(({ tone }) => tone !== 'ok');
    expect(problems.map(({ percent }) => percent)).toEqual([0, 50]);
    expect(cards.slice(0, 2)).toEqual(problems);
    expect(cards.filter(({ note }) => note === 'Pour le niveau 3').every(({ tone }) => tone === 'ok')).toBe(true);
    expect(cards.some(({ note }) => note === 'Pour le niveau 3')).toBe(true);
  });

  test('nobody lives there: no need at all', () => {
    expect(formatHouseNeedCards(houseOf({ buildingPop: 0 }))).toEqual([]);
  });
});
