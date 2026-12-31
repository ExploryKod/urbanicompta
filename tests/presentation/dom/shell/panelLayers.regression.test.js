import { describe, expect, test } from '@jest/globals';
import { readFileSync } from 'node:fs';

const css = readFileSync('src/presentation/dom/styles/main.css', 'utf8');
const layer = (name) => {
  const [, value] = css.match(new RegExp(`--z-index-${name}: (\\d+);`)) ?? [];
  if (!value) throw new Error(`main.css declares no --z-index-${name}`);
  return Number(value);
};

describe('the building sheet and the panels', () => {
  // A panel makes the game window inert, the sheet with it: a sheet drawn over the panel took no click until the panel behind it was closed.
  test('the sheet is over the HUD and under every panel', () => {
    expect(layer('info-building')).toBeGreaterThan(layer('hud-pop-rail'));
    for (const panel of ['modal', 'modal-over', 'modal-top']) expect(layer('info-building')).toBeLessThan(layer(panel));
  });
});
