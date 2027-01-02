import fs from 'fs';
import path from 'path';
import { describe, expect, test } from '@jest/globals';
import { PAGES } from '../../../../desktop/siteRoutes.mjs';
import { pageOpeningHtml } from '../../../../src/presentation/dom/loading/pageOpeningMarkup.js';
import { CROSSING_STEP, LOADING_STEPS, loadingStep } from '../../../../src/presentation/dom/loading/loadingSteps.js';
import { WAITING_ROOMS } from '../../../../src/presentation/dom/loading/waitingRoomCatalog.js';
import { loadingScreenHtml, sheetsAfterLoadingScreen } from '../../../../src/presentation/dom/loading/waitingRoomMarkup.js';

const sources = fs.readdirSync('src', { recursive: true }).filter((file) => file.endsWith('.js')).map((file) => fs.readFileSync(path.join('src', file), 'utf8'));

describe('the loading screen', () => {
  test('every step is told by the code that does the work, and none is told that does not exist', () => {
    const told = new Set(sources.flatMap((text) => [...text.matchAll(/loaderManager\.(?:step\(|open\('\w+', )'(\w+)'/g)].map(([, id]) => id)));
    told.add('quit'); // (said by the flow that leaves, which is given its last step)
    expect([...told].sort()).toEqual([...new Set(Object.values(LOADING_STEPS).flat().map((step) => step.id))].sort());
    for (const [, room, id] of sources.flatMap((text) => [...text.matchAll(/loaderManager\.open\('(\w+)', '(\w+)'/g)])) expect(() => loadingStep(room, id)).not.toThrow();
  });

  test('each wait has its stories and its steps', () => {
    expect(Object.keys(WAITING_ROOMS).sort()).toEqual(Object.keys(LOADING_STEPS).sort());
  });

  test('a step that counts says how much is done, and the bar goes forward', () => {
    expect(loadingStep('enter', 'ground', { done: 1, total: 4 }).count).toBe('1 / 4 modèles');
    expect(loadingStep('enter', 'ground', { done: 3, total: 4 }).share).toBeGreaterThan(loadingStep('enter', 'ground', { done: 1, total: 4 }).share);
    expect(() => loadingStep('enter', 'nowhere')).toThrow('nowhere');
  });

  test('every story has its three photos, and the page of the game says at once what it does', () => {
    for (const { photo } of Object.values(WAITING_ROOMS).flat()) for (const width of [160, 800, 1920]) expect(fs.existsSync(`public/images/waiting-room/${photo}-${width}.webp`)).toBe(true);
    for (const [room, step] of Object.entries(CROSSING_STEP)) expect(loadingScreenHtml({ shown: true, preview: (photo) => photo })).toContain(`data-opening="${loadingStep(room, step).label}"`);
  });

  test('the page of the game draws the screen before the sheets of the game, in the order they had', () => {
    const screen = loadingScreenHtml({ shown: true, preview: (photo) => photo });
    const page = `<head><link rel="stylesheet" href="/a.css"><link rel="stylesheet" href="/screen.css"><link rel="stylesheet" href="/b.css"></head><body>${screen}</body>`;
    const order = [...sheetsAfterLoadingScreen(page, (href) => href === '/screen.css').matchAll(/href="([^"]+\.css)"|id="(game-loader)"/g)].map(([, sheet, loader]) => sheet ?? loader);
    expect(order).toEqual(['/screen.css', 'game-loader', '/a.css', '/b.css']);
    expect(() => sheetsAfterLoadingScreen(page, () => false)).toThrow('loading screen');
  });

  test('every page a player goes to says it is opening', () => {
    // (/hamlets only sends on to the map of the world)
    for (const page of ['', ...PAGES.filter((name) => name !== 'hamlets')]) expect(pageOpeningHtml(`/${page}`)).toContain('id="page-opening"');
  });

  test('each page that has the screen leaves its place for it, and loads its sheet', () => {
    for (const page of ['game', 'index', 'missions', 'editor', 'world']) {
      const html = fs.readFileSync(`${page}.html`, 'utf8');
      expect(html).toContain(`<!-- loading-screen: ${page === 'game' ? 'shown' : 'hidden'} -->`);
      expect(html).toContain('/src/presentation/dom/styles/loading-screen.css');
    }
  });
});
