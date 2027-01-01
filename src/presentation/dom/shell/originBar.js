import { NEED_ORIGINS } from '../../../shared/population/NeedOriginCatalog.js';
import { noticeModal } from './ConfirmModal.js';
import '../styles/city-levels.css';

/** What the shares are shares of. */
const TITLES = Object.freeze({ food: 'D’où vient ce que la ville mange', water: 'Ce que la ville boit', heat: 'D’où viennent les bûches' });

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

/** A share in words; what there is some of never reads as nothing. @param {number} share from 0 to 1 */
const percentWords = (share) => (share < 0.01 ? 'moins de 1 %' : `${Math.round(100 * share)} %`);

/** What each colour is, and its share: read behind the "?". */
function legendOf(parts) {
  const list = el('ul', 'origin-legend');
  list.append(...parts.map(({ emoji, label, color, share }) => {
    const item = el('li', 'origin-legend__item');
    const swatch = el('span', 'origin-legend__swatch');
    swatch.style.background = color;
    item.append(swatch, el('span', 'origin-legend__label', `${emoji} ${label}`), el('strong', 'origin-legend__share', percentWords(share)));
    return item;
  }));
  return list;
}

/**
 * The bar under a need that says what it is met with: a colour for each origin, its length being its share; the legend is behind the "?".
 * @param {import('../../../contexts/supply/application/queries/DescribeGoodsFlows.js').NeedFlow} flow
 * @param {string} period what the figures cover
 * @returns {HTMLElement | null} null while nothing was used
 */
export function originBar({ need, origins }, period) {
  const total = Object.values(origins).reduce((sum, amount) => sum + amount, 0);
  if (total <= 0) return null;
  const parts = Object.entries(NEED_ORIGINS[need]).filter(([id]) => origins[id] > 0).map(([id, words]) => ({ ...words, share: origins[id] / total }));
  const title = TITLES[need];
  const bar = el('div', 'origin-bar__bar');
  bar.setAttribute('role', 'img');
  bar.setAttribute('aria-label', `${title} : ${parts.map(({ label, share }) => `${label} ${percentWords(share)}`).join(', ')}`);
  bar.append(...parts.map(({ color, share }) => {
    const part = el('span', 'origin-bar__part');
    part.style.flexGrow = String(share);
    part.style.background = color;
    return part;
  }));
  const help = el('button', 'help-btn', '?');
  help.type = 'button';
  help.title = `Légende : ${title}`;
  help.setAttribute('aria-label', help.title);
  help.addEventListener('click', (event) => {
    event.stopPropagation();
    void noticeModal({ title, message: `${period}.`, content: legendOf(parts) });
  });
  const root = el('div', 'origin-bar');
  root.append(bar, help);
  return root;
}
