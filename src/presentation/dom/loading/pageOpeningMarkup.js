import { html } from '../shell/safeHtml.js';
import { PAGE_OPENINGS } from './pageOpenings.js';

/**
 * The bar of a page of the site, written first in its body (vite.config.js): it is there before any script.
 * @param {string} address the page's
 * @returns {string | null} null for what is no page of the site a player goes to (a redirection, a tool of ours)
 */
export function pageOpeningHtml(address) {
  const opening = PAGE_OPENINGS[address];
  // (the game says itself how it opens; its bar is for the way out)
  if (!opening && address !== '/game') return null;
  return String(html`
<div id="page-opening" class="loading-bar page-opening" role="status"${opening?.filled ? '' : ' hidden'}>
  <div class="loading-bar__track" aria-hidden="true"><span class="loading-bar__sheen"></span></div>
  <span class="loading-bar__spinner" aria-hidden="true"></span>
  <p class="loading-bar__step">${opening ? opening.sentence : ''}</p>
</div>
<noscript><style>.page-opening { display: none; }</style></noscript>`);
}
