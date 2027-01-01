/** @jest-environment jsdom */
import { expect, jest, test } from '@jest/globals';
import { getOrCreateAccountingContext } from '../../src/composition/createAccountingContext.js';
import { getOrCreateConstructionContext } from '../../src/composition/createConstructionContext.js';
import { getOrCreateHousingContext } from '../../src/composition/createHousingContext.js';
import { getOrCreateSupplyContext } from '../../src/composition/createSupplyContext.js';
import { assembleSessionApi } from '../../src/composition/sessionApi.js';
import { getSessionGameTime } from '../../src/composition/sessionRuntime.js';
import db from '../../src/core/persistence/dexie/db.js';
import { initSupplyBalancePopup, renderFoodCycles, renderPurchasingPower, renderSupplyBalance } from '../../src/presentation/dom/supply-balance/SupplyBalancePanel.js';
import { getFoundingCamp } from '../../src/shared/gameplay/foundingCamp.js';
import { startPrefabBench } from '../helpers/prefabBench.js';

globalThis.structuredClone ??= (value) => JSON.parse(JSON.stringify(value));

// Regression: the panel read every harvest as a season when the fields had moved to a month each. It threw in every city, and the player was left with a "…".
test('the supply panel is drawn on the starter city and on a founders\' camp fed by its gathering, and says when it cannot be', async () => {
  const bench = await startPrefabBench('urbanicompta-tour-107');
  try {
    document.body.innerHTML = `<button id="supply-balance-btn"></button><div id="supply-balance-panel"><button class="supply-traceability-close-btn"></button>
      <button class="supply-traceability-tab" data-tab="balance"></button><div id="supply-balance-container"></div><div id="supply-power-container"></div><div id="supply-cycles-container"></div></div>`;
    const { supply, housing } = assembleSessionApi({
      construction: getOrCreateConstructionContext(), accounting: getOrCreateAccountingContext(), supply: getOrCreateSupplyContext(), housing: getOrCreateHousingContext(),
    });
    initSupplyBalancePopup({ supply, housing });
    const [balance, power] = ['supply-balance-container', 'supply-power-container'].map((id) => document.getElementById(id));

    await renderSupplyBalance();
    await renderPurchasingPower();
    await getOrCreateSupplyContext().recordFoodDay(getSessionGameTime());
    await renderFoodCycles();
    const cycles = document.getElementById('supply-cycles-container');
    expect(cycles.querySelectorAll('[data-season]')).toHaveLength(1);
    expect(cycles.textContent).toContain('Champ de blé');
    cycles.querySelector('[data-field="Farm-Melon"]').click();
    expect(cycles.querySelector('[data-field="Farm-Melon"]').getAttribute('aria-pressed')).toBe('true');
    expect(cycles.textContent).not.toMatch(/…|undefined|NaN/);
    expect(balance.textContent).not.toContain('pas encore nécessaire');
    expect(power.querySelector('.supply-balance-loading')).toBeNull();

    const { buildingType } = getFoundingCamp();
    const home = (await db.houses.toArray()).find(({ pop }) => pop > 0);
    await db.houses.clear();
    const hunger = Object.fromEntries(Array.from({ length: home.pop }, (_, at) => [`founder-${at}`, 0]));
    const mealTable = { fresh: {}, reserve: {}, onTheWay: {}, brought: { game: 600 }, eaten: { game: 100 * home.pop }, lastEaten: {}, drank: { clean: 0, boiled: 0, raw: 600, juice: 0 }, thirst: 0, tap: 0, fire: { hearth: 0, onTheWay: 0, brought: 0, asked: 0, burnt: 0, cold: 0 }, missed: hunger, hunger };
    await db.houses.put({ ...home, type: buildingType, stocks: { food: 0 }, mealTable });
    await renderSupplyBalance();
    expect(balance.textContent).toContain('Cueillette et chasse, au rythme actuel');
    // The wild food feeds them all: no field is missing today.
    // Houses that wait for their people make no bread: neither a tent nor real walls.
    for (const level of [0, 1]) {
      const id = crypto.randomUUID();
      await db.houses.put({ ...home, id, instanceId: id, type: 'House-Red', level, pop: 0, roads: 1, stocks: { food: 0 }, mealTable: null });
    }
    await renderSupplyBalance();
    // What the founders do without can wait.
    const chips = [...balance.querySelectorAll('.bal-chip--missing')].map(({ textContent }) => textContent);
    // Their fire cannot.
    expect(chips.filter((chip) => chip === 'Il manque 1 bâtiment')).toHaveLength(1);
    expect(chips.length).toBeGreaterThan(1);
    for (const chip of chips) expect(chip).toMatch(/^Il manque 1 bâtiment( \(pas encore nécessaire\))?$/);
    const [food] = await supply.describeSupplyBalance();
    expect(food).toMatchObject({ totalKey: 'food', producers: 0, working: 0, capacity: 0, gathered: food.demand, buildingsMissing: 0, missingWithoutGathering: 1 });

    initSupplyBalancePopup({ supply: { describeSupplyBalance: jest.fn().mockRejectedValue(new Error('panne')), getForagerPortions: async () => 150 }, housing: { getHunger: async () => ({}) } });
    await expect(renderSupplyBalance()).rejects.toThrow('panne');
    expect(balance.textContent).toContain('Cause : panne');
  } finally {
    bench.stop();
  }
}, 60000);
