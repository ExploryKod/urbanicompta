import { HEX_DIRECTIONS, axialToPixel, hexCornerPoints, hexKey } from '../../../shared/geography/hexCoordinates.js';

/**
 * The lines of the map, as pure geometry in world units: the coasts, the borders, the depth of the sea, the rivers. No canvas: whoever draws gives a path that has the methods of a Canvas path.
 *
 * @typedef {{ x: number, y: number }} Point
 * @typedef {{ q: number, r: number }} Hex
 * @typedef {Pick<CanvasPath, 'moveTo' | 'lineTo' | 'quadraticCurveTo' | 'closePath'>} PathLike
 */

const middle = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
/** Two hexagons that share a corner compute it with a different last digit. */
const pointKey = ({ x, y }) => `${Math.round(x)},${Math.round(y)}`;
const neighbour = (hex, direction) => ({ q: hex.q + direction.q, r: hex.r + direction.r });

function cornersOf(hex, size) {
  const centre = axialToPixel(hex, size);
  return hexCornerPoints(size).map((corner) => ({ x: centre.x + corner.x, y: centre.y + corner.y }));
}

/**
 * The outline of a set of hexagons, as closed loops of corners: one around each piece of land, one around each lake in it.
 * @param {ReadonlyArray<Hex>} hexes
 * @param {number} size
 * @returns {Point[][]}
 */
export function outlineLoops(hexes, size) {
  const inside = new Set(hexes.map(hexKey));
  // Where three hexagons meet, an outline comes in once and goes out once: each corner has one next.
  const next = new Map();
  for (const hex of hexes) {
    const corners = cornersOf(hex, size);
    HEX_DIRECTIONS.forEach((direction, index) => {
      if (!inside.has(hexKey(neighbour(hex, direction)))) next.set(pointKey(corners[index]), { from: corners[index], to: pointKey(corners[(index + 1) % 6]) });
    });
  }
  const loops = [];
  while (next.size > 0) {
    const loop = [];
    let key = next.keys().next().value;
    while (next.has(key)) {
      const { from, to } = next.get(key);
      next.delete(key);
      loop.push(from);
      key = to;
    }
    loops.push(loop);
  }
  return loops;
}

/** A closed loop with its corners rounded: it goes through the middle of each side, so that a coast of hexagons is a curve. @param {PathLike} path @param {Point[]} loop */
export function traceSmoothLoop(path, loop) {
  const start = middle(loop[loop.length - 1], loop[0]);
  path.moveTo(start.x, start.y);
  loop.forEach((corner, index) => {
    const end = middle(corner, loop[(index + 1) % loop.length]);
    path.quadraticCurveTo(corner.x, corner.y, end.x, end.y);
  });
  path.closePath();
}

/** @param {PathLike} path @param {Hex} hex @param {number} size */
export function traceHex(path, hex, size) {
  cornersOf(hex, size).forEach((corner, index) => (index === 0 ? path.moveTo(corner.x, corner.y) : path.lineTo(corner.x, corner.y)));
  path.closePath();
}

/**
 * The sides between two hexagons of land held by different countries.
 * @param {ReadonlyArray<Hex & { holder: string | null }>} tiles
 * @param {number} size
 * @returns {Array<{ from: Point, to: Point, holders: [string, string] }>}
 */
export function borderSides(tiles, size) {
  const holderByKey = new Map(tiles.map((tile) => [hexKey(tile), tile.holder]));
  return tiles.filter((tile) => tile.holder !== null).flatMap((tile) => {
    const corners = cornersOf(tile, size);
    // Three directions of the six: the other three are the same sides, seen from across.
    return [0, 1, 2].flatMap((index) => {
      const other = holderByKey.get(hexKey(neighbour(tile, HEX_DIRECTIONS[index]))) ?? null;
      return other === null || other === tile.holder ? [] : [{ from: corners[index], to: corners[index + 1], holders: [tile.holder, other] }];
    });
  });
}

/**
 * How far each hexagon of the sea is from the land: 1 on the coast, and so on.
 * @param {ReadonlyArray<Hex & { terrain: string }>} tiles
 * @returns {Map<string, number>} by hexagon
 */
export function seaDepths(tiles) {
  const sea = new Set(tiles.filter((tile) => tile.terrain === 'sea').map(hexKey));
  const depths = new Map();
  let edge = tiles.filter((tile) => tile.terrain !== 'sea');
  for (let depth = 1; edge.length > 0; depth += 1) {
    const reached = [];
    for (const hex of edge) {
      for (const direction of HEX_DIRECTIONS) {
        const next = neighbour(hex, direction);
        const key = hexKey(next);
        if (!sea.has(key) || depths.has(key)) continue;
        depths.set(key, depth);
        reached.push(next);
      }
    }
    edge = reached;
  }
  return depths;
}

/**
 * A river as a run of curves, one per hexagon it crosses: in by the middle of a side, out by the middle of another.
 * @param {ReadonlyArray<Hex>} course
 * @param {number} size
 * @returns {Array<{ from: Point, control: Point, to: Point }>} from the spring to the mouth
 */
export function riverCurves(course, size) {
  const centres = course.map((hex) => axialToPixel(hex, size));
  return centres.slice(0, -1).map((centre, index) => ({
    from: index === 0 ? centre : middle(centres[index - 1], centre),
    control: centre,
    to: middle(centre, centres[index + 1]),
  }));
}
