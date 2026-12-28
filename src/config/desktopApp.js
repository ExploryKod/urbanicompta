/**
 * The desktop application: the same pages, served by its own window at `app://urbanicompta/` instead of a site (desktop/main.mjs). There, the player is at
 * home: no account, no server to reach, no cookies to consent to. The window answers what a page asks it under `/urbanicompta-shell/`.
 */
export const isDesktopApp = () => globalThis.location?.protocol === 'app:';

/** The game online: the application opens it in the player's browser, never in its own window. */
export const ONLINE_GAME_URL = 'https://urbanicompta.fr';

/** Dispatched on `window` by the application when the player closes it: a page that holds something unsaved prevents it and asks. */
export const CLOSE_REQUESTED = 'urbanicompta:close-requested';

/** Dispatched on `window` when a new version waits for the application to close; `detail` is its number. */
export const UPDATE_READY = 'urbanicompta:update-ready';

async function askWindow(method, path, body) {
  const response = await fetch(`/urbanicompta-shell/${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!response.ok) throw new Error(`[desktop] ${path}: ${await response.text()}`);
  return response.json();
}

/** Closes the application, with no question. */
export const quitDesktopApp = () => askWindow('POST', 'quit');

/** Closes the window as its cross does: a game that is open asks first what to do of it. */
export const closeDesktopWindow = () => askWindow('POST', 'close');

/** Which build is running: two of them may carry the same version, never the same date. */
export async function describeDesktopBuild() {
  const { version, builtAt } = await askWindow('GET', 'about');
  return `Version ${version} du ${new Date(builtAt).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' })}`;
}

/** @returns {Promise<{ graphics: 'system' | 'nvidia', hasNvidia: boolean }>} */
export const readDesktopSettings = () => askWindow('GET', 'settings');

/** Keeps the graphics card asked for: the application takes it the next time it starts. */
export const setDesktopGraphics = (graphics) => askWindow('PUT', 'settings', { graphics });

/** Shows the folder of the saved games in the system's file manager. */
export const openSavesFolder = () => askWindow('POST', 'saves-folder');

/** Shows the folder of the logs and of the player's notes. */
export const openLogFolder = () => askWindow('POST', 'log-folder');

/** Has the window take a picture of itself, kept for the note that follows. */
export const takeNotePicture = () => askWindow('POST', 'note-picture');

/** @param {{ text: string, date: string, screen: string }} note written with the picture taken before it */
export const writeNote = (note) => askWindow('POST', 'notes', note);
