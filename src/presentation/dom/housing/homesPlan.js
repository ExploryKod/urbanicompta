import { buildingName } from '../shell/CatalogVocabulary.js';
import { el } from './dom.js';
import { BECOMING, statusOfHome } from './houseFileModel.js';

/** The tiles left around the homes on the plan. */
const MARGIN = 1;
const SIGN_OF_WORKS = '🏗️';

const wordsOf = (home) => {
  const status = statusOfHome(home.status, home);
  const people = home.inhabitants === 0 ? (home.booked ? 'un groupe arrive' : 'vide') : `${home.inhabitants} habitant${home.inhabitants > 1 ? 's' : ''}`;
  return {
    id: status.id, sign: home.becoming ? SIGN_OF_WORKS : status.sign, name: buildingName(home.type), people,
    label: home.becoming ? `En travaux, ${BECOMING[home.becoming]}` : status.label,
    place: `Case ${home.x} ; ${home.y}`, late: home.missedInARow > 0 ? `${home.missedInARow} mensualité${home.missedInARow > 1 ? 's' : ''} en retard` : null,
  };
};

const hiddenSign = (className, text) => {
  const sign = el('span', className, text);
  sign.setAttribute('aria-hidden', 'true');
  return sign;
};

/**
 * The city laid flat with its homes only, the roads to find one's way: each home in the colour of how its household lives there.
 * @param {{ homes: ReadonlyArray<object>, roads: ReadonlyArray<{ x: number, y: number }> }} city housingDesk.describeHomes
 * @param {(houseId: string) => void} open
 */
export function homesPlan({ homes, roads }, open) {
  const [left, top] = [Math.min(...homes.map(({ x }) => x)) - MARGIN, Math.min(...homes.map(({ y }) => y)) - MARGIN];
  const [columns, rows] = [Math.max(...homes.map(({ x, width }) => x + width)) + MARGIN - left, Math.max(...homes.map(({ y, height }) => y + height)) + MARGIN - top];
  const box = el('div', 'homes-plan');
  const ground = el('div', 'homes-plan__ground');
  ground.style.setProperty('--columns', String(columns));
  ground.style.setProperty('--rows', String(rows));
  const put = (node, { x, y, width, height }) => {
    Object.assign(node.style, { left: `${((x - left) * 100) / columns}%`, top: `${((y - top) * 100) / rows}%`, width: `${(width * 100) / columns}%`, height: `${(height * 100) / rows}%` });
    ground.append(node);
  };
  for (const { x, y } of roads) {
    if (x >= left && x < left + columns && y >= top && y < top + rows) put(el('span', 'homes-plan__road'), { x, y, width: 1, height: 1 });
  }
  for (const home of homes) {
    const { id, sign, name, label, place, people, late } = wordsOf(home);
    const button = el('button', `homes-plan__home home--${id}`);
    button.type = 'button';
    button.title = `${name}, ${label.toLowerCase()}`;
    button.setAttribute('aria-label', [name, label, place, people, late].filter(Boolean).join(', '));
    button.append(hiddenSign(null, late ? '⚠️' : sign));
    button.addEventListener('click', () => open(home.houseId));
    put(button, home);
  }
  box.append(ground);
  return box;
}

/** What each colour means, and how many homes have it. */
export function homesLegend(homes) {
  const counts = new Map();
  for (const home of homes) {
    const { id, label } = statusOfHome(home.status, home);
    counts.set(label, { id, count: (counts.get(label)?.count ?? 0) + 1 });
  }
  const list = el('ul', 'homes-legend');
  for (const [label, { id, count }] of counts) list.append(el('li', `home-chip home--${id}`, `${label} : ${count}`));
  return list;
}

/** One card per home. @param {ReadonlyArray<object>} homes @param {(houseId: string) => void} open */
export function homeCards(homes, open) {
  const list = el('ul', 'housing-tents');
  for (const home of homes) {
    const { id, sign, name, label, place, people, late } = wordsOf(home);
    const card = el('button', `housing-tent home--${id}`);
    card.type = 'button';
    card.append(hiddenSign('housing-tent__sign', sign), el('strong', null, name), el('span', null, label), el('span', null, `${place}, ${people}`));
    if (late) card.append(el('span', 'housing-tent__late', late));
    card.addEventListener('click', () => open(home.houseId));
    const item = el('li');
    item.append(card);
    list.append(item);
  }
  return list;
}
