/**
 * The addresses of the pages and the file each one is, for the development server (vite.config.js) and the desktop application (main.mjs). The site
 * has its own list, in the web server's language: the routes of deploy/nginx.
 */
export const PAGES = ['game', 'hamlets', 'world', 'missions', 'profile', 'editor', 'settings', 'privacy', 'terms', 'legal', 'credits', 'assets', 'download'];

/** @returns {string | null} the page's file, or null when the address is not a page's */
export function pageOf(pathname) {
  const path = pathname.replace(/^\/|\/$/g, '');
  if (PAGES.includes(path)) return `/${path}.html`;
  return /^game\/[0-9a-f-]{36}$/i.test(path) ? '/game.html' : null;
}
