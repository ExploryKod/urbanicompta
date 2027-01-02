/**
 * The sheet of the abandoned castle — pure format.
 */

import { CASTLE_STAGES } from '../../../../../shared/construction-catalog/CastleCatalog.js';
import { CASTLE_CHANGE_WORDS, CASTLE_REGRET_WORDS, castleFinds, castleKeeps, castlePace, castleWorks } from '../../../../../shared/construction-catalog/castleStory.js';

const DISMANTLE = Object.freeze({ label: 'Déconstruire le château', answer: 'dismantle' });
const KEEP = Object.freeze({ label: 'Garder le château', answer: 'keep' });
const WHO_WORKS = '> work : Choisir les fouilleurs';

/** What its stores still give the city. @param {{ stage: number, daysLeft: number }} castle */
function storesWords({ stage, daysLeft }) {
  if (daysLeft > 0) return `Toute la ville y trouve encore à manger et à boire pour **${daysLeft} jour${daysLeft > 1 ? 's' : ''}**.`;
  return stage === 0 ? 'Ni vivres ni eau avant le **premier palier**.' : 'Le grenier est vide et le puits ne donne plus rien **jusqu’au prochain palier**.';
}

/**
 * What the sheet says of the castle and offers, from what the player decided of it (castleDesk.js).
 * @param {{ story: string, castle: { choice: null | 'dismantled' | 'kept', underway: boolean, stage: number, daysLeft: number } }} model
 * @returns {{ text: string, answers: Array<{ label: string, answer: string }> }}
 */
export function castleSheetOf({ story, castle: { choice, underway, stage, daysLeft } }) {
  const lines = (...blocks) => blocks.join('\n\n');
  if (choice === null) {
    return { text: lines(story, '## Et maintenant, qu’en faire ?', ...castleFinds(), `${castleWorks()}\n${WHO_WORKS}`, castleKeeps(), CASTLE_CHANGE_WORDS), answers: [DISMANTLE, KEEP] };
  }
  if (choice === 'kept') return { text: lines(story, 'Vous avez choisi de le **garder**.', castleKeeps(), `${castleWorks()}\n${WHO_WORKS}`, CASTLE_CHANGE_WORDS), answers: [DISMANTLE] };
  const regret = stage === 0 ? [CASTLE_REGRET_WORDS] : [];
  const keep = stage === 0 ? [KEEP] : [];
  const where = `**${stage} palier${stage > 1 ? 's' : ''} sur ${CASTLE_STAGES.count}**. ${storesWords({ stage, daysLeft })}`;
  const pace = `${castlePace()}\n${WHO_WORKS}`;
  if (underway) return { text: lines(story, '## Il est en cours de déconstruction', where, pace, ...regret), answers: keep };
  return { text: lines(story, '## Le chantier est arrêté', where, pace, ...regret), answers: [{ ...DISMANTLE, label: 'Reprendre le chantier' }, ...keep] };
}
