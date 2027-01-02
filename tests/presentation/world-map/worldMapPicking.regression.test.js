/** @jest-environment jsdom */
import { expect, jest, test } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { buildWorldMapView } from '../../../src/contexts/geography/application/queries/buildWorldMapView.js';
import { mountWorldMap } from '../../../src/presentation/world-map/canvas/CanvasWorldMap.js';
import { HAMLET_CATALOG } from '../../../src/shared/hamlet-catalog/hamletCatalog.js';

const BOX = { width: 1000, height: 800 };
const onScreen = (scale) => () => ({ left: 0, top: 0, width: BOX.width * scale, height: BOX.height * scale });

test('a click finds its place on a map that was measured while its opening enlarged it', async () => {
  const context = new Proxy({}, { get: (target, key) => target[key] ?? (() => {}), set: (target, key, value) => { target[key] = value; return true; } });
  HTMLCanvasElement.prototype.getContext = () => context;
  HTMLCanvasElement.prototype.setPointerCapture = () => {};
  globalThis.Path2D = class { moveTo() {} lineTo() {} quadraticCurveTo() {} closePath() {} };
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  globalThis.Image = class { set src(_url) { setTimeout(() => this.onload()); } };
  globalThis.fetch = async (url) => ({ ok: true, text: async () => readFileSync(`public${url}`, 'utf8') });

  const rows = HAMLET_CATALOG.map(({ slug, name, starting }) => ({ id: slug, slug, name, access: starting ? 'active' : 'locked' }));
  const view = await buildWorldMapView({ listHamletsWithAccess: async () => rows, getActiveHamletId: () => rows[0].id });
  const host = document.createElement('div');
  Object.defineProperties(host, { clientWidth: { value: BOX.width }, clientHeight: { value: BOX.height } });
  host.getBoundingClientRect = onScreen(1.12);
  const onCitySelected = jest.fn();
  const onHexSelected = jest.fn();
  await new Promise((resolve, reject) => { mountWorldMap(host, { view, onCitySelected, onHexSelected, onReady: resolve, onFailed: reject }); });
  await new Promise((resolve) => { requestAnimationFrame(() => requestAnimationFrame(resolve)); });

  // The opening is over: the name of a city is written just under it.
  const canvas = host.querySelector('canvas');
  canvas.getBoundingClientRect = onScreen(1);
  const label = [...host.querySelectorAll('.world-map-label--city')].find((element) => element.textContent === 'Maris');
  const [x, y] = label.style.transform.match(/-?[\d.]+(?=px)/g).map(Number);
  expect(x).toBeGreaterThan(BOX.width / 2);
  const click = (clientX, clientY) => {
    for (const type of ['pointerdown', 'pointerup']) canvas.dispatchEvent(Object.assign(new MouseEvent(type, { clientX, clientY }), { pointerId: 1, pointerType: 'mouse' }));
  };
  click(x, y - 15);
  expect(onCitySelected).toHaveBeenCalledWith('maris');
  expect(onHexSelected).not.toHaveBeenCalled();
  // Where no place stands, the hexagon itself is picked.
  click(x, y + 120);
  expect(onHexSelected).toHaveBeenCalledTimes(1);
  // The drawing and the box have the same size: what is drawn is where it is picked.
  expect([canvas.width, canvas.height]).toEqual([BOX.width, BOX.height]);
});
