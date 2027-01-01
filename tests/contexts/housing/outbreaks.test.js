import { describe, expect, test } from '@jest/globals';
import { RunOutbreaks } from '../../../src/contexts/housing/application/commands/health/RunOutbreaks.js';
import { OUTBREAKS } from '../../../src/shared/population/OutbreakCatalog.js';

// The illnesses of the water and of the cold (docs/gameplay/FIRST_STAGES.md): the frailest fall ill for some days, one may die of it, never a founder; a tank's water and a fire end it.
const { dysentery } = OUTBREAKS;
const PEOPLE = [{ id: 'strong', health: 90 }, { id: 'frail', health: 40 }, { id: 'weak', health: 60 }];
const tableOf = ({ cold = 0, ...drank }) => ({ drank: { clean: 0, boiled: 0, raw: 0, juice: 0, ...drank }, fire: { cold } });

function townOf(house) {
  const town = {
    house: { id: 'h1', type: 'House-Red', mealTable: tableOf({ raw: 300 }), ...house },
    dead: [],
    findResidentialHouses: async () => [town.house],
    saveOutbreak: async (_id, outbreak) => { town.house = { ...town.house, outbreak }; },
    removeDeadCitizens: async (citizens, turn, cause) => { town.dead.push(...citizens.map(({ id }) => ({ id, turn, cause }))); },
  };
  return town;
}
const run = (town, turn, draw, deathsEnabled = true) => new RunOutbreaks(town, async () => new Map([['h1', PEOPLE]]), () => draw).execute({ turn, daysPerMonth: 5, deathsEnabled });

describe('the illnesses of the water and of the cold', () => {
  test('the frailest fall ill, keep to their bed for the days of the illness, and one may die of it', async () => {
    const town = townOf();
    await run(town, 3, 0);
    expect(town.house.outbreak).toEqual({ illness: 'dysentery', workPercent: 0, since: 3, until: 3 + dysentery.days, sick: ['frail', 'weak'] });
    await run(town, 2 + dysentery.days, 0);
    expect(town.house.outbreak).not.toBeNull();
    expect(await run(town, 3 + dysentery.days, 0)).toEqual({ deaths: { waterborne: 1 } });
    expect(town).toMatchObject({ house: { outbreak: null }, dead: [{ id: 'frail', cause: 'waterborne' }] });
  });

  test('a founder never dies of it, nor anybody in a game that cannot be lost; filtered water makes nobody ill', async () => {
    for (const [house, deathsEnabled] of [[{ type: 'House-Mayor' }, true], [{}, false]]) {
      const town = townOf({ ...house, outbreak: { illness: 'dysentery', workPercent: 0, since: 0, until: 5, sick: ['frail'] } });
      expect(await run(town, 5, 0, deathsEnabled)).toEqual({ deaths: {} });
      expect(town.house.outbreak).toBeNull();
    }
    const clean = townOf({ mealTable: tableOf({ clean: 300 }) });
    await run(clean, 3, 0);
    expect(clean.house.outbreak).toBeUndefined();
  });

  test('boiled water seldom makes ill, and the longer a house is cold the worse its illness; the worst one kills', async () => {
    const caught = async (table, draw) => {
      const town = townOf({ mealTable: tableOf(table) });
      await run(town, 3, draw);
      return town.house.outbreak?.illness;
    };
    // 4 % a day for raw water, under 1 % once boiled.
    expect(await caught({ raw: 300 }, 0.03)).toBe('dysentery');
    expect(await caught({ boiled: 300 }, 0.03)).toBeUndefined();
    expect(await Promise.all([1, 2, 5, 10].map((cold) => caught({ clean: 300, cold }, 0)))).toEqual([undefined, 'cold', 'bronchitis', 'pneumonia']);
    const grave = townOf({ outbreak: { illness: 'pneumonia', workPercent: 0, since: 0, until: 5, sick: ['frail'] } });
    expect(await run(grave, 5, 0)).toEqual({ deaths: { cold: 1 } });
  });
});
