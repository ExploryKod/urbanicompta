import {
  hasRoadAccess,
  isEligibleWorkplace,
  isLaborSource,
} from './policies/BuildingRolePolicy.js';
import {
  workerPopFromHouse,
} from './policies/LaborPoolPolicy.js';
import { computeHouseholdEmploymentStatus } from '../../../shared/population/computePopulationBreakdown.js';
import {
  allSocialGroups,
  eligibleSectorsForGroup,
  residentialGroupForType,
} from './catalogs/HouseGroupSectorEligibilityPolicy.js';
import { getRequiredSkillForBuilding, isAppointedWorkplace } from './policies/WorkplaceSkillRequirementPolicy.js';
import { employmentShortfallCauses } from './policies/EmploymentShortfallPolicy.js';
import { openPostsOf } from './policies/StaffingPlanPolicy.js';
import { hiredIn } from '../../../shared/building-catalog/siteCrewQueries.js';
import { awayFrom } from '../../../shared/population/ExpeditionPolicy.js';
import { residentsSeekingWork } from '../../../shared/population/workforceQueries.js';

/**
 * The residents of a house out of work. Its explorer on a journey is paid by the city: he is not one of them (a journey whose explorer left the city with his family is only closed the next day).
 */
function unemployedOf(house, seeking, workersByHouseId) {
  const workers = workersByHouseId.get(house.id) ?? 0;
  return computeHouseholdEmploymentStatus({ pop: seeking, workers: seeking > workers ? workers + awayFrom(house) : workers }).unemployed;
}

/** The residents who look for a job and can hold one: an invalid can hold none. */
const seekersOf = (house, invalidsByHouse) => Math.max(0, residentsSeekingWork(house) - (invalidsByHouse.get(house.id) ?? 0));
/** The residents a workplace can hire. */
const hirableOf = (house, invalidsByHouse) => Math.max(0, workerPopFromHouse(house) - (invalidsByHouse.get(house.id) ?? 0));

/** The residents hired in a workplace: its workers, but the founders named to its posts (`appointedFrom`), who are no part of the labour market. */
const hiredAt = ({ worker, appointedFrom }) => worker - Object.values(appointedFrom).reduce((sum, count) => sum + count, 0);

/**
 * Pure read model: city-wide employment summary from building snapshots.
 *
 * A vacancy (`lack`, `need`) is an OPEN post nobody fills: the posts the player closed in the staffing plan are told apart (`closedPostsById`).
 *
 * @param {ReadonlyArray<import('./EmploymentBuildingSnapshot.js').EmploymentBuildingSnapshot>} buildings
 * @param {Map<string, number>} openPosts the open posts of each workplace (`openPostsInHamlet`, worked out hamlet by hamlet)
 * @param {ReadonlyMap<string, number>} invalidsByHouse the residents who can hold no post (`invalidsByHouseOf`, OnLeavePolicy.js)
 * @returns {{
 *   byType: Readonly<Record<string, { buildings: number, workerNeed: number, open: number, workers: number }>>,
 *   closedPostsById: Readonly<Record<string, number>>,
 *   workerPool: number,
 *   totalPopulation: number,
 *   totalAssigned: number,
 *   totalNeed: number,
 *   unemployed: number,
 *   unemploymentPercentage: number,
 *   lack: number,
 *   understaffedBuildingIds: ReadonlyArray<string>,
 *   bySector: Readonly<Record<number, { workerNeed: number, workers: number, need: number }>>,
 *   bySkill: Readonly<Record<string, { workerNeed: number, workers: number, need: number }>>,
 *   byGroup: Readonly<Record<string, { workerPool: number, assigned: number, seeking: number, invalid: number, unemployed: number, unemployedNoRoad: number, poolByLevel: Readonly<Record<number, number>> }>>,
 * }}
 */
export function computeCityEmploymentSummary(buildings, openPosts, invalidsByHouse) {
  if (!(invalidsByHouse instanceof Map)) throw new Error('[employment] the invalids of each house are not told: they would be counted among those out of work');
  /** @type {Record<string, { buildings: number, workerNeed: number, open: number, workers: number }>} */
  const byType = {};
  /** @type {Record<string, number>} */
  const closedPostsById = {};
  let workerPool = 0;
  let totalAssigned = 0;
  let totalNeed = 0;
  let lack = 0;
  /** @type {string[]} */
  const understaffedBuildingIds = [];
  /** @type {Record<number, { workerNeed: number, workers: number, need: number }>} */
  const bySector = {};
  /** @type {Record<string, { workerNeed: number, workers: number, need: number }>} */
  const bySkill = {};

  // Every house's workers, wherever they work — the one tally the city's unemployed count shares with a
  // household's own (HouseholdPublicPayPolicy, HouseResidentsPolicy): never a second, independent count.
  /** @type {Map<string, number>} */
  const workersByHouseId = new Map();
  for (const building of buildings) {
    for (const [houseId, count] of Object.entries(building.workerSources ?? {})) {
      workersByHouseId.set(houseId, (workersByHouseId.get(houseId) ?? 0) + count);
    }
  }

  for (const building of buildings) {
    if (isLaborSource(building) && hasRoadAccess(building)) {
      workerPool += hirableOf(building, invalidsByHouse);
    }

    if (!isEligibleWorkplace(building)) {
      continue;
    }
    // The posts named by appointment (the central bank) are not jobs of the market: they are neither assigned nor vacant in its figures
    // (a closed central bank says so in its own Problèmes tab).
    if (isAppointedWorkplace(building.type)) {
      continue;
    }

    // A founder who holds a post for nothing leaves it as soon as a resident of the trade can take it: the market still offers it.
    const worker = hiredAt(building);
    const need = building.workerNeed || 0;
    const sector = building.sector || 0;

    const open = openPosts.get(building.id);
    if (open === undefined) throw new Error(`[employment] the open posts of ${building.id} (${building.type}) are not told`);
    const vacant = Math.max(0, open - worker);

    totalAssigned += worker;
    totalNeed += need;
    lack += vacant;
    // Closed by the player, which a company that waits for its capital is not.
    if (open < need && !building.waitsForCapital) closedPostsById[building.id] = need - open;

    byType[building.type] ??= { buildings: 0, waiting: 0, workerNeed: 0, open: 0, workers: 0 };
    byType[building.type].buildings += 1;
    if (building.waitsForCapital) byType[building.type].waiting += 1;
    byType[building.type].workerNeed += need;
    byType[building.type].open += open;
    byType[building.type].workers += worker;

    // Nobody at all, not even a founder.
    if (building.worker === 0 && need > 0) {
      understaffedBuildingIds.push(building.id);
    }

    if (!bySector[sector]) {
      bySector[sector] = { workerNeed: 0, workers: 0, need: 0 };
    }
    bySector[sector].workerNeed += need;
    bySector[sector].workers += worker;
    bySector[sector].need += vacant;

    // A construction company's posts are told trade by trade; the player's limit closes the last ones first.
    const skillId = getRequiredSkillForBuilding(building.type);
    let openLeft = open;
    const posts = building.crews?.length > 0
      ? building.crews.map((crew) => ({ skill: crew.skill, need: crew.posts, workers: hiredIn(crew) }))
      : [{ skill: skillId, need, workers: worker }];
    for (const { skill, need: asked, workers } of posts) {
      if (!skill) continue;
      const opened = Math.min(asked, openLeft);
      openLeft -= opened;
      bySkill[skill] ??= { workerNeed: 0, workers: 0, need: 0 };
      bySkill[skill].workerNeed += asked;
      bySkill[skill].workers += workers;
      bySkill[skill].need += Math.max(0, opened - workers);
    }
  }

  // The city's unemployed are the sum of each house's own count — never a city-wide floor, and never
  // filtered by road access: a disconnected house's residents still count (they're just unreachable by a
  // workplace, see workerPool above).
  let totalPopulation = 0;
  let seekingWork = 0;
  let unemployed = 0;
  let unemployedNoRoad = 0;
  for (const building of buildings) {
    if (!isLaborSource(building)) continue;
    // Only the residents who look for a job can be out of work (the administrators do not, see workforceQueries.js; an invalid cannot).
    const seekingHere = seekersOf(building, invalidsByHouse);
    const unemployedHere = unemployedOf(building, seekingHere, workersByHouseId);
    totalPopulation += building.pop;
    seekingWork += seekingHere;
    unemployed += unemployedHere;
    if (!hasRoadAccess(building)) unemployedNoRoad += unemployedHere;
  }
  // The rate of unemployment is over the residents who look for a job, not the whole population: the administrators would dilute it (the classes' own rates are over their workers).
  const unemploymentPercentage = seekingWork > 0 ? Math.round((unemployed / seekingWork) * 100) : 0;

  const byGroup = computeEmploymentByGroup(buildings, workersByHouseId, invalidsByHouse);

  return Object.freeze({
    workerPool,
    totalPopulation,
    totalAssigned,
    totalNeed,
    unemployed,
    unemploymentPercentage,
    lack,
    // Why they are out of work and why posts are empty (worked out for this one hamlet's counts).
    causes: employmentShortfallCauses({ unemployed, unemployedNoRoad, lack }),
    understaffedBuildingIds: Object.freeze([...understaffedBuildingIds]),
    bySector: Object.freeze(bySector),
    bySkill: Object.freeze(bySkill),
    byType: Object.freeze(byType),
    closedPostsById: Object.freeze(closedPostsById),
    byGroup,
  });
}

/**
 * The open posts of the workplaces of ONE hamlet under its staffing plan (a type's limit covers its buildings of that hamlet).
 * @param {ReadonlyArray<import('./EmploymentBuildingSnapshot.js').EmploymentBuildingSnapshot>} buildings
 * @param {ReadonlyArray<import('./policies/StaffingPlanPolicy.js').StaffingRule>} plan
 * @returns {Map<string, number>}
 */
export function openPostsInHamlet(buildings, plan) {
  return openPostsOf(buildings.filter((building) => isEligibleWorkplace(building) && !isAppointedWorkplace(building.type)), plan);
}

/**
 * Per-group breakdown, additive to the global aggregate above — the global formula/semantics stay unchanged.
 * - `workerPool` / `assigned` / `poolByLevel`: the group's pool (the houses a road reaches) and the workers of the sectors open to it; `poolByLevel`
 *   splits the pool by the level of the house it comes from, a house grants a skill from its tier on. They say who could staff a post.
 * - `seeking` / `unemployed` / `unemployedNoRoad`: the group's residents who look for a job, those of them out of work and those whose house no road
 *   connects — tallied house by house exactly like the city's own (`workersByHouseId`), so the classes add up to the city and the rate has the same
 *   denominator.
 *
 * @param {ReadonlyArray<import('./EmploymentBuildingSnapshot.js').EmploymentBuildingSnapshot>} buildings
 * @param {ReadonlyMap<string, number>} workersByHouseId every house's workers, wherever they work
 * @param {ReadonlyMap<string, number>} invalidsByHouse the residents who can hold no post: in none of these figures but `invalid`
 * @returns {Readonly<Record<string, { workerPool: number, assigned: number, seeking: number, invalid: number, unemployed: number, unemployedNoRoad: number, poolByLevel: Readonly<Record<number, number>> }>>}
 */
function computeEmploymentByGroup(buildings, workersByHouseId, invalidsByHouse) {
  /** @type {Record<string, { workerPool: number, assigned: number, seeking: number, invalid: number, unemployed: number, unemployedNoRoad: number, poolByLevel: Record<number, number> }>} */
  const byGroup = {};

  for (const group of allSocialGroups()) {
    const eligibleSectors = new Set(eligibleSectorsForGroup(group));

    let groupWorkerPool = 0;
    let groupAssigned = 0;
    let seeking = 0;
    let invalid = 0;
    let unemployed = 0;
    let unemployedNoRoad = 0;
    /** @type {Record<number, number>} */
    const poolByLevel = {};

    for (const building of buildings) {
      if (isLaborSource(building) && residentialGroupForType(building.type) === group) {
        const seekingHere = seekersOf(building, invalidsByHouse);
        invalid += invalidsByHouse.get(building.id) ?? 0;
        const unemployedHere = unemployedOf(building, seekingHere, workersByHouseId);
        seeking += seekingHere;
        unemployed += unemployedHere;
        if (!hasRoadAccess(building)) unemployedNoRoad += unemployedHere;
      }

      if (
        isLaborSource(building) &&
        hasRoadAccess(building) &&
        residentialGroupForType(building.type) === group
      ) {
        const workers = hirableOf(building, invalidsByHouse);
        groupWorkerPool += workers;
        poolByLevel[building.level] = (poolByLevel[building.level] ?? 0) + workers;
      }

      if (isEligibleWorkplace(building) && eligibleSectors.has(building.sector || 0)) {
        groupAssigned += isAppointedWorkplace(building.type) ? building.worker : hiredAt(building);
      }
    }

    byGroup[group] = {
      workerPool: groupWorkerPool,
      assigned: groupAssigned,
      seeking,
      invalid,
      unemployed,
      unemployedNoRoad,
      poolByLevel: Object.freeze(poolByLevel),
    };
  }

  return Object.freeze(byGroup);
}
