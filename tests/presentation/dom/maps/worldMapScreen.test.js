/**
 * @jest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import { readFileSync } from 'node:fs';

jest.unstable_mockModule('../../../../src/presentation/dom/maps/WorldMapController.js', () => ({ WorldMapController: class { async show() {} } }));
const { initWorldMapScreen } = await import('../../../../src/presentation/dom/maps/WorldMapScreen.js');
const { popupManager } = await import('../../../../src/presentation/dom/shell/PopupManager.js');

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('the map of the world over the city', () => {
  let scene;
  let screen;

  beforeEach(() => {
    document.body.innerHTML = new DOMParser().parseFromString(readFileSync('game.html', 'utf8'), 'text/html').body.innerHTML;
    screen = document.getElementById('world-map-screen');
    screen.getAnimations = () => [];
    scene = { start: jest.fn(), stop: jest.fn() };
    initWorldMapScreen({ getScene: () => scene });
  });
  afterEach(() => { document.body.innerHTML = ''; });

  test('the city is not drawn behind it, and is again as soon as the player comes back', async () => {
    document.getElementById('world-map-link-btn').click();
    await settle();
    expect(screen.hidden).toBe(false);
    expect(scene.stop).toHaveBeenCalledTimes(1);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle();
    expect(scene.start).toHaveBeenCalledTimes(1);
    expect(screen.hidden).toBe(true);
  });

  test('closed before it had come in, it leaves the city drawn', async () => {
    document.getElementById('world-map-link-btn').click();
    document.getElementById('world-map-close-btn').click();
    await settle();
    expect(scene.stop).not.toHaveBeenCalled();
    expect(screen.hidden).toBe(true);
  });

  test('the days stop under it, as under any panel', () => {
    expect(popupManager.popupConfigs.get('world-map-screen')).toMatchObject({ shouldPauseGame: true, shouldBlockEvents: true });
  });
});
