/**
 * What a workplace makes, for its Résumé tab — pure format: the recipe, how far it is, and when it gives or what stops it. The figures are ProductionProgressPolicy's; the stocks are the
 * cards under it and are not repeated.
 */

import { displayMonthByIndex } from '../../../../../composition/supplyTimeLabels.js';
import { goodAmount, goodIcon, goodLabel } from '../../../shell/CatalogVocabulary.js';

/** @typedef {import('../../../../../contexts/supply/domain/policies/ProductionProgressPolicy.js').ProductionProgress} ProductionProgress */

/**
 * @typedef {object} ProductionBlock
 * @property {ReadonlyArray<{ icon: string, text: string, lacking: string | null }>} inputs
 * @property {ReadonlyArray<{ icon: string, text: string }>} outputs
 * @property {ReadonlyArray<{ icon: string, label: string, done: boolean }>} steps
 * @property {number} percent
 * @property {string} status
 * @property {'ok' | 'warning' | 'danger'} tone
 * @property {string | null} note
 */

const daysText = (count) => `${count} jour${count > 1 ? 's' : ''}`;
const withGood = (category, count) => `${count} ${goodLabel(category)}`;

const HALTS = Object.freeze({
  road: { tone: 'danger', say: () => 'À l’arrêt : pas de route' },
  staff: { tone: 'danger', say: ({ harvest }) => (harvest ? 'Récolte en cours : personne aux champs' : 'À l’arrêt : personne n’y travaille') },
  resource: { tone: 'danger', say: () => 'À l’arrêt : plus de ressource à portée' },
  full: { tone: 'warning', say: () => 'En pause : plus de place' },
  input: { tone: 'warning', say: ({ inputs }) => `En attente : ${inputs.filter(({ lacking }) => lacking > 0).map(({ category }) => goodLabel(category)).join(', ')}` },
});

function statusOf(progress) {
  const { halt, harvest, daysLeft, rhythm } = progress;
  if (halt) {
    if (!HALTS[halt]) throw new Error(`[production] no words for a production stopped by "${halt}"`);
    return HALTS[halt].say(progress);
  }
  if (harvest?.underWay) return daysLeft === 0 ? 'Récolte en cours : dernier jour' : `Récolte en cours : encore ${daysText(daysLeft)}`;
  if (harvest) return `Récolte en ${displayMonthByIndex(harvest.monthIndex).toLowerCase()}${harvest.yearsAhead > 0 ? ' de l’an prochain' : ''}`;
  if (rhythm === 'day') return 'Un peu chaque jour';
  return daysLeft === 0 ? 'Production dès demain' : `Prochaine production dans ${daysText(daysLeft)}`;
}

function noteOf(progress) {
  const { goods: [category], harvest, gathered, makes, makesFullyStaffed } = progress;
  if (harvest?.underWay) return `Déjà récolté : environ ${goodAmount(category, gathered)}`;
  if (harvest) return 'Pour une année ordinaire, avec tout le personnel';
  return makes < makesFullyStaffed ? `Avec tout le personnel : ${withGood(category, makesFullyStaffed)}` : null;
}

/** @param {ProductionProgress} progress @returns {ProductionBlock} */
function blockOf(progress) {
  const { goods, makes, inputs, steps, done, total, halt, rhythm } = progress;
  return {
    inputs: inputs.map(({ category, need, lacking }) => ({ icon: goodIcon(category), text: withGood(category, need), lacking: lacking > 0 ? `il en manque ${lacking}` : null })),
    outputs: goods.map((category) => ({ icon: goodIcon(category), text: `${withGood(category, makes)}${rhythm === 'day' ? ' par mois' : ''}` })),
    steps: steps.map(({ icon, label, done: isDone }) => ({ icon, label, done: isDone })),
    percent: Math.round((done / total) * 100),
    status: statusOf(progress),
    tone: halt ? HALTS[halt].tone : 'ok',
    note: noteOf(progress),
  };
}

/** Two goods made of nothing bought, at the same pace: one line for both (the stone, the iron and the gold of a mine). */
const sameBlock = (a, b) => [a, b].every(({ inputs, steps, note }) => inputs.length === 0 && steps.length === 0 && note === null) && a.status === b.status && a.percent === b.percent;

/** @param {import('../../buildingInfoTypes.js').BuildingInfoViewModel} vm @returns {ReadonlyArray<ProductionBlock>} empty for a building that makes nothing */
export function formatProductionBlocks(vm) {
  const blocks = [];
  for (const block of (vm.production ?? []).map(blockOf)) {
    const alike = blocks.findIndex((other) => sameBlock(other, block));
    if (alike === -1) blocks.push(block);
    else blocks[alike] = { ...blocks[alike], outputs: [...blocks[alike].outputs, ...block.outputs] };
  }
  return blocks;
}
