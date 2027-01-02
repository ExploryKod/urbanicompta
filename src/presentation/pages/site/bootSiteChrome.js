import '../../dom/shell/playLog.js';
import { initPWA } from '../../../pwa.js';
import { initUpdateNotice } from '../../dom/shell/updateNotice.js';
import { pageIsOpen, watchLinks } from '../../dom/loading/pageOpening.js';
import { dropMarkupOfOtherPlace } from '../../dom/shell/webOnly.js';
import { mountSiteLegalFooter } from './mountSiteLegalFooter.js';
import { mountCookieConsent } from './mountCookieBanner.js';

/**
 * Bootstrap commun des pages site (hors /game) :
 * footer légal, module cookies, service worker (autoUpdate).
 *
 * `beforeCookies` : promesse que le bandeau cookies attend avant de se monter (un message d'arrivée ne se
 * superpose pas au bandeau).
 *
 * `infoLines` : lignes d'information de la page, dans le même pied de page.
 *
 *
 * @param {{ cookieAutoOpen?: boolean, legalFooter?: boolean, beforeCookies?: Promise<void>, infoLines?: string[] }} [options]
 */
export function bootSiteChrome({ cookieAutoOpen = false, legalFooter = true, beforeCookies = Promise.resolve(), infoLines } = {}) {
  watchLinks();
  pageIsOpen();
  dropMarkupOfOtherPlace();
  initUpdateNotice();
  if (legalFooter) {
    mountSiteLegalFooter({ infoLines });
  }
  beforeCookies.then(() => mountCookieConsent({ autoOpen: cookieAutoOpen }));
  initPWA();
}
