import { CASTLE_RUIN } from '../editor-catalog/castleRuin.js';
import { requirePlayerName } from '../player-identity/PlayerNamePolicy.js';

/**
 * The one declarative list of hamlets. Everything that names a hamlet, places it on the world map,
 * lists it in the hamlet carousel or draws its outskirts decoration reads from here.
 *
 * Urbanicompta is the name of the game, never of a place.
 *
 * - `starting`: the hamlet the player begins in (exactly one): the castle of the map, that bears the name of the player's profile (`startingHamletName`); `name` is for a game begun without one.
 * - `map`: hex position on the kingdom map (axial q/r) and where its label sits. The castle is at the centre, the others around the hexes it holds.
 * - `landmark`: what stands on its own map from its first day, at the far corner from the camera (the abandoned castle of the story).
 * - `deco`: its decorative outskirts around the playable grid. `anchor` picks the playable edge
 *   (`x`/`z`: 'min' | 'mid' | 'max') and `dx`/`dz` offset it from there.
 */

/**
 * @typedef {{
 *   slug: string,
 *   name: string,
 *   color: string,
 *   starting?: boolean,
 *   map?: { q: number, r: number, sprite: string, labelAnchor: 'top' | 'bottom' | 'left' | 'right' },
 *   landmark?: { side: number, pieces: ReadonlyArray<{ assetId: string, dx: number, dy: number, turns: number }> },
 *   deco?: {
 *     anchor: { x: 'min' | 'mid' | 'max', dx: number, z: 'min' | 'mid' | 'max', dz: number },
 *     houses: { offsetX: number, offsetZ: number }[],
 *     trees: { offsetX: number, offsetZ: number }[],
 *     hasMarket?: boolean,
 *     hasWell?: boolean,
 *   },
 * }} HamletDefinition
 */

/** @type {ReadonlyArray<HamletDefinition>} */
export const HAMLET_CATALOG = Object.freeze([
  {
    slug: 'eraanurbs',
    name: 'Le Château',
    color: '#c9a227',
    starting: true,
    map: { q: 0, r: 0, sprite: 'capital', labelAnchor: 'top' },
    landmark: CASTLE_RUIN,
  },
  {
    slug: 'clairiere',
    name: 'Clairière',
    color: '#4caf50',
    map: { q: 0, r: -2, sprite: 'hamlet', labelAnchor: 'left' },
    deco: {
      anchor: { x: 'min', dx: -5, z: 'min', dz: -5 },
      houses: [{ offsetX: -1, offsetZ: -1 }, { offsetX: 1, offsetZ: -1 }, { offsetX: -1, offsetZ: 1 }],
      trees: [{ offsetX: -2, offsetZ: -2 }, { offsetX: 2, offsetZ: -2 }, { offsetX: -2, offsetZ: 2 }],
      hasMarket: true,
      hasWell: true,
    },
  },
  {
    slug: 'pont-saules',
    name: 'Les Saules',
    color: '#26a69a',
    map: { q: 2, r: -2, sprite: 'hamlet', labelAnchor: 'right' },
    deco: {
      anchor: { x: 'max', dx: 5, z: 'min', dz: -5 },
      houses: [{ offsetX: -1, offsetZ: -1 }, { offsetX: 1, offsetZ: -1 }, { offsetX: 1, offsetZ: 1 }],
      trees: [{ offsetX: -2, offsetZ: -2 }, { offsetX: 2, offsetZ: -2 }, { offsetX: 2, offsetZ: 2 }],
      hasWell: true,
    },
  },
  {
    slug: 'bruyeres',
    name: 'Bruyères',
    color: '#8e6bbf',
    map: { q: -2, r: 2, sprite: 'hamlet', labelAnchor: 'left' },
    deco: {
      anchor: { x: 'min', dx: -5, z: 'max', dz: 5 },
      houses: [
        { offsetX: -1, offsetZ: -1 },
        { offsetX: 1, offsetZ: -1 },
        { offsetX: -1, offsetZ: 1 },
        { offsetX: 1, offsetZ: 1 },
      ],
      trees: [{ offsetX: -2, offsetZ: -2 }, { offsetX: 2, offsetZ: -2 }, { offsetX: -2, offsetZ: 2 }],
    },
  },
]);

/** The narrowest place that shows a name is the hamlet switcher, 84 px wide (`.hamlet-switcher__name`): twelve letters fit on a line there. The name of a profile is longer: it wraps. */
export const HAMLET_NAME_MAX_LENGTH = 12;

for (const hamlet of HAMLET_CATALOG) {
  if (hamlet.name.length > HAMLET_NAME_MAX_LENGTH) {
    throw new Error(`[hamletCatalog] "${hamlet.name}" is longer than ${HAMLET_NAME_MAX_LENGTH} characters`);
  }
}

const startingHamlets = HAMLET_CATALOG.filter((hamlet) => hamlet.starting);
if (startingHamlets.length !== 1) {
  throw new Error(`[hamletCatalog] exactly one hamlet must be starting, found ${startingHamlets.length}`);
}

/** What stands on a hamlet's map from its first day, null for nothing. @param {string} slug */
export function landmarkOf(slug) {
  const hamlet = HAMLET_CATALOG.find((one) => one.slug === slug);
  if (!hamlet) throw new Error(`[hamletCatalog] no hamlet "${slug}"`);
  return hamlet.landmark ?? null;
}

/** Slug of the starting hamlet. */
export const DEFAULT_HAMLET_SLUG = startingHamlets[0].slug;

/**
 * The name the starting hamlet takes when a game begins, kept on its row from then on.
 * @param {string | null} profileName who plays; null when nobody has made a profile (the tutorial asks for none)
 * @returns {string}
 */
export function startingHamletName(profileName) {
  return profileName === null ? startingHamlets[0].name : `Hameau ${requirePlayerName(profileName)}`;
}

/** Whether a hamlet is the one being played, open to travel to, or still locked. */
export const HAMLET_ACCESS = Object.freeze({
  active: 'active',
  unlocked: 'unlocked',
  locked: 'locked',
});
