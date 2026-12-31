import { describe, expect, test } from '@jest/globals';
import { readdirSync, readFileSync } from 'node:fs';
import { assembleSessionApi } from '../../src/composition/sessionApi.js';

const CONTEXTS = ['construction', 'accounting', 'supply', 'employment', 'housing', 'parcels', 'intelligence', 'gameplay'];
/** `this.accounting.getX(`, `sessionApi.intelligence?.recordX(`, `accounting.getX(`: a call of the interface to a context. */
const CALL = new RegExp(`(?<![\\w$/'-])(sessionApi\\.)?(${CONTEXTS.join('|')})\\??\\.(\\w+)\\??\\.?\\(`, 'g');

/**
 * Whether a call goes through the list. The 3D game and its scene hold the contexts themselves, and name the list when they use it; a building's sheet is given by the game the list of three
 * contexts and the others themselves (game.js, useBuildingInfoSelection.js); every other screen has the list only.
 */
function throughTheList({ file, name, named }) {
  if (named) return true;
  if (!file.startsWith('dom/')) return false;
  return !file.startsWith('dom/info/') || ['construction', 'employment', 'accounting'].includes(name);
}

// The interface reaches the contexts through a list written by hand (sessionApi.js): a method left out of it is known to its context, to its tests, and missing in the game.
describe('what the interface calls', () => {
  test('is in the list of the session', () => {
    const context = () => new Proxy({}, { get: () => () => {} });
    const api = assembleSessionApi(Object.fromEntries(CONTEXTS.map((name) => [name, context()])));
    const calls = readdirSync('src/presentation', { recursive: true }).filter((file) => file.endsWith('.js'))
      .flatMap((file) => [...readFileSync(`src/presentation/${file}`, 'utf8').matchAll(CALL)].map(([, named, name, method]) => ({ named: Boolean(named), name, method, file })))
      .filter(throughTheList);
    expect(calls.length).toBeGreaterThan(100);
    expect(calls.filter(({ name, method }) => !(method in api[name])).map(({ name, method, file }) => `${name}.${method} (${file})`)).toEqual([]);
  });
});
