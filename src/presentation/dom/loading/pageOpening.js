import { followsLinkHere } from '../../pages/site/followsLinkHere.js';
import loaderManager from '../shell/LoaderManager.js';
import { PAGE_OPENINGS } from './pageOpenings.js';

/**
 * Between two pages: from the press, the player is told what opens. The browser leaves the page before on the screen until the next one is there, which on a slow connection looked like a press
 * that did nothing.
 */

function bar() {
  const el = document.getElementById('page-opening');
  if (!el) throw new Error('[loader] #page-opening is missing from the page (vite.config.js writes it)');
  return el;
}

/** @param {string} path the address the player goes to; one that is no page (a file) opens nothing */
function say(path) {
  if (path === '/game' || path.startsWith('/game/')) {
    void loaderManager.open('enter', 'page');
    return;
  }
  const opening = PAGE_OPENINGS[path];
  if (!opening) return;
  const el = bar();
  el.querySelector('.loading-bar__step').textContent = opening.sentence;
  el.hidden = false;
}

/** The page is there, and filled. */
export function pageIsOpen() {
  bar().hidden = true;
}

/** Goes to a page of the site, when it is not by a link. @param {string} path */
export function openPage(path) {
  say(path);
  window.location.href = path;
}

/** Every link to another page of the site says what it opens. A press already taken by the page (the game's door asks first) is not a way out. */
export function watchLinks() {
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || !followsLinkHere(event) || !(event.target instanceof Element)) return;
    const link = event.target.closest('a[href]');
    if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
    const to = new URL(link.href);
    if (to.origin !== location.origin || (to.pathname === location.pathname && to.search === location.search)) return;
    say(to.pathname);
  });
  // Back with the browser's button: the page is given back as it was left, its bar on
  window.addEventListener('pageshow', (event) => { if (event.persisted) pageIsOpen(); });
}
