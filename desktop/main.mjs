/**
 * Urbanicompta on the desktop: a window that shows the game's pages, served from the disk at `app://urbanicompta/`, and the Rust program beside it. No port is
 * opened and nothing of the network is used. The pages have no access to the computer: they only ask, by address:
 * - `/urbanicompta-api/…`: the saved games and the days, answered by the Rust program (localGame.mjs);
 * - `/urbanicompta-shell/…`: what the window itself does (src/config/desktopApp.js);
 * - anything else: a file of the game (siteFiles.mjs).
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { BrowserWindow, Menu, app, dialog, protocol, session, shell } from 'electron';
import { configFolder, createLog, createSettings, dataFolder, stateFolder } from './appFiles.mjs';
import { createLocalGame } from './localGame.mjs';
import { siteFile } from './siteFiles.mjs';

const HOME = 'app://urbanicompta/';
/** How long a page may take to say whether it lets the window close, in ms. */
const CLOSE_TIMEOUT = 4000;
const NVIDIA = Object.freeze({ __NV_PRIME_RENDER_OFFLOAD: '1', __GLX_VENDOR_LIBRARY_NAME: 'nvidia' });

const resources = dirname(import.meta.dirname);
/** Which build this is, written by build.mjs. */
const { version, builtAt } = JSON.parse(readFileSync(join(import.meta.dirname, 'package.json'), 'utf8'));
// Started from the sources (`pnpm desktop:start`), it keeps its games apart from those of the installed application.
const name = app.isPackaged ? 'urbanicompta' : 'urbanicompta-dev';
app.setPath('userData', configFolder(name));
const settings = createSettings(join(configFolder(name), 'application.json'));
const savesFolder = dataFolder(name);

/** Set once the player has said yes to leaving: the window then closes without asking. */
let leaving = false;
let window = null;

/** Set in the application started again for the Nvidia card. */
const withNvidia = process.env.URBANICOMPTA_NVIDIA === '1';

if (settings.get().graphics === 'nvidia' && settings.get().trying && !withNvidia) {
  // The last launch with this card never showed the game: the player would be locked out of the setting that undoes it.
  settings.set({ graphics: 'system', trying: false });
  app.whenReady().then(() => dialog.showErrorBox('Carte Nvidia', 'Urbanicompta ne s’est pas affiché avec la carte Nvidia : il revient à la carte choisie par le système.'));
}

if (settings.get().graphics === 'nvidia' && !withNvidia) {
  // The driver reads these before anything is drawn: the application starts again with them, through X11, where the driver takes them into account.
  settings.set({ trying: true });
  spawn(process.execPath, [...process.argv.slice(1), '--ozone-platform=x11'], { env: { ...process.env, ...NVIDIA, URBANICOMPTA_NVIDIA: '1' }, detached: true, stdio: 'ignore' }).unref();
  app.exit(0);
} else if (!app.requestSingleInstanceLock()) {
  // Two games on the same database would spoil each other: the window already open comes forward.
  if (withNvidia) settings.set({ trying: false });
  app.exit(0);
} else {
  run();
}

function run() {
  const log = createLog(join(stateFolder(name), 'urbanicompta.log'));
  process.on('uncaughtException', (error) => {
    log(`[window] ${error.stack}`);
    dialog.showErrorBox('Urbanicompta s’est arrêté', `${error.message}\n\nLe détail est dans ${join(stateFolder(name), 'urbanicompta.log')}`);
    app.exit(1);
  });
  const game = createLocalGame({ program: join(resources, process.platform === 'win32' ? 'urbanicompta-local.exe' : 'urbanicompta-local'), catalogs: join(resources, 'urbanicompta-catalogs.json'), database: join(savesFolder, 'urbanicompta.db'), log });

  const json = (value) => Response.json(value);

  async function askGame(request, path) {
    const body = new Uint8Array(await request.arrayBuffer());
    try {
      const { status, body: reply } = await game.ask(request.method, path, body);
      return new Response(reply, { status, headers: { 'Content-Type': status === 200 ? 'application/json' : 'text/plain; charset=utf-8' } });
    } catch {
      // The reason is in the log; an answer without words is, for the page, a program that is not there (savesApi.js).
      return new Response(null, { status: 503 });
    }
  }

  async function askWindow(request, what) {
    switch (`${request.method} ${what}`) {
      case 'POST quit':
        leaving = true;
        // Once the page has its answer.
        setImmediate(() => app.quit());
        return json({});
      case 'GET about':
        return json({ version, builtAt });
      case 'GET settings':
        return json({ graphics: settings.get().graphics, hasNvidia: existsSync('/proc/driver/nvidia/version') });
      case 'PUT settings': {
        const { graphics } = await request.json();
        if (graphics !== 'system' && graphics !== 'nvidia') return new Response(`unknown graphics "${graphics}"`, { status: 400 });
        settings.set({ graphics, trying: false });
        return json({});
      }
      case 'POST saves-folder': {
        mkdirSync(savesFolder, { recursive: true });
        const problem = await shell.openPath(savesFolder);
        return problem ? new Response(problem, { status: 500 }) : json({});
      }
      default:
        return new Response(`the window does not know "${request.method} ${what}"`, { status: 404 });
    }
  }

  async function answer(request) {
    const { host, pathname } = new URL(request.url);
    if (host !== 'urbanicompta') return new Response('unknown address', { status: 404 });
    const [first, ...path] = pathname.split('/').slice(1).map(decodeURIComponent);
    if (first === 'urbanicompta-api') return askGame(request, path);
    if (first === 'urbanicompta-shell') return askWindow(request, path.join('/'));
    const response = await siteFile(join(resources, 'site'), pathname);
    if (!response.ok) log(`[window] ${response.status} ${pathname}`);
    return response;
  }

  protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } }]);

  app.on('second-instance', () => {
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.on('window-all-closed', () => app.quit());
  app.on('will-quit', () => game.stop());

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    protocol.handle('app', (request) => answer(request).catch((error) => {
      log(`[window] ${request.url}: ${error.stack}`);
      return new Response(error.message, { status: 500 });
    }));
    const allowed = ['fullscreen', 'pointerLock', 'clipboard-sanitized-write'];
    session.defaultSession.setPermissionRequestHandler((_page, permission, decide) => decide(allowed.includes(permission)));
    window = openWindow(log);
  });
}

function openWindow(log) {
  const { width, height, fullscreen } = settings.get();
  const opened = new BrowserWindow({
    width, height, fullscreen, minWidth: 360, minHeight: 480, title: 'Urbanicompta', icon: join(resources, 'urbanicompta.png'), show: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
  });
  const page = opened.webContents;
  opened.once('ready-to-show', () => {
    if (settings.get().trying) settings.set({ trying: false });
    opened.show();
  });
  opened.on('page-title-updated', (event) => event.preventDefault());

  // Only the game is shown here: any other address opens in the player's browser.
  const outside = (url) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    else log(`[window] refused to open ${url}`);
  };
  page.on('will-navigate', (event) => {
    if (event.url.startsWith(HOME)) return;
    event.preventDefault();
    outside(event.url);
  });
  page.setWindowOpenHandler(({ url }) => {
    outside(url);
    return { action: 'deny' };
  });

  page.on('console-message', ({ level, message, sourceId, lineNumber }) => {
    if (level === 'warning' || level === 'error') log(`[page] ${level}: ${message} (${sourceId}:${lineNumber})`);
  });
  page.on('render-process-gone', (_event, { reason }) => {
    log(`[page] the page stopped: ${reason}`);
    if (reason === 'clean-exit' || leaving) return;
    dialog.showErrorBox('Le jeu s’est arrêté', 'La page du jeu s’est fermée d’un coup. Elle va se rouvrir.');
    page.reload();
  });

  page.on('before-input-event', (event, { type, key }) => {
    if (type !== 'keyDown') return;
    if (key === 'F11') {
      event.preventDefault();
      const next = !opened.isFullScreen();
      opened.setFullScreen(next);
      settings.set({ fullscreen: next });
    } else if (key === 'F12') {
      event.preventDefault();
      page.toggleDevTools();
    }
  });

  opened.on('close', (event) => {
    if (!opened.isFullScreen() && !opened.isMaximized()) {
      const bounds = opened.getBounds();
      settings.set({ width: bounds.width, height: bounds.height });
    }
    if (leaving) return;
    event.preventDefault();
    void letsClose(page).then((yes) => {
      if (!yes) return;
      leaving = true;
      opened.close();
    });
  });

  void opened.loadURL(HOME);
  return opened;
}

/** Asks the page, which opens its own menu when a game is running (LeaveGameFlow.js); a page that says nothing is stuck, and the player decides. */
async function letsClose(page) {
  if (page.isCrashed()) return true;
  const asked = page.executeJavaScript(`window.dispatchEvent(new CustomEvent('urbanicompta:close-requested', { cancelable: true }))`);
  const stuck = new Promise((resolve) => setTimeout(() => resolve('stuck'), CLOSE_TIMEOUT));
  const said = await Promise.race([asked, stuck]);
  if (said !== 'stuck') return said;
  const { response } = await dialog.showMessageBox({
    type: 'warning', message: 'Le jeu ne répond pas.', detail: 'Le fermer maintenant perd ce qui n’est pas sauvegardé.', buttons: ['Attendre', 'Fermer quand même'], defaultId: 0, cancelId: 0,
  });
  return response === 1;
}
