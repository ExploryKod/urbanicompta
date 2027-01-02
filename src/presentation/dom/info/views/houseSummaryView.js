/**
 * The Résumé tab of a house — view layer (DOM only): the verdict, what happens to the house, the figures to know, then its needs.
 */

import { equipmentSection } from '../../housing/equipmentSection.js';
import { noticeModal } from '../../shell/ConfirmModal.js';
import { glossaryButton } from '../../shell/glossary.js';
import { goodsTable } from '../../shell/goodsTable.js';
import { signElement } from '../../shell/SignCatalog.js';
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

/** Where the people of the house are, a sign and a figure each; the "?" says what the signs are. @param {ReturnType<typeof import('../presenters/formats/houseSummaryFormat.js').formatHousePeople>} people */
function peopleLine(people) {
  const line = document.createElement('div');
  line.className = 'house-people';
  const list = document.createElement('ul');
  list.setAttribute('aria-label', 'Les habitants aujourd’hui');
  list.append(...people.map(({ sign, name, value }) => {
    const item = document.createElement('li');
    item.title = name;
    const word = document.createElement('span');
    word.className = 'sr-only';
    word.textContent = `${name} : `;
    const figure = document.createElement('strong');
    figure.textContent = value;
    item.append(signElement(sign), word, figure);
    return item;
  }));
  line.append(list, glossaryButton());
  return line;
}

/**
 * @param {HTMLElement} container
 * @param {ReturnType<typeof import('../presenters/formats/houseSummaryFormat.js').formatHouseSummaryModel>} model
 */
export async function renderHouseSummaryView(container, model) {
  container.replaceChildren();
  const root = document.createElement('div');
  root.className = 'building-summary';
  if (model.people.length > 0) root.append(peopleLine(model.people));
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
    needs.append(title, summaryCards(model.needs), ...model.goods.map((flow) => goodsTable(flow, 'Hier')));
    root.append(needs);
  }
  if (model.equipment) root.append(await equipmentSection(model.equipment));
  container.append(root);
  if (model.history) {
    addInfoAction(container, { icon: '📜', label: 'Historique', title: 'qui a habité ici, et pourquoi ils sont partis', run: () => { void noticeModal(model.history); } });
  }
  if (model.deed) addInfoAction(container, { ...model.deed, run: () => { void model.deed.open(); } });
}
