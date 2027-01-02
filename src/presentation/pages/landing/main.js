import { setBootMode } from '../site/bootSession.js';
import { bootAccount } from './account.js';
import { describeDesktopBuild, isDesktopApp } from '../../../config/desktopApp.js';
import { bootSiteChrome } from '../site/bootSiteChrome.js';
import { followsLinkHere } from '../site/followsLinkHere.js';
import loaderManager from '../../dom/shell/LoaderManager.js';
import { ABOUT_PARAM } from '../site/siteLegalLinks.js';

const WELCOME_SEEN_KEY = 'urbanicompta.welcomeNoticeSeen';

/**
 * Message d'arrivée, une seule fois par navigateur, ou à la demande (lien « À propos » du pied de page).
 * Résolu à sa fermeture (tout de suite s'il a déjà été vu et qu'on ne le demande pas).
 * Si le stockage est inaccessible (navigation privée…), on ne peut pas savoir : il s'affiche à chaque visite.
 * @returns {Promise<void>}
 */
function showWelcomeNoticeOnce() {
  const dialog = document.getElementById('site-welcome');
  if (!dialog) {
    throw new Error('[landing] #site-welcome is missing from index.html');
  }

  const requested = new URLSearchParams(window.location.search).has(ABOUT_PARAM);
  let seen = false;
  try {
    seen = localStorage.getItem(WELCOME_SEEN_KEY) === '1';
  } catch {
    seen = false;
  }
  if (seen && !requested) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    dialog.addEventListener('close', () => {
      try {
        localStorage.setItem(WELCOME_SEEN_KEY, '1');
      } catch (error) {
        console.warn('[landing] welcome notice flag not stored:', error);
      }
      if (requested) {
        window.history.replaceState(null, '', window.location.pathname);
      }
      resolve();
    }, { once: true });
    document.getElementById('site-welcome-close')?.addEventListener('click', () => dialog.close());
    dialog.showModal();
  });
}

const appVersion = document.body.dataset.appVersion;
if (!appVersion) {
  throw new Error('[landing] data-app-version is missing from the <body> of index.html');
}

const welcome = showWelcomeNoticeOnce();
// The login comes over the home page once the welcome message has been read.
void welcome.then(bootAccount);

/** @param {string} version what this page is, as the player reads it */
const bootChrome = (version) => bootSiteChrome({
  cookieAutoOpen: true,
  beforeCookies: welcome,
  infoLines: ['City Builder de démonstration', version],
});
if (isDesktopApp()) void describeDesktopBuild().then(bootChrome);
else bootChrome(`Version ${appVersion}`);

// Only while developing: the bar that tries the fonts of the game's name. The build drops it.
if (import.meta.env.DEV) {
  const { mountTitleFontPicker } = await import('./titleFontPicker.js');
  mountTitleFontPicker();
}

document.querySelectorAll('[data-boot-mode]').forEach((el) => {
  el.addEventListener('click', (event) => {
    if (followsLinkHere(event)) loaderManager.leaveForGame();
    const mode = el.dataset.bootMode;
    if (mode) {
      setBootMode(mode);
    }
  });
});
