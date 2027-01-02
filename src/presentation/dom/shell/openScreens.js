/**
 * The screens open little by little: at the start of a game only a few buttons work, the others are greyed, and a screen opens the day a dépêche speaks of it, with a line `> finances` (interfacePath.js).
 * So the text that explains a screen and the button that opens it can never disagree, and there is no list of stages to keep beside the dépêches.
 *
 * Nothing is stored: what is open is read from the dépêches the game has written, which go with the game and its saves. Everything is open when the game did not begin with the guide's first
 * dépêche (the starter city, the editor), and when the player has turned the guidance off.
 */
import { newsGroupOf } from '../../../composition/intelligenceCatalog.js';
import { isNewsGroupSilenced, NEWS_GROUPS_CHANGED_EVENT } from '../../../config/newsGroups.js';
import { PATH_BUTTONS, pathButton, pathOf } from './interfacePath.js';
import { tellPlayer } from '../alerts/playerMessages.js';

/** Open from the first day. */
export const FIRST_SCREENS = Object.freeze(['administrator', 'report', 'work', 'archives']);

/** The dépêche a guided game begins with (GameSessionBootstrap.js). */
const FIRST_DISPATCH = 'milestone:starting-fortune:';

/** The screens a text names. @param {string} text @returns {string[]} */
export const screensNamedIn = (text) => text.split('\n').flatMap((line) => pathOf(line)?.keys ?? []);

/** @param {ReadonlyArray<{ id: string, body: string, categoryId: string }>} dispatches every dépêche of the game, read or not @returns {Set<string>} the keys of the open screens */
export function openScreensOf(dispatches) {
  const guided = dispatches.some(({ id }) => id.startsWith(FIRST_DISPATCH)) && !isNewsGroupSilenced(newsGroupOf('guidance').id);
  return new Set(guided ? [...FIRST_SCREENS, ...dispatches.flatMap(({ body }) => screensNamedIn(body))] : Object.keys(PATH_BUTTONS));
}

let intelligence = null;

/** Greys the buttons of the screens that are not open yet. Read again each time dépêches arrive. */
export async function syncOpenScreens() {
  if (!intelligence) return;
  const open = openScreensOf([...await intelligence.listArchivedNews(), ...await intelligence.listIncomingNews()]);
  for (const key of Object.keys(PATH_BUTTONS)) {
    const button = pathButton(key);
    button.toggleAttribute('data-screen-closed', !open.has(key));
    if (open.has(key)) button.removeAttribute('aria-disabled');
    else button.setAttribute('aria-disabled', 'true');
  }
}

/** A greyed button says when its screen opens, in place of opening it. The game's own press (a way drawn in a text, interfacePath.js) goes through, as does the screen the player was led to. */
function holdClosedScreen(event) {
  if (!event.isTrusted || !(event.target instanceof Element) || !event.target.closest('[data-screen-closed]:not(.selected)')) return;
  event.preventDefault();
  event.stopPropagation();
  tellPlayer('refusal', 'Cet écran s’ouvrira plus tard : une dépêche vous le dira.');
}

/** @param {{ intelligence: { listArchivedNews: () => Promise<object[]>, listIncomingNews: () => Promise<object[]> } }} deps */
export async function initOpenScreens(deps) {
  intelligence = deps.intelligence;
  document.addEventListener('click', holdClosedScreen, true);
  window.addEventListener(NEWS_GROUPS_CHANGED_EVENT, () => void syncOpenScreens());
  await syncOpenScreens();
}
