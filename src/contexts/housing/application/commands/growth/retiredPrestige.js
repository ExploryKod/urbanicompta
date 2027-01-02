import { levelReached } from '../../../../../shared/population/LevelPolicy.js';
import { settlersOfHouses } from '../../queries/DescribePrestige.js';

/**
 * The prestige as the JS day judged it, before the server alone played the days: every factor a level named was asked for. The game does not read it (`prestige_of`, immigration.rs, does): it only keeps
 * the retired WelcomeHouseGroups.js and its tests whole, and goes with them.
 */
const RETIRED_LEVELS = [
  { inhabitants: 24, food: 50 },
  { inhabitants: 48, food: 60, health: 50, jobs: 30, realHomes: 20 },
  { inhabitants: 90, partners: 1, food: 70, health: 55, jobs: 45, realHomes: 35 },
  { inhabitants: 150, partners: 2, food: 75, health: 60, jobs: 60, homes: 25, realHomes: 50 },
  { inhabitants: 240, partners: 3, food: 85, health: 65, jobs: 75, homes: 40, realHomes: 65 },
  { inhabitants: 360, partners: 4, food: 95, health: 75, jobs: 85, homes: 60, realHomes: 80 },
].map((asks) => ({ asks }));

/** @param {ReadonlyArray<object>} houses @param {Map<string, ReadonlyArray<object>>} citizens by house @param {number} partners @returns {number} the level */
export function retiredPrestigeLevel(houses, citizens, partners) {
  return levelReached(RETIRED_LEVELS, { ...settlersOfHouses(houses, citizens), inhabitants: houses.reduce((sum, { pop }) => sum + pop, 0), partners });
}
