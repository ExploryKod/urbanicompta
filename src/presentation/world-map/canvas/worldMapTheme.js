/**
 * How the world map looks: the colours, the scales and the zoom of the drawing, as data. The Canvas adapter reads them and decides nothing of them
 * (see contexts/geography/docs/world-map.md, "The appearance catalog"). The values are those of the map as it was drawn by its first renderer.
 *
 * A marker's picture is placed by its `origin` (the share of the picture's width and height that sits at the marker's point): the Kenney hexagons
 * stand a little above the centre of their tile.
 */

export const WORLD_MAP_THEME = Object.freeze({
  /** The pack has no water: it is drawn in flat hexagons, lighter near the land. `sea` goes from the coast to the open sea, whose colour goes on past the edge of the map. */
  water: Object.freeze({
    sea: Object.freeze(['#4fa3c7', '#3685b0', '#266d99']),
    lake: '#4fa3c7',
    river: '#4fa3c7',
    /** The sides of the hexagons of water. */
    grid: Object.freeze({ color: '#ffffff', alpha: 0.13, width: 1.5 }),
    /** A river's width, at its spring and at its mouth. */
    riverWidth: Object.freeze({ spring: 5, mouth: 15 }),
  }),

  /** The line of the coast: the foam around it, and the beach that shows where the curve leaves the hexagons. */
  coast: Object.freeze({ foam: '#d9f0f2', foamAlpha: 0.75, foamWidth: 14, beach: '#e6d6a8' }),

  /** The colour of each country, over its terrain; `player` is what the player holds. null: the terrain alone (the wild), or the fog (not visited). A country with no entry is an error. */
  countries: Object.freeze({
    player: '#ff9a1f',
    wild: null,
    olivea: '#8fbf3f',
    silvania: '#1f8f6a',
    piceta: '#8a7fd1',
    carbonne: '#5b6470',
    briga: '#d98cb3',
    frumenta: '#f2d13c',
    maris: '#3f7fe0',
    sablia: '#d9653b',
    ateli: '#b04fc4',
    vexlor: null,
    'south-east': null,
  }),
  countryAlpha: 0.34,
  border: Object.freeze({
    country: Object.freeze({ color: '#1d2228', alpha: 0.55, width: 4, dash: Object.freeze([12, 9]) }),
    /** Around what the player holds. */
    player: Object.freeze({ color: '#fff6f0', alpha: 1, width: 7, dash: Object.freeze([]) }),
  }),
  /** Over a country nobody has visited. */
  fog: Object.freeze({ color: '#3b4754', alpha: 0.78 }),

  /** Where the zoom starts: the whole world if it can be read that small (`first` at least), the lands around the castle otherwise. */
  zoom: Object.freeze({ initial: 0.85, first: 0.36, min: 0.45, max: 1.6, wheelSpeed: 0.0015 }),

  /** The outline of the hexagon under the pointer. */
  hover: Object.freeze({ color: '#fb8122', alpha: 0.65, width: 2, radius: 0.98 }),

  /** The outline of the hexagon picked. */
  picked: Object.freeze({ color: '#ffffff', alpha: 1, width: 6, radius: 0.94 }),

  origin: Object.freeze({ x: 0.5, y: 0.55 }),

  /** The castle, the player's first hamlet: untinted while it is selected. */
  castle: Object.freeze({ scale: 1, tint: '#ffd4a8', labelOffset: 42 }),

  hamlet: Object.freeze({
    scale: 0.88,
    selectedScale: 1.1,
    tint: Object.freeze({ active: '#88ffbb', unlocked: '#ffd4a8' }),
    /** Where the name sits under the marker, in the marker's own units (before the zoom). */
    labelOffset: Object.freeze({ open: 38, locked: 24 }),
  }),

  city: Object.freeze({
    scale: 1,
    selectedScale: 1.1,
    labelOffset: 42,
    unvisitedLabelOffset: 24,
  }),

  /** A place the player cannot enter yet is a sign on a plate, not a building: a padlock for a locked hamlet, a question mark for a city nobody has visited. */
  badge: Object.freeze({
    offsetY: -6,
    plate: Object.freeze({ radius: 20, fill: 'rgba(29, 34, 40, 0.82)', stroke: 'rgba(201, 187, 168, 0.9)', strokeWidth: 2 }),
    color: '#e6dccb',
  }),

  /** A marker is touched with a finger: whatever its picture, its target is this wide at least, in screen pixels. */
  minTouchTarget: 44,
});
