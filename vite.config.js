import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, loadEnv } from 'vite'
import { basename } from 'node:path'
import { createMapsApiPlugin, createMapsIndexPlugin, resolveMapsDirectory } from './scripts/dev/mapsApiPlugin.mjs'
import { createDevLogPlugin } from './scripts/dev/devLogPlugin.mjs'
import { createDownloadsPlugin } from './scripts/dev/downloadsPlugin.mjs'
import { pageOf } from './desktop/siteRoutes.mjs'
import { pageOpeningHtml } from './src/presentation/dom/loading/pageOpeningMarkup.js'
import { WAITING_ROOM_SCRIPT, loadingScreenHtml, sheetsAfterLoadingScreen } from './src/presentation/dom/loading/waitingRoomMarkup.js'

const mapsDir = resolveMapsDirectory(__dirname)

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  // A worktree (scripts/claude-worktree-create.sh) pins its own dev port in .env.local so it runs beside the main checkout (5173).
  // Unset = Vite's default. Set = strict: a busy port fails instead of silently moving to another one.
  const devPort = loadEnv(mode, __dirname, 'VITE_').VITE_DEV_PORT
  return {
  server: {
    ...(devPort ? { port: Number(devPort), strictPort: true } : {}),
    // The Rust server (on this machine, or the VPS behind the tunnel of deploy/server.sh), reached from the game's own address: the saved
    // games over HTTP, the server-computed days over a WebSocket.
    proxy: {
      '/urbanicompta-ws': { target: 'ws://127.0.0.1:3000', ws: true, rewrite: () => '/ws' },
      // The server counts the login tries by the visitor's address, which the proxy in front gives it (nginx on the VPS).
      '/urbanicompta-api': { target: 'http://127.0.0.1:3000', rewrite: (path) => path.replace(/^\/urbanicompta-api/, '/api'), headers: { 'X-Real-IP': '127.0.0.1' } },
    },
  },

  base: '/',

  build: {
    outDir: 'dist',
    emptyOutDir: true,
    assetsDir: 'assets',
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        game: resolve(__dirname, 'game.html'),
        hamlets: resolve(__dirname, 'hamlets.html'),
        world: resolve(__dirname, 'world.html'),
        missions: resolve(__dirname, 'missions.html'),
        profile: resolve(__dirname, 'profile.html'),
        editor: resolve(__dirname, 'editor.html'),
        settings: resolve(__dirname, 'settings.html'),
        privacy: resolve(__dirname, 'privacy.html'),
        terms: resolve(__dirname, 'terms.html'),
        legal: resolve(__dirname, 'legal.html'),
        credits: resolve(__dirname, 'credits.html'),
        assets: resolve(__dirname, 'assets.html'),
        download: resolve(__dirname, 'download.html'),
        placement: resolve(__dirname, 'placement.html'),
      },
    },
  },
  plugins: [
    createMapsApiPlugin(mapsDir),
    createMapsIndexPlugin(mapsDir),
    createDevLogPlugin(__dirname),
    createDownloadsPlugin(__dirname),
    {
      // The game's version (package.json, raised by deploy/front.sh at each publication) replaces {{APP_VERSION}} in the pages, in `vite` and in `vite build`.
      name: 'inject-app-version',
      transformIndexHtml: {
        order: 'pre',
        handler(html) {
          const { version } = JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf8'))
          if (typeof version !== 'string' || version === '') throw new Error('package.json has no "version": the pages cannot show the game version')
          return html.replaceAll('{{APP_VERSION}}', version)
        },
      },
    },
    {
      // The loading screen is the same on the pages that lead to the game and on the game's, and is there before any script: written in the page itself.
      name: 'inject-loading-screen',
      transformIndexHtml: {
        order: 'pre',
        handler(html) {
          const state = /<!-- loading-screen: (shown|hidden) -->/.exec(html)
          if (!state) return html
          const shown = state[1] === 'shown'
          const preview = (photo) => `data:image/webp;base64,${readFileSync(resolve(__dirname, `public/images/waiting-room/${photo}-160.webp`), 'base64')}`
          return {
            html: html.replace(state[0], () => loadingScreenHtml({ shown, preview })),
            tags: shown ? [{ tag: 'script', attrs: { src: WAITING_ROOM_SCRIPT }, injectTo: 'head-prepend' }] : [],
          }
        },
      },
    },
    {
      // The bar that says which page opens, first in the body of each (the loading screen's sheet has its style already).
      name: 'inject-page-opening',
      transformIndexHtml: {
        order: 'pre',
        handler(html, { filename }) {
          const name = basename(filename, '.html')
          const opening = pageOpeningHtml(name === 'index' ? '/' : `/${name}`)
          if (opening === null) return html
          return {
            html: html.replace(/<body[^>]*>/, (body) => body + opening),
            tags: html.includes('/loading-screen.css') ? [] : [{ tag: 'link', attrs: { rel: 'stylesheet', href: '/src/presentation/dom/styles/loading-bar.css' }, injectTo: 'head' }],
          }
        },
      },
    },
    {
      // (after Vite has written the built sheets in the page)
      name: 'loading-screen-before-the-sheets',
      transformIndexHtml: {
        order: 'post',
        handler(html, { bundle }) {
          const isScreenSheet = bundle
            ? (href) => Object.values(bundle).some((file) => href.endsWith(`/${file.fileName}`) && String(file.source).includes('.waiting-room__photo'))
            : (href) => href.includes('/loading-screen.css')
          return sheetsAfterLoadingScreen(html, isScreenSheet)
        },
      },
    },
    {
      // The home menu's "Prefab" entry starts a development city: it stays on localhost (`vite`), the production build (`vite build`) leaves it out of the page.
      name: 'drop-dev-only-menu-entries',
      apply: 'build',
      transformIndexHtml(html) {
        return html.replace(/\s*<a [^>]*data-boot-mode="prefab"[^>]*>[\s\S]*?<\/a>/, '')
      },
    },
    {
      name: 'rewrite-clean-routes',
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          if (!req.url) {
            next();
            return;
          }
          const page = pageOf(req.url.split('?')[0]);
          if (page) req.url = page;
          next();
        });
      },
    },
    // PWA (vite-plugin-pwa / workbox) removed 2026-09-07 — not needed right
    // now, and workbox-build's dependency tree was tripping Socket
    // Firewall's supply-chain trust check on install (blocking every
    // `pnpm install`). See src/pwa.js for how to restore it: re-add
    // `vite-plugin-pwa`/`workbox-window`/`@vite-pwa/assets-generator` to
    // package.json, re-import `VitePWA` here, and paste the removed plugin
    // config back (kept in git history on this commit).
  ],
  }
})
