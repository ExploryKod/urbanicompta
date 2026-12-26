import { describe, expect, test } from '@jest/globals';
import { RunOutbreaks } from '../../../src/contexts/housing/application/commands/health/RunOutbreaks.js';
import { OUTBREAKS } from '../../../src/shared/population/OutbreakCatalog.js';

// The illnesses of the raw water (docs/gameplay/FIRST_STAGES.md): the frailest fall ill for some days, one may die of it, never a founder; a tank's water ends it.
const { dysentery } = OUTBREAKS;
const PEOPLE = [{ id: 'strong', health: 90 }, { id: 'frail', health: 40 }, { id: 'weak', health: 60 }];

function townOf(house) {
  const town = {
    house: { id: 'h1', type: 'House-Red', mealTable: { drank: { clean: 0, raw: 300, juice: 0 } }, ...house },
    dead: [],
    findResidentialHouses: async () => [town.house],
    saveOutbreak: async (_id, outbreak) => { town.house = { ...town.house, outbreak }; },
    removeDeadCitizens: async (citizens, turn, cause) => { town.dead.push(...citizens.map(({ id }) => ({ id, turn, cause }))); },
  };
  return town;
}
const run = (town, turn, draw, deathsEnabled = true) => new RunOutbreaks(town, async () => new Map([['h1', PEOPLE]]), () => draw).execute({ turn, daysPerMonth: 5, deathsEnabled });

describe('the illnesses of the raw water', () => {
  test('the frailest fall ill, keep to their bed for the days of the illness, and one may die of it', async () => {
    const town = townOf();
    await run(town, 3, 0);
    expect(town.house.outbreak).toEqual({ illness: 'dysentery', since: 3, until: 3 + dysentery.days, sick: ['frail', 'weak'] });
    await run(town, 2 + dysentery.days, 0);
    expect(town.house.outbreak).not.toBeNull();
    expect(await run(town, 3 + dysentery.days, 0)).toEqual({ deaths: 1 });
    expect(town).toMatchObject({ house: { outbreak: null }, dead: [{ id: 'frail', cause: 'waterborne' }] });
  });

  test('a founder never dies of it, nor anybody in a game that cannot be lost; filtered water makes nobody ill', async () => {
    for (const [house, deathsEnabled] of [[{ type: 'House-Mayor' }, true], [{}, false]]) {
      const town = townOf({ ...house, outbreak: { illness: 'dysentery', since: 0, until: 5, sick: ['frail'] } });
      expect(await run(town, 5, 0, deathsEnabled)).toEqual({ deaths: 0 });
      expect(town.house.outbreak).toBeNull();
    }
    const clean = townOf({ mealTable: { drank: { clean: 300, raw: 0, juice: 0 } } });
    await run(clean, 3, 0);
    expect(clean.house.outbreak).toBeUndefined();
  });
});
