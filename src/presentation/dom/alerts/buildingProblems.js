import { howToFindBuilders, siteName } from '../construction/constructionSiteModal.js';
import { statusIconMeaning } from '../tools/StatusIconTooltip.js';

const PICTURES = '/resources/textures/status';

/**
 * The problems of the buildings that get a circle: the alerts the map shows over them, with the same pictures. What is not here is told otherwise: hunger by the dépêches, an empty house or
 * one that mourns by its icon on the map, for there is nothing to repair.
 * @type {Readonly<Record<string, Readonly<{ title: string, icon: string, tone: 'urgent' | 'warning', pressing: boolean }>>>} by the name of the map's icon
 */
const BUILDING_PROBLEMS = Object.freeze({
  'on-fire': Object.freeze({ title: 'Incendie', icon: '🔥', tone: 'urgent', pressing: true }),
  'collapse-risk': Object.freeze({ title: 'Manque d’entretien', icon: `${PICTURES}/collapse-risk.svg`, tone: 'urgent', pressing: true }),
  'unpaid-debts': Object.freeze({ title: 'Dettes impayées', icon: '/icons/lock.svg', tone: 'urgent', pressing: true }),
  'no-road': Object.freeze({ title: 'Sans route', icon: `${PICTURES}/no-road.png`, tone: 'warning', pressing: false }),
  'no-work': Object.freeze({ title: 'Sans travailleurs', icon: `${PICTURES}/no-work_colored.png`, tone: 'warning', pressing: false }),
  'no-resource': Object.freeze({ title: 'Plus de ressource', icon: `${PICTURES}/no-resource.svg`, tone: 'warning', pressing: false }),
  'input-shortage': Object.freeze({ title: 'Matière manquante', icon: `${PICTURES}/input-shortage.svg`, tone: 'warning', pressing: false }),
  'hub-full': Object.freeze({ title: 'Stock plein', icon: `${PICTURES}/hub-full.svg`, tone: 'warning', pressing: false }),
  'hub-closed': Object.freeze({ title: 'Places fermées', icon: `${PICTURES}/no-work_colored.png`, tone: 'warning', pressing: false }),
  'failed-sell': Object.freeze({ title: 'Vente ratée', icon: `${PICTURES}/failed-sell.svg`, tone: 'warning', pressing: false }),
});

/**
 * The construction sites nobody can be sent to, with how to find who builds them: nothing will move there until the player does something.
 * @param {ReadonlyArray<import('../../../contexts/construction/domain/policies/SiteWorkPolicy.js').ConstructionSite>} sites
 * @param {number} freeBuilders how many build for nothing in the hamlet
 * @returns {import('./AlertBoard.js').Alert[]} one alert, or none
 */
export function sitesWithoutBuildersAlerts(sites, freeBuilders) {
  if (sites.length === 0) return [];
  const byHelp = new Map();
  for (const site of sites) {
    const help = howToFindBuilders(site, freeBuilders);
    byHelp.set(help, [...(byHelp.get(help) ?? []), `« ${siteName(site)} »`]);
  }
  return [{
    id: 'sites-without-builders', title: 'Chantier sans bâtisseurs', icon: '/icons/construction.svg', tone: 'warning', pressing: true, count: sites.length,
    lines: [...byHelp].map(([more, names]) => ({ text: `Pas assez de monde pour ${names.join(', ')}.`, more })),
  }];
}

/**
 * One alert per kind of problem, with the buildings that have it.
 * @param {ReadonlyArray<{ name: string, instanceId: string, type: string, liquidationInMonths: number | null, fireMeaning: string | null }>} found what the map shows (scene.listBuildingAlerts)
 * @returns {import('./AlertBoard.js').Alert[]}
 */
export function buildingProblemAlerts(found) {
  const byName = new Map();
  for (const alert of found) {
    if (!BUILDING_PROBLEMS[alert.name]) throw new Error(`[alerts] the map reports "${alert.name}", which buildingProblems.js does not know`);
    byName.set(alert.name, [...(byName.get(alert.name) ?? []), alert]);
  }
  return [...byName].map(([name, alerts]) => {
    // The buildings a same sentence says everything of are under one line (the months a company has left are its own).
    const lines = new Map();
    for (const { instanceId, type, liquidationInMonths, fireMeaning } of alerts) {
      const text = statusIconMeaning(name, { liquidationInMonths, emptyMeaning: null, mourningMeaning: null, fireMeaning });
      lines.set(text, [...(lines.get(text) ?? []), { instanceId, type }]);
    }
    return { id: `building-${name}`, ...BUILDING_PROBLEMS[name], count: alerts.length, lines: [...lines].map(([text, buildings]) => ({ text, buildings })) };
  });
}
