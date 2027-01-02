/**
 * The sheet of the abandoned castle — pure format.
 */

import { CASTLE_CHANGE_WORDS, castleFinds, castleKeeps, castleWorks } from '../../../../../shared/construction-catalog/castleStory.js';

const DISMANTLE = Object.freeze({ label: 'Déconstruire', answer: 'dismantle', main: true });
const KEEP = Object.freeze({ label: 'Garder le château', answer: 'keep', main: false });
const WHO_WORKS = '> work : Choisir qui déconstruit';

const storesLeft = (monthsLeft) => (monthsLeft > 0
  ? `Toute la ville y trouve encore à manger et à boire pour **${monthsLeft} mois**.`
  : 'Le grenier est vide et le puits ne donne plus rien.');

/**
 * What the sheet says of the castle and offers, from what the player decided of it (castleDesk.js).
 * @param {{ story: string, castle: { choice: null | 'dismantled' | 'kept', underway: boolean, monthsLeft: number } }} model
 * @returns {{ text: string, answers: Array<{ label: string, answer: string, main: boolean }> }}
 */
export function castleSheetOf({ story, castle: { choice, underway, monthsLeft } }) {
  const lines = (...blocks) => blocks.join('\n\n');
  if (choice === null) {
    return { text: lines(story, '## Et maintenant, qu’en faire ?', ...castleFinds(), `${castleWorks()}\n${WHO_WORKS}`, castleKeeps(), CASTLE_CHANGE_WORDS), answers: [DISMANTLE, KEEP] };
  }
  if (choice === 'kept') return { text: lines(story, 'Vous avez choisi de le **garder**.', castleKeeps(), `${castleWorks()}\n${WHO_WORKS}`, CASTLE_CHANGE_WORDS), answers: [DISMANTLE] };
  if (underway) return { text: lines(story, '## Il est en cours de déconstruction', storesLeft(monthsLeft), WHO_WORKS), answers: [] };
  return { text: lines(story, '## Le chantier est arrêté', storesLeft(monthsLeft), WHO_WORKS), answers: [{ ...DISMANTLE, label: 'Reprendre le chantier' }] };
}
