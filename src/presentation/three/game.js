/**
 * Game session facade — interaction + GameLoop API.
 * Context / treasury / tick wiring live in composition/.
 */

import { getAppService } from '../../composition/appServices.js';
import { DEFAULT_SITE_PRIORITY } from '../../shared/construction-catalog/ConstructionSiteCatalog.js';
import { SITES_TAB } from '../dom/admin/work/staffingBoardView.js';
import {
  registerAppService,
  getMultiplayerManager,
  getObjectivesManager,
  getButtonStateManager,
  isEditorMode,
} from '../../composition/sessionShell.js';
import {
  getMissionMapLayoutId,
  takePendingEditorMap,
  setCustomMapLayoutActive,
} from '../../shared/gameplay/customMapLayout.js';
import { loadEditorMapLayout } from '../../contexts/world-layout/application/queries/LoadEditorMapLayout.js';
import { generateNaturePieces, markDepositTiles } from './managers/ResourceManager.js';
import { natureSharesOf } from '../../composition/geographyCatalog.js';
import { landmarkOf } from '../../shared/hamlet-catalog/hamletCatalog.js';
import { CASTLE_SITE_KIND, CASTLE_STAGES } from '../../shared/construction-catalog/CastleCatalog.js';
import { kindOfSite } from '../../shared/construction-catalog/constructionSiteQueries.js';
import { shownAssetOf } from '../../shared/editor-catalog/castleRuin.js';
import { natureAtStartOf } from '../../shared/building-catalog/depositQueries.js';
import { getGroundSurface } from '../../shared/editor-catalog/kenneyPlacementProfile.js';
import { propRecordSpec, propsHoldingRecord } from '../../shared/editor-catalog/naturePropCatalog.js';
import { plotMarkRefusal } from '../../shared/land-catalog/plotLayout.js';
import { PLOT_SQUARE_MAX_SIDE, parsePlotTool } from '../../shared/land-catalog/plotTools.js';
import { readEditorMapDocument } from '../../contexts/world-layout/application/queries/EditorMapDocument.js';
import { applyEditorMapLayoutToCity } from '../../contexts/world-layout/application/services/ApplyEditorMapLayoutToCity.js';
import { createEditorNatureStackLayoutPort } from '../../contexts/world-layout/infrastructure/adapters/presentation/EditorNatureStackLayoutAdapter.js';
import { getEditorMapRepository } from '../../composition/editorMapRepository.js';
import { createScene } from './scene.js';
import { createCity, initializeEditorCityTiles } from './city.js';
import { syncEmploymentAfterBuildingChange } from '../../composition/syncEmploymentAfterBuildingChange.js';
import { hasSupplyLinks, syncSupplyLinksAfterBuildingChange } from '../../composition/syncSupplyLinksAfterBuildingChange.js';
import { isConfirmedBeforeDemolition, previewDemolitionLiquidation } from '../../composition/constructionTreasuryBridge.js';
import { resolveGetTimeInfo } from '../../composition/gameTimeBridge.js';
import { getSharedEventBus } from '../../composition/sharedEventBus.js';
import { PLOTS_CHANGED_EVENT } from '../../composition/createLandContext.js';
import { hamletHoldsSkill, refreshSupplyPlacementIndex } from '../../contexts/supply/infrastructure/presentation/SupplyPlacementIndex.js';
import { ensureGameRuntimeBootstrapped } from '../../composition/ensureGameRuntimeBootstrapped.js';
import { bootGameContexts } from '../../composition/bootGameContexts.js';
import { bootTreasuryHud } from '../../composition/bootTreasuryHud.js';
import { awaitBudgetReady } from '../../composition/budgetReadyGate.js';
import { performReset } from '../dom/boot/ResetGameFlow.js';
import { resolveSelectedCitySize } from '../../composition/resolveCitySize.js';
import { hydrateCityTilesFromRows } from '../../contexts/construction/application/services/HydrateCityTilesFromBuildings.js';
import {
  ensureHamletCatalog,
  getActiveHamletId,
  hamletSlugOf,
  listHamlets,
  parseGameHamletPath,
  getHamlet,
  markHamletNatureSeeded,
  getHamletPlots,
  saveHamletPlots,
  requireActiveHamletId,
} from '../../core/persistence/hamlet/hamletSession.js';
import { HAMLET_ACCESS_CHANGED_EVENT, canTravelToHamlet } from '../../core/persistence/hamlet/hamletAccess.js';
import { runGameTick, settleHudRefresh } from '../../composition/runGameTick.js';
import { createServerMode } from './serverMode.js';
import { DayGivenUp, ServerRefusal } from '../../composition/remoteSimulation.js';
import { onNewsModalClosed, presentIncomingNewsEvents, waitForNewsModalClosed } from '../dom/intelligence/NewsEventModal.js';
import { createAlertCircles } from '../dom/alerts/AlertCircles.js';
import { EVENT_SECONDS } from '../dom/alerts/AlertBoard.js';
import { buildingProblemAlerts, sitesWithoutBuildersAlerts } from '../dom/alerts/buildingProblems.js';
import { cityEventOf } from '../../composition/intelligenceCatalog.js';
import { QUIET_EVENTS_ID, isNewsGroupSilenced } from '../../config/newsGroups.js';
import { gatherReminderFacts, readRentDebts, readWoodMonthsLeft } from '../../composition/reminderFacts.js';
import { stocksStandingIn } from '../../shared/resource-catalog/WildFoodPolicy.js';
import { SEASON_IDS } from '../../shared/time/TimeCalendar.js';
import { getFoundingCamp } from '../../shared/gameplay/foundingCamp.js';
import { remindersFor } from '../../shared/gameplay/reminderCatalog.js';
import { TimeManager } from '../../shared/time/TimeManager.js';
import { staffFigureOf } from '../../shared/building-catalog/staffingFigures.js';
import { BUILDING_KIND_FARM, resolveBuildingKind } from '../../shared/building-identity/BuildingKind.js';
import { formatEuro } from '../../contexts/accounting/presentation/formatMoney.js';
import { bindSessionRuntime, getSessionGameTime } from '../../composition/sessionRuntime.js';
import { syncSessionHud } from '../../composition/syncSessionHud.js';
import { getCumulativeDeaths, getDeathsByCause, recordDeaths, resetCumulativeDeaths } from '../../composition/gameplayMortalityState.js';
import { computeBuildingReach, listPlacedBuildings } from '../../shared/building-catalog/buildingReach.js';
import { chainGapsOf, typesInCity } from '../../shared/building-catalog/chainGapQueries.js';
import { buildingCatalog, getBuildingDefinition, isUndemolishable } from '../../shared/building-catalog/buildingCatalog.js';
import { BUILDING_ASSETS } from './assets/buildingAssets.js';
import { roadGradeOf, roadToolOf, skillToBuildRoad } from '../../shared/building-catalog/roadQueries.js';
import {
  extendRoadRoute,
  isRoadRoutePoint,
  planRoadPaint,
  plotsAlongPath,
  roadLevelsMeet,
  roadPathBetween,
  roadPiecesFrom,
  slopeAxisSides,
  startRoadRoute,
  turnedSides,
} from './placement/roadPaintPlanner.js';
import { resolveFootprint } from '../../shared/asset-footprint/resolveFootprint.js';
import {
  BEHAVIOR_MODE,
  ERASE_SQUARE_MAX_SIDE,
  resolveBehaviorMode,
  shouldReturnToSelectOnEscape,
} from '../../shared/gameplay/behaviorMode.js';
import {
  DEFAULT_TICK_MS,
  clampTickMs,
  msToSpeedLevel,
  speedLevelToDays,
} from '../../shared/gameplay/SimulationDefaults.js';
import { GameLoop } from '../../engine/loop/GameLoop.js';
import { createDayPace } from '../../engine/loop/dayPace.js';
import {
  overOverlay,
  infoObjectOverlay,
  infoObjectCloseBtn,
} from '../dom/shell/nodes.js';
import { closeBuildingInfoOverlay } from '../dom/info/layout/buildingInfoLayout.js';
import { activateSelectToolButton, closeModal } from '../dom/tools/ToolPanel.js';
import { close as closeMobileBuildBar } from '../dom/tools/CompactToolbar.js';
import { close as closeEditorBuildBar } from '../dom/editor/EditorNatureToolbar.js';
import loaderManager from '../dom/shell/LoaderManager.js';
import objectivesTracker, {
  bindObjectivesTrackerDeps,
} from '../dom/onboarding/ObjectivesTracker.js';
import InputManager from './InputManager.js';
import gameUI, {
  bindGameUIDeps,
} from '../dom/shell/GameUI.js';
import {
  playSound,
} from '../audio/SoundPlayer.js';
import { logGameOpened, logPlay } from '../dom/shell/playLog.js';
import { popupManager } from '../dom/shell/PopupManager.js';
import {
  showInsufficientFundsNotification,
  showGenericErrorNotification,
  showChainGapNotification,
  confirmDemolition,
  showDemolitionRefusedNotification,
  showPlacementNeedsNotification,
  buildPopulationDepartureMessage,
  explorerBackText,
  explorerReadyText,
  placeBookedText,
  populationArrivalText,
} from '../dom/shell/BuildingNotifications.js';
import { tellPlayer } from '../dom/alerts/playerMessages.js';
import { setFreeBuildersReader } from '../dom/tools/BuildToolHoverPreview.js';
import { confirmSiteCancellation, showConstructionSite } from '../dom/construction/constructionSiteModal.js';
import { tilesOfSite } from '../../contexts/construction/application/queries/ReadConstructionSite.js';
import { buildingName } from '../dom/shell/CatalogVocabulary.js';
import { SITE_DELIVERED_EVENT } from '../../composition/createGameRuntime.js';
import { presentBuildingInfoSelection } from '../dom/info/presenters/useBuildingInfoSelection.js';
import { buildingPlacementCatalog } from '../../shared/building-catalog/index.js';
import {
  createPlacementGhostSession,
  isPlaceableBuildingTool,
} from './placement/placementGhostSession.js';
import {
  isEditorNatureTool,
  isEditorPlacementTool,
  isEditorTerrainTool,
} from '../../shared/editor-catalog/editorToolIds.js';
import {
  isEditorRiverAsset,
  resolveRiverMountFromRotationStep,
} from '../../shared/editor-catalog/editorKenneyAssetBehavior.js';
import { getKenneyNatureTerrainAdapter } from './adapters/kenney-nature-terrain/KenneyNatureTerrainAdapter.js';
import { getKenneyNaturePropAdapter } from './adapters/kenney-nature-props/KenneyNaturePropAdapter.js';
import {
  isPlacementNudgeArrowKey,
  gridDeltaForArrowKey,
  clampGridTile,
} from './placement/placementKeyboardNudge.js';
import { prefersTouchPlacementFlow } from './touchPlacementInput.js';
import { cityWithoutObstacleAt, roadObstacleAt } from '../../contexts/construction/application/queries/ReadRoadObstacles.js';
import { askRoadObstacles } from '../dom/construction/roadObstaclesModal.js';
import { getEditorStackObjectsAt } from './editor/editorNatureLayout.js';
import { canPlaceBuildingAtTileWithSupplyRules } from '../../composition/canPlaceBuildingAtTileWithSupplyRules.js';
import { isRoadBuildingType } from '../../composition/constructionCatalog.js';
import { createPlacementRotationHud } from './placement/placementRotationHud.js';
import { getSelectableMeshIds, resolveSelectedMeshId } from './meshs/resolveBuildingMesh.js';
import { readHamletClock, writeHamletClock, writeHamletDeaths } from '../../core/persistence/hamlet/hamletClock.js';
import { showTutorialObjective } from '../dom/onboarding/TutorialObjective.js';
import { keepPointingAt } from '../dom/onboarding/tutorialHighlight.js';
import { updateStatusIconTooltip } from '../dom/tools/StatusIconTooltip.js';

/**
 * @param {object | null | undefined} object
 * @returns {string | null}
 */
function resolveEditorStackIdFromObject(object) {
  let current = object ?? null;
  while (current) {
    const stackId = current.userData?.editorStackId;
    if (typeof stackId === 'string' && stackId.length > 0) {
      return stackId;
    }
    current = current.parent ?? null;
  }
  return null;
}

ensureGameRuntimeBootstrapped();

/** Stops the previous game's listener when a new game is created in the same page. */
let stopCityEvents = [];
/** The previous game's circles, taken off the page when a new game is created. */
let alertCircles = null;
let stopCompanyLiquidations = null;
let stopSiteDeliveries = null;
let stopBuildingCollapses = null;
let stopBuildingCollapseFailures = null;
let stopBuildingFires = null;
let stopBuildingFireFailures = null;
let stopCompanyLiquidationFailures = null;
let stopPlotsChanged = null;

/** @param {boolean} foundsHamlet the hamlet begins now: its first day, its treasure and its founders */
export function createGame(gameStore, assetManager, citySize, foundsHamlet) {
  resetCumulativeDeaths();

  let activeToolId = '';
  /** How many times S was pressed for the active tool — see resolveSelectedMeshId. */
  let selectedMeshIndex = 0;

  /** Catalog id actually previewed/placed for the active tool (S-selected mesh). */
  function resolvePlacementBuildingId(toolId = activeToolId) {
    return toolId === activeToolId ? resolveSelectedMeshId(toolId, selectedMeshIndex) : toolId;
  }
  let time = 0;
  let isPause;
  /** @type {{ resumeOnExit: boolean } | null} set while the construction mode pauses the game */
  let constructionPause = null;
  /** The Rust server computes every game's days; the map editor has none. */
  const serverMode = isEditorMode() ? null : createServerMode();
  /** What the server's last day left the turn to act on. */
  let serverDay = null;
  let isOver;
  let infos = {};
  /** @type {GameLoop | null} */
  let gameLoop = null;
  /** @type {ReturnType<typeof createGame> extends infer T ? T : never} */
  let game;

  /**
   * The road tool, in two gestures that show the road before it is laid, each tile with the piece and turn that fit its neighbours:
   * - point by point: a click puts a point, the next ones carry the road on to where they are, and a click on one of the points lays it all;
   * - Cesar III drag (click + hold): the road is an L from where the player pressed to the cursor, laid on release.
   * `active`: the button (or the finger) is down. `route`: the points put so far (null: none). `path`: all that is planned, the stretch to the `cursor` included.
   */
  let roadPaint = {
    active: false,
    anchor: null,
    axis: null,
    /** @type {import('./placement/roadPaintPlanner.js').RoadRoute | null} */
    route: null,
    cursor: null,
    path: [],
    placedCount: 0,
    busy: false,
  };
  const roadPieces = roadPiecesFrom(BUILDING_ASSETS);

  /**
   * The placement gate (footprint, ground, the catalog's limits and requirements) plus the one thing only the road pieces know: on a slope a road goes
   * straight up or down it, never across (a bend, a tee or a side road would leave the ramp over its flank).
   */
  function canPlaceHere(params) {
    const result = canPlaceBuildingAtTileWithSupplyRules(params);
    if (!result.ok || !isRoadBuildingType(params.buildingType)) {
      return result;
    }
    const { tiles } = params.city;
    const here = { x: params.x, y: params.y };
    const slope = tiles[params.x]?.[params.y]?.relief?.slope;
    if (slope) {
      const piece = roadPieces.find((candidate) => candidate.id === params.buildingType);
      if (!piece) {
        throw new Error(`[game] the road "${params.buildingType}" has no roadSides: cannot tell whether it follows a slope`);
      }
      const axis = slopeAxisSides(slope);
      const follows = turnedSides(piece.sides, params.rotationStep ?? 0).every((side) => axis.includes(side));
      if (!follows) {
        return { ...result, ok: false, reason: 'ground_slope_direction' };
      }
    }
    // A road only changes level along a slope: it may not touch a road standing at another height
    const stepsUp = [[0, -1], [1, 0], [0, 1], [-1, 0]].some(([dx, dy]) => {
      const next = { x: params.x + dx, y: params.y + dy };
      const neighbour = tiles[next.x]?.[next.y];
      return neighbour?.buildingId
        && isRoadBuildingType(neighbour.buildingId)
        && !roadLevelsMeet(here, next, tiles[params.x]?.[params.y]?.relief, neighbour.relief);
    });
    return stepsUp ? { ...result, ok: false, reason: 'ground_road_level' } : result;
  }

  /**
   * The same press-and-drag for a house: from where the player pressed to the cursor, as many plots as fit along
   * the L, shown before they are placed and placed on release (a plain click places the one plot).
   */
  let housePaint = {
    active: false,
    anchor: null,
    axis: null,
    path: [],
    busy: false,
  };

  /** Demolition, also Cesar III style: a square from where the player pressed to the cursor, demolished on release. */
  let erasePaint = {
    active: false,
    anchor: null,
    end: null,
    busy: false,
  };

  /** The town hall's land tools (Terrains tab): a square from where the player pressed to the cursor, marked or cleared on release. */
  let plotPaint = {
    active: false,
    anchor: null,
    end: null,
    busy: false,
  };
  /** The tiles the town hall holds for sale, with the use each is reserved for: { x, y, use }. */
  let plots = [];

  /** Touch/tablet: anchor ghost + rotation HUD before confirming placement. */
  let touchPendingPlacement = null;

  /**
   * Touch/tablet: a road or a row of houses / fields was dragged out and the finger has lifted. The plan stays previewed, and the button of the bar below
   * (confirm only: the pieces and their turn are chosen by the plan, there is nothing to turn or to change) lays it. A new drag replaces a row of plots; it
   * carries a road on, as a tap does (`roadPaint.route`).
   */
  let touchPaintPending = false;

  /** The plan waiting to be confirmed is given up (a new drag, another tool, Escape, or it was laid): the bar goes. */
  function dropTouchPaintPending() {
    if (!touchPaintPending) {
      return;
    }
    touchPaintPending = false;
    placementRotationHud?.hide();
  }

  function usesTouchPlacementRotationFlow(toolId) {
    return prefersTouchPlacementFlow()
      && isPlaceableBuildingTool(toolId, buildingPlacementCatalog);
  }

  /** @type {ReturnType<typeof createPlacementRotationHud> | null} */
  let placementRotationHud = null;

  function cancelTouchPendingPlacement() {
    if (!touchPendingPlacement) {
      return;
    }
    touchPendingPlacement = null;
    scene.placementGhost.clear();
    placementRotationHud?.hide();
  }

  /** Drop a pending rotate-confirm if Mode tactile was turned off mid-flow. */
  function discardTouchPendingIfDisabled() {
    if (touchPendingPlacement && !prefersTouchPlacementFlow()) {
      cancelTouchPendingPlacement();
    }
  }

  function beginTouchPendingPlacement(placeX, placeY, toolId) {
    const buildingType = resolvePlacementBuildingId(toolId);
    const gridSize = buildingPlacementCatalog[buildingType]?.gridSize ?? 1;
    const rotationStep = scene.placementGhost?.rotationStep ?? 0;
    touchPendingPlacement = {
      x: placeX,
      y: placeY,
      buildingType,
      toolId,
      rotationStep,
      gridSize,
    };
    scene.placementGhost.anchor(buildingType, placeX, placeY, true, gridSize, {
      rotationStep,
      groundElevation: scene.resolveGroundElevation(placeX, placeY, gridSize, gridSize),
      groundSlope: scene.resolveGroundSlope(placeX, placeY),
    });
    placementRotationHud?.show({
      x: placeX,
      y: placeY,
      gridSize,
      canSelectMesh: getSelectableMeshIds(toolId).length > 0,
    });
  }

  /** Keep a placement / demolition in the city's history; history must never break the game. */
  async function recordBuildingHistory(event, building) {
    try {
      await supply.recordBuildingEvent({ timeInfo: resolveGetTimeInfo()(time), event, building });
    } catch (error) {
      console.warn('[game] Could not record the building event:', error);
    }
  }

  /**
   * The construction buttons the tutorial's current step lets work: the other construction buttons are greyed out (null: nothing is restricted). Every
   * button the build bar creates later takes the same state.
   */
  function applyTutorialAllowedTools(allowed) {
    getButtonStateManager().restrict(allowed, (buttonId) => Boolean(getBuildingDefinition(buttonId)));
  }

  /** Whether the catalog limits how many of that building a hamlet can hold (`maxPerHamlet`). */
  function isLimitedBuilding(buildingType) {
    return getBuildingDefinition(buildingType)?.maxPerHamlet !== undefined;
  }

  /**
   * A building the catalog limits per hamlet (`maxPerHamlet`, the mayor's house: one) has its construction button greyed once the hamlet holds as many as it
   * can, and lit again only when one is destroyed or the hamlet has none (another hamlet, a new game). This reads the city's tiles, every building counted
   * once (a building covers several tiles): it runs only when one of those buildings is placed or demolished, and when the hamlet changes — never every turn.
   */
  function syncLimitedBuildingButtons() {
    const limited = Object.entries(buildingCatalog).filter(([, definition]) => definition.maxPerHamlet !== undefined);
    if (limited.length === 0) return;
    const standing = new Map(limited.map(([type]) => [type, new Set()]));
    for (const column of city?.tiles ?? []) {
      for (const tile of column ?? []) {
        // A building being built counts too
        if (tile?.site) standing.get(tile.site.type)?.add(tile.site.id);
        const instances = standing.get(tile?.buildingId);
        if (!instances) continue;
        if (!tile.instanceId) throw new Error(`[game] a "${tile.buildingId}" stands on a tile with no instanceId: it cannot be counted against maxPerHamlet`);
        instances.add(tile.instanceId);
      }
    }
    const manager = getButtonStateManager();
    for (const [type, definition] of limited) {
      if (standing.get(type).size >= definition.maxPerHamlet) manager.disable(type);
      else manager.enable(type);
    }
  }

  let limitedButtonsHamletId = null;

  /** A hamlet other than the one the buttons were last set for (the first look, a hamlet switch, a load): read what it holds. Otherwise one id comparison. */
  function syncLimitedBuildingButtonsOnHamletChange() {
    const hamletId = requireActiveHamletId();
    if (hamletId === limitedButtonsHamletId) return;
    limitedButtonsHamletId = hamletId;
    syncLimitedBuildingButtons();
  }

  /** The objective of the tutorial's step: its counter, and the buttons of the way to what is left to do, which pulse until it is done. */
  function showTutorialProgress({ progress, justCompleted }) {
    showTutorialObjective({ progress, justCompleted });
    keepPointingAt(progress?.highlight ?? null);
  }

  /**
   * After a placement, the tutorial gives its next instruction if the city has reached it (nothing outside a tutorial game). It is called once employment
   * has been redistributed and the no-work sprites refreshed: it then reads the city as the player sees it, not a new building before it was staffed.
   * It waits for the dépêche already open to be read, so two never stack, and it is not awaited by the placement. A failure shows, it never stops the game.
   */
  async function advanceTutorialAfterPlacement() {
    try {
      await waitForNewsModalClosed();
      const { news, allowed, progress, justCompleted } = await sessionApi.gameplay.advanceTutorial();
      applyTutorialAllowedTools(allowed);
      showTutorialProgress({ progress, justCompleted });
      if (news) await presentIncomingNewsEvents();
    } catch (error) {
      console.error('[game] The tutorial could not advance:', error);
    }
  }

  // Getting past a dépêche is itself progress (the step's counter shows from then on): look at the tutorial as soon as the modal has closed.
  onNewsModalClosed('tutorial', () => {
    void advanceTutorialAfterPlacement();
  });

  async function finalizeBuildingPlacement(placeX, placeY, buildingType, rotationStep = 0) {
    // A road on a slope goes straight up or down it: the player's own turn (R) may not (the drag picks its own pieces, see `canPlaceHere`)
    if (isRoadBuildingType(buildingType)) {
      const check = canPlaceHere({ city, x: placeX, y: placeY, buildingType, assetCatalog: buildingPlacementCatalog, rotationStep });
      if (!check.ok) {
        showGenericErrorNotification(buildingType, check.reason);
        return false;
      }
    }
    const result = await constructionApi.placeBuildingAtTile({
      city,
      x: placeX,
      y: placeY,
      buildingType,
      gameTurn: time,
      placementRotationStep: rotationStep,
      // The editor draws a map: nothing is built there, all of it stands
      immediate: isEditorMode(),
    });

    if (!result.success) {
      if (result.reason === 'in_progress') {
        return false;
      }
      if (result.reason === 'insufficient_funds') {
        showInsufficientFundsNotification(buildingType, result.price || 0);
      } else if (result.reason) {
        showGenericErrorNotification(buildingType, result.reason);
      }
      return false;
    }

    if (result.site) {
      await followOrderedSites([result.instanceId]);
      return true;
    }

    // Paid and written: show the building now, not after the history, the news and the sweep of the whole city below
    await scene.update(city, time, { meshAt: { x: placeX, y: placeY } });
    if (!isRoadBuildingType(buildingType)) {
      playSound('place');
    }
    await recordBuildingHistory('placed', { id: result.instanceId, type: buildingType, x: placeX, y: placeY });

    // In construction mode the building is already drawn (`meshAt` above) and nothing runs: the sweep of the whole city (icons, sprites) waits for the end of the mode
    // (`settlePendingChanges`). A road does not wait: it changes the road icons of the houses around it.
    if (!constructionPause) {
      await scene.update(city, time);
    } else if (isRoadBuildingType(buildingType)) {
      // Paused: the road is drawn already, the icons around it follow in their own time, the player may go on laying roads meanwhile
      roadsWaiting.push({ x: placeX, y: placeY });
      void requestRoadSweep().catch((error) => console.error('[game] the sweep after a road failed', error));
    }
    if (isLimitedBuilding(buildingType)) syncLimitedBuildingButtons();
    if (constructionPause) {
      await noteChangesInConstructionMode([
        { event: 'placed', buildingType, instanceId: result.instanceId, x: placeX, y: placeY },
      ]);
    } else {
      await runSimulationPass(time);
      await syncEmploymentAfterBuildingChange(scene, city, buildingType);
      void advanceTutorialAfterPlacement();
      await syncSupplyLinksAfterBuildingChange({
        supply,
        construction: constructionApi,
        event: 'placed',
        buildingType,
        instanceId: result.instanceId,
        x: placeX,
        y: placeY,
      });
      await refreshPlacementPresentation();
      await syncSessionHud({ housing, employment, gameUI, includeEmployment: true });
    }
    const multiplayerManager = getMultiplayerManager();
    if (multiplayerManager?.isMultiplayer) {
      try {
        await multiplayerManager.placeBuilding(buildingType, placeX, placeY);
      } catch (error) {
        console.warn('[Multiplayer] Erreur envoi bâtiment:', error);
      }
    }
    if (game) {
      game.play();
    }
    return true;
  }

  /** The construction sites of the hamlet as they are now: on their tiles, and as the tint of their ground. */
  let shownSites = [];
  setFreeBuildersReader(() => constructionApi.countFreeBuilders());
  async function showSites() {
    // A house built in the place of a tent shows nothing on the ground: the tent stands there until it is done.
    shownSites = (await constructionApi.stampSites(city)).filter((site) => site.replaces === null);
    const waits = (site) => site.waiting !== null;
    scene.siteTint.show({
      valid: shownSites.filter((site) => !waits(site)).flatMap(tilesOfSite),
      blocked: [],
      area: shownSites.filter(waits).flatMap(tilesOfSite),
    });
    await scene.siteWorks.show(shownSites, { daySeconds: getTickIntervalMs() / 1000 / getDaysPerTick() });
  }

  /** Buildings were ordered: their ground is marked; a circle says which ones have nobody to build them (sitesWithoutBuildersAlerts). */
  async function followOrderedSites(ids) {
    await showSites();
    playSound('place');
    const ordered = shownSites.filter((site) => ids.includes(site.id));
    if (ordered.some((site) => isLimitedBuilding(site.type))) syncLimitedBuildingButtons();
    await refreshPlacementPresentation();
    await syncSessionHud({ housing, employment, gameUI });
    // The tutorial counts what is ordered, and says what the site waits for: builders, or the time to run
    void advanceTutorialAfterPlacement();
    if (game) game.play();
  }

  /** The player asks about a site: what it lacks, and what to do with it. */
  async function openSite(id) {
    const site = (await constructionApi.listSites()).find((one) => one.id === id);
    if (!site) throw new Error(`[game] the tile names a construction site that is not in the hamlet: ${id}`);
    const canKeep = kindOfSite(site) === CASTLE_SITE_KIND && (await constructionApi.castle.describe()).stage === 0;
    const asked = await showConstructionSite(site, await constructionApi.countFreeBuilders(), { canKeep });
    // (a site finished while the player was reading takes neither: its building stands)
    if (asked === 'first') await constructionApi.setSitePriority({ id, priority: site.priority === 1 ? DEFAULT_SITE_PRIORITY : 1 });
    if (asked === 'company') await constructionApi.setSiteCompany({ id, withCompany: !site.withCompany });
    if (asked === 'all') getAppService('workSectionPresenter').open(SITES_TAB);
    if (asked === 'diggers') getAppService('workSectionPresenter').open(employment.getStaffingTab(getFoundingCamp().buildingType));
    if (asked === 'keep') await getAppService('castleChoice').keep();
    if (asked === 'cancel') await cancelSites([id]);
  }

  /** @param {ReadonlyArray<string>} ids */
  async function cancelSites(ids) {
    const sites = (await constructionApi.listSites()).filter((site) => ids.includes(site.id));
    if (sites.length === 0 || !(await confirmSiteCancellation(sites))) return;
    await giveUpSites(sites);
  }

  /** The player has agreed to lose these sites. @param {ReadonlyArray<{ id: string, type: string }>} sites */
  async function giveUpSites(sites) {
    for (const { id } of sites) {
      // (a site may have been finished while the player was reading)
      if ((await constructionApi.listSites()).some((site) => site.id === id)) await constructionApi.cancelSite({ city, id, turn: time });
    }
    playSound('demolish');
    if (sites.some((site) => isLimitedBuilding(site.type))) syncLimitedBuildingButtons();
    await showSitesGivenUp();
  }

  /** Sites are gone: their ground, the HUD and the tutorial follow. */
  async function showSitesGivenUp() {
    await showSites();
    await refreshPlacementPresentation();
    await syncSessionHud({ housing, employment, gameUI });
    void advanceTutorialAfterPlacement();
  }

  /** The city's events being written: the database must not go before they are (`settle`). */
  let cityEventWrites = Promise.resolve();

  /**
   * Tells what happened in the city: written for the Archives, and shown by a circle unless the map already shows it or the player has turned that kind off.
   * @param {string} kind (CityEventCatalog.js) @param {string} text @param {ReadonlyArray<{ instanceId: string, type: string }>} [buildings] the ones it speaks of that still stand
   */
  function tellCityEvent(kind, text, buildings = []) {
    const { label, icon, tone, circle, pressing, quiet, sound } = cityEventOf(kind);
    const turn = getSessionGameTime();
    cityEventWrites = cityEventWrites
      .then(() => sessionApi.intelligence.recordCityEvent({ kind, text, buildings, turn }))
      .catch((error) => console.error('[game] An event of the city could not be written:', error));
    if (quiet && isNewsGroupSilenced(QUIET_EVENTS_ID)) return;
    playSound(sound);
    if (!circle) return;
    alertCircles.addEvent({ id: `event-${kind}`, title: label, icon, tone, pressing, seconds: pressing ? null : EVENT_SECONDS, line: { text, buildings } });
  }

  /** The buildings whose site is finished, one after the other: the map, the jobs, the links and the HUD follow as after a placement. */
  let deliveries = Promise.resolve();
  async function onSiteDelivered({ instanceId, buildingType, x, y, replaced, dismantled }) {
    await scene.update(city, time, { meshAt: { x, y } });
    await showSites();
    if (dismantled) {
      tellCityEvent('siteDelivered', `Chantier terminé : ${buildingName(buildingType)}, déconstruit. Ses pierres et ses poutres attendent vos autres chantiers.`);
      await refreshPlacementPresentation();
      return;
    }
    if (replaced) {
      tellCityEvent('siteDelivered', `Une tente est devenue une maison : ${buildingName(buildingType)}.`, [{ instanceId, type: buildingType }]);
      if (constructionPause) return;
      await syncEmploymentAfterBuildingChange(scene, city, buildingType);
      await refreshPlacementPresentation();
      await syncSessionHud({ housing, employment, gameUI, includeEmployment: true });
      return;
    }
    await recordBuildingHistory('placed', { id: instanceId, type: buildingType, x, y });
    tellCityEvent('siteDelivered', `Chantier terminé : ${buildingName(buildingType)}.`, [{ instanceId, type: buildingType }]);
    if (isLimitedBuilding(buildingType)) syncLimitedBuildingButtons();
    if (constructionPause) {
      await noteChangesInConstructionMode([{ event: 'placed', buildingType, instanceId, x, y }]);
    } else {
      await syncEmploymentAfterBuildingChange(scene, city, buildingType);
      void advanceTutorialAfterPlacement();
      await syncSupplyLinksAfterBuildingChange({ supply, construction: constructionApi, event: 'placed', buildingType, instanceId, x, y });
      await refreshPlacementPresentation();
      await syncSessionHud({ housing, employment, gameUI, includeEmployment: true });
    }
    const multiplayerManager = getMultiplayerManager();
    if (multiplayerManager?.isMultiplayer) await multiplayerManager.placeBuilding(buildingType, x, y);
  }

  function getTickIntervalMs() {
    // Clamped to the sane range, not snapped to one of the 13 ladder steps: the Settings panel's
    // "secondes entre chaque tour" field wants a precise value, not the nearest preset.
    const raw = parseFloat(localStorage.getItem('speed'));
    return clampTickMs(Number.isFinite(raw) ? raw : DEFAULT_TICK_MS);
  }

  /** Simulated days to batch-advance on the next tick fire — see SPEED_LEVELS_DAYS. */
  function getDaysPerTick() {
    return speedLevelToDays(msToSpeedLevel(getTickIntervalMs()));
  }

  localStorage.setItem('speed', String(DEFAULT_TICK_MS));

  registerAppService('gameUI', gameUI);
  // What happens in the city on its own: a circle tells it, the Archives keep it (tellCityEvent)
  for (const stop of stopCityEvents) stop();
  stopCityEvents = Object.entries({
    'housing.populationDeparted': (event) => tellCityEvent('departure', buildPopulationDepartureMessage(event), event.buildings),
    'housing.populationArrived': (event) => tellCityEvent('arrival', populationArrivalText(event), event.buildings),
    'housing.placeBooked': (event) => tellCityEvent('booking', placeBookedText(event), event.buildings),
    'housing.explorerReady': (event) => tellCityEvent('explorerReady', explorerReadyText(event), event.buildings),
    'housing.explorerBack': (event) => tellCityEvent('explorerBack', explorerBackText(event), event.buildings),
    'construction.castleStage': ({ stage, days }) => tellCityEvent('castleStage', `Palier ${stage} sur ${CASTLE_STAGES.count} : ${days} jours de vivres et d’eau pour toute la ville, de la pierre et du bois pour vos chantiers.${stage === CASTLE_STAGES.count ? ' Il ne reste rien à fouiller : vos fouilleurs sont libres.' : ''}`),
    'gameplay.fireStarted': ({ name, from, instanceId, buildingType }) => tellCityEvent('fireStarted', from === null ? `${name} a pris feu.` : `${name} a pris feu, venu de : ${from}.`, [{ instanceId, type: buildingType }]),
    'gameplay.fireOut': ({ name, instanceId, buildingType }) => tellCityEvent('fireOut', `Le feu est éteint : ${name}.`, [{ instanceId, type: buildingType }]),
    'gameplay.disasterStruck': ({ name, description, cost }) => tellCityEvent('disaster', `${name} : une maison détruite. ${description} Réparation : ${formatEuro(cost)}.`),
  }).map(([type, tell]) => getSharedEventBus().subscribe(type, tell));
  // A company liquidated for its debts: the map follows (see onCompanyLiquidated)
  stopCompanyLiquidations?.();
  stopCompanyLiquidations = getSharedEventBus().subscribe('gameplay.companyLiquidated', (event) => {
    onCompanyLiquidated(event).catch((error) => console.error('[game] The screen could not follow a liquidated company:', error));
  });
  // A construction site is finished: its building shows and starts to live (see onSiteDelivered)
  stopSiteDeliveries?.();
  stopSiteDeliveries = getSharedEventBus().subscribe(SITE_DELIVERED_EVENT, (event) => {
    deliveries = deliveries.then(() => onSiteDelivered(event)).catch((error) => console.error('[game] The screen could not follow a finished site:', error));
  });
  // A building that collapsed for want of upkeep: the map follows, and the player is told who died (see onBuildingCollapsed)
  stopBuildingCollapses?.();
  stopBuildingCollapses = getSharedEventBus().subscribe('gameplay.buildingCollapsed', (event) => {
    onBuildingCollapsed(event).catch((error) => console.error('[game] The screen could not follow a collapsed building:', error));
  });
  stopBuildingFires?.();
  stopBuildingFires = getSharedEventBus().subscribe('gameplay.buildingBurnt', (event) => {
    onBuildingBurnt(event).catch((error) => console.error('[game] The screen could not follow a building lost to a fire:', error));
  });
  stopBuildingFireFailures?.();
  stopBuildingFireFailures = getSharedEventBus().subscribe('gameplay.buildingBurntFailed', (failure) => {
    tellPlayer('error', `${failure.name} a brûlé mais n'a pas pu être retiré de la carte : ${failure.reason}. Nouvel essai demain.`);
  });
  stopBuildingCollapseFailures?.();
  stopBuildingCollapseFailures = getSharedEventBus().subscribe('gameplay.buildingCollapseFailed', (failure) => {
    tellPlayer('error', `${failure.name} devait disparaître faute d'entretien mais n'a pas pu être démoli : ${failure.reason}. Nouvel essai le mois prochain.`);
  });
  // A company that could not be liquidated stays, and the player is told (it is tried again next month)
  stopCompanyLiquidationFailures?.();
  stopCompanyLiquidationFailures = getSharedEventBus().subscribe('gameplay.companyLiquidationFailed', (failure) => {
    tellPlayer('error', `${failure.name} est en faillite mais n'a pas pu être liquidée : ${failure.reason}. Nouvel essai le mois prochain.`);
  });
  gameUI.updateTimeDisplay(time);

  // The contexts first: the accounting is a singleton wired (labour market, selling prices) by this call, so nothing
  // may ask for it before.
  const {
    parcels,
    supply,
    housing,
    employment,
    gameplay,
    construction,
    accounting,
    trade,
    land,
    sessionApi,
    runtime,
  } = bootGameContexts();
  bootTreasuryHud({
    gameUI,
    freshGame: foundsHamlet,
    // The hamlet is found again at the day it was left; one that begins starts in the spring.
    restoreClock: async () => {
      const hamletId = requireActiveHamletId();
      if (foundsHamlet) await writeHamletClock(hamletId, TimeManager.foundingTurn());
      const clock = await readHamletClock(hamletId);
      time = clock.turn;
      for (const [cause, count] of Object.entries(clock.deaths)) recordDeaths(count, cause);
      gameUI.updateTimeDisplay(time);
      logGameOpened({ fresh: foundsHamlet, date: () => `day ${time}, ${TimeManager.formatTime(time)}` });
    },
  });
  const { construction: constructionApi } = sessionApi;
  // A company bought some of the land for sale: the map takes the plots as the hamlet keeps them now (the owned ones turn dark green)
  stopPlotsChanged?.();
  stopPlotsChanged = getSharedEventBus().subscribe(PLOTS_CHANGED_EVENT, () => {
    loadPlots().catch((error) => console.error('[game] The plots could not be drawn again:', error));
  });
  const {
    isRoadBuildingType,
    listRoadPaintCells,
    canPlaceBuildingAtTile,
  } = constructionApi;

  function getPlacementRotationStep() {
    return scene.placementGhost?.rotationStep ?? 0;
  }

  function getEditorStackMountOptions() {
    const step = getPlacementRotationStep();
    if (!isEditorRiverAsset(activeToolId)) {
      return { mountMode: 'surface', faceDirection: 'north', rotationStep: step };
    }
    const resolved = resolveRiverMountFromRotationStep(step);
    return {
      mountMode: resolved.mountMode,
      faceDirection: resolved.faceDirection,
      rotationStep: step,
    };
  }

  function getPlacementRotationY() {
    if (isEditorRiverAsset(activeToolId)) {
      const { surfaceRotationStep } = resolveRiverMountFromRotationStep(getPlacementRotationStep());
      return surfaceRotationStep * (Math.PI / 2);
    }
    return getPlacementRotationStep() * (Math.PI / 2);
  }

  /** Build behavior: playable buildings + editor terrain/props (ghost, R rotation, placement). */
  function isActivePlacementTool(toolId = activeToolId) {
    return isEditorPlacementTool(toolId)
      || isPlaceableBuildingTool(toolId, buildingPlacementCatalog);
  }

  const behaviorModeOptions = { isPlacementTool: isActivePlacementTool };

  function resolveActiveBehaviorMode(toolId = activeToolId) {
    return resolveBehaviorMode(toolId, behaviorModeOptions);
  }

  bindObjectivesTrackerDeps({
    accounting: sessionApi.accounting,
    getObjectivesManager,
    getButtonStateManager,
    registerAppService,
  });

  const scene = createScene(gameStore, assetManager, {
    parcels,
    supply,
    housing,
    construction,
    employment,
    resetProcessTurnBudget: () => accounting.resetProcessTurnBudget(),
    listLiquidationThreats: () => accounting.listLiquidationThreats(),
    gameUI,
    popupManager,
  });
  const city = createCity(resolveSelectedCitySize(citySize));
  let isTraveling = false;
  /** The hamlet's scene being built, once per page. */
  let hamletSceneGate = Promise.resolve();
  /** Why the first load of the hamlet's scene failed (null while it loads or once it has loaded): no day may be simulated on a scene that does not exist. */
  let sceneLoadError = null;

  /** The founders are there on the first day: their camp stands on the map, and they live in it. */
  async function foundTheCamp() {
    const camp = getFoundingCamp();
    const { instanceId, x, y } = await constructionApi.foundCamp({ city, camp, gameTurn: time });
    await housing.settleFounders({ houseId: instanceId, count: camp.founders, turn: time });
    await recordBuildingHistory('placed', { id: instanceId, type: camp.buildingType, x, y });
  }

  /** @param {{ foundsCamp?: boolean }} [options] `foundsCamp`: the first scene of a new game, which starts with the founders' camp */
  async function loadActiveHamletScene({ foundsCamp = false } = {}) {
    await loaderManager.step('hamlet');
    if (!getActiveHamletId()) {
      await ensureHamletCatalog({ requestedId: parseGameHamletPath(window.location.pathname) });
    }
    // The staffing plan is the hamlet's own (set from the work panel while in it): read it in as the page opens on it.
    await employment.loadStaffingPlan(requireActiveHamletId());
    const activeChip = document.getElementById('game-active-hamlet');
    const activeHamlet = (await listHamlets()).find((h) => h.id === getActiveHamletId());
    if (activeChip && activeHamlet) {
      activeChip.textContent = activeHamlet.name;
      activeChip.title = `Hameau actif : ${activeHamlet.name}`;
      activeChip.hidden = false;
    }
    const rows = await constructionApi.listAllBuildingRows();
    await loaderManager.step('rows');
    const mapLayoutId = getMissionMapLayoutId();
    const hamlet = await getHamlet(getActiveHamletId());
    // Nothing on the grid is decor: every tree, rock or flower is a piece of the map (a prop with its coordinates) AND a record of the hamlet that says what it
    // holds. The records are what the hamlet keeps: a piece stands while its record does (one cleared is gone for good, with what it held). The first load of a
    // hamlet gives each piece its record: those of the map file, or the pieces generated at random for a new hamlet.
    const isNatureRecord = (row) => row.category === 'nature';
    const pieceOfRecord = (row) => {
      if (!row.piece) {
        throw new Error(`[game] the record "${row.name}" of nature at (${row.x}, ${row.y}) has no piece of the map: it cannot stand on the grid`);
      }
      return {
        id: `nature-${row.instanceId ?? row.id}`,
        assetId: shownAssetOf(row),
        x: row.x,
        y: row.y,
        rotationY: row.piece.rotationY,
        baseLocalY: row.piece.baseLocalY,
        parentId: null,
        anchor: 'terrain',
      };
    };
    /** The pieces that have no record yet: { piece, type, stocks } */
    let natureToSeed = [];
    /** Whether this hamlet is a new one whose nature is generated at random. */
    let generatesNature = false;
    let hydrateEditorLayout = false;

    if (mapLayoutId) {
      setCustomMapLayoutActive(true);
      const layout = await loadEditorMapLayout(getEditorMapRepository(), mapLayoutId);
      if (city.size !== layout.citySize) {
        throw new Error(
          `City size ${city.size} does not match custom map ${layout.citySize}`
        );
      }
      const groundPieces = layout.stackObjects.filter((piece) => propRecordSpec(piece.assetId) === null);
      let naturePieces;
      if (hamlet?.natureSeeded) {
        naturePieces = rows.filter(isNatureRecord).map(pieceOfRecord);
      } else {
        natureToSeed = propsHoldingRecord(layout.stackObjects);
        naturePieces = natureToSeed.map(({ piece }) => piece);
      }
      applyEditorMapLayoutToCity(city, { ...layout, stackObjects: [...groundPieces, ...naturePieces] }, createEditorNatureStackLayoutPort());
      hydrateEditorLayout = true;
    } else if (isEditorMode()) {
      const editorMap = takePendingEditorMap();
      if (editorMap) {
        // The map the player chose in the editor menu: the editor opens on it, as on a mission's map
        applyEditorMapLayoutToCity(city, readEditorMapDocument(editorMap), createEditorNatureStackLayoutPort());
        hydrateEditorLayout = true;
      } else {
        initializeEditorCityTiles(city);
      }
    } else {
      // What the game holds must stand on the map it is drawn on: said by name here, not found later as a hole in the grid.
      for (const row of rows) {
        const x = row.anchorX ?? row.x;
        const y = row.anchorY ?? row.y;
        // (a row with no position is not on the map: hydrateCityTilesFromRows leaves it out too)
        if (typeof x === 'number' && typeof y === 'number' && !city.tiles[x]?.[y]) {
          throw new Error(`[game] "${row.name ?? row.type}" (${row.type}) is at (${x}, ${y}), outside the ${city.size} x ${city.size} map of this game`);
        }
      }
      // Buildings stamp the grid; the nature does not (it is pieces of the map, below)
      hydrateCityTilesFromRows(city, rows.filter((row) => !isNatureRecord(row)), buildingPlacementCatalog);
      let naturePieces;
      if (hamlet?.natureSeeded) {
        naturePieces = rows.filter(isNatureRecord).map(pieceOfRecord);
      } else if (rows.length === 0) {
        generatesNature = true;
        natureToSeed = generateNaturePieces(city, natureSharesOf(hamletSlugOf(getActiveHamletId())), landmarkOf(hamletSlugOf(getActiveHamletId())));
        naturePieces = natureToSeed.map(({ piece }) => piece);
      } else {
        naturePieces = [];
      }
      const stackPort = createEditorNatureStackLayoutPort();
      stackPort.resetStackObjects();
      stackPort.importStackObjects(naturePieces);
      // What stands on a tile is read once, here: a tree or a rock is in the way of a building
      for (const { x, y, assetId } of naturePieces) {
        if (!city.tiles[x]?.[y]) {
          throw new Error(`[game] the piece of nature "${assetId}" is at (${x}, ${y}), outside the ${city.size} x ${city.size} map of this game`);
        }
        city.tiles[x][y].relief = getGroundSurface(naturePieces, x, y, city.tiles[x][y].terrainId);
      }
    }
    // The records of the pieces: what each is and what it holds (the kind the lumberjacks or the quarries look for); the picture is the piece itself
    for (const [at, { piece, type, stocks }] of natureToSeed.entries()) {
      await loaderManager.step('nature', { done: at, total: natureToSeed.length });
      const placed = await constructionApi.placeBuildingRecord({
        name: `${piece.assetId}-${piece.x}-${piece.y}`,
        type,
        category: 'nature',
        x: piece.x,
        y: piece.y,
        pop: 0,
        // (in winter a bush has no berries: they come back in their season)
        stocks: stocksStandingIn(stocks, SEASON_IDS[TimeManager.getTimeInfo(time).seasonIndex]),
        maxStocks: { ...stocks },
        roads: 0,
        price: 0,
        isBuilding: false,
        piece: { assetId: piece.assetId, rotationY: piece.rotationY, baseLocalY: piece.baseLocalY },
      });
      if (!placed?.success) {
        throw new Error(`[game] the piece of the map "${piece.assetId}" at (${piece.x}, ${piece.y}) could not be given its record: ${placed?.error ?? 'refused'}`);
      }
    }
    if (generatesNature) {
      markDepositTiles(city);
    }
    // (the tag reaches the dev log: `pnpm console:tag seed`)
    const recordsAfter = (await constructionApi.listAllBuildingRows()).filter(isNatureRecord);
    console.info(`[seed] hamlet ${getActiveHamletId()}: seeded=${Boolean(hamlet?.natureSeeded)} generated=${generatesNature} toSeed=${natureToSeed.length} natureRecords=${recordsAfter.length} rows=${rows.length}`);

    // (the starter city already has its administrators)
    if (foundsCamp && !rows.some((row) => row.type === getFoundingCamp().buildingType)) {
      await loaderManager.step('camp');
      await foundTheCamp();
    }

    await loaderManager.step('scene');
    await scene.initialize(city, { hydrateEditorLayout, onPiece: (done, total) => loaderManager.step('pieces', { done, total }) });
    if (import.meta.env.DEV) Object.assign(window, { __scene: scene, __city: city });
    if (generatesNature || (mapLayoutId && !hamlet?.natureSeeded)) {
      await markHamletNatureSeeded(getActiveHamletId(), natureAtStartOf(recordsAfter));
    }
    await loaderManager.step('buildings');
    await scene.update(city, time);
    // The editor draws a map, it holds no land for sale
    if (!isEditorMode()) {
      await loaderManager.step('plots');
      await loadPlots();
      await showSites();
    }
  }

  /**
   * Leaves for another hamlet, which stands at its own day: the page opens again on it, so nothing of this one (its day, its journal, its figures, the server's copy) is
   * left in memory. This hamlet stays as it is until the player comes back.
   * @param {string} hamletId
   */
  async function travelToHamlet(hamletId) {
    if (!hamletId || hamletId === getActiveHamletId() || isTraveling) {
      return false;
    }
    if (!(await canTravelToHamlet(hamletId))) {
      return false;
    }
    isTraveling = true;
    const wasPaused = Boolean(isPause);
    try {
      await loaderManager.open('travel', 'constructions');
      // What was built in construction mode belongs to the hamlet being left: it is digested before leaving.
      await settlePendingChanges();
      game.pause();
      await loaderManager.step('day');
      await game.settle();
      await loaderManager.step('road');
      window.location.assign(`/game/${hamletId}`);
      return true;
    } catch (error) {
      console.error('[Game] travelToHamlet failed:', error);
      tellPlayer('error', 'Le voyage vers l’autre hameau a échoué. Merci de réessayer.');
      loaderManager.hide();
      isTraveling = false;
      if (!wasPaused) game.play();
      return false;
    }
  }

  /** S / HUD button while a touch placement is pending: re-anchor the ghost on the next mesh. */
  function selectMeshForPendingPlacement() {
    if (!touchPendingPlacement) {
      return;
    }
    const { x, y, toolId, rotationStep } = touchPendingPlacement;
    if (getSelectableMeshIds(toolId).length === 0) {
      return;
    }
    selectedMeshIndex += 1;
    const buildingType = resolvePlacementBuildingId(toolId);
    const gridSize = buildingPlacementCatalog[buildingType]?.gridSize ?? 1;
    touchPendingPlacement.buildingType = buildingType;
    touchPendingPlacement.gridSize = gridSize;
    scene.placementGhost.anchor(buildingType, x, y, true, gridSize, {
      rotationStep,
      groundElevation: scene.resolveGroundElevation(x, y, gridSize, gridSize),
      groundSlope: scene.resolveGroundSlope(x, y),
    });
  }

  placementRotationHud = createPlacementRotationHud({
    getCamera: () => scene.camera?.camera ?? null,
    getCanvas: () => scene.domElement ?? document.querySelector('canvas'),
    onRotate: () => {
      if (!touchPendingPlacement) {
        return;
      }
      scene.placementGhost.rotateStep();
      touchPendingPlacement.rotationStep = scene.placementGhost.rotationStep;
    },
    onSelectMesh: () => selectMeshForPendingPlacement(),
    // Nothing is built: the ghost, or the dragged plan, goes, and so does the tool (back to the hand, as Escape does), or the next touch on the map would
    // put the same building in front of the player again
    onCancel: () => {
      cancelRoadPaint();
      cancelHousePaint();
      cancelTouchPendingPlacement();
      scene.onEnterSelectMode?.();
    },
    onConfirm: async () => {
      if (touchPaintPending) {
        // The plan is laid, which puts the bar away; a road given up keeps its points and its bar
        if (roadPaint.route) await layRoadRoute();
        else await commitHousePaint();
        return;
      }
      await confirmTouchPlacement();
    },
  });

  /** The ghost that was waiting is built, with the shape and the turn it was given. */
  async function confirmTouchPlacement() {
    if (!touchPendingPlacement) {
      return;
    }
    const { x, y, buildingType, rotationStep, gridSize } = touchPendingPlacement;
    touchPendingPlacement = null;
    placementRotationHud?.hide();
    scene.placementGhost.clear();
    const placed = await finalizeBuildingPlacement(x, y, buildingType, rotationStep);
    if (placed) {
      placementGhostSession.suppressGhostAtFootprint(x, y, gridSize);
    } else {
      placementGhostSession.sync(scene.focusedObject);
    }
  }

  /**
   * Before placing: what the building under the ghost WOULD reach, lit as in range mode — so the
   * spot is judged before paying. Recomputed only when the ghost's type, spot or footprint changes.
   */
  let lastReachPreviewKey = null;
  function showReachOfGhost(preview) {
    if (!preview || isEditorMode() || !getBuildingDefinition(preview.type)?.resourceRoles?.length) {
      if (lastReachPreviewKey !== null) scene.reachOverlay.clear();
      lastReachPreviewKey = null;
      return;
    }
    const key = `${preview.type}|${preview.x}|${preview.y}|${preview.width}|${preview.height}`;
    if (key === lastReachPreviewKey) return;
    lastReachPreviewKey = key;
    const { buildings, roadTiles } = listPlacedBuildings(city);
    const tiles = [];
    for (let dx = 0; dx < preview.width; dx += 1) {
      for (let dy = 0; dy < preview.height; dy += 1) tiles.push({ x: preview.x + dx, y: preview.y + dy });
    }
    const origin = { instanceId: '__ghost__', type: preview.type, x: preview.x, y: preview.y, tiles };
    scene.reachOverlay.show(computeBuildingReach(origin, buildings, roadTiles));
  }

  const placementGhostSession = createPlacementGhostSession({
    getGhost: () => scene.placementGhost,
    getCity: () => city,
    getActiveToolId: () => activeToolId,
    getEffectiveAssetId: () => resolvePlacementBuildingId(),
    assetCatalog: buildingPlacementCatalog,
    isPlaceableTool: (toolId) => isActivePlacementTool(toolId),
    getFocusedObject: () => scene.focusedObject,
    onReachPreview: (preview) => showReachOfGhost(preview),
    canPlaceBuildingAtTile: (params) => {
      if (isEditorPlacementTool(params.buildingType)) {
        const preview = scene.resolveEditorGhostPlacementPreview?.(
          params.x,
          params.y,
          scene.focusedObject,
          params.buildingType,
          params.rotationStep ?? 0
        );
        return {
          ok: preview?.ok ?? false,
          gridSize: 1,
          footprintWidth: 1,
          footprintHeight: 1,
        };
      }
      // The same gate as the placement itself (footprint, then the catalog's limits and requirements): blue says the click will place, red that it will not
      if (isRoadBuildingType(params.buildingType) && roadObstacleAt(params.city, params)) {
        // A road goes through what the player agrees to lose: the building there does not stop it
        return canPlaceHere({ ...params, city: cityWithoutObstacleAt(params.city, params) });
      }
      return canPlaceHere(params);
    },
    getGroundElevation: (x, y, width, depth) => scene.resolveGroundElevation(x, y, width, depth),
    getGroundSlope: (x, y) => scene.resolveGroundSlope(x, y),
    getPlacementAnchorLocalY: (x, y) => {
      if (!isEditorPlacementTool(activeToolId)) {
        return null;
      }
      return scene.resolveEditorPlacementAnchorLocalY?.(
        x,
        y,
        scene.focusedObject,
        activeToolId
      ) ?? null;
    },
    getEditorGhostPreview: (x, y, rotationStep) => {
      if (!isEditorPlacementTool(activeToolId)) {
        return null;
      }
      return scene.resolveEditorGhostPlacementPreview?.(
        x,
        y,
        scene.focusedObject,
        activeToolId,
        rotationStep
      ) ?? null;
    },
  });

  // The circles of alert: the reminders (the rules of the catalog, read against the hamlet each time it changes: a placement, a demolition, a day), the problems of the buildings as
  // the map finds them, and what has just happened (tellCityEvent).
  alertCircles?.destroy();
  alertCircles = createAlertCircles(document.getElementById('alert-circles'), {
    isPaused: () => isPause,
    stands: (instanceId) => scene.hasBuilding(instanceId),
    goToBuilding: (instanceId) => scene.lookAtBuilding(instanceId),
  });
  registerAppService('alertCircles', alertCircles);
  /** The reminders of the last reading. @type {ReturnType<typeof remindersFor>} */
  let reminders = [];
  /** The construction sites nobody can be sent to, at the last reading. @type {ReturnType<typeof sitesWithoutBuildersAlerts>} */
  let stuckSites = [];

  async function readStuckSites() {
    const sites = await constructionApi.listSites();
    const able = await Promise.all(sites.map((site) => constructionApi.canWorkOnSite(site)));
    return sitesWithoutBuildersAlerts(sites.filter((_, at) => !able[at]), await constructionApi.countFreeBuilders());
  }

  /** Until the opening is over (the dépêches that guide the player), the circles say nothing. */
  function showProblems() {
    if (isEditorMode() || !openingOver) return;
    alertCircles.setProblems([
      ...reminders.map(({ id, title, icon, text }) => ({ id: `reminder-${id}`, title, icon, tone: 'warning', pressing: false, count: 1, lines: [{ text }] })),
      ...stuckSites,
      ...buildingProblemAlerts(scene.listBuildingAlerts()),
    ]);
  }

  /** The rents owed change once a month, with the settlement, and the wood left goes down slowly: read once a month, not at every refresh. */
  let monthReading = { month: null, rentDebts: { debtors: 0, total: 0 }, woodMonthsLeft: null };
  /** The game's opening (the dépêches that guide the player) is over: until then the circles say nothing, the dépêches do the talking. */
  let openingOver = false;

  async function refreshHudReminders() {
    if (isEditorMode()) return;
    const month = Math.floor(time / TimeManager.DAYS_PER_MONTH);
    if (monthReading.month !== month) {
      monthReading = { month, rentDebts: await readRentDebts(), woodMonthsLeft: await readWoodMonthsLeft() };
    }
    const { rentDebts, woodMonthsLeft } = monthReading;
    const facts = await gatherReminderFacts({ city, rentDebts, woodMonthsLeft, activeToolId, openingOver });
    reminders = remindersFor(facts, { euro: formatEuro });
    stuckSites = await readStuckSites();
    showProblems();
  }
  awaitBudgetReady().then(() => {
    openingOver = true;
    return refreshHudReminders();
  }).catch((error) => console.error('[game] The opening did not end, the reminders stay silent:', error));

  /** A road that asks a skill (stone, macadam): the houses may have evolved since the last placement, so they are read again, and what is missing is said at once. */
  async function checkRoadSkill(toolId) {
    refreshSupplyPlacementIndex(await constructionApi.listAllBuildingRows());
    if (activeToolId === toolId && !hamletHoldsSkill(skillToBuildRoad(toolId))) showGenericErrorNotification(toolId, 'builder_skill_missing');
  }

  async function refreshPlacementPresentation() {
    const rows = await constructionApi.listAllBuildingRows();
    refreshSupplyPlacementIndex(rows);
    await refreshHudReminders();
  }

  /**
   * What the construction mode has built or demolished and the city has not digested yet (people placed, links to a hub, reminders, the tutorial), in order.
   * Only the part the player needs at once is done as they build; the rest is digested together when the mode ends (`settlePendingChanges`).
   * @type {Array<{ event: 'placed' | 'bulldozed', buildingType: string, instanceId: string | null, x?: number, y?: number }>}
   */
  const pendingChanges = [];

  /**
   * The part of a change made in construction mode that cannot wait: the placement rules read the supply index (a hub just placed must count for the
   * next building), and the player reads their funds. The rest is kept for the end of the mode.
   */
  async function noteChangesInConstructionMode(changes) {
    pendingChanges.push(...changes);
    refreshSupplyPlacementIndex(await constructionApi.listAllBuildingRows());
    await syncSessionHud({ housing, employment, gameUI, includeEmployment: false });
    // Only what needs no site (the roads) stands while the time is stopped: nobody works there, so the tutorial has nothing to wait for
    void advanceTutorialAfterPlacement();
  }

  /** The work a placement or a demolition does after it, once for everything built in the mode (the simulation pass is the next day's, the game is paused). */
  async function digestBuildingChanges(changes) {
    const workplace = changes.find((change) => sessionApi.employment.isWorkplaceType(change.buildingType));
    await syncEmploymentAfterBuildingChange(scene, city, (workplace ?? changes[changes.length - 1]).buildingType);
    for (const change of changes) {
      if (change.event !== 'placed' || !change.instanceId) continue;
      await syncSupplyLinksAfterBuildingChange({ supply, construction: constructionApi, ...change });
    }
    await refreshPlacementPresentation();
    await syncSessionHud({ housing, employment, gameUI, includeEmployment: true });
    void advanceTutorialAfterPlacement();
  }

  /** Digest what the construction mode built, with the discreet loader on the date pill. Nothing pending: nothing happens. */
  async function settlePendingChanges() {
    const changes = pendingChanges.splice(0);
    if (changes.length === 0) return;
    gameUI.setConstructionSettling(true);
    try {
      // The sweep of the whole city that each placement of the mode skipped (icons, sprites), once for everything built
      await scene.update(city, time);
      await digestBuildingChanges(changes);
    } finally {
      gameUI.setConstructionSettling(false);
    }
  }

  bindGameUIDeps({ getScene: () => scene });

  bindSessionRuntime({
    gameUI,
    city,
    scene,
    parcels,
    supply,
    housing,
    employment,
    gameplay,
    trade,
    land,
    ecsRuntime: runtime,
    sessionApi,
  });

  hamletSceneGate = loadActiveHamletScene({ foundsCamp: foundsHamlet && !isEditorMode() }).then(async () => {
    await loaderManager.step('people');
    await refreshPlacementPresentation();
    await refreshEmploymentPresentationForCity();
    loaderManager.hide();
    scene.onEnterSelectMode?.();
  }).catch((error) => {
    // Sans ce filet, une erreur ici (asset manquant, réseau mobile instable,
    // perte de contexte WebGL...) laissait le loader bloqué
    // bloqué indéfiniment, sans aucun message pour le joueur.
    // Tagged `[game]` so that it reaches the dev log (`pnpm console:tag game`): a tag with a dot is not relayed.
    console.error('[game] the hamlet scene could not be loaded:', error);
    sceneLoadError = error;
    loaderManager.hide();
    tellPlayer('error', 'Le chargement de la ville a rencontré un problème. Merci de recharger la page.');
  });

  if (typeof window !== 'undefined') {
    window.addEventListener(HAMLET_ACCESS_CHANGED_EVENT, () => {
      void scene.syncNeighborHamletDeco?.(city);
    });
  }

  async function refreshEmploymentPresentationForCity() {
    await scene.refreshEmploymentPresentation(city);
    showProblems();
  }

  /** ECS + presentation sync for player interactions (no full turn economy). */
  async function runSimulationPass(tick) {
    if (isPause || isOver) {
      return;
    }

    try {
      await runtime.runSimulation({ city, time: tick, hosted: serverMode !== null });
    } catch (err) {
      console.error('[game.js] ECS simulation error:', {
        error: err?.message || err,
        time: tick,
      });
    }

    if (isPause || isOver) {
      return;
    }

    await scene.update(city, tick);
  }

  /**
   * The sweep of the whole city after a road, asked for without making the player's gesture wait for it: sweeps already queued behind the one running are one
   * (the last sees every road laid), so a long drag, or a slow machine, never stacks them. The road itself is drawn at once (`meshAt`); the sweep only brings the
   * icons around it up to date.
   * @returns {Promise<void>} resolves when the sweep that covers this request is done
   */
  let roadSweep = null;
  let roadSweepAgain = false;
  /** The tiles of the roads laid since the last sweep began: amber on the ground, and the spinner on the date pill, until the sweep that covers them is done. */
  let roadsWaiting = [];
  let roadsInSweep = [];
  function showRoadsPending() {
    scene.roadPendingTint.show({ valid: [...roadsInSweep, ...roadsWaiting], blocked: [] });
    gameUI.setRoadsPending(roadsInSweep.length + roadsWaiting.length > 0);
  }
  function requestRoadSweep() {
    if (roadSweep) {
      roadSweepAgain = true;
      return roadSweep;
    }
    roadSweep = (async () => {
      try {
        do {
          roadSweepAgain = false;
          roadsInSweep = roadsWaiting;
          roadsWaiting = [];
          await scene.update(city, time);
          roadsInSweep = [];
          showRoadsPending();
        } while (roadSweepAgain);
      } finally {
        roadSweep = null;
        roadsInSweep = [];
        roadsWaiting = [];
        showRoadsPending();
      }
    })();
    return roadSweep;
  }

  async function runScenePresentationPass(tick) {
    await scene.update(city, tick);
    await refreshEmploymentPresentationForCity();
  }

  /**
   * Place one road tile. Visual update only; heavy sync happens when paint ends.
   * @returns {Promise<'placed'|'skip'|'fail'>}
   */
  async function placeRoadTile(x, y, piece = null) {
    if (!isRoadBuildingType(activeToolId)) {
      return 'skip';
    }
    if (!city?.tiles?.[x]?.[y]) {
      return 'skip';
    }

    // The drag says which piece and turn this tile takes; a single click uses the player's own (S, R).
    const buildingType = piece?.buildingId ?? resolvePlacementBuildingId();
    const rotationStep = piece?.rotationStep ?? getPlacementRotationStep();
    const tile = city.tiles[x][y];
    const canOverwriteRoad = !tile.buildingId || isRoadBuildingType(tile.buildingId);
    if (!canOverwriteRoad) {
      return 'skip';
    }

    const result = await constructionApi.placeBuildingAtTile({
      city,
      x,
      y,
      buildingType,
      gameTurn: time,
      placementRotationStep: rotationStep,
    });

    if (!result.success) {
      if (result.reason === 'in_progress' || result.reason === 'building_already_exists') {
        return 'skip';
      }
      if (result.reason === 'insufficient_funds') {
        showInsufficientFundsNotification(buildingType, result.price || 0);
        return 'fail';
      }
      if (result.reason) {
        showGenericErrorNotification(buildingType, result.reason);
      }
      return 'fail';
    }

    roadPaint.placedCount += 1;
    // Paid and written: this piece of road shows now, as the drag is laid, not after the sweep of the whole city; amber until the sweep has covered it
    roadsWaiting.push({ x, y });
    showRoadsPending();
    await scene.update(city, time, { meshAt: { x, y } });

    const multiplayerManager = getMultiplayerManager();
    if (multiplayerManager?.isMultiplayer) {
      try {
        await multiplayerManager.placeBuilding(buildingType, x, y);
      } catch (error) {
        console.warn('[Multiplayer] Erreur envoi route:', error);
      }
    }

    return 'placed';
  }

  /** The sides the road already on a tile reaches, from its piece and its turn (none when it holds no road). */
  function existingRoadSides(x, y) {
    const tile = city.tiles?.[x]?.[y];
    if (!tile?.buildingId || !isRoadBuildingType(tile.buildingId)) return [];
    const piece = roadPieces.find((candidate) => candidate.id === tile.buildingId);
    return piece ? turnedSides(piece.sides, tile.placementRotationStep ?? 0) : [];
  }

  /**
   * What the plan would lay: each tile of its path with its piece and turn, cut at the first tile that can take no
   * road whatever is destroyed (the water, a cliff, the mayor's house). `valid` is what would be laid, `blocked` the rest of the path. A tile of `valid`
   * that holds something to destroy first carries it (`obstacle`): the player is asked before the road is laid.
   */
  function planRoadDrag() {
    const drawnTool = roadToolOf(activeToolId);
    const piecesAt = (x, y) => {
      const standing = city.tiles?.[x]?.[y]?.buildingId;
      const keepsItsOwn = standing && isRoadBuildingType(standing) && roadGradeOf(standing) > roadGradeOf(drawnTool);
      const tool = keepsItsOwn ? roadToolOf(standing) : drawnTool;
      return roadPieces.filter(({ id }) => roadToolOf(id) === tool);
    };
    const plan = planRoadPaint({ path: roadPaint.path, piecesAt, existingSides: existingRoadSides })
      .map((step) => (step.single
        ? { x: step.x, y: step.y, buildingId: resolvePlacementBuildingId(), rotationStep: getPlacementRotationStep() }
        : step));

    const valid = [];
    const blocked = [];
    for (const step of plan) {
      const inCity = step.x >= 0 && step.y >= 0 && step.x < city.size && step.y < city.size;
      const obstacle = blocked.length === 0 && inCity ? roadObstacleAt(city, step) : null;
      const placement = blocked.length === 0 && inCity ? canPlaceHere({
        city: obstacle ? cityWithoutObstacleAt(city, step) : city,
        x: step.x,
        y: step.y,
        buildingType: step.buildingId,
        assetCatalog: buildingPlacementCatalog,
        rotationStep: step.rotationStep,
      }) : null;
      const fits = placement?.ok === true;
      // The tile the path comes from is not built yet: the two must meet at the same height all the same (none before the first tile)
      const before = step.from;
      const meets = !fits || !before
        || roadLevelsMeet(before, step, city.tiles[before.x]?.[before.y]?.relief, city.tiles[step.x]?.[step.y]?.relief);
      if (fits && meets) valid.push(obstacle ? { ...step, obstacle } : step);
      // Why the road stops here, for the player (the first tile outside the city: no room)
      else blocked.push({ ...step, reason: placement?.reason ?? 'area_not_available' });
    }
    return { valid, blocked };
  }

  /** What stands in the way of the steps of a road, each obstacle once however many of its tiles the road crosses. */
  function obstaclesOf(steps) {
    return [...new Map(steps.filter((step) => step.obstacle).map(({ obstacle }) => [obstacle.key, obstacle])).values()];
  }

  /** Every tile an obstacle covers: a building goes down whole, not by the part under the road. */
  function tilesOfObstacle({ kind, id, x, y }) {
    if (kind === 'building') return tilesOfBuildingAt(x, y);
    if (kind === 'site') return tilesOfSite(shownSites.find((site) => site.id === id));
    return [{ x, y }];
  }

  /**
   * The road planned, on the map: what it would destroy is violet, whole; with points, what a click on one of them would lay is green, and the stretch that
   * follows the cursor is amber.
   */
  function showRoadPlan() {
    const plan = planRoadDrag();
    const { route } = roadPaint;
    const keyOf = ({ x, y }) => `${x},${y}`;
    const sacrificed = obstaclesOf(plan.valid).flatMap(tilesOfObstacle);
    const lost = new Set(sacrificed.map(keyOf));
    const valid = plan.valid.filter((step) => !lost.has(keyOf(step)));
    const blocked = plan.blocked.filter((step) => !lost.has(keyOf(step)));
    const chosen = route ? new Set(route.path.map(keyOf)) : null;
    scene.roadPaintPreview.show({
      valid: chosen ? valid.filter((step) => chosen.has(keyOf(step))) : valid,
      area: chosen ? valid.filter((step) => !chosen.has(keyOf(step))) : [],
      blocked,
      sacrificed,
      points: route ? route.points : [],
    });
  }

  /** What the player is told of an obstacle before it is lost. Read, nothing is changed. @param {import('../../contexts/construction/domain/policies/RoadObstaclePolicy.js').RoadObstacle} obstacle */
  async function factsOfObstacle({ kind, key, id, type, x, y }) {
    if (kind === 'building') {
      return {
        kind, key, x, y, type,
        row: await constructionApi.getBuildingById(id),
        consequences: isConfirmedBeforeDemolition(type) ? await consequencesOfDemolition({ type, instanceId: id }) : null,
      };
    }
    if (kind === 'site') {
      const site = (await constructionApi.listSites()).find((one) => one.id === id);
      if (!site) throw new Error(`[roads] the tile (${x}, ${y}) names a construction site that is not in the hamlet: ${id}`);
      return { kind, key, x, y, site };
    }
    const prop = getEditorStackObjectsAt(x, y).find((piece) => piece.assetId.startsWith('nature-prop:'));
    if (!prop) throw new Error(`[roads] the tile (${x}, ${y}) is said to be obstructed, and no piece of nature stands on it`);
    const { type: pieceType } = propRecordSpec(prop.assetId);
    // (the editor has no hamlet records: its pieces hold nothing yet)
    if (isEditorMode()) return { kind, key, x, y, type: pieceType, stocks: {} };
    const record = await constructionApi.findBuildingAtTile({ x, y });
    const row = record ? await constructionApi.getBuildingById(record.instanceId) : null;
    if (!row?.stocks) throw new Error(`[roads] the piece of nature at (${x}, ${y}) has no record, or no stocks, in the hamlet`);
    return { kind, key, x, y, type: pieceType, stocks: row.stocks };
  }

  /** The obstacles the player has agreed to lose go, as under the eraser. @param {ReadonlyArray<import('../../contexts/construction/domain/policies/RoadObstaclePolicy.js').RoadObstacle>} obstacles */
  async function clearRoadObstacles(obstacles) {
    const of = (kind) => obstacles.filter((obstacle) => obstacle.kind === kind);
    if (of('site').length > 0) await giveUpSites(of('site'));
    if (of('nature').length > 0) await clearNatureAt(of('nature'));
    if (of('building').length > 0) await demolishBuildings(of('building').map(({ x, y, id, type }) => ({ x, y, instanceId: id, type })));
  }

  /** A tile that already is that piece, turned that way, is left alone (and not paid twice); another piece of road is replaced, at its full price. */
  function isAlreadyLaid({ x, y, buildingId, rotationStep }) {
    const tile = city.tiles[x][y];
    return tile.buildingId === buildingId && (tile.placementRotationStep ?? 0) === ((rotationStep % 4) + 4) % 4;
  }

  /**
   * Asks what the road may destroy, and destroys it.
   * @param {ReadonlyArray<object>} steps what the road would lay
   * @returns {Promise<ReadonlyArray<object> | null>} what it lays now that the way is clear, without the tiles of what is spared; null when the player gives it up
   */
  async function openTheWay(steps) {
    const obstacles = obstaclesOf(steps);
    if (obstacles.length === 0) return steps;
    await settleBeforeDemolition(obstacles.filter(({ kind }) => kind === 'building'));
    const facts = [];
    for (const obstacle of obstacles) facts.push(await factsOfObstacle(obstacle));
    const sacrificed = await askRoadObstacles(facts);
    if (sacrificed === null) return null;
    const kept = steps.filter((step) => !step.obstacle || sacrificed.has(step.obstacle.key));
    if (sacrificed.size > 0) {
      // Nothing is destroyed for a road the city cannot pay
      const price = kept
        .filter((step) => !isAlreadyLaid(step))
        .reduce((sum, { buildingId }) => {
          const piecePrice = buildingPlacementCatalog[buildingId]?.price;
          if (typeof piecePrice !== 'number') throw new Error(`[roads] the catalog gives no price for "${buildingId}"`);
          return sum + piecePrice;
        }, 0);
      if (price > 0 && (await sessionApi.accounting.getSpendableFunds()).funds < price) {
        showInsufficientFundsNotification(activeToolId, price);
        return null;
      }
      await clearRoadObstacles(obstacles.filter(({ key }) => sacrificed.has(key)));
    }
    return kept;
  }

  /** The player let go of the road tool, or of Escape: nothing is laid, and the points put are forgotten. */
  function cancelRoadPaint() {
    dropTouchPaintPending();
    roadPaint.active = false;
    roadPaint.anchor = null;
    roadPaint.axis = null;
    roadPaint.route = null;
    roadPaint.cursor = null;
    roadPaint.path = [];
    scene.roadPaintPreview.clear();
  }

  /** The points put so far wait for the next one, or for a click on one of them. */
  function holdRoadRoute({ points, path }) {
    roadPaint.active = false;
    roadPaint.route = { points, path };
    roadPaint.path = path;
    roadPaint.axis = null;
    roadPaint.cursor = points[points.length - 1];
    showRoadPlan();
  }

  /** The cursor is on another tile (null: off the map): the road planned goes there, from the last point put, or from where the player pressed. */
  function aimRoad(tile) {
    if (tile?.x === roadPaint.cursor?.x && tile?.y === roadPaint.cursor?.y) {
      return;
    }
    roadPaint.cursor = tile;
    const { route } = roadPaint;
    if (route && (!tile || isRoadRoutePoint(route, tile))) {
      // On a point: nothing more than what a click there would lay
      roadPaint.path = route.path;
    } else if (route) {
      const { path, axis } = extendRoadRoute(route, tile, roadPaint.axis);
      roadPaint.path = path;
      roadPaint.axis = axis;
    } else {
      const { cells, axis } = roadPathBetween(roadPaint.anchor, tile, roadPaint.axis);
      roadPaint.path = cells;
      roadPaint.axis = axis;
    }
    showRoadPlan();
  }

  /** The button (or the finger) goes down on a tile, whether it will be a click or a drag. */
  function pressRoad(tile) {
    roadPaint.active = true;
    if (roadPaint.route) {
      aimRoad(tile);
      return;
    }
    roadPaint.anchor = tile;
    roadPaint.axis = null;
    roadPaint.cursor = tile;
    roadPaint.path = [tile];
    showRoadPlan();
  }

  /** The button is released: a drag lays its L, a click puts a point, and a click on a point lays the road that goes through them all. */
  async function releaseRoadPaint() {
    if (!roadPaint.active) {
      return;
    }
    roadPaint.active = false;
    const { route, anchor, cursor, path } = roadPaint;
    if (route) {
      if (isRoadRoutePoint(route, cursor)) await layRoadRoute();
      else holdRoadRoute(extendRoadRoute(route, cursor, roadPaint.axis));
      return;
    }
    if (path.length > 1) {
      // The road before it is still being laid: this one waits with its two ends as points, instead of being lost
      if (roadPaint.busy) holdRoadRoute({ points: [anchor, cursor], path });
      else await layRoad();
      return;
    }
    // A road may start on a slope whatever the shape in hand: the next point decides the piece
    const [refused] = planRoadDrag().blocked;
    if (refused && refused.reason !== 'ground_slope_direction') {
      cancelRoadPaint();
      showGenericErrorNotification(activeToolId, refused.reason);
      return;
    }
    holdRoadRoute(startRoadRoute(anchor));
  }

  /** Touch: a road tile whose shape and turn were being chosen becomes the first point of a road, as the finger goes on elsewhere. */
  function takeGhostIntoRoute() {
    const { x, y } = touchPendingPlacement;
    cancelTouchPendingPlacement();
    roadPaint.route = startRoadRoute({ x, y });
    const tile = roadPaint.cursor;
    roadPaint.cursor = null;
    aimRoad(tile);
  }

  /** Touch: the road waits with the bar beside its last point (confirm only). */
  function awaitRoadConfirmation() {
    touchPaintPending = true;
    const { x, y } = roadPaint.cursor;
    placementRotationHud?.show({ x, y, gridSize: 1, canSelectMesh: false, canRotate: false });
  }

  /**
   * The finger lifted with a road tool. The first tap is the ordinary touch flow ('single': one tile, its shape and its turn to choose); any tile after it is a
   * point of a road, as with the mouse, which waits for a tap on one of its points or for the confirm button ('pending').
   * @returns {Promise<'single' | 'pending' | 'none'>}
   */
  async function releaseTouchRoad() {
    const { cursor, anchor, path } = roadPaint;
    if (!roadPaint.route && touchPendingPlacement) {
      if (path.length === 1 && cursor.x === touchPendingPlacement.x && cursor.y === touchPendingPlacement.y) {
        cancelRoadPaint();
        await confirmTouchPlacement();
        return 'none';
      }
      takeGhostIntoRoute();
    }
    roadPaint.active = false;
    const { route } = roadPaint;
    if (route && isRoadRoutePoint(route, cursor)) {
      await layRoadRoute();
      return 'none';
    }
    if (!route && path.length === 1) {
      cancelRoadPaint();
      return 'single';
    }
    const { valid, blocked } = planRoadDrag();
    if (!route && valid.length === 0) {
      // Nothing of the drag can be laid (all red): there is nothing to confirm, the player is told why and the ghost stays free to move
      cancelRoadPaint();
      showGenericErrorNotification(activeToolId, blocked[0].reason);
      return 'none';
    }
    holdRoadRoute(route ? extendRoadRoute(route, cursor, roadPaint.axis) : { points: [anchor, cursor], path });
    awaitRoadConfirmation();
    return 'pending';
  }

  /** The road that goes through the points is laid, without the stretch that followed the cursor. */
  async function layRoadRoute() {
    roadPaint.path = roadPaint.route.path;
    await layRoad();
  }

  /** Lays the road planned, then brings the city up to date once. While another is still being laid, nothing is done and the points stay. */
  async function layRoad() {
    if (roadPaint.busy) {
      return;
    }
    roadPaint.busy = true;
    try {
      const { valid, blocked } = planRoadDrag();
      // Not one tile could take a road (where the drag began, something is in the way): say so.
      if (valid.length === 0 && blocked.length > 0) {
        cancelRoadPaint();
        showGenericErrorNotification(activeToolId, blocked[0].reason);
        return;
      }

      const steps = await openTheWay(valid);
      if (steps === null) {
        // Given up: the points stay, for the player to go round
        if (roadPaint.route) {
          holdRoadRoute(roadPaint.route);
          if (usesTouchPlacementRotationFlow(activeToolId)) awaitRoadConfirmation();
        } else {
          cancelRoadPaint();
        }
        return;
      }
      cancelRoadPaint();
      roadPaint.placedCount = 0;

      for (const step of steps) {
        if (isAlreadyLaid(step)) {
          continue;
        }
        if ((await placeRoadTile(step.x, step.y, step)) === 'fail') {
          break;
        }
      }

      const placed = roadPaint.placedCount;
      roadPaint.placedCount = 0;
      if (placed <= 0) {
        return;
      }
      playSound('road');
      if (constructionPause) {
        void requestRoadSweep().catch((error) => console.error('[game] the sweep after a road failed', error));
        await noteChangesInConstructionMode([{ event: 'placed', buildingType: activeToolId, instanceId: null }]);
      } else {
        await requestRoadSweep();
        await runSimulationPass(time);
        await syncEmploymentAfterBuildingChange(scene, city, activeToolId);
        void advanceTutorialAfterPlacement();
        await syncSessionHud({ housing, employment, gameUI, includeEmployment: true });
      }
      if (game?.play) {
        game.play();
      }
    } finally {
      roadPaint.busy = false;
    }
  }

  /** A tool whose building takes a plot of the player's land (a house, a field): it can be dragged out like a road. */
  function isPlotDragTool(toolId) {
    const definition = getBuildingDefinition(resolvePlacementBuildingId(toolId));
    // A house the hamlet holds only so many of (the mayor's) is placed one at a time: a dragged row of them could not all be built.
    const isPlot = Boolean(definition?.residentialGroup) || definition?.construction?.category === 'farms';
    return isPlot && definition.maxPerHamlet === undefined;
  }

  /**
   * What the house drag would place: the plots along the path, cut at the first one that cannot take the house
   * (a drag does not jump an obstacle). `valid` is what would be placed, `blocked` the rest; both as plots.
   */
  function planHouseDrag() {
    const buildingType = resolvePlacementBuildingId();
    const rotationStep = getPlacementRotationStep();
    let { width, depth } = resolveFootprint(buildingType);
    if (rotationStep % 2 === 1) [width, depth] = [depth, width];

    const valid = [];
    const blocked = [];
    // Why the first plot that cannot take the house cannot: the player is told that reason, not a guessed one.
    let blockedReason = null;
    for (const plot of plotsAlongPath({ path: housePaint.path, width, depth })) {
      const inCity = plot.x >= 0 && plot.y >= 0 && plot.x + width <= city.size && plot.y + depth <= city.size;
      let fits = false;
      if (blocked.length === 0) {
        if (inCity) {
          const check = canPlaceBuildingAtTileWithSupplyRules({
            city,
            x: plot.x,
            y: plot.y,
            buildingType,
            assetCatalog: buildingPlacementCatalog,
            rotationStep,
          });
          fits = check.ok;
          if (!fits) blockedReason = check.reason;
        } else {
          blockedReason = 'area_not_available';
        }
      }
      (fits ? valid : blocked).push(plot);
    }
    return { valid, blocked, blockedReason, buildingType, rotationStep, width, depth };
  }

  function showHouseDragPreview() {
    const { valid, blocked, width, depth } = planHouseDrag();
    const tilesOf = (plots) => plots.flatMap((plot) => {
      const tiles = [];
      for (let dx = 0; dx < width; dx += 1) {
        for (let dy = 0; dy < depth; dy += 1) tiles.push({ x: plot.x + dx, y: plot.y + dy });
      }
      return tiles;
    });
    scene.roadPaintPreview.show({ valid: tilesOf(valid), blocked: tilesOf(blocked) });
  }

  function cancelHousePaint() {
    dropTouchPaintPending();
    housePaint.active = false;
    housePaint.anchor = null;
    housePaint.axis = null;
    housePaint.path = [];
    scene.roadPaintPreview.clear();
  }

  /** The cursor moved: the houses are replanned from where the player pressed. */
  function dragHousesToward(x, y) {
    if (!housePaint.active || !isPlotDragTool(activeToolId)) {
      return;
    }
    const { cells, axis } = roadPathBetween(housePaint.anchor, { x, y }, housePaint.axis);
    housePaint.path = cells;
    housePaint.axis = axis;
    showHouseDragPreview();
  }

  /** Dev only: how long each step of a placement takes, logged once it is over, to see what makes a house appear late. */
  function createStepTimer(label) {
    const steps = [];
    const start = performance.now();
    let last = start;
    return {
      step(name) {
        const now = performance.now();
        steps.push(`${name} ${Math.round(now - last)}ms`);
        last = now;
      },
      done() {
        if (import.meta.env.DEV) console.info(`[perf] ${label}: ${steps.join(' | ')} | total ${Math.round(performance.now() - start)}ms`);
      },
    };
  }

  /** The placements of released drags, one after the other: a drag released while the previous one is still being placed waits its turn, never lost. */
  let housePlacementQueue = Promise.resolve();

  /** The button is released: the plan is taken now (and the preview cleared), the houses are placed when the ones before are done. */
  async function commitHousePaint() {
    if (!housePaint.active) {
      return;
    }
    const plan = planHouseDrag();
    cancelHousePaint();
    housePlacementQueue = housePlacementQueue.catch(() => {}).then(() => placeHousePlan(plan));
    await housePlacementQueue;
  }

  /** Place the houses that were previewed, then bring the city up to date once. */
  async function placeHousePlan({ valid, blocked, blockedReason, buildingType, rotationStep }) {
    const timer = createStepTimer(`${valid.length} house(s)`);
    housePaint.busy = true;
    try {
      // Not one plot could take the house (where the drag began, something is in the way, or the mayor's house is not built): say why.
      if (valid.length === 0 && blocked.length > 0) {
        showGenericErrorNotification(activeToolId, blockedReason);
        return;
      }

      const placed = [];
      const sites = [];
      for (const plot of valid) {
        const result = await constructionApi.placeBuildingAtTile({
          city,
          x: plot.x,
          y: plot.y,
          buildingType,
          gameTurn: time,
          placementRotationStep: rotationStep,
          immediate: isEditorMode(),
        });
        if (!result.success) {
          if (result.reason === 'insufficient_funds') {
            showInsufficientFundsNotification(buildingType, result.price || 0);
          } else if (result.reason && result.reason !== 'in_progress') {
            showGenericErrorNotification(buildingType, result.reason);
          }
          break;
        }
        if (result.site) {
          sites.push(result.instanceId);
          continue;
        }
        placed.push({ plot, instanceId: result.instanceId });
        // Paid and written: this house shows now, one by one as the drag is laid, not all together after the sweep of the whole city
        await scene.update(city, time, { meshAt: { x: plot.x, y: plot.y } });
        await recordBuildingHistory('placed', { id: result.instanceId, type: buildingType, x: plot.x, y: plot.y });
        const multiplayerManager = getMultiplayerManager();
        if (multiplayerManager?.isMultiplayer) {
          try {
            await multiplayerManager.placeBuilding(buildingType, plot.x, plot.y);
          } catch (error) {
            console.warn('[Multiplayer] Erreur envoi bâtiment:', error);
          }
        }
      }

      timer.step('payment + save + history');
      if (sites.length > 0) await followOrderedSites(sites);
      if (placed.length === 0) {
        return;
      }
      playSound('place');
      // The houses are drawn already (`meshAt` above). In construction mode the sweep of the whole city waits for the end of the mode (`settlePendingChanges`).
      if (!constructionPause) {
        await scene.update(city, time);
      }
      timer.step('scene.update (the houses appear)');
      if (constructionPause) {
        await noteChangesInConstructionMode(
          placed.map(({ plot, instanceId }) => ({ event: 'placed', buildingType, instanceId, x: plot.x, y: plot.y })),
        );
        timer.step('noted for the end of the construction mode');
      } else {
        await runSimulationPass(time);
        timer.step('simulation pass');
        await syncEmploymentAfterBuildingChange(scene, city, buildingType);
        timer.step('employment');
        void advanceTutorialAfterPlacement();
        for (const { plot, instanceId } of placed) {
          await syncSupplyLinksAfterBuildingChange({
            supply,
            construction: constructionApi,
            event: 'placed',
            buildingType,
            instanceId,
            x: plot.x,
            y: plot.y,
          });
        }
        timer.step('supply links');
        await refreshPlacementPresentation();
        timer.step('placement refresh + reminders');
        await syncSessionHud({ housing, employment, gameUI, includeEmployment: true });
        timer.step('HUD');
      }
      placementGhostSession.sync(scene.focusedObject);
      if (game?.play) {
        game.play();
      }
    } finally {
      housePaint.busy = false;
      timer.done();
    }
  }

  /** A building collapsed for want of upkeep (WearBuildings.js, `gameplay.buildingCollapsed`): the player is told, and the map and the HUD follow as after a demolition. */
  async function onBuildingCollapsed(event) {
    const lost = resolveBuildingKind(event.buildingType) === BUILDING_KIND_FARM ? 'est perdue faute d\'entretien' : 's\'est effondré';
    tellCityEvent('collapse', `${event.name} ${lost}${victimsOf(event)}.`);
    await followLostBuilding(event);
  }

  /** A building was lost to a fire (SettleFires.js). */
  async function onBuildingBurnt(event) {
    tellCityEvent('burnt', `${event.name} a brûlé${victimsOf(event)}.`);
    await followLostBuilding(event);
  }

  const victimsOf = ({ deaths }) => (deaths > 0 ? ` : ${deaths} mort${deaths > 1 ? 's' : ''}` : ', sans victime');

  async function followLostBuilding(event) {
    await scene.update(city, time);
    if (isLimitedBuilding(event.buildingType)) syncLimitedBuildingButtons();
    await syncEmploymentAfterBuildingChange(scene, city, event.buildingType);
    await refreshPlacementPresentation();
    await syncSessionHud({ housing, employment, gameUI, includeEmployment: true });
  }

  /** The tiles of the square from where the player pressed to the cursor (inside the city). */
  function eraseSquareTiles() {
    const { anchor, end } = erasePaint;
    const tiles = [];
    for (let x = Math.min(anchor.x, end.x); x <= Math.max(anchor.x, end.x); x += 1) {
      for (let y = Math.min(anchor.y, end.y); y <= Math.max(anchor.y, end.y); y += 1) {
        if (x >= 0 && y >= 0 && x < city.size && y < city.size) tiles.push({ x, y });
      }
    }
    return tiles;
  }

  /** Every tile the building on this one covers (the tiles of its instance); a tile with no instance covers only itself. */
  function tilesOfBuildingAt(x, y) {
    const instanceId = city.tiles[x]?.[y]?.instanceId;
    if (!instanceId) {
      return [{ x, y }];
    }
    const covered = [];
    for (let cx = 0; cx < city.size; cx += 1) {
      for (let cy = 0; cy < city.size; cy += 1) {
        if (city.tiles[cx]?.[cy]?.instanceId === instanceId) covered.push({ x: cx, y: cy });
      }
    }
    return covered;
  }

  /**
   * The eraser's plan: red is what it will take (the WHOLE of each building the square touches: a building goes down whole, not by the part under the square), amber
   * the area drawn where there is nothing to take. A building the catalog forbids to demolish is not tinted: it stays.
   * @param {Array<{ x: number, y: number }>} squareTiles
   * @returns {{ blocked: Array<{ x: number, y: number }>, area: Array<{ x: number, y: number }> }}
   */
  function eraserPlanOf(squareTiles) {
    const taken = new Map();
    const area = [];
    for (const { x, y } of squareTiles) {
      const { buildingId, site } = city.tiles[x]?.[y] ?? {};
      if (site) {
        for (const tile of tilesOfSite(shownSites.find((one) => one.id === site.id))) taken.set(`${tile.x},${tile.y}`, tile);
      } else if (!buildingId) {
        area.push({ x, y });
      } else if (!isUndemolishable(buildingId)) {
        for (const tile of tilesOfBuildingAt(x, y)) taken.set(`${tile.x},${tile.y}`, tile);
      }
    }
    return { blocked: [...taken.values()], area };
  }

  function showEraseDragPreview() {
    const { blocked, area } = eraserPlanOf(eraseSquareTiles());
    scene.roadPaintPreview.show({ valid: [], blocked, area });
  }

  /** The eraser is over a tile, not pressed: the building under it is lit whole, so the player sees what a click would take. */
  function showEraseHoverPreview(focusedObject) {
    const x = focusedObject?.userData?.x;
    const y = focusedObject?.userData?.y;
    if (typeof x !== 'number' || typeof y !== 'number') {
      scene.roadPaintPreview.clear();
      return;
    }
    const { blocked } = eraserPlanOf([{ x, y }]);
    if (blocked.length === 0) {
      scene.roadPaintPreview.clear();
      return;
    }
    scene.roadPaintPreview.show({ valid: [], blocked });
  }

  function cancelErasePaint() {
    erasePaint.active = false;
    erasePaint.anchor = null;
    erasePaint.end = null;
    scene.roadPaintPreview.clear();
  }

  /** The cursor moved: the square is redrawn from where the player pressed, and stops growing at the longest side the eraser allows (the preview shows it). */
  function dragEraseToward(x, y) {
    const { anchor } = erasePaint;
    const reach = ERASE_SQUARE_MAX_SIDE - 1;
    erasePaint.end = {
      x: Math.max(anchor.x - reach, Math.min(anchor.x + reach, x)),
      y: Math.max(anchor.y - reach, Math.min(anchor.y + reach, y)),
    };
    showEraseDragPreview();
  }

  /**
   * What demolishing this building brings down, for the question the player is asked first: the people who leave or lose their place, the buildings left without a
   * supplier or an outlet, the debts released and the ones nothing pays. Read, nothing is changed.
   * @param {{ type: string, instanceId: string | null }} building
   * @returns {Promise<import('../dom/shell/BuildingNotifications.js').DemolitionConsequences>}
   */
  async function consequencesOfDemolition({ type, instanceId }) {
    if (!instanceId) {
      return { residents: 0, workers: 0, chainGaps: [], abandoned: [], accounts: [], savingsReturned: 0, dealsLost: 0 };
    }
    const row = await constructionApi.getBuildingById(instanceId);
    const isHouse = Boolean(getBuildingDefinition(type)?.residentialGroup);
    const gapsNow = chainGapsOf(typesInCity(city));
    const chainGaps = chainGapsOf(typesInCity(city, { without: instanceId }))
      .filter((gap) => !gapsNow.some((known) => known.type === gap.type && known.gap === gap.gap));
    const books = await previewDemolitionLiquidation({ instanceId, buildingType: type });
    const placed = listPlacedBuildings(city).buildings;
    return {
      residents: isHouse ? (row?.pop ?? 0) : 0,
      workers: row ? staffFigureOf(row, 'worker') : 0,
      chainGaps,
      abandoned: books.abandoned.map((debt) => ({
        debtorType: placed.find((candidate) => candidate.instanceId === debt.debtorId)?.type ?? null,
        label: debt.label,
        amount: debt.amount,
      })),
      accounts: books.accounts,
      savingsReturned: books.savingsReturned,
      dealsLost: books.dealsLost,
    };
  }

  /**
   * Demolish the building on each tile (one that is gone by then is skipped), then bring the city
   * up to date once. Before anything goes, the player is asked once for the whole selection, with what each building brings
   * down (or that it brings down nothing); the roads and the nature, which bring down nothing, are not asked about. "No"
   * spares the whole selection.
   * @param {Array<{ x: number, y: number, instanceId?: string | null }>} targets
   */
  async function demolishTiles(targets) {
    const siteIds = new Set(targets.map(({ x, y }) => city.tiles[x][y].site?.id).filter(Boolean));
    if (siteIds.size > 0) await cancelSites([...siteIds]);
    // (a piece that stays, the abandoned castle, is refused by its name; the rest of the selection goes)
    const isLasting = ({ x, y }) => city.tiles[x][y].relief?.lasting === true;
    const lasting = targets.find(isLasting);
    if (lasting && !isEditorMode()) {
      const record = await constructionApi.findBuildingAtTile({ x: lasting.x, y: lasting.y });
      if (!record) throw new Error(`[game] the piece at (${lasting.x}, ${lasting.y}) that is never cleared has no record in the hamlet`);
      showDemolitionRefusedNotification(record.type);
    }
    await clearNatureAt(targets.filter((target) => !isLasting(target)));

    // The buildings the targets stand for, each once (a large one covers several tiles); the ones the catalog forbids to demolish are refused here, before anything is touched.
    const buildings = [];
    const seen = new Set();
    for (const target of targets) {
      const tile = city.tiles[target.x][target.y];
      if (!tile?.buildingId) {
        continue;
      }
      const instanceId = target.instanceId ?? tile.instanceId ?? null;
      const key = instanceId ?? `${target.x},${target.y}`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      if (isUndemolishable(tile.buildingId)) {
        showDemolitionRefusedNotification(tile.buildingId);
        continue;
      }
      buildings.push({ x: target.x, y: target.y, instanceId, type: tile.buildingId });
    }

    await settleBeforeDemolition(buildings);
    const asked = buildings.filter((building) => isConfirmedBeforeDemolition(building.type));
    if (asked.length > 0) {
      const entries = [];
      for (const building of asked) {
        entries.push({ type: building.type, x: building.x, y: building.y, ...(await consequencesOfDemolition(building)) });
      }
      if (!(await confirmDemolition(entries))) {
        return;
      }
    }
    await demolishBuildings(buildings);
  }

  /**
   * What the map set on the grid (trees, rocks, bushes...) is cleared: it costs nothing and brings nothing down. Each piece is a record of the hamlet:
   * the record goes with it, so what it held (the wood of a tree...) goes down in the figures the game counts.
   * @param {ReadonlyArray<{ x: number, y: number }>} targets
   */
  async function clearNatureAt(targets) {
    let clearedProps = 0;
    let clearedRecords = 0;
    for (const target of targets) {
      const removed = scene.removeNaturePropsAt(target.x, target.y);
      clearedProps += removed.length;
      // (the editor has no hamlet records: its pieces are only pieces of the map)
      if (!isEditorMode() && removed.length > 0) {
        const record = await constructionApi.findBuildingAtTile({ x: target.x, y: target.y });
        if (!record) {
          throw new Error(`[game] the piece of nature cleared at (${target.x}, ${target.y}) has no record in the hamlet`);
        }
        await constructionApi.removeBuildingRecord(record.instanceId ?? record.id);
        clearedRecords += 1;
      }
    }
    if (clearedProps > 0) {
      playSound('clearNature');
      await refreshPlacementPresentation();
    }
    if (clearedRecords > 0) {
      // includeEmployment also redraws the pop-details resources (the nature tab counts what the records hold)
      await syncSessionHud({ housing, employment, gameUI, includeEmployment: true });
    }
  }

  /**
   * What was built in construction mode is not digested yet (links to a hub, people placed): a demolition that moves the links of a hub, or that
   * asks what it brings down, reads the city as it is once they are.
   * @param {ReadonlyArray<{ type: string }>} buildings
   */
  async function settleBeforeDemolition(buildings) {
    if (pendingChanges.length > 0 && buildings.some(({ type }) => isConfirmedBeforeDemolition(type) || hasSupplyLinks(type))) {
      await settlePendingChanges();
    }
  }

  /**
   * The player has agreed to lose these buildings: each goes with its books closed, then the city is brought up to date once.
   * @param {ReadonlyArray<{ x: number, y: number, instanceId: string | null, type: string }>} buildings
   */
  async function demolishBuildings(buildings) {
    let lastBuildingId = null;
    let demolished = 0;
    let limitedDemolished = false;
    const demolishedChanges = [];
    for (const { x, y, instanceId: removedInstanceId } of buildings) {
      const tile = city.tiles[x][y];
      if (!tile?.buildingId) {
        // It went down while the player was reading.
        continue;
      }
      const removedType = tile.buildingId;
      if (hasSupplyLinks(removedType) && removedInstanceId) {
        await syncSupplyLinksAfterBuildingChange({
          supply,
          construction: constructionApi,
          event: 'bulldozed',
          buildingType: removedType,
          instanceId: removedInstanceId,
          x,
          y,
        });
      }

      let outcome;
      try {
        outcome = await constructionApi.bulldozeBuildingAtTile({
          city,
          x,
          y,
          meshInstanceId: removedInstanceId,
        });
      } catch (error) {
        // The accounts of the building could not be closed: it stays, and the player is told why (the tag reaches the dev log).
        console.error('[Construction] The demolition failed, the building stays:', error);
        // The tag in front of the message ("[treasury]") is for the console; the player reads the sentence.
        tellPlayer('error', `Démolition impossible : ${error.message.replace(/^\[[a-z-]+\]\s*/i, '')}`);
        continue;
      }
      if (outcome.refused) {
        showDemolitionRefusedNotification(removedType);
        continue;
      }
      const { buildingId } = outcome;

      if (buildingId) {
        demolished += 1;
        lastBuildingId = buildingId;
        demolishedChanges.push({ event: 'bulldozed', buildingType: buildingId, instanceId: removedInstanceId, x, y });
        if (isLimitedBuilding(buildingId)) limitedDemolished = true;
        await recordBuildingHistory('demolished', { id: removedInstanceId, type: buildingId, x, y });
      }
    }

    if (demolished === 0) {
      return;
    }
    playSound('demolish');
    await scene.update(city, time);
    if (limitedDemolished) syncLimitedBuildingButtons();
    if (constructionPause) {
      await noteChangesInConstructionMode(demolishedChanges);
      return;
    }
    await syncEmploymentAfterBuildingChange(scene, city, lastBuildingId);
    await refreshPlacementPresentation();
    await syncSessionHud({ housing, employment, gameUI, includeEmployment: true });
  }

  /**
   * A company that could not pay its debts was liquidated and demolished (LiquidateInsolventCompanies.js, announced as `gameplay.companyLiquidated`): the player is told,
   * and the map, the construction buttons (its place is free again) and the HUD follow, as after the player's own demolition.
   */
  async function onCompanyLiquidated(event) {
    tellCityEvent('bankruptcy', `${event.name} ne pouvait plus payer ses dettes : ses comptes sont liquidés et le bâtiment est démoli.`);
    await scene.update(city, time);
    if (isLimitedBuilding(event.buildingType)) syncLimitedBuildingButtons();
    await syncEmploymentAfterBuildingChange(scene, city, event.buildingType);
    await refreshPlacementPresentation();
    await syncSessionHud({ housing, employment, gameUI, includeEmployment: true });
  }

  /** The tiles of the square from where the player pressed to the cursor (inside the city). */
  function plotSquareTiles() {
    const { anchor, end } = plotPaint;
    const tiles = [];
    for (let x = Math.min(anchor.x, end.x); x <= Math.max(anchor.x, end.x); x += 1) {
      for (let y = Math.min(anchor.y, end.y); y <= Math.max(anchor.y, end.y); y += 1) {
        if (x >= 0 && y >= 0 && x < city.size && y < city.size) tiles.push({ x, y });
      }
    }
    return tiles;
  }

  /**
   * What the land tool would do with the square: marking, green is what goes up for sale and red what cannot (a building, a tree, a slope, land already for sale);
   * clearing, red is the land taken off sale (of the tool's use) and amber the rest of the square.
   */
  function plotPlanOf(squareTiles, { use, action }) {
    const valid = [];
    const blocked = [];
    const area = [];
    for (const { x, y } of squareTiles) {
      const tile = city.tiles[x]?.[y];
      if (action === 'mark') {
        (plotMarkRefusal(tile) === null ? valid : blocked).push({ x, y });
      } else {
        // Only land still for sale can be taken off sale: what a company has bought is its own
        (tile?.plot?.use === use && tile.plot.owner === null ? blocked : area).push({ x, y });
      }
    }
    return { valid, blocked, area };
  }

  function showPlotDragPreview() {
    scene.roadPaintPreview.show(plotPlanOf(plotSquareTiles(), parsePlotTool(activeToolId)));
  }

  function cancelPlotPaint() {
    plotPaint.active = false;
    plotPaint.anchor = null;
    plotPaint.end = null;
    scene.roadPaintPreview.clear();
  }

  /** The cursor moved: the square is redrawn from where the player pressed, and stops growing at the longest side the town hall can mark at once. */
  function dragPlotToward(x, y) {
    const { anchor } = plotPaint;
    const reach = PLOT_SQUARE_MAX_SIDE - 1;
    plotPaint.end = {
      x: Math.max(anchor.x - reach, Math.min(anchor.x + reach, x)),
      y: Math.max(anchor.y - reach, Math.min(anchor.y + reach, y)),
    };
    showPlotDragPreview();
  }

  /** The land for sale becomes `next`: the tiles, the list the hamlet keeps, and the fences around it. */
  async function applyPlots(next) {
    for (const { x, y } of plots) delete city.tiles[x][y].plot;
    for (const { x, y, use, owner } of next) city.tiles[x][y].plot = { use, owner };
    plots = next;
    await saveHamletPlots(requireActiveHamletId(), plots);
    await scene.setPlotFences(plots);
    await refreshPlacementPresentation();
  }

  /** The land for sale a hamlet kept is put back on its tiles as it loads. */
  async function loadPlots() {
    // The city's tiles were laid again for this hamlet: what the previous one had for sale is no longer on them
    plots = [];
    const saved = await getHamletPlots(requireActiveHamletId());
    for (const { x, y } of saved) {
      if (!city.tiles[x]?.[y]) throw new Error(`[game] a plot of the hamlet at (${x}, ${y}) is outside the city`);
    }
    await applyPlots(saved);
  }

  /** The button is released: the square is put up for sale, or taken off sale. */
  async function commitPlotPaint() {
    if (!plotPaint.active || plotPaint.busy) {
      return;
    }
    plotPaint.busy = true;
    try {
      const tool = parsePlotTool(activeToolId);
      const { valid } = plotPlanOf(plotSquareTiles(), tool);
      const square = plotSquareTiles();
      cancelPlotPaint();
      if (tool.action === 'mark') {
        if (valid.length === 0) return;
        await applyPlots([...plots, ...valid.map(({ x, y }) => ({ x, y, use: tool.use, owner: null, crop: null, groundY: scene.resolveGroundElevation(x, y, 1, 1) }))]);
      } else {
        const covered = new Set(square.map(({ x, y }) => `${x},${y}`));
        const kept = plots.filter((plot) => plot.owner !== null || plot.use !== tool.use || !covered.has(`${plot.x},${plot.y}`));
        if (kept.length === plots.length) return;
        await applyPlots(kept);
      }
    } finally {
      plotPaint.busy = false;
    }
  }

  /** The button is released: demolish what the square covers. */
  async function commitErasePaint() {
    if (!erasePaint.active || erasePaint.busy) {
      return;
    }
    erasePaint.busy = true;
    try {
      const targets = eraseSquareTiles();
      cancelErasePaint();
      await demolishTiles(targets);
    } finally {
      erasePaint.busy = false;
    }
  }

  function isModalBlockingEscapeToSelect() {
    if (infoObjectOverlay.classList.contains('active')) return true;
    if ((popupManager?.getActivePopups?.() || []).length > 0) return true;
    if (document.getElementById('parameters-panel')?.classList.contains('visible')) return true;
    if (document.getElementById('tutorial-panel')?.classList.contains('visible')) return true;
    if (document.getElementById('objectives-panel')?.classList.contains('visible')) return true;
    if (loaderManager.isShowing()) return true;
    return false;
  }

  /** Range mode: what the building on this tile reaches, lit on the map until the mode or the click changes. */
  function showReachOfTile(tile) {
    const { buildings, roadTiles } = listPlacedBuildings(city);
    const origin = buildings.find((b) => b.instanceId === tile.instanceId);
    if (!origin) {
      // A click on bare ground or on a road: nothing is reached from there.
      scene.reachOverlay.clear();
      return;
    }
    scene.reachOverlay.show(computeBuildingReach(origin, buildings, roadTiles));
  }

  scene.onEnterSelectMode = () => {
    closeMobileBuildBar();
    closeEditorBuildBar();
    closeModal();
    activateSelectToolButton();
    game.setActiveToolId('select-object');
  };

  scene.shouldEscapeToSelectMode = () => {
    if (isModalBlockingEscapeToSelect()) return false;
    return shouldReturnToSelectOnEscape(activeToolId, behaviorModeOptions);
  };

  scene.onObjectSelected = async (selectedObject, { touchPaint = false } = {}) => {
    selectedObject.info = '';
    selectedObject.name = activeToolId !== 'select-object' ? activeToolId : selectedObject.name;

    if (!selectedObject || !selectedObject.userData) {
      console.warn('[game.onObjectSelected] Missing userData on selected object');
      return;
    }
    let { x, y } = selectedObject.userData;
    if (typeof x !== 'number' || typeof y !== 'number') {
      console.warn('[game.onObjectSelected] Invalid coordinates on selected object', { x, y });
      return;
    }
    if (!city || typeof city.size !== 'number' || x < 0 || y < 0 || x >= city.size || y >= city.size) {
      console.warn('[game.onObjectSelected] Coordinates out of bounds', { x, y, size: city?.size });
      return;
    }
    const tile = city.tiles?.[x]?.[y];
    if (!tile) {
      console.warn('[game.onObjectSelected] Missing tile at coordinates', { x, y });
      return;
    }

    // A finger that starts a new drag gives up the plots that were waiting, whatever the tile it presses (a red one included): the ghost follows again
    if (touchPaint && housePaint.active) {
      cancelHousePaint();
    }

    const behaviorMode = resolveActiveBehaviorMode();

    if (behaviorMode === BEHAVIOR_MODE.PLOT) {
      // The town hall's land tools: the press anchors a square, dragging stretches it, letting go marks or clears it
      plotPaint.active = true;
      plotPaint.anchor = { x, y };
      plotPaint.end = { x, y };
      showPlotDragPreview();
      return;
    }

    if (isEditorMode()) {
      if (behaviorMode === BEHAVIOR_MODE.BUILD) {
        if (isEditorPlacementTool(activeToolId)) {
          await scene.placeEditorStackObject(
            x,
            y,
            activeToolId,
            getPlacementRotationY(),
            selectedObject,
            getEditorStackMountOptions()
          );
          placementGhostSession.suppressGhostAtFootprint(x, y, 1);
          return;
        }
        // Playable buildings / roads use the standard build handlers below.
      } else if (behaviorMode === BEHAVIOR_MODE.ERASE) {
        const stackId = resolveEditorStackIdFromObject(selectedObject);
        if (stackId && scene.removeEditorStackById(stackId)) {
          placementGhostSession.sync(selectedObject);
          return;
        }
        if (
          selectedObject?.userData?.isKenneyNatureTerrain
          && !selectedObject?.userData?.editorStackId
        ) {
          if (scene.clearEditorTileBaseToSea(city, x, y)) {
            placementGhostSession.sync(selectedObject);
            return;
          }
        }
        if (scene.removeEditorNaturePropAt(x, y)) {
          placementGhostSession.sync(selectedObject);
          return;
        }
        // Erase behavior does not clear bare terrain (editor is not god mode).
        if (!tile.buildingId && !tile.instanceId) {
          return;
        }
        // Fall through to standard building bulldoze below.
      } else if (behaviorMode === BEHAVIOR_MODE.SELECT) {
        await presentBuildingInfoSelection(selectedObject, {
          city,
          parcels,
          supply,
          housing,
          scene,
          game,
          time,
          runScenePresentationPass,
          construction: constructionApi,
          employment: sessionApi.employment,
          accounting: sessionApi.accounting,
          land,
        });
        return;
      }
    }

    if (behaviorMode === BEHAVIOR_MODE.RANGE) {
      showReachOfTile(tile);
      return;
    }

    if (behaviorMode === BEHAVIOR_MODE.ERASE) {
      // Playing (not the editor): Cesar III — the press anchors a square, dragging stretches it, letting go demolishes it.
      if (!isEditorMode()) {
        erasePaint.active = true;
        erasePaint.anchor = { x, y };
        erasePaint.end = { x, y };
        showEraseDragPreview();
        return;
      }
      await demolishTiles([{ x, y, instanceId: selectedObject.userData?.instanceId ?? tile.instanceId ?? null }]);
    } else if (behaviorMode === BEHAVIOR_MODE.SELECT && tile.site) {
      await openSite(tile.site.id);
    } else if (behaviorMode === BEHAVIOR_MODE.SELECT) {
      await presentBuildingInfoSelection(selectedObject, {
        city,
        parcels,
        supply,
        housing,
        scene,
        game,
        time,
        runScenePresentationPass,
        construction: constructionApi,
        employment: sessionApi.employment,
        accounting: sessionApi.accounting,
        land,
      });
    } else if (isRoadBuildingType(activeToolId)) {
      if (infoObjectOverlay.classList.contains('active')) {
        closeBuildingInfoOverlay(infoObjectOverlay);
        const canvas = document.querySelector('canvas');
        if (canvas) {
          canvas.classList.remove('pointer-events-disabled');
        }
        if (game && typeof game.play === 'function') {
          game.play();
        }
      }

      // A finger on a road tool (touchPaint) takes the path below, like the mouse; its first tap comes back here (shape and turn to choose, see `releaseTouchRoad`)
      if (usesTouchPlacementRotationFlow(activeToolId) && !touchPaint) {
        // A mouse in touch mode, with a tile or a road waiting: its click is a point, as a tap
        if (roadPaint.route || touchPendingPlacement) {
          pressRoad({ x, y });
          await releaseTouchRoad();
          return;
        }
        // Something to destroy is there: the tile is the first point of a road, and the player is asked once it is confirmed
        if (roadObstacleAt(city, { x, y })) {
          holdRoadRoute(startRoadRoute({ x, y }));
          showRoadPlan();
          awaitRoadConfirmation();
          return;
        }
        const tile = city.tiles[x][y];
        const canOverwriteRoad = !tile?.buildingId || isRoadBuildingType(tile.buildingId);
        if (!canOverwriteRoad) {
          showGenericErrorNotification(activeToolId, 'area_not_available');
          return;
        }

        const placementCheck = canPlaceHere({
          city,
          x,
          y,
          buildingType: resolvePlacementBuildingId(),
          assetCatalog: buildingPlacementCatalog,
          rotationStep: getPlacementRotationStep(),
        });
        if (!placementCheck.ok) {
          if (placementCheck.reason) {
            showGenericErrorNotification(activeToolId, placementCheck.reason);
          }
          return;
        }
        beginTouchPendingPlacement(x, y, activeToolId);
        return;
      }

      // What it does is known once let go: see `releaseRoadPaint` (the mouse) and `releaseTouchRoad` (the finger)
      pressRoad({ x, y });
    } else if (!tile.buildingId) {
      if (infoObjectOverlay.classList.contains('active')) {
        closeBuildingInfoOverlay(infoObjectOverlay);
        const canvas = document.querySelector('canvas');
        if (canvas) {
          canvas.classList.remove('pointer-events-disabled');
        }
        if (game && typeof game.play === 'function') {
          game.play();
        }
      }

      const { x: placeX, y: placeY } = selectedObject.userData;

      // A tap elsewhere while a ghost waits moves it there: the waiting one is given up, this tile takes its place
      cancelTouchPendingPlacement();

      if (usesTouchPlacementRotationFlow(activeToolId) && !(touchPaint && isPlotDragTool(activeToolId))) {
        const placementCheck = canPlaceBuildingAtTileWithSupplyRules({
          city,
          x: placeX,
          y: placeY,
          buildingType: resolvePlacementBuildingId(),
          assetCatalog: buildingPlacementCatalog,
          rotationStep: getPlacementRotationStep(),
        });
        if (!placementCheck.ok) {
          if (placementCheck.reason) {
            showGenericErrorNotification(activeToolId, placementCheck.reason);
          }
          return;
        }
        beginTouchPendingPlacement(placeX, placeY, activeToolId);
        return;
      }

      // Desktop: a house is dragged out like a road — the press anchors, dragging plans the plots, letting go places them.
      if (isPlotDragTool(activeToolId)) {
        dropTouchPaintPending();
        housePaint.active = true;
        housePaint.anchor = { x: placeX, y: placeY };
        housePaint.axis = null;
        housePaint.path = [{ x: placeX, y: placeY }];
        showHouseDragPreview();
        return;
      }

      const placed = await finalizeBuildingPlacement(
        placeX,
        placeY,
        resolvePlacementBuildingId(),
        getPlacementRotationStep(),
      );
      if (placed) {
        const gridSize = buildingPlacementCatalog[resolvePlacementBuildingId()]?.gridSize ?? 1;
        placementGhostSession.suppressGhostAtFootprint(placeX, placeY, gridSize);
      } else {
        placementGhostSession.sync(selectedObject);
      }
    } else if (isActivePlacementTool(activeToolId)) {
      // A building tool on a tile that is taken: the ghost is red there, and pressing it says why instead of doing nothing.
      showGenericErrorNotification(activeToolId, 'building_already_exists');
    }
  };

  scene.onStatusHover = updateStatusIconTooltip;

  scene.onRoadPaintMove = async (focusedObject) => {
    if (plotPaint.active) {
      const px = focusedObject?.userData?.x;
      const py = focusedObject?.userData?.y;
      if (typeof px === 'number' && typeof py === 'number') {
        dragPlotToward(px, py);
      }
      return;
    }
    if (erasePaint.active) {
      const ex = focusedObject?.userData?.x;
      const ey = focusedObject?.userData?.y;
      if (typeof ex === 'number' && typeof ey === 'number') {
        dragEraseToward(ex, ey);
      }
      return;
    }
    const dragsHouses = housePaint.active && isPlotDragTool(activeToolId);
    const dragsRoad = roadPaint.active && isRoadBuildingType(activeToolId);
    if (!dragsHouses && !dragsRoad) {
      return;
    }
    const x = focusedObject?.userData?.x;
    const y = focusedObject?.userData?.y;
    if (typeof x !== 'number' || typeof y !== 'number') {
      return;
    }
    if (dragsHouses) {
      dragHousesToward(x, y);
    } else {
      aimRoad({ x, y });
    }
    placementGhostSession.sync(focusedObject);
  };

  scene.onRoadPaintEnd = async () => {
    await releaseRoadPaint();
    await commitHousePaint();
    await commitErasePaint();
    await commitPlotPaint();
  };

  // Touch (Mode tactile): one finger on a road tool, or on a house / field, drags the plan out like the mouse does (plots replace the ones waiting, a road goes on).
  scene.preferPlacementPaintDrag = () => usesTouchPlacementRotationFlow(activeToolId)
    && resolveActiveBehaviorMode() === BEHAVIOR_MODE.BUILD
    && (isRoadBuildingType(activeToolId) || isPlotDragTool(activeToolId));

  /**
   * The finger lifted after a drag. A single tile is the ordinary touch flow ('single': it has its shape and its turn to choose). Several tiles are kept as a
   * plan ('pending'): previewed as dragged, to be laid by the confirm button, which has nothing to turn here since each piece fits its neighbours by itself.
   * A road also takes the taps that follow as its points (`releaseTouchRoad`).
   * @returns {Promise<'single' | 'pending' | 'none'>}
   */
  scene.onTouchPaintEnd = async () => {
    if (roadPaint.active) {
      return releaseTouchRoad();
    }
    if (!housePaint.active) {
      return 'none';
    }
    if (housePaint.path.length <= 1) {
      cancelHousePaint();
      return 'single';
    }
    // Nothing of the plan can be laid (all red): there is nothing to confirm, the player is told why and the ghost stays free to move
    if (planHouseDrag().valid.length === 0) {
      await commitHousePaint();
      return 'none';
    }
    touchPaintPending = true;
    const last = housePaint.path[housePaint.path.length - 1];
    placementRotationHud?.show({ x: last.x, y: last.y, gridSize: 1, canSelectMesh: false, canRotate: false });
    return 'pending';
  };

  // A second finger landed: the player moves the map. What the first finger had begun is given up, and the points of a road stay as they were.
  scene.onTouchPaintAbandon = () => {
    if (housePaint.active) {
      cancelHousePaint();
    }
    if (!roadPaint.active) {
      return;
    }
    if (roadPaint.route) {
      holdRoadRoute(roadPaint.route);
      awaitRoadConfirmation();
    } else {
      cancelRoadPaint();
    }
  };

  scene.onPlacementHover = (focusedObject) => {
    // The eraser (playing): the building under the cursor is lit whole before any click. While the square is being drawn, its own preview is shown instead.
    if (resolveActiveBehaviorMode() === BEHAVIOR_MODE.ERASE && !isEditorMode() && !erasePaint.active) {
      showEraseHoverPreview(focusedObject);
    }
    discardTouchPendingIfDisabled();
    if (touchPendingPlacement || touchPaintPending) {
      return;
    }
    if (roadPaint.route && !roadPaint.active) {
      const { x, y } = focusedObject?.userData ?? {};
      aimRoad(typeof x === 'number' && typeof y === 'number' ? { x, y } : null);
    }
    placementGhostSession.sync(focusedObject);
  };

  // Build tool + 1 finger: green/red ghost follows the finger (2 fingers still pan/zoom).
  // A ghost waiting for its confirmation does not take the finger away from the placement: dragging moves it again (see `onPlacementTouchDrag`).
  scene.preferPlacementTouchDrag = () => resolveActiveBehaviorMode() === BEHAVIOR_MODE.BUILD;

  // The finger drags: the ghost that was anchored (with its bar) is picked up and follows it, green or red as before it was anchored; letting go anchors it again.
  // With a road tool the tile stays where it is, and the finger carries the road on from it.
  scene.onPlacementTouchDrag = () => {
    if (touchPendingPlacement && roadPaint.active) takeGhostIntoRoute();
    else cancelTouchPendingPlacement();
  };

  /**
   * Build mode: R is reserved for the placement ghost (camera R is blocked).
   * Rotates the ghost mesh when it is visible; otherwise R is consumed but has no effect.
   * @returns {boolean} true if build mode is active (blocks camera rotation)
   */
  /**
   * Build mode: S selects the next mesh of the active tool's `selectableMeshes`.
   * Only consumed (blocking camera S) when the tool actually offers a choice.
   * @returns {boolean}
   */
  function cycleMeshSelection() {
    if (resolveActiveBehaviorMode() !== BEHAVIOR_MODE.BUILD) {
      return false;
    }
    if (getSelectableMeshIds(activeToolId).length === 0) {
      return false;
    }
    if (touchPendingPlacement) {
      selectMeshForPendingPlacement();
      return true;
    }
    selectedMeshIndex += 1;
    placementGhostSession.sync();
    return true;
  }
  scene.onCycleMeshSelection = cycleMeshSelection;

  scene.onRotateBuildingTool = () => {
    if (resolveActiveBehaviorMode() !== BEHAVIOR_MODE.BUILD) {
      return false;
    }

    if (touchPendingPlacement) {
      if (scene.placementGhost?.active) {
        scene.placementGhost.rotateStep();
        touchPendingPlacement.rotationStep = scene.placementGhost.rotationStep;
      }
      return true;
    }

    if (scene.placementGhost?.active) {
      placementGhostSession.rotateGhostStep();
    }
    return true;
  };

  /**
   * Keyboard autonomy while a placeable tool is active:
   * - Arrows nudge the ghost one tile (screen-relative to camera; WASD still pans).
   * - Enter places at the current ghost tile.
   * @param {KeyboardEvent} event
   * @returns {boolean}
   */
  scene.onPlacementKeyboard = (event) => {
    if (resolveActiveBehaviorMode() !== BEHAVIOR_MODE.BUILD) {
      return false;
    }
    if (touchPendingPlacement || scene.placementGhost?.anchored) {
      return false;
    }
    if (event.ctrlKey || event.altKey || event.metaKey) {
      return false;
    }

    if (event.key === 'Enter') {
      const tile = scene.placementGhost?.tile;
      if (!tile) {
        return false;
      }
      // The key is a click: pressed, then released (a road puts a point, a house is placed)
      void scene.onObjectSelected({
        userData: { x: tile.x, y: tile.y },
        info: '',
        name: activeToolId,
      })
        .then(() => scene.onRoadPaintEnd())
        .catch((error) => console.error('[game] Enter could not place:', error));
      return true;
    }

    if (!isPlacementNudgeArrowKey(event)) {
      return false;
    }

    if (!city || typeof city.size !== 'number') {
      return false;
    }

    const cam = scene.camera;
    const azimuth = typeof cam?.azimuth === 'number' ? cam.azimuth : 0;
    const { dx, dy } = gridDeltaForArrowKey(event.key, azimuth);

    const current = scene.placementGhost?.tile;
    let x;
    let y;
    if (current) {
      x = current.x + dx;
      y = current.y + dy;
    } else {
      const origin = cam?.origin;
      const seedX = typeof origin?.x === 'number' ? origin.x : city.size / 2;
      const seedY = typeof origin?.z === 'number' ? origin.z : city.size / 2;
      const seeded = clampGridTile(seedX, seedY, city.size);
      x = seeded.x + dx;
      y = seeded.y + dy;
    }

    const next = clampGridTile(x, y, city.size);
    placementGhostSession.sync({ userData: { x: next.x, y: next.y } });
    return true;
  };

  window.addEventListener('mouseup', (event) => {
    // Release may happen outside the canvas — still end camera drag / road paint
    scene.onMouseUp?.(event);
    if (roadPaint.active) {
      void releaseRoadPaint();
    }
    if (housePaint.active) {
      void commitHousePaint();
    }
  });

  window.addEventListener('blur', () => {
    scene.camera?.releaseAllMouseButtons?.();
  });

  const canvasEl = scene.domElement || document.querySelector('canvas');
  if (canvasEl) {
    canvasEl.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      // Ensure right-drag ends even if the browser eats mouseup for the menu
      scene.camera?.onMouseUp?.({ button: 2 });
    });
    canvasEl.addEventListener('mousedown', scene.onMouseDown.bind(scene), false);
    canvasEl.addEventListener('mousemove', scene.onMouseMove.bind(scene), false);
    canvasEl.addEventListener('wheel', scene.onMouseWheel.bind(scene), { passive: false });
    canvasEl.addEventListener('touchstart', scene.onTouchStart.bind(scene), { passive: false });
    canvasEl.addEventListener('touchmove', scene.onTouchMove.bind(scene), { passive: false });
    canvasEl.addEventListener('touchend', scene.onTouchEnd.bind(scene), { passive: false });
    document.addEventListener('keydown', scene.onKeyBoardDown.bind(scene), false);
    document.addEventListener('keyup', scene.onKeyBoardUp.bind(scene), false);
  } else {
    document.addEventListener('mousedown', scene.onMouseDown.bind(scene), false);
    document.addEventListener('mousemove', scene.onMouseMove.bind(scene), false);
    document.addEventListener('wheel', scene.onMouseWheel.bind(scene), { passive: false });
    document.addEventListener('touchstart', scene.onTouchStart.bind(scene), { passive: false });
    document.addEventListener('touchmove', scene.onTouchMove.bind(scene), { passive: false });
    document.addEventListener('touchend', scene.onTouchEnd.bind(scene), { passive: false });
    document.addEventListener('keydown', scene.onKeyBoardDown.bind(scene), false);
    document.addEventListener('keyup', scene.onKeyBoardUp.bind(scene), false);
  }

  infoObjectCloseBtn.addEventListener('click', () => {
    if (infoObjectOverlay.classList.contains('active')) {
      closeBuildingInfoOverlay(infoObjectOverlay);
    }
    const canvas = document.querySelector('canvas');
    if (canvas) {
      canvas.classList.remove('pointer-events-disabled');
    }
    if (scene.controls) {
      scene.controls.enabled = true;
    }
    if (scene.suppressInput) {
      scene.suppressInput(200);
    }
    game.play();
  });

  // Read once: the mode is chosen before the game is opened (settings page).

  game = {
    scene,
    city,
    runtime,
    travelToHamlet,
    getActiveHamletId,

    async update(tick, { silent = false } = {}) {
      // What the server's day left to act on is acted on once.
      const day = serverDay;
      serverDay = null;
      await runGameTick({
        time: tick,
        hosted: serverMode !== null && { day },
        // A day the server has computed and written is finished, paused or not.
        shouldAbort: () => serverMode === null && (isPause || isOver),
        city,
        scene,
        runtime,
        housing,
        employment,
        gameStore,
        gameUI,
        refreshEmploymentPresentation: refreshEmploymentPresentationForCity,
        objectivesTracker,
        onGameOver: () => {
          isOver = true;
        },
        presentIncomingNewsEvents,
        applyTutorialAllowedTools,
        showTutorialObjective: showTutorialProgress,
        syncLimitedBuildingButtonsOnHamletChange,
        silent,
      });
      if (!silent) {
        // Felled trees are gone: the placement gate must not count them anymore.
        await refreshPlacementPresentation();
        if (!isEditorMode()) await showSites();
      }
    },

    /** The player has the abandoned castle taken down: a site like the others, on its own ground. */
    async dismantleCastle() {
      await followOrderedSites([await constructionApi.castle.dismantle({ city, turn: time })]);
    },

    /** The player keeps it after all. @returns {Promise<boolean>} false when a wall has fallen: it is too late */
    async keepCastle() {
      const kept = await constructionApi.castle.keep({ city, turn: time });
      if (kept) await showSitesGivenUp();
      return kept;
    },

    /** Resolves when the hamlet's scene is loaded and the loader is gone: what a new game's opening waits for. */
    whenSceneReady: () => hamletSceneGate,

    refreshEmployment: refreshEmploymentPresentationForCity,
    /** The player changed who does what, in the Travail screen: the tutorial follows it, and so do the circles (a site may have found its builders). */
    followWorkChange: () => {
      void advanceTutorialAfterPlacement();
      void refreshHudReminders().catch((error) => console.error('[game] The reminders could not be refreshed:', error));
    },
    runSimulationPass,
    runScenePresentationPass,

    pause() {
      isPause = true;
      gameUI.setPaused(true);
    },

    /**
     * Construction mode: the game is paused (without the pause overlay) and stays paused while the player builds; the many `play()` calls that end a
     * placement do nothing until the mode ends. Whether the game ran before is remembered, so a game the player had paused stays paused.
     */
    enterConstructionPause() {
      if (constructionPause) {
        return;
      }
      constructionPause = { resumeOnExit: !isPause };
      isPause = true;
      gameUI.setPaused(true);
      gameUI.setConstructionPause(true);
    },

    async leaveConstructionPause() {
      if (!constructionPause) {
        return;
      }
      // The game stays paused while what was built is digested (the pause is only lifted below), so no day starts on a half-synchronised city
      let digested = true;
      try {
        await settlePendingChanges();
      } catch (error) {
        digested = false;
        console.error('[game] What the construction mode built could not be digested:', error);
        tellPlayer('error', `La construction n'a pas pu être finalisée : ${error.message}. Le jeu reste en pause.`);
      }
      const { resumeOnExit } = constructionPause;
      constructionPause = null;
      gameUI.setConstructionPause(false);
      if (resumeOnExit && digested) {
        await game.play();
      }
    },

    async play() {
      if (constructionPause) {
        return;
      }
      isPause = false;
      gameUI.setPaused(false);
      if (objectivesTracker.enabled) {
        await objectivesTracker.checkObjectives(0);
      }
    },

    replay() {
      performReset();
    },

    setInfo(key, info) {
      if (!infos.key) {
        infos.assign(...infos, { key: info });
      }
    },

    getInfo(key) {
      if (infos[key]) {
        return infos[key];
      }
    },

    get paused() {
      return isPause;
    },

    /** Whether something on screen is waiting for Escape: a panel, a dialog, or a tool to put down. */
    escapeTaken() {
      return isModalBlockingEscapeToSelect()
        || document.querySelector('.mobile-build-bar--open') !== null
        || shouldReturnToSelectOnEscape(activeToolId, behaviorModeOptions);
    },

    /** Resolves once no day is being played: the game's records are then whole. A tick that waits for the opening to be read plays no day. */
    async whenDayDone() {
      while (dayInProgress) await new Promise((resolve) => setTimeout(resolve, 50));
    },

    /**
     * The paused game is about to go, its database with it: resolves once nothing reads or writes it any more. A day being written is finished; one that still
     * waits for the server is given up, as it could wait for ever.
     */
    async settle() {
      serverMode?.giveUp();
      await game.whenDayDone();
      await cityEventWrites;
      await settleHudRefresh();
    },

    get activeToolId() {
      return activeToolId;
    },

    setActiveToolId(toolId) {
      cancelTouchPendingPlacement();
      const toolChanged = toolId !== activeToolId;
      activeToolId = toolId;
      scene.reachOverlay.clear();
      selectedMeshIndex = 0;
      gameUI.activeToolId = toolId;
      placementGhostSession.onToolChanged();
      // The reminders depend on the tool in hand (picking the mayor's house to place it is the guided way: nothing to remind).
      void refreshHudReminders().catch((error) => console.error('[game] The reminders could not be refreshed:', error));
      // What a building needs (a hub in reach, a natural resource, a supplier) is said when it is picked.
      if (toolChanged && isActivePlacementTool(toolId)) {
        const placingType = resolvePlacementBuildingId(toolId);
        showPlacementNeedsNotification(placingType);
        if (!isEditorMode()) showChainGapNotification(placingType, city);
      }
      if (toolChanged && isRoadBuildingType(toolId) && skillToBuildRoad(toolId)) {
        void checkRoadSkill(toolId).catch((error) => console.error('[game] the skill a road asks could not be checked:', error));
      }
      if (isEditorTerrainTool(toolId)) {
        void getKenneyNatureTerrainAdapter().ensureTerrainTemplate(toolId);
      } else if (isEditorNatureTool(toolId)) {
        void getKenneyNaturePropAdapter().ensurePropLoaded(toolId);
      }
      // The points of a road, like a plan waiting for its confirmation, do not outlive the tool they were put with
      if (toolChanged && (roadPaint.active || roadPaint.route)) {
        cancelRoadPaint();
      }
      if (touchPaintPending && toolChanged) {
        cancelHousePaint();
      }
      if (housePaint.active && !isPlotDragTool(toolId)) {
        cancelHousePaint();
      }
      if (erasePaint.active) {
        cancelErasePaint();
      }
      if (plotPaint.active) {
        cancelPlotPaint();
      }
      // The eraser's hover light must not stay on the map once another tool is in hand (a paint in progress keeps its own preview).
      if (!roadPaint.active && !roadPaint.route && !housePaint.active && !erasePaint.active && !plotPaint.active) {
        scene.roadPaintPreview.clear();
      }
    },

    startInterval() {
      if (!gameLoop) {
        return;
      }
      gameLoop.setIntervalMs(getTickIntervalMs());
    },

    get time() {
      return time;
    },
  };

  /** The deaths the hamlet's clock holds (hamletClock.js): written again only when somebody died. */
  let savedDeaths = null;
  /** Whether a tick is playing days, not merely waiting to be allowed to. */
  let dayInProgress = false;
  const recordDayPace = createDayPace({ report: logPlay });
  gameLoop = new GameLoop({
    intervalMs: getTickIntervalMs(),
    // The error is the real message (what failed), not a generic sentence: the cause has to be visible right away.
    onError: (error) => {
      const message = error instanceof Error ? error.message : String(error);
      tellPlayer('error', `Un jour a échoué et n'a pas été terminé : ${message}`);
      // The books say it too: a failed day may leave them incomplete. If the journal itself is what is broken, that is logged (tagged), never hidden.
      accounting.recordDayFailure({ turn: time, message }).catch((journalError) => {
        console.error('[GameLoop] The failed day could not be written in the journal:', journalError);
      });
    },
    onTick: async () => {
      await awaitBudgetReady();
      // The loop starts with the page, the scene a moment later: a day waits for it. A scene that failed to load never gets days
      // (they would fail on its empty grid, every tick): the loop stops and the cause is said once, with its error.
      await hamletSceneGate;
      if (sceneLoadError) {
        gameLoop.stop();
        console.error('[game] no day is simulated: the hamlet scene was not loaded, see the error above:', sceneLoadError);
        return;
      }
      if (isPause || isOver) {
        return;
      }
      dayInProgress = true;
      try {
        await playDays();
      } finally {
        dayInProgress = false;
      }
    },
  });

  async function playDays() {
    // The server opens this game before a first day is counted.
    if (serverMode) {
      try {
        await serverMode.join(time);
      } catch (error) {
        if (error instanceof DayGivenUp) return;
        // Told to the player by the server mode: the game waits for them, nothing of the day was played.
        if (error instanceof ServerRefusal) {
          game.pause();
          return;
        }
        gameLoop.stop();
        throw error;
      }
      // Paused while the server was opening the game: no day has begun.
      if (isPause || isOver) return;
    }
    // Fast-forward (speed levels 10-13): batch several simulated days into this one
    // tick fire, rendering only the batch's last day — see SPEED_LEVELS_DAYS.
    const days = getDaysPerTick();
    for (let day = 0; day < days; day += 1) {
      const startedAt = performance.now();
      // The server computes the day and writes it while the clock still stands on the last one: what is read of the game to send it is then dated right.
      if (serverMode) {
        try {
          serverDay = await serverMode.playDay(time + 1);
        } catch (error) {
          if (error instanceof DayGivenUp) return;
          if (error instanceof ServerRefusal) {
            game.pause();
            return;
          }
          gameLoop.stop();
          throw error;
        }
      }
      const computed = performance.now() - startedAt;
      time += 1;
      await writeHamletClock(requireActiveHamletId(), time);
      // The capital decided on that day, before this hamlet reached it: the server holds the older rates.
      if (serverMode && (await accounting.federalRatesChangeOn(time))) serverMode.gameChanged();
      const silent = day < days - 1;
      await game.update(time, { silent });
      if (getCumulativeDeaths() !== savedDeaths) {
        await writeHamletDeaths(requireActiveHamletId(), getDeathsByCause());
        savedDeaths = getCumulativeDeaths();
      }
      recordDayPace({ turn: time, total: performance.now() - startedAt, computed, allowed: gameLoop.intervalMs / days });
      const stopping = isPause || isOver;
      // The panels that follow the turn (shelf-life bars, finances board) read the journal or the supply again on this event: a silent day of a batch is never shown,
      // so it does not announce itself. The day the batch stops on (pause, game over) is announced, so the screen ends on the latest state.
      if (!silent || stopping) {
        getSharedEventBus().publish({ type: 'game.turnAdvanced', turn: time });
      }
      if (stopping) {
        break;
      }
    }
  }
  gameLoop.start();

  scene.start();

  try {
    const target = document.getElementById('game-window');
    if (target) {
      const inputManager = new InputManager();
      inputManager.attach(target);
      registerAppService('inputManager', inputManager);
    }
  } catch (_) {}

  if (scene && scene.camera) {
    import('../dom/shell/mobile-controls.js')
      .then(({ initMobileControls }) => {
        initMobileControls(scene.camera);
      })
      .catch((error) => {
        console.warn('[Game] Failed to initialize mobile controls:', error);
      });
  }

  registerAppService('game', game);
  bindSessionRuntime({ game, city, scene });
  if (import.meta.env.DEV) window.__game = game;

  return game;
}
