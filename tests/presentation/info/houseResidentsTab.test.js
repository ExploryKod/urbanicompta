/**
 * @jest-environment jsdom
 */
import { describe, test, expect } from '@jest/globals';
import { formatLeaving } from '../../../src/presentation/dom/info/presenters/formats/houseMovesFormat.js';
import { renderHouseResidentsTab } from '../../../src/presentation/dom/info/views/houseResidentsInfoView.js';

// The Habitants tab of a house: small cards in a grid (the house first, then each citizen); pressing one opens its sheet, with the way back to the cards.
const ENVIRONMENT = { base: 40, level: 70, parts: [{ id: 'water', label: 'Eau', points: 30, max: 30 }] };

function model(residents) {
  return {
    buildingId: 'house-1',
    buildingType: 'House-Blue',
    leaving: null,
    accounting: { getHouseResidents: async () => residents },
    meals: { table: { fresh: { game: [600, 0, 0, 0] }, reserve: { wheat: 600 }, onTheWay: {}, brought: { game: 440 }, eaten: {}, lastEaten: {}, drank: { clean: 0, boiled: 0, raw: 300, juice: 0 }, thirst: 0, missed: { [residents[0].id]: 0b111110, [residents[1].id]: 0 }, hunger: { [residents[0].id]: 4, [residents[1].id]: 0 } }, foragers: 1, inReach: { game: 12 }, filteredWater: { good: 'water', units: 2.5, days: 1 }, fire: { good: 'firewood', units: 0, days: 0, heats: false, warmed: 0, cold: 0, gatherers: 0 }, outbreak: null },
    health: {
      average: 60,
      mentalAverage: 65,
      citizens: residents.length,
      sick: residents.filter((resident) => resident.health < 45 || resident.mentalHealth < 45).length,
      environment: ENVIRONMENT,
      mentalEnvironment: ENVIRONMENT,
      citizenEnvironments: Object.fromEntries(residents.map((resident) => [resident.id, ENVIRONMENT])),
      citizenMentalEnvironments: Object.fromEntries(residents.map((resident) => [resident.id, ENVIRONMENT])),
    },
  };
}

const RESIDENTS = [
  { id: 'c1', firstName: 'Jules', status: 'worker', workplaceType: 'Bank', health: 80, mentalHealth: 70, netPaid: 12 },
  { id: 'c2', firstName: 'Léa', status: 'unemployed', workplaceType: null, health: 30, mentalHealth: 20, netPaid: 0 },
];

describe('the Habitants tab', () => {
  test('one small card for the house, then one per citizen, each a button, with the sick one flagged', async () => {
    const container = document.createElement('div');

    await renderHouseResidentsTab(container, model(RESIDENTS));

    const cards = [...container.querySelectorAll('button.house-card')];
    expect(cards).toHaveLength(3);
    expect(cards[0].classList.contains('house-card--house')).toBe(true);
    expect(cards[1].textContent).toContain('Jules');
    expect(cards[2].textContent).toContain('Léa');
    expect(cards[1].classList.contains('is-sick')).toBe(false);
    expect(cards[2].classList.contains('is-sick')).toBe(true);
  });

  test('above the cards, the days left before a departure and each of its reasons, the soonest first', async () => {
    const container = document.createElement('div');
    const departures = { rentUnpaid: { count: 1, remaining: 3 }, noIncome: { count: 6, remaining: 12 }, jobless: { count: 24, remaining: 8 }, sick: { count: 1, remaining: null } };
    const leaving = formatLeaving({ buildingType: 'House-Blue', buildingPop: 6, buildingRow: { departures }, daysPerMonth: 5 });
    await renderHouseResidentsTab(container, { ...model(RESIDENTS), leaving });

    expect(container.querySelector('.house-leaving__title').textContent).toContain('Départ dans 8 jours');
    expect([...container.querySelectorAll('.house-leaving li strong')].map(({ textContent }) => textContent)).toEqual(['8 jours', '12 jours', '3 mois', 'accélère le départ']);
    expect([...container.querySelectorAll('.house-leaving__bar > span')].map(({ style }) => style.width)).toEqual(['75%', '33%', '25%']);
    expect(container.querySelector('.house-leaving').textContent).toContain('Aucun emploi');
    expect(formatLeaving({ buildingType: 'House-Mayor', buildingPop: 6, buildingRow: {}, daysPerMonth: 5 })).toBeNull();
  });

  test('pressing a card opens its sheet in place of the cards, and the way back restores them', async () => {
    const container = document.createElement('div');
    document.body.append(container);
    await renderHouseResidentsTab(container, model(RESIDENTS));

    container.querySelectorAll('button.house-card')[1].click();

    expect(container.querySelector('.house-residents-grid')).toBeNull();
    expect(container.querySelector('.house-resident-card__name').textContent).toBe('Jules');
    const back = container.querySelector('.house-sheet__back');
    expect(back).not.toBeNull();
    expect(document.activeElement).toBe(back);

    back.click();

    expect(container.querySelectorAll('button.house-card')).toHaveLength(3);
    expect(container.querySelector('.house-sheet__back')).toBeNull();
    container.remove();
  });

  test('the house card opens the sheet of the house: its inhabitants, their average health and the sick', async () => {
    const container = document.createElement('div');
    await renderHouseResidentsTab(container, model(RESIDENTS));

    container.querySelector('button.house-card--house').click();

    const facts = container.querySelector('.house-resident-card__facts').textContent;
    expect(facts).toContain('Habitants');
    expect(facts).toContain('Santé moyenne');
    expect(facts).toContain('Santé psychique moyenne');
    expect(facts).toContain('Malades');
    // The body's environment and the mind's, two histograms.
    expect(container.querySelectorAll('.health-histogram')).toHaveLength(2);
  });

  // The founders have no health: their cards say who goes hungry in place of the scores, and their sheets what they have to eat, with no histogram.
  test('the founders\' house: its cards say who goes hungry, with no meter, and its sheets what there is to eat', async () => {
    const container = document.createElement('div');
    const administrators = { ...model(RESIDENTS), health: { outsideHealth: true } };
    administrators.accounting = { getHouseResidents: async () => RESIDENTS.map((resident) => ({ ...resident, status: 'administrator', health: 5, mentalHealth: 5 })) };
    await renderHouseResidentsTab(container, administrators);

    const cards = [...container.querySelectorAll('button.house-card')];
    expect(cards).toHaveLength(3);
    expect(cards.map((card) => card.querySelector('.house-card__score').textContent)).toEqual(['🟠 Faim', '🟠 Faim', '🟢 Bien nourri']);
    expect(container.querySelector('.house-card__meter')).toBeNull();
    expect(cards.map((card) => card.classList.contains('is-sick'))).toEqual([true, true, false]);

    cards[1].click();
    expect(container.querySelector('.house-resident-card__facts').textContent).toMatch(/5 repas manqués en 10 jours.*60 %/);
    expect(container.querySelector('.health-histogram')).toBeNull();
    container.querySelector('.house-sheet__back').click();
    container.querySelector('button.house-card--house').click();
    expect(container.querySelector('.house-resident-card__facts').textContent).toContain('réserve6 repas · 3 jours');
    expect(container.querySelector('.house-resident-card__facts').textContent).toContain('🦌 12');
  });

  test('a citizen\'s card shows both scores, and his sheet both histograms', async () => {
    const container = document.createElement('div');
    await renderHouseResidentsTab(container, model(RESIDENTS));

    const card = container.querySelectorAll('button.house-card')[1];
    expect(card.textContent).toContain('Santé 80 · Psy 70');

    card.click();
    expect(container.querySelector('.house-resident-card__facts').textContent).toContain('Santé psychique');
    expect(container.querySelectorAll('.health-histogram')).toHaveLength(2);
  });
});
