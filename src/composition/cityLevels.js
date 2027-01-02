import { CITY_LEVELS } from '../shared/population/CityLevelCatalog.js';
import { levelReached } from '../shared/population/LevelPolicy.js';
import { getSessionGameTime } from './sessionRuntime.js';

/**
 * The city's needs (CityNeedPolicy.js) and its three levels (CityLevelCatalog.js) as the HUD shows them, read from the figures the other screens show; the prestige is the server's reading.
 * `waits`: the measures that need more months of accounts, and how many. `level` is null while there is nothing to judge: the prestige before the first day; health is read on the settlers, the founders do not fall ill.
 * @param {{ housing: { describePrestige: Function }, accounting: { getHamletEconomy: Function }, supply: { describeCityNeeds: Function } }} deps the session's contexts
 * @returns {Promise<{ needs: object } & Record<keyof typeof CITY_LEVELS, { level: number | null, measures: Record<string, number | null>, waits: Record<string, { settledMonths: number, neededMonths: number }> }>>} the prestige also says who is about to come (`arrivals`), at that `turn`
 */
export async function readCityLevels({ housing, accounting, supply }) {
  const turn = getSessionGameTime();
  const [prestige, economy, needs] = await Promise.all([housing.describePrestige({ turn }), accounting.getHamletEconomy(), supply.describeCityNeeds()]);
  const { settlers } = prestige;
  const measures = {
    ...settlers,
    // Too few months of accounts say nothing of the product: it is not known yet.
    product: economy.ready && economy.population > 0 ? Math.floor(economy.gdp / economy.population) : null,
  };
  return {
    needs,
    prestige: { level: prestige.level, feats: prestige.feats, measures: prestige.measures, waits: {}, arrivals: prestige, turn },
    economy: { level: levelReached(CITY_LEVELS.economy.levels, measures), measures, waits: economy.ready ? {} : { product: { settledMonths: economy.settledMonths, neededMonths: economy.neededMonths } } },
    health: { level: settlers.citizens === 0 ? null : levelReached(CITY_LEVELS.health.levels, measures), measures, waits: {} },
  };
}
