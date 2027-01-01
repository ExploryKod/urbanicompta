/**
 * HUD sync owned by the game tick / session — not scene.update.
 */

import { getOrCreateAccountingContext } from './createAccountingContext.js';
import { getOrCreateHousingContext } from './createHousingContext.js';
import { getOrCreateSupplyContext } from './createSupplyContext.js';
import { getDeathsByCause } from './gameplayMortalityState.js';
import {
  getHudPopulationSnapshot,
  mapEmploymentGroupsForHud,
} from './hudPopulationAggregates.js';
import { getHudResourceSnapshot, getHudNatureResourceSnapshot } from './hudResourceAggregates.js';
import { getSessionCity, getSessionGameTime } from './sessionRuntime.js';
import { SEASON_IDS } from '../shared/time/TimeCalendar.js';
import { TimeManager } from '../shared/time/TimeManager.js';
import { allSocialGroups } from '../contexts/employment/domain/catalogs/HouseGroupSectorEligibilityPolicy.js';

/**
 * @param {Record<string, { workerPool?: number }>} groups
 * @returns {Record<string, number>}
 */
function workerCountsFromGroups(groups) {
  /** @type {Record<string, number>} */
  const counts = {};
  for (const group of allSocialGroups()) {
    counts[group] = Math.max(0, Math.floor(groups?.[group]?.workerPool) || 0);
  }
  return counts;
}

/**
 * Sync population rail: the figures of the hamlet that is played.
 *
 * @param {{
 *   updateFamishedPopulation?: (famished: { fed: number, disette: number, penurie: number }) => void,
 *   updateHungerRisk?: (risk: { disette: number, penurie: number }) => void,
 *   updateDeaths?: (n: number) => void,
 *   updateSickDeaths?: (n: number) => void,
 *   updateOutbreakDeaths?: (deaths: { waterborne: number, cold: number }) => void,
 *   updateSuicides?: (n: number) => void,
 *   updateHungerStages?: (stages: Record<string, number>) => void,
 *   updateMeals?: (meals: import('../shared/population/HouseMealPolicy.js').MealCount) => void,
 *   updateIllness?: (illness: { physical: { mild: number, severe: number }, mental: { mild: number, severe: number } }) => void,
 *   updatePopulationTotals?: Function,
 *   updateGroupHud?: Function,
 * }} gameUI
 */
export async function syncPopRailHud(gameUI) {
  if (!gameUI) return;

  try {
    const { employment, ...hamlet } = await getHudPopulationSnapshot();
    gameUI.updateFamishedPopulation?.({ fed: hamlet.fedPopulation, disette: hamlet.disettePopulation, penurie: hamlet.penuriePopulation });
    gameUI.updateHungerRisk?.(hamlet.hungerRisk);
    gameUI.updateHungerStages?.(hamlet.hungerStages);
    gameUI.updateMeals?.(hamlet.meals);

    const groups = mapEmploymentGroupsForHud(employment.byGroup, employment.bySkill);
    const workers = workerCountsFromGroups(groups);
    // The workers' head figure is what the per-class worker rows below it add up to, never a count of its own.
    gameUI.updatePopulationTotals?.({ totalPop: hamlet.totalPop, workersCount: Object.values(workers).reduce((sum, count) => sum + count, 0) });

    gameUI.updateGroupHud?.({
      pop: hamlet.popByGroup,
      workers,
      labor: { unemployed: employment.unemployed, unemploymentPercentage: employment.unemploymentPercentage, lack: employment.lack },
      groups,
      causes: hamlet.employmentCauses,
      groupCauses: hamlet.employmentGroupCauses,
    });
  } catch (err) {
    console.warn('[syncPopRailHud] population:', err);
  }

  try {
    const [stored, ground, natureUse] = await Promise.all([getHudResourceSnapshot(), getHudNatureResourceSnapshot({ city: getSessionCity() }), getOrCreateSupplyContext().describeNatureUse()]);
    gameUI.updateResourcesHud?.({
      city: stored.city,
      nature: ground.nature,
      natureCapacity: ground.natureCapacity,
      natureAtStart: ground.natureAtStart,
      natureUse,
      season: SEASON_IDS[TimeManager.getTimeInfo(getSessionGameTime()).seasonIndex],
    });
  } catch (err) {
    console.warn('[syncPopRailHud] resources:', err);
  }

  try {
    // Each cause has its own counter; the end of the game counts them together.
    const byCause = getDeathsByCause();
    gameUI.updateDeaths?.(byCause.famine);
    gameUI.updateSickDeaths?.(byCause.health);
    gameUI.updateOutbreakDeaths?.({ waterborne: byCause.waterborne, cold: byCause.cold });
    gameUI.updateSuicides?.(byCause.suicide);
    gameUI.updateAccidents?.(byCause.accident);
  } catch (err) {
    console.warn('[syncPopRailHud] deaths:', err);
  }

  try {
    gameUI.updateIllness?.(await getOrCreateHousingContext().describeIllness());
  } catch (err) {
    console.warn('[syncPopRailHud] illness:', err);
  }
}

/**
 * @param {object} params
 * @param {object} params.housing — kept for API compat; pop rail uses Dexie aggregates
 * @param {object} [params.employment]
 * @param {object} params.gameUI
 * @param {boolean} [params.includeEmployment=false]
 */
export async function syncSessionHud({
  housing: _housing,
  employment,
  gameUI,
  includeEmployment = false,
}) {
  if (!gameUI) return;

  if (includeEmployment && employment?.getCityEmploymentSummary) {
    await syncPopRailHud(gameUI);
  }

  try {
    gameUI.updateFunds((await getOrCreateAccountingContext().getSpendableFunds()).funds);
  } catch (err) {
    console.warn('[syncSessionHud] treasury:', err);
  }
}
