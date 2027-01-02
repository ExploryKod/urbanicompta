import fs from 'fs';
import path from 'path';
import { describe, expect, test } from '@jest/globals';
import { LOADING_STEPS, loadingStep } from '../../../../src/presentation/dom/loading/loadingSteps.js';
import { WAITING_ROOM } from '../../../../src/presentation/dom/loading/waitingRoomCatalog.js';
import { loadingScreenHtml } from '../../../../src/presentation/dom/loading/waitingRoomMarkup.js';

const sources = fs.readdirSync('src', { recursive: true }).filter((file) => file.endsWith('.js')).map((file) => fs.readFileSync(path.join('src', file), 'utf8'));

describe('the loading screen', () => {
  test('every step is told by the code that does the work, and none is told that does not exist', () => {
    const told = new Set(sources.flatMap((text) => [...text.matchAll(/loaderManager\.(?:step|leaveForGame)\('(\w+)'/g)].map(([, id]) => id)));
    expect([...told].sort()).toEqual(LOADING_STEPS.map((step) => step.id).sort());
  });

  test('a step that counts says how much is done, and the bar goes forward', () => {
    expect(loadingStep('ground', { done: 1, total: 4 }).count).toBe('1 / 4 modèles');
    expect(loadingStep('ground', { done: 3, total: 4 }).share).toBeGreaterThan(loadingStep('ground', { done: 1, total: 4 }).share);
    expect(() => loadingStep('nowhere')).toThrow('nowhere');
  });

  test('every story has its two photos, and the page of the game says at once what it does', () => {
    for (const { photo } of WAITING_ROOM) for (const width of [960, 1920]) expect(fs.existsSync(`public/images/waiting-room/${photo}-${width}.webp`)).toBe(true);
    expect(loadingScreenHtml({ shown: true })).toContain(loadingStep('page').label);
  });

  test('each page that has the screen leaves its place for it, and loads its sheet', () => {
    for (const page of ['game', 'index', 'missions', 'editor', 'world']) {
      const html = fs.readFileSync(`${page}.html`, 'utf8');
      expect(html).toContain(`<!-- loading-screen: ${page === 'game' ? 'shown' : 'hidden'} -->`);
      expect(html).toContain('/src/presentation/dom/styles/loading-screen.css');
    }
  });
});
