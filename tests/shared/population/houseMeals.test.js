import { describe, expect, test } from '@jest/globals';
import { FORAGER_PORTIONS_BY_DIFFICULTY, HUNGER_WINDOW_DAYS, STARVATION_DAYS, THIRST_STAGES } from '../../../src/shared/population/MealCatalog.js';
import { consumptionOfMeals, freshPortions, hungerStagesOf, mealDay, missedMealsOf, packProvisions, workPercentOf, worstStage, portionsIn } from '../../../src/shared/population/HouseMealPolicy.js';

const people = ['a', 'b', 'c'];
const { easy, medium, hard } = FORAGER_PORTIONS_BY_DIFFICULTY;
const EMPTY = { fresh: {}, reserve: {}, onTheWay: {}, brought: {}, eaten: {}, lastEaten: {}, drank: { clean: 0, raw: 0, juice: 0 }, thirst: 0 };
/** Whoever went without for some days missed the meals of the last ones. */
const tableOf = (days) => ({
  ...EMPTY,
  missed: Object.fromEntries(people.map((id, at) => [id, 2 ** Math.min(days[at], HUNGER_WINDOW_DAYS) - 1])),
  hunger: Object.fromEntries(people.map((id, at) => [id, days[at]])),
});
const day = (table, foragers, fish, market = [], canDie = true, provisions = 0) => mealDay({ pantry: Infinity, table, people, foragers, foragerPortions: medium, granary: null, provisions, wild: [{ kind: 'fish', held: fish }], market, mealsPerBasket: 5, turn: 40, canDie, cleanWater: false, rawWater: true });
const daysOf = ({ table }) => Object.values(table.hunger);
const wheat = [{ kind: 'wheat', held: 1 }];

// The same cases as the unit test of urbanicompta-rs/urbanicompta-core/src/meals.rs.
describe('a day of a house', () => {
  test('its foragers feed it, a meal and a half each, and what is left is kept', () => {
    const { table, gathered } = day(null, 3, 9);
    expect(table).toMatchObject({ brought: { fish: 450 }, eaten: { fish: 300 }, fresh: { fish: [150, 0] }, onTheWay: { fish: 50 } });
    expect(gathered).toBe(1);
  });

  test('what goes bad first is eaten first, and what no longer keeps is thrown away', () => {
    const { table } = day({ ...tableOf([0, 0, 0]), fresh: { fish: [100, 80], game: [0, 250, 0, 0] } }, 0, 0);
    expect(table).toMatchObject({ eaten: { fish: 100, game: 200 }, fresh: { game: [0, 0, 50, 0] } });
  });

  test('a starving forager still brings three quarters of it, and the hungriest eats first', () => {
    const starving = day(tableOf([15, 16, 20]), 1, 9);
    expect(portionsIn(starving.table.brought)).toBe(112);
    expect(daysOf(starving)).toEqual([16, 17, 18]);
  });

  test('without wild food they open a basket of what they have not eaten for the longest', () => {
    const { table, opened } = day({ ...tableOf([3, 0, 0]), lastEaten: { wheat: 39 } }, 0, 9, [...wheat, { kind: 'carrot', held: 1 }]);
    expect(opened).toEqual({ carrot: 1 });
    expect(table.reserve).toEqual({ carrot: 200 });
    expect(Object.values(table.hunger)).toEqual([1, 0, 0]);
  });

  test('a house drinks the water of its tank, else raw water with nobody to fetch it, and the juice of its food in a drought; days without a drink weigh on its work and never kill', () => {
    const drink = (table, changes) => mealDay({ pantry: Infinity, table, people, foragers: 0, foragerPortions: medium, granary: null, provisions: 0, wild: [], market: [], mealsPerBasket: 5, turn: 40, canDie: true, cleanWater: false, rawWater: false, ...changes }).table;
    const thirsty = { ...tableOf([0, 0, 0]), thirst: 4 };
    expect(drink(thirsty, { cleanWater: true })).toMatchObject({ drank: { clean: 300, raw: 0, juice: 0 }, thirst: 1 });
    expect(drink(thirsty, { rawWater: true })).toMatchObject({ drank: { clean: 0, raw: 300, juice: 0 }, thirst: 1 });
    expect(drink(thirsty, {})).toMatchObject({ drank: { clean: 0, raw: 0, juice: 0 }, thirst: 5 });
    // The juice of a meal of berries each is half a drink: enough to hold, not to quench.
    expect(drink({ ...thirsty, fresh: { berries: [300] } }, {})).toMatchObject({ drank: { clean: 0, raw: 0, juice: 150 }, thirst: 4 });
    expect(workPercentOf({ ...tableOf([0, 0, 0]), thirst: 15 })).toBe(THIRST_STAGES.at(-1).workPercent);
  });

  test('a founder dies after the days the catalog gives, where the game can be lost; anyone else can still be saved', () => {
    expect(daysOf(day(tableOf([29, 30, 4]), 0, 0))).toEqual([30, 30, 5]);
    expect(daysOf(day(tableOf([30, 0, 0]), 0, 0, wheat))[0]).toBe(STARVATION_DAYS);
    expect(daysOf(day(tableOf([30, 0, 0]), 0, 0, wheat, false))[0]).toBe(28);
  });

  test('a meal is left for the bag of an explorer, never out of the mouth of a house where somebody does not eat enough', () => {
    const packing = ({ table }) => [portionsIn({ fish: table.fresh.fish.reduce((sum, portions) => sum + portions, 0) }), people.map((id) => missedMealsOf(table, id))];
    expect(packing(day(tableOf([0, 0, 0]), 2, 9, [], true, 200))).toEqual([100, [0, 0, 1]]);
    expect(packing(day(tableOf([5, 0, 0]), 2, 9, [], true, 200))[1]).toEqual([5, 0, 1]);
  });

  // A meal used to make up for three days: a house fed by halves never felt it, and one fed a little less starved.
  test('the hunger of a house settles at the degree its meals allow, and only those who eat nothing fall into the famine', () => {
    const six = Array.from({ length: 6 }, (_, at) => `f${at}`);
    const settled = (foragers) => {
      let table = null;
      for (let turn = 0; turn < 60; turn += 1) {
        ({ table } = mealDay({ pantry: Infinity, table, people: six, foragers, foragerPortions: medium, granary: null, provisions: 0, wild: [{ kind: 'game', held: 99 }], market: [], mealsPerBasket: 5, turn, canDie: false, cleanWater: true, rawWater: true }));
      }
      return { worst: worstStage(hungerStagesOf(table)).id, table };
    };
    expect([4, 3, 2, 1, 0].map((foragers) => settled(foragers).worst)).toEqual(['fed', 'peckish', 'hungry', 'veryHungry', 'famine']);
    // Four of them put back to gathering get a famished camp on its feet.
    let { table } = settled(0);
    for (let turn = 60; turn < 120; turn += 1) ({ table } = mealDay({ pantry: Infinity, table, people: six, foragers: 4, foragerPortions: medium, granary: null, provisions: 0, wild: [{ kind: 'game', held: 99 }], market: [], mealsPerBasket: 5, turn, canDie: false, cleanWater: true, rawWater: true }));
    expect(worstStage(hungerStagesOf(table)).unfed).toBe(false);
  });

  test('the bag of an explorer takes what goes bad first, then a basket of the market, as many meals as there are', () => {
    const table = { ...tableOf([0, 0, 0]), fresh: { fish: [150, 0] } };
    const pack = (meals) => packProvisions({ table, meals, granary: null, market: wheat, mealsPerBasket: 5, turn: 40 });
    expect(pack(6)).toMatchObject({ meals: 6, table: { fresh: {}, reserve: { wheat: 50 } }, opened: { wheat: 1 } });
    expect(pack(7)).toMatchObject({ meals: 6 });
    expect(packProvisions({ table: tableOf([0, 0, 0]), meals: 2, granary: null, market: [], mealsPerBasket: 5, turn: 40 })).toBeNull();
  });

  test('a house can always recover, even where a gatherer brings back no more than he eats: all of a famished house gathering end up well fed', () => {
    let table = tableOf([15, 15, 15]);
    for (let turn = 0; turn < 120; turn += 1) ({ table } = mealDay({ pantry: Infinity, table, people, foragers: 3, foragerPortions: hard, granary: null, provisions: 0, wild: [{ kind: 'game', held: 99 }], market: [], mealsPerBasket: 5, turn, canDie: false, cleanWater: true, rawWater: true }));
    expect(worstStage(hungerStagesOf(table)).id).toBe('fed');
  });

  // The common reserve of the granary (WildReservePolicy.js): what four founders out of six leave beyond the meals, by difficulty; it fills the bag of the explorer first.
  test('the surplus of the gatherers goes to the granary, then feeds who lacks and fills the bag of the explorer', () => {
    const six = Array.from({ length: 6 }, (_, at) => `f${at}`);
    const lived = (foragerPortions) => {
      let [table, granary] = [null, { fresh: {}, room: 5000, promised: 0, shelfFactor: 4 }];
      for (let turn = 0; turn < 5; turn += 1) {
        const done = mealDay({ pantry: Infinity, table, people: six, foragers: 4, foragerPortions, granary, provisions: 0, wild: [{ kind: 'game', held: 99 }], market: [], mealsPerBasket: 5, turn, canDie: false, cleanWater: true, rawWater: true });
        ({ table } = done);
        granary = { ...granary, fresh: done.reserve };
      }
      return { held: portionsIn(freshPortions(granary.fresh)), granary, table };
    };
    expect([easy, medium, hard].map((portions) => lived(portions).held)).toEqual([1000, 0, 0]);
    expect(worstStage(hungerStagesOf(lived(hard).table)).id).not.toBe('fed');

    const { granary } = lived(easy);
    const nobodyGathers = mealDay({ pantry: Infinity, table: null, people, foragers: 0, foragerPortions: easy, granary: { ...granary, promised: 800 }, provisions: 0, wild: [], market: [], mealsPerBasket: 5, turn: 5, canDie: false, cleanWater: true, rawWater: true });
    expect(daysOf(nobodyGathers).filter((days) => days === 0)).toHaveLength(2);
    const packed = packProvisions({ table: tableOf([0, 0, 0]), meals: 6, granary: { fresh: granary.fresh, shelfFactor: 4 }, market: [], mealsPerBasket: 5, turn: 5 });
    expect(packed.meals).toBe(6);
    expect(portionsIn(freshPortions(packed.reserve))).toBe(400);
  });

  test('their work and the hunger of the house are read from the meals each missed; a slight hunger only weighs on the work', () => {
    expect(workPercentOf(null)).toBe(100);
    expect(workPercentOf(tableOf([2, 5, 15]))).toBe(50);
    const table = { ...tableOf([2, 5, 15]), lastEaten: { wheat: 38, carrot: 34 } };
    const before = { month: 4, takenByCategory: { wheat: 2 }, takenByCircuit: { wheat: { direct: 1, hub: 1 } } };
    expect(consumptionOfMeals({ table, before, goods: ['wheat', 'carrot'], opened: { wheat: 1 }, circuits: { wheat: { direct: 1 } }, monthNumber: 4, turn: 40, daysPerMonth: 5 }))
      .toEqual({ month: 4, demand: 3, taken: 1, totalUnfed: 2, categoriesTaken: ['wheat'], takenByCategory: { wheat: 3 }, takenByCircuit: { wheat: { direct: 2, hub: 1 } } });
  });
});
