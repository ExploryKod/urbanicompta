/** The game's files as the window asks for them: the build of the site, read from the disk. */
import { readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { pageOf } from './siteRoutes.mjs';

const BINARY = 'application/octet-stream';
/** Every kind of file the site holds: build.mjs refuses to build one that is not here. */
export const TYPES = Object.freeze({
  html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json; charset=utf-8',
  xml: 'application/xml; charset=utf-8', txt: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8',
  png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml', glb: 'model/gltf-binary', mp3: 'audio/mpeg', ttf: 'font/ttf', otf: 'font/otf',
  // The kits' own source files, which come with their pictures: the game does not load them.
  obj: BINARY, mtl: BINARY, fbx: BINARY, url: BINARY, ai: BINARY, swf: BINARY,
});

export const extensionOf = (file) => extname(file).slice(1).toLowerCase();

/** As the site's (deploy/nginx/snippets), without the outside addresses. game.html loads its secondary styles with `onload` attributes. */
const CONTENT_POLICY = [
  "default-src 'self'", "script-src 'self'", "script-src-attr 'unsafe-inline'", "style-src 'self' 'unsafe-inline' data:", "img-src 'self' data: blob:", "font-src 'self' data:",
  "media-src 'self' blob:", "connect-src 'self' blob: data:", "worker-src 'self' blob:", "object-src 'none'", "frame-src 'none'", "base-uri 'self'", "form-action 'self'",
].join('; ');

/** @param {string} site the folder of the build @param {string} pathname as the address has it, still encoded */
export async function siteFile(site, pathname) {
  const path = decodeURIComponent(pathname);
  const file = resolve(join(site, path === '/' ? '/index.html' : (pageOf(path) ?? path)));
  if (!file.startsWith(site + sep)) return new Response('outside the game', { status: 403 });
  const type = TYPES[extensionOf(file)];
  let content;
  try {
    content = await readFile(file);
  } catch (error) {
    if (error.code !== 'ENOENT' && error.code !== 'EISDIR') throw error;
    return new Response(`no such file: ${path}`, { status: 404 });
  }
  if (!type) throw new Error(`no type is declared for ${path} (siteFiles.mjs)`);
  return new Response(content, { headers: { 'Content-Type': type, 'Content-Security-Policy': CONTENT_POLICY, 'X-Content-Type-Options': 'nosniff' } });
}
