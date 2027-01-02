import { PRESTIGE_LEVELS } from './ImmigrationCatalog.js';
import { HEALTH_MAX } from './CitizenCatalog.js';
import { HEALTH_SICK_BELOW } from './HealthFactorCatalog.js';
import { TENT_LEVEL } from '../building-identity/houseLevel.js';

/** How the settlers live, for the levels of the economy and of the health, and the facts of a level of prestige. The prestige itself is judged by the server (`prestige_of`, immigration.rs). */

const percent = (part, whole) => (whole > 0 ? Math.floor((100 * part) / whole) : 0);

/**
 * How the settlers live and work, in percent but the two counts (the founders neither look for a job nor fall ill). All at 0 while there is none.
 * @param {ReadonlyArray<{ pop: number, level: number, topLevel: number, fed: { taken: number, demand: number } | null, wealthy: boolean, invalid: number, citizens: ReadonlyArray<{ health: number, mentalHealth: number, workplaceId: string | null }> }>} homes the settlers' houses
 * @returns {{ citizens: number, workers: number, food: number, health: number, mind: number, well: number, jobs: number, homes: number, realHomes: number }} `jobs`: among those who need one (the rich and the invalids who have none do not; `invalid` counts these last)
 */
export function settlersReadingOf(homes) {
  const total = { pop: 0, comfort: 0, housed: 0, demand: 0, taken: 0, citizens: 0, seekers: 0, health: 0, mind: 0, well: 0, workers: 0 };
  for (const { pop, level, topLevel, fed, wealthy, invalid, citizens } of homes) {
    if (!Number.isInteger(invalid)) throw new Error(`[prestige] a house does not say how many of its people are invalid and without a job, got ${invalid}`);
    total.pop += pop;
    total.housed += level > TENT_LEVEL ? pop : 0;
    total.comfort += pop * percent(level, topLevel);
    total.demand += fed?.demand ?? 0;
    total.taken += fed?.taken ?? 0;
    total.citizens += citizens.length;
    total.seekers += wealthy ? citizens.filter(({ workplaceId }) => workplaceId !== null).length : citizens.length - invalid;
    for (const { health, mentalHealth, workplaceId } of citizens) {
      total.health += Math.floor(health);
      total.mind += Math.floor(mentalHealth);
      total.well += health < HEALTH_SICK_BELOW || mentalHealth < HEALTH_SICK_BELOW ? 0 : 1;
      total.workers += workplaceId === null ? 0 : 1;
    }
  }
  return {
    citizens: total.citizens,
    workers: total.workers,
    food: percent(total.taken, total.demand),
    health: percent(total.health, total.citizens * HEALTH_MAX),
    mind: percent(total.mind, total.citizens * HEALTH_MAX),
    well: percent(total.well, total.citizens),
    jobs: percent(total.workers, total.seekers),
    homes: total.pop > 0 ? Math.floor(total.comfort / total.pop) : 0,
    realHomes: percent(total.housed, total.pop),
  };
}

/** The facts of a prestige level; null while the city is unknown. @param {number} level */
export const prestigeFacts = (level) => (level === 0 ? null : PRESTIGE_LEVELS[level - 1]);
