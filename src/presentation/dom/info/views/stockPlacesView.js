/**
 * The squares of a stock, to keep for a source or to close (stockPlacesFormat.js) — view layer (DOM only). A click turns a square to its next state, a mouse held down paints several; the rows
 * under them do the same by number, with a finger or the keyboard.
 */

import '../../styles/modals/stock-places.css';
import { contentsOf, placesNotes, placesOfSquares, squaresOf, stateLabel, statesOf, withOneMore, OPEN } from '../presenters/formats/stockPlacesFormat.js';
import { tellPlayer } from '../../alerts/playerMessages.js';

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

/** What rises from the floor of a square, and its good. @param {NonNullable<ReturnType<typeof contentsOf>[number]>} content */
function contentElements({ fill, color, icon }) {
  const level = el('span', 'stock-square__level');
  level.style.height = `${fill * 100}%`;
  level.style.background = color;
  return [level, el('span', 'stock-square__icon', icon)];
}

/**
 * The squares of a stock nobody may keep nor close, only to be looked at.
 * @param {{ zone: import('../presenters/formats/stockPlacesFormat.js').PlacesZone, label: string }} params `label`: what they show, for a screen reader
 * @returns {HTMLElement}
 */
export function stockSquaresShown({ zone, label }) {
  const grid = el('div', 'stock-squares__grid');
  grid.setAttribute('role', 'img');
  grid.setAttribute('aria-label', label);
  grid.append(...contentsOf(zone, squaresOf(zone)).map((content) => {
    const square = el('span', 'stock-square is-shown');
    if (content) square.append(...contentElements(content));
    return square;
  }));
  return grid;
}

/**
 * @param {object} params
 * @param {import('../presenters/formats/stockPlacesFormat.js').PlacesZone} params.zone its `places` follow what the player does
 * @param {Record<string, number>} params.soon the units of each good about to be lost
 * @param {(places: Record<string, number>) => Promise<void>} params.save
 * @param {{ label: string, run: (places: Record<string, number>) => Promise<void> } | null} [params.spread] to give the same choice to other buildings
 * @returns {HTMLElement}
 */
export function stockPlacesElement({ zone, soon, save, spread = null }) {
  const states = statesOf(zone);
  let squares = squaresOf(zone);
  const root = el('div', 'stock-squares');
  const grid = el('div', 'stock-squares__grid');
  const rows = el('ul', 'stock-squares__states');
  const notes = el('div', 'stock-squares__notes');
  notes.setAttribute('aria-live', 'polite');

  const buttons = squares.map((_, at) => {
    const button = el('button', 'stock-square');
    button.type = 'button';
    button.dataset.at = String(at);
    grid.append(button);
    return button;
  });

  const counts = new Map(states.map((state) => {
    const row = el('li', 'stock-squares__state');
    const count = el('strong', 'stock-squares__count');
    row.append(el('span', `stock-square stock-square--${state} stock-squares__sample`), el('span', 'stock-squares__label', stateLabel(zone, state)));
    if (state !== OPEN) {
      const step = (by, sign, words) => {
        const button = el('button', 'stock-squares__step', sign);
        button.type = 'button';
        button.setAttribute('aria-label', `${words} : ${stateLabel(zone, state)}`);
        button.addEventListener('click', () => {
          const next = withOneMore(squares, state, by);
          if (next) change(next, true);
        });
        return button;
      };
      const stepper = el('span', 'stock-squares__stepper');
      stepper.append(step(-1, '−', 'Un carré de moins'), count, step(1, '+', 'Un carré de plus'));
      row.append(stepper);
    } else row.append(count);
    rows.append(row);
    return [state, count];
  }));

  function draw() {
    const contents = contentsOf(zone, squares, soon);
    buttons.forEach((button, at) => {
      const state = squares[at];
      const content = contents[at];
      button.className = `stock-square stock-square--${state}`;
      button.classList.toggle('is-soon-lost', content?.soon === true);
      button.replaceChildren();
      if (content) button.append(...contentElements(content));
      const words = `${stateLabel(zone, state)}${content ? ` · ${content.label}` : ''}${content?.soon ? ' · bientôt périmé' : ''}`;
      button.title = words;
      button.setAttribute('aria-label', `Carré ${at + 1} : ${words}`);
    });
    for (const [state, count] of counts) count.textContent = String(squares.filter((one) => one === state).length);
    notes.replaceChildren(...placesNotes(zone, squares).map((note) => el('p', null, note)));
  }

  async function keep() {
    const places = placesOfSquares(squares);
    zone.places = places;
    try {
      await save(places);
    } catch (error) {
      tellPlayer('error', `Le choix n’a pas été gardé : ${error.message}`);
      throw error;
    }
  }
  function change(next, done) {
    squares = next;
    draw();
    if (done) keep();
  }
  const turned = (at, state) => squares.map((current, index) => (index === at ? state : current));
  const nextState = (at) => states[(states.indexOf(squares[at]) + 1) % states.length];

  // The mouse paints: the square pressed turns, those it is dragged over take the same state.
  let paint = null;
  grid.addEventListener('pointerdown', (event) => {
    const square = event.target.closest('[data-at]');
    if (!square || event.pointerType !== 'mouse' || event.button !== 0) return;
    paint = nextState(Number(square.dataset.at));
    change(turned(Number(square.dataset.at), paint), false);
    window.addEventListener('pointerup', () => {
      paint = null;
      keep();
    }, { once: true });
  });
  grid.addEventListener('pointerover', (event) => {
    const square = event.target.closest('[data-at]');
    if (paint === null || !square || squares[Number(square.dataset.at)] === paint) return;
    change(turned(Number(square.dataset.at), paint), false);
  });
  grid.addEventListener('click', (event) => {
    const square = event.target.closest('[data-at]');
    // A mouse has already done it when it was pressed; a finger and the keyboard come here.
    if (!square || (event.pointerType === 'mouse' && event.detail > 0)) return;
    change(turned(Number(square.dataset.at), nextState(Number(square.dataset.at))), true);
  });

  draw();
  root.append(grid, rows, notes);
  if (spread) {
    const button = el('button', 'stock-squares__spread', spread.label);
    button.type = 'button';
    button.addEventListener('click', () => spread.run(placesOfSquares(squares)));
    root.append(button);
  }
  return root;
}
