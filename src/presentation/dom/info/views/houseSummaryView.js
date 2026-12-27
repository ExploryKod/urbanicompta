/**
 * The Résumé tab of a house — view layer (DOM only): the verdict, what happens to the house, the figures to know, then its needs.
 */

import { noticeModal } from '../../shell/ConfirmModal.js';
import { summaryCards, summaryVerdictSection } from './buildingSummaryView.js';
import { mountExplorersPanel } from './explorersPanel.js';
import { addInfoAction } from './infoActions.js';

/** @param {ReadonlyArray<{ icon: string, text: string }>} moves who is about to come, who left, the explorer who left from here */
function movesList(moves) {
  const list = document.createElement('ul');
  list.className = 'house-moves';
  list.setAttribute('aria-label', 'Arrivées et voyages');
  list.append(...moves.map(({ icon, text }) => {
    const line = document.createElement('li');
    const sign = document.createElement('span');
    sign.setAttribute('aria-hidden', 'true');
    sign.textContent = icon;
    const words = document.createElement('span');
    words.textContent = text;
    line.append(sign, words);
    return line;
  }));
  return list;
}

/**
 * @param {HTMLElement} container
 * @param {ReturnType<typeof import('../presenters/formats/houseSummaryFormat.js').formatHouseSummaryModel>} model
 */
export async function renderHouseSummaryView(container, model) {
  container.replaceChildren();
  const root = document.createElement('div');
  root.className = 'building-summary';
  root.append(summaryVerdictSection(model));
  if (model.moves.length > 0) root.append(movesList(model.moves));
  if (model.explorers) {
    const explorers = document.createElement('div');
    await mountExplorersPanel(explorers, model.explorers);
    root.append(explorers);
  }
  if (model.cards.length > 0) root.append(summaryCards(model.cards));
  if (model.needs.length > 0) {
    const needs = document.createElement('section');
    const title = document.createElement('h3');
    title.className = 'building-summary__heading';
    title.textContent = 'Besoins';
    needs.append(title, summaryCards(model.needs));
    root.append(needs);
  }
  container.append(root);
  if (model.history) {
    addInfoAction(container, { icon: '📜', label: 'Historique', title: 'qui a habité ici, et pourquoi ils sont partis', run: () => { void noticeModal(model.history); } });
  }
  if (model.deed) addInfoAction(container, { ...model.deed, run: () => { void model.deed.open(); } });
}
