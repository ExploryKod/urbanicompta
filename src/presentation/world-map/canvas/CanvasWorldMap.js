import {
  KENNEY_HEX_ATLASES,
  KENNEY_HEX_MAP_ATLAS_IDS,
  KENNEY_HEX_TILE_HEIGHT,
  KENNEY_HEX_TILE_WIDTH,
  resolveKenneyAtlasFrame,
  WORLD_MAP_HEX_SIZE,
  WORLD_RIVERS,
  isWater,
  worldTileAt,
} from '../../../composition/geographyCatalog.js';
import { HAMLET_ACCESS } from '../../../core/persistence/hamlet/hamletAccess.js';
import { axialToPixel, hexCornerPoints, hexKey, pixelToAxial } from '../../../shared/geography/hexCoordinates.js';
import { clampZoom, fitZoom, keepCenterOver, panBy, rectHit, screenToWorld, worldToScreen, zoomAround } from './camera.js';
import { loadKenneyAtlas } from './kenneyAtlas.js';
import { borderSides, outlineLoops, riverCurves, seaDepths, traceHex, traceSmoothLoop } from './worldMapShapes.js';
import { WORLD_MAP_THEME as THEME } from './worldMapTheme.js';

/**
 * The world map drawn on a Canvas 2D: the sea and its coasts, the Kenney hexagons under the colours of the countries, the rivers, the hamlets and the cities, with a camera that pans and zooms by mouse, wheel and fingers.
 * It is an adapter of the map's renderer (contexts/geography/docs/world-map.md): it draws what it is given, reports what was picked, and decides no rule.
 * The names of the places are DOM, laid over the canvas (`.world-map-labels`), so that they stay sharp and readable at every zoom.
 *
 * @typedef {{
 *   view: object,
 *   selectedCityId?: string | null,
 *   selectedHamletId?: string | null,
 *   onCitySelected?: (cityId: string) => void,
 *   onHamletSelected?: (hamletId: string) => void,
 *   onHexSelected?: (hex: { q: number, r: number }) => void,
 *   onReady: () => void,
 *   onFailed: (error: Error) => void,
 * }} WorldMapOptions `view` is what `getWorldMapView()` answers: the hexagons and who holds them, the countries, the hamlets and the cities, each with its hex and its sprite key; `onReady` once the map's pictures are in, `onFailed` if they cannot be
 *
 * @typedef {{ atlasId: string, frame: string }} FrameRef
 */

/** A finger that moves less than this between touching and lifting taps; further, it drags. */
const TAP_SLOP_PX = 8;
/** Which names come first when they have no room for all: the cities, the countries, the hamlets. */
const LABEL_RANK = Object.freeze({ city: 2, country: 3, hamlet: 4 });
/** The camera's centre may leave the map by this much (world units): the map is never lost off screen. */
const CAMERA_MARGIN = 150;

/**
 * @param {HTMLElement} host an element that is positioned and has a size (the map fills it)
 * @param {WorldMapOptions} options
 * @returns {{ refresh: (view: object, selection?: { cityId?: string | null, hamletId?: string | null, hex?: { q: number, r: number } | null }) => void, destroy: () => void }}
 */
export function mountWorldMap(host, options) {
  const map = new CanvasWorldMap(host, options);
  return {
    refresh: (view, selection) => map.refresh(view, selection),
    destroy: () => map.destroy(),
  };
}

class CanvasWorldMap {
  /**
   * @param {HTMLElement} host
   * @param {WorldMapOptions} options
   */
  constructor(host, { view, selectedCityId = null, selectedHamletId = null, selectedHex = null, onCitySelected, onHamletSelected, onHexSelected, onReady, onFailed }) {
    this.host = host;
    this.view = view;
    this.selectedCityId = selectedCityId;
    this.selectedHamletId = selectedHamletId;
    /** @type {{ q: number, r: number } | null} a hexagon where no place stands */
    this.selectedHex = selectedHex;
    this.callbacks = { onCitySelected, onHamletSelected, onHexSelected };

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'world-map-canvas';
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', host.getAttribute('aria-label') ?? '');
    this.labelsEl = document.createElement('div');
    this.labelsEl.className = 'world-map-labels';
    this.labelsEl.hidden = true;
    host.replaceChildren(this.canvas, this.labelsEl);
    this.ctx = this.canvas.getContext('2d');

    /** @type {Map<string, import('./kenneyAtlas.js').LoadedAtlas> | null} null until the spritesheets are in */
    this.atlases = null;
    /** @type {Map<string, HTMLCanvasElement>} a frame in a tint, drawn once */
    this.tintCache = new Map();

    this.viewport = { width: 0, height: 0 };
    this.dpr = 1;
    this.sized = false;
    this.camera = { x: 0, y: 0, zoom: THEME.zoom.initial };
    this.limits = { min: THEME.zoom.min, max: THEME.zoom.max };
    /** The pointers on the canvas, by id: one drags, two pinch. */
    this.pointers = new Map();
    this.pinch = null;
    this.hoverHex = null;
    this.rafId = 0;
    this.destroyed = false;

    this.#rebuild();

    this.abort = new AbortController();
    const { signal } = this.abort;
    this.canvas.addEventListener('pointerdown', (event) => this.#onPointerDown(event), { signal });
    this.canvas.addEventListener('pointermove', (event) => this.#onPointerMove(event), { signal });
    this.canvas.addEventListener('pointerup', (event) => this.#onPointerUp(event), { signal });
    this.canvas.addEventListener('pointercancel', (event) => this.#onPointerCancel(event), { signal });
    this.canvas.addEventListener('pointerleave', () => this.#clearHover(), { signal });
    this.canvas.addEventListener('wheel', (event) => this.#onWheel(event), { passive: false, signal });

    this.resizeObserver = new ResizeObserver(() => this.#resize());
    this.resizeObserver.observe(host);
    this.#resize();

    this.canvas.setAttribute('aria-busy', 'true');
    this.#loadAtlases().then(() => { if (!this.destroyed) onReady(); }, (error) => {
      console.error('[world-map] the map cannot be drawn:', error);
      if (!this.destroyed) onFailed(error);
    });
  }

  /**
   * @param {object} view
   * @param {{ cityId?: string | null, hamletId?: string | null, hex?: { q: number, r: number } | null }} [selection]
   */
  refresh(view, selection = {}) {
    if (this.destroyed) return;
    if (selection.cityId !== undefined) this.selectedCityId = selection.cityId;
    if (selection.hamletId !== undefined) this.selectedHamletId = selection.hamletId;
    if (selection.hex !== undefined) this.selectedHex = selection.hex;
    // Another pick alone changes nothing of the world.
    if (view !== this.view) {
      this.view = view;
      this.#rebuild();
      if (this.atlases) this.#assertFrames();
    }
    this.#requestDraw();
  }

  destroy() {
    this.destroyed = true;
    this.abort.abort();
    this.resizeObserver.disconnect();
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.host.replaceChildren();
  }

  // ─── What is on the map ───────────────────────────────────────────────────────────────────────────────────────────────────────

  /** The extent of the world, in world units, to fit the view and to keep the camera over the map. */
  #measureWorld() {
    const centres = this.view.tiles.map((tile) => axialToPixel(tile, WORLD_MAP_HEX_SIZE));
    const xs = centres.map(({ x }) => x);
    const ys = centres.map(({ y }) => y);
    const halfWidth = KENNEY_HEX_TILE_WIDTH / 2;
    const halfHeight = KENNEY_HEX_TILE_HEIGHT / 2;
    this.world = { minX: Math.min(...xs) - halfWidth, maxX: Math.max(...xs) + halfWidth, minY: Math.min(...ys) - halfHeight, maxY: Math.max(...ys) + halfHeight };
    // The map is centred on the castle when it opens: what must fit is the larger half on each side of it.
    this.worldHalfExtent = { width: Math.max(-this.world.minX, this.world.maxX), height: Math.max(-this.world.minY, this.world.maxY) };
  }

  /** The water, the coasts, the countries and the rivers, as paths: computed once, drawn at each frame. */
  #shapeWorld() {
    const { tiles } = this.view;
    const size = WORLD_MAP_HEX_SIZE;
    const hexes = (members) => {
      const path = new Path2D();
      for (const hex of members) traceHex(path, hex, size);
      return path;
    };
    const sides = (members) => {
      const path = new Path2D();
      for (const { from, to } of members) {
        path.moveTo(from.x, from.y);
        path.lineTo(to.x, to.y);
      }
      return path;
    };

    const land = new Path2D();
    for (const loop of outlineLoops(tiles.filter((tile) => !isWater(tile)), size)) traceSmoothLoop(land, loop);

    const depths = seaDepths(tiles);
    const deepest = THEME.water.sea.length;
    const bands = THEME.water.sea.map((color, index) => ({
      color,
      path: hexes(tiles.filter((tile) => tile.terrain === 'sea' && Math.min(depths.get(hexKey(tile)), deepest) === index + 1)),
    }));

    const countries = [];
    for (const holder of new Set(tiles.map((tile) => tile.holder))) {
      if (holder === null) continue;
      const color = THEME.countries[holder];
      if (color === undefined) throw new Error(`[world-map] the country "${holder}" has no colour in worldMapTheme.js`);
      if (color !== null) countries.push({ color, path: hexes(tiles.filter((tile) => tile.holder === holder)) });
    }

    const unvisited = new Set(this.view.countries.filter((country) => !country.visited).map((country) => country.id));
    const borders = borderSides(tiles, size);
    const isPlayers = ({ holders }) => holders.includes('player');
    const { spring, mouth } = THEME.water.riverWidth;
    this.shapes = {
      land,
      water: [...bands, { color: THEME.water.lake, path: hexes(tiles.filter((tile) => tile.terrain === 'lake')) }],
      waterGrid: hexes(tiles.filter(isWater)),
      countries,
      fog: hexes(tiles.filter((tile) => unvisited.has(tile.holder))),
      borders: [
        { style: THEME.border.country, path: sides(borders.filter((side) => !isPlayers(side))) },
        { style: THEME.border.player, path: sides(borders.filter(isPlayers)) },
      ],
      rivers: WORLD_RIVERS.flatMap((course) => riverCurves(course, size).map(({ from, control, to }, index, all) => {
        const path = new Path2D();
        path.moveTo(from.x, from.y);
        path.quadraticCurveTo(control.x, control.y, to.x, to.y);
        return { path, width: spring + ((mouth - spring) * (index + 1)) / all.length };
      })),
    };
  }

  /** @param {string} key @returns {FrameRef} */
  #frameOf(key) {
    const ref = resolveKenneyAtlasFrame(key);
    if (!ref) throw new Error(`[world-map] "${key}" is drawn by no Kenney frame`);
    return ref;
  }

  /** The tiles, the hamlets, the cities and their names, from the view and the selection. */
  #rebuild() {
    this.#measureWorld();
    this.#shapeWorld();
    this.terrain = this.view.tiles.filter((tile) => !isWater(tile)).map((tile) => ({ ...axialToPixel(tile, WORLD_MAP_HEX_SIZE), frame: this.#frameOf(tile.terrain) }));

    this.hamlets = (this.view?.hamlets ?? [])
      .filter((hamlet) => hamlet.map?.hex)
      .map((hamlet) => {
        const { x, y } = axialToPixel(hamlet.map.hex, WORLD_MAP_HEX_SIZE);
        return {
          kind: 'hamlet',
          id: hamlet.id,
          name: hamlet.name,
          access: hamlet.access,
          isCastle: hamlet.isCastle,
          hex: hamlet.map.hex,
          x,
          y,
          frame: this.#frameOf(hamlet.map.sprite ?? 'hamlet'),
        };
      })
      // The castle last: drawn over the hamlets that touch it, and picked before them
      .sort((a, b) => Number(a.isCastle) - Number(b.isCastle));

    this.cities = (this.view?.cities ?? [])
      .filter((city) => city.map?.hex)
      .map((city) => {
        const { x, y } = axialToPixel(city.map.hex, WORLD_MAP_HEX_SIZE);
        return {
          kind: 'city',
          id: city.id,
          name: city.name,
          visited: city.visited,
          hex: city.map.hex,
          x,
          y,
          frame: this.#frameOf(city.map.sprite ?? 'village'),
        };
      });

    // The names of the countries: written on the map, and not places to pick
    this.countries = this.view.countries.map((country) => ({ kind: 'country', id: country.id, name: country.name, ...axialToPixel(country.labelHex, WORLD_MAP_HEX_SIZE) }));

    const labels = [];
    for (const place of [...this.hamlets, ...this.cities, ...this.countries]) {
      const element = document.createElement('span');
      element.className = `world-map-label world-map-label--${place.kind}`;
      if (place.isCastle) element.classList.add('world-map-label--castle');
      if (place.kind === 'hamlet' && place.access === HAMLET_ACCESS.locked) element.classList.add('world-map-label--locked');
      element.textContent = place.name;
      place.labelEl = element;
      labels.push(element);
    }
    this.labelsEl.replaceChildren(...labels);
  }

  async #loadAtlases() {
    const loaded = new Map();
    await Promise.all(KENNEY_HEX_MAP_ATLAS_IDS.map(async (atlasId) => {
      const atlas = KENNEY_HEX_ATLASES[atlasId];
      if (!atlas) throw new Error(`[world-map] "${atlasId}" is not an atlas of the Kenney hexagon pack`);
      loaded.set(atlasId, await loadKenneyAtlas(atlas));
    }));
    if (this.destroyed) return;
    this.atlases = loaded;
    this.#assertFrames();
    this.canvas.removeAttribute('aria-busy');
    this.labelsEl.hidden = false;
    this.#requestDraw();
  }

  /** Every frame the map asks for is in the spritesheets: a missing one is an error naming it, never a tile left out. */
  #assertFrames() {
    const seen = new Set();
    const check = (ref) => {
      const id = `${ref.atlasId}|${ref.frame}`;
      if (seen.has(id)) return;
      seen.add(id);
      if (!this.atlases.get(ref.atlasId)?.frames.has(ref.frame)) {
        throw new Error(`[world-map] the frame ${ref.frame} is not in the atlas "${ref.atlasId}" (loaded: ${[...this.atlases.keys()].join(', ')})`);
      }
    };
    for (const tile of this.terrain) check(tile.frame);
    for (const place of [...this.hamlets, ...this.cities]) check(place.frame);
  }

  // ─── Drawing ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────

  #requestDraw() {
    if (this.rafId || this.destroyed) return;
    this.rafId = requestAnimationFrame(() => {
      this.rafId = 0;
      this.#draw();
    });
  }

  #resize() {
    if (this.destroyed) return;
    // The size of its box, not the one on the screen: the map opens with a movement that enlarges it (world-map.css), and nothing says when that ends.
    const { clientWidth: width, clientHeight: height } = this.host;
    if (width < 1 || height < 1) return;
    this.dpr = window.devicePixelRatio || 1;
    this.viewport = { width, height };
    this.canvas.width = Math.round(width * this.dpr);
    this.canvas.height = Math.round(height * this.dpr);
    // Resizing a canvas resets its state.
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = 'high';

    // The zoom cannot go further out than the whole map.
    const fit = fitZoom(this.viewport, { width: this.worldHalfExtent.width * 2, height: this.worldHalfExtent.height * 2 });
    this.limits = { min: Math.min(THEME.zoom.min, fit), max: THEME.zoom.max };
    this.camera = this.sized
      ? { ...this.camera, zoom: clampZoom(this.camera.zoom, this.limits) }
      : { x: 0, y: 0, zoom: clampZoom(Math.min(THEME.zoom.initial, Math.max(THEME.zoom.first, fit)), this.limits) };
    this.sized = true;
    this.#requestDraw();
  }

  #draw() {
    const { ctx, camera, viewport, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = THEME.water.sea.at(-1);
    ctx.fillRect(0, 0, viewport.width, viewport.height);
    if (!this.atlases) return;

    ctx.save();
    ctx.translate(viewport.width / 2, viewport.height / 2);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);

    this.#drawWater();
    ctx.save();
    // The land stops at the curve of its coast, which is not that of its hexagons: what the curve adds is beach.
    ctx.fillStyle = THEME.coast.beach;
    ctx.fill(this.shapes.land, 'evenodd');
    ctx.clip(this.shapes.land, 'evenodd');
    this.#drawTerrain();
    this.#drawCountries();
    ctx.restore();
    if (this.selectedHex) this.#outlineHex(this.selectedHex, THEME.picked);
    for (const hamlet of this.hamlets) this.#drawHamlet(hamlet);
    for (const city of this.cities) this.#drawCity(city);
    if (this.hoverHex) this.#outlineHex(this.hoverHex, THEME.hover);

    ctx.restore();
    this.#placeLabels();
  }

  #drawTerrain() {
    const { camera, viewport } = this;
    // Only what the view shows: its half size in world units, and a tile's own.
    const reachX = viewport.width / 2 / camera.zoom + KENNEY_HEX_TILE_WIDTH;
    const reachY = viewport.height / 2 / camera.zoom + KENNEY_HEX_TILE_HEIGHT;
    for (const tile of this.terrain) {
      if (Math.abs(tile.x - camera.x) > reachX || Math.abs(tile.y - camera.y) > reachY) continue;
      this.#drawSprite(tile.frame, tile.x, tile.y, 1);
    }
  }

  #drawWater() {
    const { ctx } = this;
    for (const { color, path } of this.shapes.water) {
      ctx.fillStyle = color;
      ctx.fill(path);
    }
    this.#strokePath(this.shapes.waterGrid, THEME.water.grid);
    this.#strokePath(this.shapes.land, { color: THEME.coast.foam, alpha: THEME.coast.foamAlpha, width: THEME.coast.foamWidth });
  }

  /** What lies over the terrain: the colours of the countries, the rivers, the fog of what nobody has visited, the borders. */
  #drawCountries() {
    const { ctx, shapes } = this;
    ctx.globalAlpha = THEME.countryAlpha;
    for (const { color, path } of shapes.countries) {
      ctx.fillStyle = color;
      ctx.fill(path);
    }
    ctx.globalAlpha = 1;
    for (const { path, width } of shapes.rivers) this.#strokePath(path, { color: THEME.water.river, alpha: 1, width });
    ctx.globalAlpha = THEME.fog.alpha;
    ctx.fillStyle = THEME.fog.color;
    ctx.fill(shapes.fog);
    ctx.globalAlpha = 1;
    for (const { path, style } of shapes.borders) this.#strokePath(path, style);
  }

  /** @param {Path2D} path @param {{ color: string, alpha: number, width: number, dash?: ReadonlyArray<number> }} style */
  #strokePath(path, { color, alpha, width, dash = [] }) {
    const { ctx } = this;
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash([...dash]);
    ctx.stroke(path);
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  /** @param {object} hamlet */
  #drawHamlet(hamlet) {
    const markerScale = this.#hamletMarkerScale(hamlet);
    if (hamlet.access === HAMLET_ACCESS.locked) {
      this.#drawBadge(hamlet, markerScale, () => this.#drawPadlock());
      return;
    }
    this.#drawSprite(hamlet.frame, hamlet.x, hamlet.y, this.#hamletScale(hamlet), { tint: this.#hamletTint(hamlet) });
  }

  /** The size a hamlet that is open is drawn at, and touched at. */
  #hamletScale(hamlet) {
    return (hamlet.isCastle ? THEME.castle : THEME.hamlet).scale * this.#hamletMarkerScale(hamlet);
  }

  #hamletTint(hamlet) {
    if (hamlet.isCastle) return hamlet.id === this.selectedHamletId ? null : THEME.castle.tint;
    return hamlet.access === HAMLET_ACCESS.active ? THEME.hamlet.tint.active : THEME.hamlet.tint.unlocked;
  }

  /** How far under its place a name sits, before the zoom. */
  #labelOffsetOf(place) {
    if (place.kind === 'country') return 0;
    if (place.kind === 'city') return place.visited ? THEME.city.labelOffset : THEME.city.unvisitedLabelOffset;
    if (place.isCastle) return THEME.castle.labelOffset;
    return place.access === HAMLET_ACCESS.locked ? THEME.hamlet.labelOffset.locked : THEME.hamlet.labelOffset.open;
  }

  /** @param {object} city */
  #drawCity(city) {
    const markerScale = this.#cityMarkerScale(city);
    if (city.visited) this.#drawSprite(city.frame, city.x, city.y, THEME.city.scale * markerScale);
    else this.#drawBadge(city, markerScale, () => this.#drawQuestionMark());
  }

  /**
   * A frame at a world point, its `origin` on that point.
   * @param {FrameRef} ref
   * @param {{ tint?: string | null, alpha?: number }} [style]
   */
  #drawSprite(ref, x, y, scale, { tint = null, alpha = 1 } = {}) {
    const atlas = this.atlases.get(ref.atlasId);
    const frame = atlas.frames.get(ref.frame);
    const width = frame.width * scale;
    const height = frame.height * scale;
    const source = tint ? this.#tinted(ref, tint) : atlas.image;
    this.ctx.globalAlpha = alpha;
    this.ctx.drawImage(
      source,
      tint ? 0 : frame.x,
      tint ? 0 : frame.y,
      frame.width,
      frame.height,
      x - width * THEME.origin.x,
      y - height * THEME.origin.y,
      width,
      height,
    );
    this.ctx.globalAlpha = 1;
  }

  /** A frame multiplied by a colour, as a texture is tinted, drawn once and kept. */
  #tinted(ref, tint) {
    const cacheKey = `${ref.atlasId}|${ref.frame}|${tint}`;
    const cached = this.tintCache.get(cacheKey);
    if (cached) return cached;
    const atlas = this.atlases.get(ref.atlasId);
    const frame = atlas.frames.get(ref.frame);
    const canvas = document.createElement('canvas');
    canvas.width = frame.width;
    canvas.height = frame.height;
    const context = canvas.getContext('2d');
    context.drawImage(atlas.image, frame.x, frame.y, frame.width, frame.height, 0, 0, frame.width, frame.height);
    context.globalCompositeOperation = 'multiply';
    context.fillStyle = tint;
    context.fillRect(0, 0, frame.width, frame.height);
    // The multiply fills the transparent corners too: the picture's own shape is put back.
    context.globalCompositeOperation = 'destination-in';
    context.drawImage(atlas.image, frame.x, frame.y, frame.width, frame.height, 0, 0, frame.width, frame.height);
    this.tintCache.set(cacheKey, canvas);
    return canvas;
  }

  /** A sign on its plate, that stands for a place the player cannot enter yet. */
  #drawBadge({ x, y }, markerScale, drawSign) {
    const { ctx } = this;
    const { plate, offsetY, color } = THEME.badge;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(markerScale, markerScale);
    ctx.translate(0, offsetY);

    ctx.beginPath();
    ctx.arc(0, 0, plate.radius, 0, Math.PI * 2);
    ctx.fillStyle = plate.fill;
    ctx.fill();
    ctx.lineWidth = plate.strokeWidth;
    ctx.strokeStyle = plate.stroke;
    ctx.stroke();

    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    drawSign();
    ctx.restore();
  }

  #drawPadlock() {
    const { ctx } = this;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-5, 0);
    ctx.lineTo(-5, -4);
    ctx.arc(0, -4, 5, Math.PI, 0);
    ctx.lineTo(5, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(-8, -1, 16, 11, 2);
    ctx.fill();
  }

  #drawQuestionMark() {
    const { ctx } = this;
    ctx.font = '600 26px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, 1);
  }

  /** @param {{ q: number, r: number }} hex @param {{ color: string, alpha: number, width: number, radius: number }} style */
  #outlineHex(hex, style) {
    const centre = axialToPixel(hex, WORLD_MAP_HEX_SIZE);
    const path = new Path2D();
    hexCornerPoints(WORLD_MAP_HEX_SIZE * style.radius).forEach((corner, index) => path[index === 0 ? 'moveTo' : 'lineTo'](centre.x + corner.x, centre.y + corner.y));
    path.closePath();
    this.#strokePath(path, style);
  }

  /**
   * The names, over the canvas: each follows its place, at a size that does not change with the zoom. Seen from far the places come close and their names would be written over each other:
   * the one picked is always read, then the castle, the cities, the countries and the hamlets, and a name that has no room waits for the player to come nearer.
   */
  #placeLabels() {
    const { camera, viewport } = this;
    const rank = (place) => (this.#isSelected(place) ? 0 : place.isCastle ? 1 : LABEL_RANK[place.kind]);
    const placed = [];
    for (const place of [...this.hamlets, ...this.cities, ...this.countries].sort((a, b) => rank(a) - rank(b))) {
      const selected = this.#isSelected(place);
      const markerScale = place.kind === 'hamlet' ? this.#hamletMarkerScale(place) : this.#cityMarkerScale(place);
      const point = worldToScreen(camera, viewport, place.x, place.y + this.#labelOffsetOf(place) * markerScale);
      // (measured once; nothing has a size while the map is hidden)
      if (!place.labelSize?.width) place.labelSize = { width: place.labelEl.offsetWidth, height: place.labelEl.offsetHeight };
      const { width, height } = place.labelSize;
      const box = { left: point.x - width / 2, right: point.x + width / 2, top: point.y, bottom: point.y + height };
      const onScreen = box.right > 0 && box.left < viewport.width && box.bottom > 0 && box.top < viewport.height;
      const shown = onScreen && !placed.some((other) => box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top);
      place.labelEl.style.visibility = shown ? 'visible' : 'hidden';
      if (!shown) continue;
      placed.push(box);
      place.labelEl.classList.toggle('world-map-label--selected', selected);
      place.labelEl.style.transform = `translate(${point.x.toFixed(1)}px, ${point.y.toFixed(1)}px) translateX(-50%)`;
    }
  }

  // ─── The selection ────────────────────────────────────────────────────────────────────────────────────────────────────────────

  #isSelected(place) {
    return place.kind === 'city' ? this.#isCitySelected(place) : place.id === this.selectedHamletId;
  }

  #isCitySelected(city) {
    return city.id === this.selectedCityId && !this.selectedHamletId;
  }

  #hamletMarkerScale(hamlet) {
    return hamlet.id === this.selectedHamletId ? THEME.hamlet.selectedScale : 1;
  }

  #cityMarkerScale(city) {
    return this.#isCitySelected(city) ? THEME.city.selectedScale : 1;
  }

  /** @param {{ kind: 'city' | 'hamlet', id: string }} place */
  #select(place) {
    this.selectedHex = null;
    if (place.kind === 'city') {
      this.selectedCityId = place.id;
      this.selectedHamletId = null;
      this.callbacks.onCitySelected?.(place.id);
    } else {
      this.selectedHamletId = place.id;
      this.selectedCityId = null;
      this.callbacks.onHamletSelected?.(place.id);
    }
    this.#requestDraw();
  }

  // ─── Picking ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────

  /**
   * The place under a screen point: a city, then a hamlet (the cities are drawn over the hamlets). A target is a finger wide at least.
   * @returns {object | null}
   */
  #placeAt(screenX, screenY) {
    for (let index = this.cities.length - 1; index >= 0; index -= 1) {
      const city = this.cities[index];
      if (this.#hitSprite(city, THEME.city.scale * this.#cityMarkerScale(city), screenX, screenY)) return city;
    }
    for (let index = this.hamlets.length - 1; index >= 0; index -= 1) {
      const hamlet = this.hamlets[index];
      const markerScale = this.#hamletMarkerScale(hamlet);
      if (hamlet.access === HAMLET_ACCESS.locked) {
        const centre = worldToScreen(this.camera, this.viewport, hamlet.x, hamlet.y + THEME.badge.offsetY * markerScale);
        const radius = Math.max(THEME.badge.plate.radius * markerScale * this.camera.zoom, THEME.minTouchTarget / 2);
        if (Math.hypot(screenX - centre.x, screenY - centre.y) <= radius) return hamlet;
      } else if (this.#hitSprite(hamlet, this.#hamletScale(hamlet), screenX, screenY)) {
        return hamlet;
      }
    }
    return null;
  }

  #hitSprite(place, scale, screenX, screenY) {
    const frame = this.atlases?.get(place.frame.atlasId)?.frames.get(place.frame.frame);
    if (!frame) return false;
    const width = frame.width * scale;
    const height = frame.height * scale;
    const topLeft = worldToScreen(this.camera, this.viewport, place.x - width * THEME.origin.x, place.y - height * THEME.origin.y);
    const rect = { left: topLeft.x, top: topLeft.y, width: width * this.camera.zoom, height: height * this.camera.zoom };
    return rectHit(rect, screenX, screenY, THEME.minTouchTarget);
  }

  // ─── The pointer: drag, pinch, wheel, tap ───────────────────────────────────────────────────────────────────────────────────

  /** @returns {{ x: number, y: number }} a pointer event's position in the canvas, in the pixels of its box even while the map is enlarged by its opening */
  #local(event) {
    const rect = this.canvas.getBoundingClientRect();
    return { x: ((event.clientX - rect.left) * this.viewport.width) / rect.width, y: ((event.clientY - rect.top) * this.viewport.height) / rect.height };
  }

  #onPointerDown(event) {
    if (event.button === 2) return;
    this.canvas.setPointerCapture(event.pointerId);
    const { x, y } = this.#local(event);
    this.pointers.set(event.pointerId, { x, y, lastX: x, lastY: y, startX: x, startY: y, moved: false });
    if (this.pointers.size === 2) {
      // A second finger: this is a pinch, and no longer a tap or a drag.
      for (const pointer of this.pointers.values()) pointer.moved = true;
      this.pinch = this.#pinchState();
    }
  }

  #onPointerMove(event) {
    const { x, y } = this.#local(event);
    const pointer = this.pointers.get(event.pointerId);
    if (!pointer) {
      if (event.pointerType === 'mouse') this.#updateHover(x, y);
      return;
    }
    pointer.x = x;
    pointer.y = y;

    if (this.pointers.size >= 2 && this.pinch) {
      this.#applyPinch();
      return;
    }

    let deltaX = x - pointer.lastX;
    let deltaY = y - pointer.lastY;
    if (!pointer.moved && Math.hypot(x - pointer.startX, y - pointer.startY) > TAP_SLOP_PX) {
      pointer.moved = true;
      // The drag starts where the finger first touched, not where it crossed the threshold.
      deltaX = x - pointer.startX;
      deltaY = y - pointer.startY;
    }
    pointer.lastX = x;
    pointer.lastY = y;
    if (!pointer.moved) return;

    this.camera = keepCenterOver(panBy(this.camera, deltaX, deltaY), this.world, CAMERA_MARGIN);
    this.canvas.style.cursor = 'grabbing';
    this.#requestDraw();
  }

  #onPointerUp(event) {
    const pointer = this.pointers.get(event.pointerId);
    if (!pointer) return;
    const wasAlone = this.pointers.size === 1;
    this.#forget(event.pointerId);
    if (!wasAlone || pointer.moved) return;
    const place = this.#placeAt(pointer.x, pointer.y);
    if (place) this.#select(place);
    else this.#selectHex(pointer.x, pointer.y);
  }

  /** The land or the water under a screen point; the place that stands on it, if there is one. */
  #selectHex(screenX, screenY) {
    const { q, r } = this.#hexAt(screenX, screenY);
    if (!worldTileAt({ q, r })) return;
    const place = [...this.hamlets, ...this.cities].find((each) => each.hex.q === q && each.hex.r === r);
    if (place) {
      this.#select(place);
      return;
    }
    this.selectedCityId = null;
    this.selectedHamletId = null;
    this.selectedHex = { q, r };
    this.callbacks.onHexSelected?.(this.selectedHex);
    this.#requestDraw();
  }

  #hexAt(screenX, screenY) {
    const world = screenToWorld(this.camera, this.viewport, screenX, screenY);
    return pixelToAxial(world.x, world.y, WORLD_MAP_HEX_SIZE);
  }

  #onPointerCancel(event) {
    this.#forget(event.pointerId);
  }

  #forget(pointerId) {
    this.pointers.delete(pointerId);
    this.pinch = null;
    this.canvas.style.cursor = '';
    // The finger that stays does not jump the map: its next move counts from where it is.
    for (const pointer of this.pointers.values()) {
      pointer.lastX = pointer.x;
      pointer.lastY = pointer.y;
    }
  }

  #pinchState() {
    const [first, second] = [...this.pointers.values()];
    return {
      distance: Math.hypot(second.x - first.x, second.y - first.y) || 1,
      centerX: (first.x + second.x) / 2,
      centerY: (first.y + second.y) / 2,
    };
  }

  #applyPinch() {
    const next = this.#pinchState();
    const zoom = clampZoom(this.camera.zoom * (next.distance / this.pinch.distance), this.limits);
    let camera = zoomAround(this.camera, this.viewport, zoom, this.pinch.centerX, this.pinch.centerY);
    // The middle of the two fingers also drags the map.
    camera = panBy(camera, next.centerX - this.pinch.centerX, next.centerY - this.pinch.centerY);
    this.camera = keepCenterOver(camera, this.world, CAMERA_MARGIN);
    this.pinch = next;
    this.#requestDraw();
  }

  #onWheel(event) {
    event.preventDefault();
    const { x, y } = this.#local(event);
    const lines = event.deltaMode === 1 ? 16 : 1;
    const zoom = clampZoom(this.camera.zoom * Math.exp(-event.deltaY * lines * THEME.zoom.wheelSpeed), this.limits);
    this.camera = keepCenterOver(zoomAround(this.camera, this.viewport, zoom, x, y), this.world, CAMERA_MARGIN);
    this.#requestDraw();
  }

  #updateHover(screenX, screenY) {
    const hex = this.#hexAt(screenX, screenY);
    const inWorld = worldTileAt(hex) !== null;
    const same = this.hoverHex && inWorld && this.hoverHex.q === hex.q && this.hoverHex.r === hex.r;
    this.canvas.style.cursor = inWorld ? 'pointer' : '';
    if (same) return;
    this.hoverHex = inWorld ? { q: hex.q, r: hex.r } : null;
    this.#requestDraw();
  }

  #clearHover() {
    if (!this.hoverHex) return;
    this.hoverHex = null;
    this.#requestDraw();
  }
}
