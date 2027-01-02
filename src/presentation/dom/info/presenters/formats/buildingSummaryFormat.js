/**
 * The Résumé tab of a workplace — pure format: is all well, and the few figures to know. It computes nothing of its own: the problems are the Problèmes tab's, the
 * messages the Messages tab's, the solidity the État tab's, the stock the Stocks tab's. Each figure names the tab that says more.
 */

import { staffFigureOf } from '../../../../../shared/building-catalog/staffingFigures.js';
import { HEALTH_LABELS } from '../../../../../shared/population/HealthFactorCatalog.js';
import { MEAL_LABELS } from '../../../../../shared/population/MealCatalog.js';
import { BUILDING_INFO_TAB_IDS } from '../../buildingInfoTabCatalog.js';
import { formatFireModel } from './fireFormat.js';
import { formatMessagesModel } from './messagesInfoFormat.js';
import { formatProblemsModel } from './problemsInfoFormat.js';
import { formatProductionBlocks } from './productionFormat.js';
import { formatSolidityModel } from './solidityFormat.js';

/** The problems said on the summary itself; the others are one press away. */
const SHOWN_PROBLEMS = 3;

const SOLIDITY_TONES = Object.freeze({ sound: 'ok', warning: 'warning', 'at-risk': 'danger' });

/**
 * @typedef {object} SummaryCard
 * @property {string} icon
 * @property {string} label
 * @property {string | null} value null when the bar's own figures are the value
 * @property {string | null} note
 * @property {'ok' | 'warning' | 'danger'} tone
 * @property {{ total: number, capacity: number | null } | null} fill
 * @property {string} tabId the tab the card opens
 */

function staffCard(vm) {
  if (!vm.buildingRow?.employees) return null;
  const need = staffFigureOf(vm.buildingRow, 'worker_need');
  if (need <= 0) return null;
  const workers = staffFigureOf(vm.buildingRow, 'worker');
  const away = [[HEALTH_LABELS.absentWorkers, vm.supplyView?.absentWorkers], [MEAL_LABELS.weakenedWorkers, vm.supplyView?.weakenedWorkers]].filter(([, count]) => count > 0);
  return {
    icon: '👷',
    label: 'Personnel',
    value: `${workers} / ${need}`,
    note: away.map(([label, count]) => `${label} : ${count}`).join(' · ') || null,
    tone: workers === 0 ? 'danger' : workers < need ? 'warning' : 'ok',
    fill: null,
    tabId: BUILDING_INFO_TAB_IDS.state,
  };
}

function solidityCard(vm) {
  const solidity = formatSolidityModel(vm);
  if (!solidity) return null;
  return { icon: '🧱', label: solidity.title, value: `${solidity.percent} %`, note: null, tone: SOLIDITY_TONES[solidity.status], fill: null, tabId: BUILDING_INFO_TAB_IDS.state };
}

/** How strong it burns, or a risk of fire that is worth a look; nothing for an ordinary one. */
function fireCard(vm) {
  const fire = formatFireModel(vm);
  if (!fire || fire.status === 'sound') return null;
  return { icon: '🔥', label: fire.title, value: fire.burning ? `${fire.percent} %` : fire.text, note: null, tone: SOLIDITY_TONES[fire.status], fill: null, tabId: BUILDING_INFO_TAB_IDS.state };
}

/** The first line: all is well, or what is not. Messages alone are not a problem, but they are not silence either. */
export function summaryVerdict({ problems, moreProblems, messages }) {
  const count = problems.length + moreProblems;
  if (count > 0) return `⚠️ ${count} problème${count > 1 ? 's' : ''}`;
  return messages > 0 ? '💬 Aucun problème, mais un message à lire' : '✅ Tout va bien';
}

/**
 * @param {import('../../buildingInfoTypes.js').BuildingInfoViewModel} vm
 * @param {{ tabId: string, stocks: ReadonlyArray<{ title: string, total: number, capacity: number | null }>, missing: ReadonlyArray<{ category: string, icon: string, label: string }> } | null} stock
 *   what the building holds (null: it holds nothing), and the goods it should sell and has none of
 * @returns {{ verdict: string, problems: ReadonlyArray<object>, moreProblems: number, messages: number, production: ReadonlyArray<import('./productionFormat.js').ProductionBlock>, cards: ReadonlyArray<SummaryCard>, missing: ReadonlyArray<object> }}
 */
export function formatBuildingSummaryModel(vm, stock) {
  const problems = formatProblemsModel(vm).groups.flatMap((group) => group.lines).filter((line) => line.kind === 'problem');
  const messages = formatMessagesModel(vm).complaints.length;
  const cards = [
    staffCard(vm),
    solidityCard(vm),
    fireCard(vm),
    ...(stock?.stocks ?? []).map(({ title, total, capacity }) => ({ icon: '', label: title, value: null, note: null, tone: 'ok', fill: { total, capacity }, tabId: stock.tabId })),
    messages > 0
      ? { icon: '💬', label: messages > 1 ? 'Messages' : 'Message', value: String(messages), note: null, tone: 'warning', fill: null, tabId: BUILDING_INFO_TAB_IDS.messages }
      : null,
  ].filter((card) => card !== null);
  const said = { problems: problems.slice(0, SHOWN_PROBLEMS), moreProblems: Math.max(0, problems.length - SHOWN_PROBLEMS), messages };
  return { ...said, verdict: summaryVerdict(said), production: formatProductionBlocks(vm), cards, missing: stock?.missing ?? [] };
}
