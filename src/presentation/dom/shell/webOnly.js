import { isDesktopApp } from '../../../config/desktopApp.js';

/** Takes out of the page what only makes sense on a site (the server's switch, the cookies): the markup says so with `data-web-only`. */
export function dropWebOnly() {
  if (!isDesktopApp()) return;
  for (const part of document.querySelectorAll('[data-web-only]')) part.remove();
}
