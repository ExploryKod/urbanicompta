/**
 * The way to a screen, shown as the buttons the player will press: each step is the real button's own icon, copied from the page into an orange frame, and its own
 * name (its `title`), so the picture and the word follow the interface when it changes. A press goes there. A text asks for it with a line `> administrator > work`,
 * or, with a word on what the screen is for, `> work : Qui fait quoi` (richText.js).
 */
import { openAdministratorSection } from '../admin/AdministratorPanel.js';

/** The buttons a path can name: a section of the administrator panel (`section`), or a button of the page (`button`). */
export const PATH_BUTTONS = Object.freeze({
  administrator: { button: 'administrator-btn' },
  archives: { button: 'archives-btn' },
  supplyBalance: { button: 'supply-balance-btn' },
  economy: { button: 'economy-btn' },
  ...Object.fromEntries(['report', 'finances', 'health', 'work', 'storage', 'commerce', 'taxes', 'cityBuildings', 'housing', 'centralBank', 'ownership', 'market', 'customs', 'prices', 'wages',
    'services'].map((section) => [section, { section, button: `admin-nav-${section}` }])),
});

/** A whole line made of the keys of a path, with or without a word after it. */
const PATH_LINE = /^> (\w+(?: > \w+)*)(?: : (.+))?$/;

/** @param {string} line @returns {{ keys: string[], word: string | null } | null} null: the line is no path */
export function pathOf(line) {
  const [, keys, word] = line.match(PATH_LINE) ?? [];
  return keys ? { keys: keys.split(' > '), word: word ?? null } : null;
}

/** The page's button a key names. @param {string} key @returns {HTMLElement} */
export function pathButton(key) {
  if (!Object.hasOwn(PATH_BUTTONS, key)) throw new Error(`[path] a text shows the way through "${key}", which is not a known button (${Object.keys(PATH_BUTTONS).join(', ')})`);
  const button = document.getElementById(PATH_BUTTONS[key].button);
  if (!button) throw new Error(`[path] the button "${key}" (#${PATH_BUTTONS[key].button}) is not on the page`);
  return button;
}

/** Goes to the screen. @param {string} key */
function goTo(key) {
  const { section } = PATH_BUTTONS[key];
  if (section) openAdministratorSection(section);
  else pathButton(key).click();
}

/** Told by a step that is pressed, up to the modal it is in: a modal that must close first takes it over (`preventDefault`) and calls `detail.go` once it is closed. */
export const PATH_TAKEN_EVENT = 'interface-path:taken';

/** @param {string} key @param {string | null} word @returns {HTMLLIElement} */
function stepOf(key, word) {
  const source = pathButton(key);
  const icon = source.querySelector('svg');
  if (!icon || !source.title) throw new Error(`[path] the button "${key}" (#${source.id}) has no icon or no title`);

  const step = document.createElement('li');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'interface-path__step';
  const frame = document.createElement('span');
  frame.className = 'interface-path__icon';
  frame.setAttribute('aria-hidden', 'true');
  frame.append(icon.cloneNode(true));
  const text = document.createElement('span');
  const name = document.createElement('span');
  name.className = 'interface-path__name';
  name.textContent = source.title;
  text.append(name);
  if (word) {
    const why = document.createElement('span');
    why.className = 'interface-path__word';
    why.textContent = word;
    text.append(why);
  }
  button.append(frame, text);
  button.addEventListener('click', () => {
    const go = () => goTo(key);
    if (button.dispatchEvent(new CustomEvent(PATH_TAKEN_EVENT, { bubbles: true, cancelable: true, detail: { go } }))) go();
  });
  step.append(button);
  return step;
}

/** @param {{ keys: ReadonlyArray<string>, word: string | null }} path the buttons, in the order they are pressed; `word`: what the last one is for @returns {HTMLOListElement} */
export function interfacePathElement({ keys, word }) {
  const path = document.createElement('ol');
  path.className = 'interface-path';
  path.setAttribute('aria-label', 'Chemin');
  path.append(...keys.map((key, at) => stepOf(key, at === keys.length - 1 ? word : null)));
  return path;
}
