import { listTileDeposits } from '../../../shared/building-catalog/depositQueries.js';
import { landmarkCornerOf } from '../../../shared/editor-catalog/castleRuin.js';
import { getColumnTopLocalY } from '../../../shared/editor-catalog/kenneyPlacementProfile.js';
import { propRecordSpec, seededPropIdsOf } from '../../../shared/editor-catalog/naturePropCatalog.js';

/** Ground a tree or a rock can stand on: grass that is flat and clear (no slope, cliff face, or piece of the map already in the way). */
function isOpenGround(tile) {
  return tile.terrainId === 'grass' && (!tile.relief || (tile.relief.flat && !tile.relief.obstacle));
}

const pick = (list) => list[Math.floor(Math.random() * list.length)];

/** The kinds counted together: the number of trees of a hamlet follows its land to the piece, and each of them draws which tree it is. */
const SCATTERED_TOGETHER = Object.freeze([Object.freeze(['tree', 'fruitTree']), Object.freeze(['stone', 'ironRock', 'goldRock']), Object.freeze(['bush'])]);

/** One of the kinds, each as likely as its share. @param {readonly string[]} kinds @param {Record<string, number>} shares @param {number} total */
function drawKind(kinds, shares, total) {
  let left = Math.random() * total;
  for (const kind of kinds) {
    left -= shares[kind];
    if (left < 0) return kind;
  }
  return kinds.findLast((kind) => shares[kind] > 0);
}

/**
 * The nature of a new hamlet, generated at random: trees, rocks and berry bushes, each a piece of the map like any piece a map file sets — a prop with its coordinates, and the record of the hamlet
 * that says what it holds. Nothing on the grid is decor.
 *
 * @param {object} city
 * @param {Readonly<Record<string, number>>} shares the share of the tiles each kind of piece stands on: what the hamlet's land gives (`HamletLandPolicy.js`)
 * @param {NonNullable<ReturnType<typeof import('../../../shared/hamlet-catalog/hamletCatalog.js').landmarkOf>> | null} landmark what the story puts there, a tile from the far edges of the map
 * @returns {Array<{ piece: { id: string, assetId: string, x: number, y: number, rotationY: number, baseLocalY: number, parentId: null, anchor: 'terrain' }, type: string, stocks: Record<string, number> }>}
 */
export function generateNaturePieces(city, shares, landmark) {
  const taken = new Set();
  const items = [];
  const stand = (assetId, x, y, rotationY) => {
    const spec = propRecordSpec(assetId);
    items.push({
      // Each piece of the stack has its own id (the scene puts one mesh per id) and stands on the ground of its tile
      piece: { id: `nature-${x}-${y}`, assetId, x, y, rotationY, baseLocalY: getColumnTopLocalY([], x, y, city.tiles[x][y].terrainId), parentId: null, anchor: 'terrain' },
      type: spec.type,
      stocks: { ...spec.stocks },
    });
  };

  if (landmark) {
    const corner = landmarkCornerOf(landmark, city.size);
    for (let dx = 0; dx < landmark.side; dx += 1) {
      for (let dy = 0; dy < landmark.side; dy += 1) {
        const tile = city.tiles[corner + dx]?.[corner + dy];
        if (!tile || tile.buildingId || !isOpenGround(tile)) throw new Error(`[nature] no open ground at (${corner + dx}, ${corner + dy}) for what stands on this hamlet's map`);
        // (its court stays clear of what is scattered)
        taken.add(`${corner + dx},${corner + dy}`);
      }
    }
    for (const { assetId, dx, dy, turns } of landmark.pieces) stand(assetId, corner + dx, corner + dy, turns * (Math.PI / 2));
  }

  for (const kinds of SCATTERED_TOGETHER) {
    const total = kinds.reduce((sum, kind) => sum + shares[kind], 0);
    if (!Number.isFinite(total)) throw new Error(`[nature] the land of this hamlet does not say its share of: ${kinds.join(', ')}`);
    // (a sum of shares may fall a hair under the number it stands for)
    const count = Math.floor(city.size * city.size * total + 1e-6);
    let placed = 0;
    while (placed < count) {
      const x = Math.floor(Math.random() * city.size);
      const y = Math.floor(Math.random() * city.size);
      const tile = city.tiles[x]?.[y];
      if (!tile || tile.buildingId || taken.has(`${x},${y}`) || !isOpenGround(tile)) continue;
      taken.add(`${x},${y}`);
      // What a piece holds is what its kind holds (the large rocks hide iron, the tall ones gold, see `propRecordSpec`): the model drawn is what decides
      const assetId = pick(seededPropIdsOf(drawKind(kinds, shares, total)));
      stand(assetId, x, y, Math.floor(Math.random() * 4) * (Math.PI / 2));
      placed += 1;
    }
  }
  return items;
}

/** Scatter the deposits the catalog says the ground carries (each on its declared share of its terrain's tiles). */
export function markDepositTiles(city) {
  for (const { terrain, kind, share } of listTileDeposits()) {
    const count = Math.floor(city.size * city.size * share);

    for (let i = 0; i < count; i++) {
      const x = Math.floor(Math.random() * city.size);
      const y = Math.floor(Math.random() * city.size);
      const tile = city.tiles[x]?.[y];

      if (tile && tile.terrainId === terrain) {
        tile.deposits = { ...(tile.deposits ?? {}), [kind]: true };
      }
    }
  }
}
