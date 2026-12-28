import { isDesktopApp } from '../../../config/desktopApp.js';

/**
 * Takes out of the page what makes no sense where it runs; the markup says so: `data-web-only` for what needs a site (the server's switch, the cookies),
 * `data-desktop-only` for what only the desktop application has.
 */
export function dropMarkupOfOtherPlace() {
  for (const part of document.querySelectorAll(isDesktopApp() ? '[data-web-only]' : '[data-desktop-only]')) part.remove();
}
