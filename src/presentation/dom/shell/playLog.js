/**
 * The page's side of the desktop application's log (desktop/playLog.mjs): what goes to the console is written in full, with the game's date in front, and F8 opens
 * a note. Imported first by every page, so that it hears what the others say; it does nothing on the site.
 */
import { isDesktopApp } from '../../../config/desktopApp.js';
import { cardInUse } from '../../../config/graphicsCard.js';
import { logText } from '../../../shared/diagnostics/logText.js';

/** Reads the date of the game, once one is open. */
let readDate = null;

/** The game's date for a line of the log or a note. A clock that fails must not hide the line it was asked for. */
export function gameDateForLog() {
  if (!readDate) return 'no game open';
  try {
    return readDate();
  } catch (error) {
    return `date unknown: ${error.message}`;
  }
}

/** Writes what happens in the game (opened, saved, left, slow days): every time, even when it is no error. */
export function logPlay(text) {
  if (isDesktopApp()) console.info(`{${gameDateForLog()}} [play] ${text}`);
}

/** @param {{ fresh: boolean, date: () => string }} game its clock is known: every line is dated from here on */
export function logGameOpened({ fresh, date }) {
  if (!isDesktopApp()) return;
  readDate = date;
  logPlay(`${fresh ? 'a new game starts' : 'the game goes on'}, drawn by: ${cardInUse()}`);
}

export function installPlayLog() {
  for (const level of ['warn', 'error']) {
    const original = console[level].bind(console);
    console[level] = (...args) => original(`{${gameDateForLog()}} ${args.map((arg) => logText(arg)).join(' ')}`);
  }
  // Said here in full, so the browser need not say it again without its cause.
  window.addEventListener('error', (event) => {
    if (!event.error) return;
    event.preventDefault();
    console.error('[uncaught]', event.error);
  });
  window.addEventListener('unhandledrejection', (event) => {
    event.preventDefault();
    console.error('[uncaught in a promise]', event.reason);
  });
  window.addEventListener('keydown', (event) => {
    if (event.key !== 'F8' || event.repeat) return;
    event.preventDefault();
    void import('./playNote.js').then(({ openPlayNote }) => openPlayNote());
  }, true);
}

if (isDesktopApp()) installPlayLog();
