/** The boxes of a stock lot by lot, and those of what was lost (stockLotsFormat.js) — view layer (DOM only). A box opens on its reason. */

import '../../styles/modals/stock-lots.css';
import { noticeModal } from '../../shell/ConfirmModal.js';

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

/** @param {import('../presenters/formats/stockLotsFormat.js').LotBox} box @param {boolean} lost */
function boxElement({ icon, figure, color, sign, soon, title, message }, lost) {
  const button = el('button', `stock-lot${lost ? ' stock-lot--lost' : ''}${soon ? ' is-soon-lost' : ''}`);
  button.type = 'button';
  button.setAttribute('aria-label', soon ? `${title}, bientôt périmé` : title);
  if (!lost) button.style.background = color;
  button.append(el('span', 'stock-lot__icon', icon), el('span', 'stock-lot__figure', figure));
  if (sign) button.append(el('span', 'stock-lot__sign', sign));
  button.addEventListener('click', () => void noticeModal({ title, message }));
  return button;
}

/** @param {string} title @param {ReadonlyArray<import('../presenters/formats/stockLotsFormat.js').LotBox>} boxes @param {boolean} lost */
function groupElement(title, boxes, lost) {
  const group = el('section', 'stock-lots__group');
  const grid = el('div', 'stock-lots__grid');
  grid.append(...boxes.map((box) => boxElement(box, lost)));
  group.append(el('h3', 'stock-section__title', title), grid);
  if (boxes.some(({ soon }) => soon)) {
    const key = el('p', 'stock-lots__key');
    key.append(el('span', 'stock-lots__key-bar'), 'Bientôt périmé');
    group.append(key);
  }
  return group;
}

/** @param {NonNullable<ReturnType<typeof import('../presenters/formats/stockLotsFormat.js').stockLotsModel>>} model @returns {HTMLElement} */
export function stockLotsElement({ held, lost }) {
  const root = el('div', 'stock-lots');
  if (held.length > 0) root.append(groupElement('Lot par lot', held, false));
  if (lost.length > 0) root.append(groupElement('Perdu depuis la dernière production', lost, true));
  return root;
}
