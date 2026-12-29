import { statusIconMeaning } from '../tools/StatusIconTooltip.js';

const PICTURES = '/resources/textures/status';

/**
 * The problems of the buildings that get a circle: the alerts the map shows over them, with the same pictures. What is not here is told otherwise: hunger by the dépêches, an empty house or
 * one that mourns by its icon on the map, for there is nothing to repair.
 * @type {Readonly<Record<string, Readonly<{ title: string, icon: string, tone: 'urgent' | 'warning' }>>>} by the name of the map's icon
 */
const BUILDING_PROBLEMS = Object.freeze({
  'collapse-risk': Object.freeze({ title: 'Manque d’entretien', icon: `${PICTURES}/collapse-risk.svg`, tone: 'urgent' }),
  'unpaid-debts': Object.freeze({ title: 'Dettes impayées', icon: '/icons/lock.svg', tone: 'urgent' }),
  'no-road': Object.freeze({ title: 'Sans route', icon: `${PICTURES}/no-road.png`, tone: 'warning' }),
  'no-work': Object.freeze({ title: 'Sans travailleurs', icon: `${PICTURES}/no-work_colored.png`, tone: 'warning' }),
  'no-resource': Object.freeze({ title: 'Plus de ressource', icon: `${PICTURES}/no-resource.svg`, tone: 'warning' }),
  'input-shortage': Object.freeze({ title: 'Matière manquante', icon: `${PICTURES}/input-shortage.svg`, tone: 'warning' }),
  'hub-full': Object.freeze({ title: 'Stock plein', icon: `${PICTURES}/hub-full.svg`, tone: 'warning' }),
  'hub-closed': Object.freeze({ title: 'Places fermées', icon: `${PICTURES}/no-work_colored.png`, tone: 'warning' }),
  'failed-sell': Object.freeze({ title: 'Vente ratée', icon: `${PICTURES}/failed-sell.svg`, tone: 'warning' }),
});

/**
 * One alert per kind of problem, with the buildings that have it.
 * @param {ReadonlyArray<{ name: string, instanceId: string, type: string, liquidationInMonths: number | null }>} found what the map shows (scene.listBuildingAlerts)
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
    for (const { instanceId, type, liquidationInMonths } of alerts) {
      const text = statusIconMeaning(name, { liquidationInMonths, emptyMeaning: null, mourningMeaning: null });
      lines.set(text, [...(lines.get(text) ?? []), { instanceId, type }]);
    }
    return { id: `building-${name}`, ...BUILDING_PROBLEMS[name], count: alerts.length, lines: [...lines].map(([text, buildings]) => ({ text, buildings })) };
  });
}
