/**
 * The abandoned castle of the story: the founders find it, and the treasure in it (the dépêche `castle-found`). It stands on the map of one hamlet, the castle of the world map (`landmark`, hamletCatalog.js),
 * and nowhere else, whatever mission is played.
 *
 * It is made of Kenney's Castle Kit, one piece a tile, each a piece of the map like a tree or a rock, and a record of the hamlet of the type below: nobody draws from it nor demolishes it. The player
 * may have it taken down (CastleCatalog.js): each piece then becomes a heap of what it is made of, which the builders carry away.
 */

/** The building type of each of its pieces' records (natureEconomy.js says its name and its story). */
export const CASTLE_RUIN_TYPE = 'Castle-Ruin';
/** ... and of what is left of a piece once it is down. */
export const CASTLE_RUBBLE_TYPE = 'Castle-Rubble';

/** The pieces of the kit it is made of, and how high each is (read off the GLBs, whose feet are all at 0). A new one: its file goes in `public/resources/kenney_castle-kit/`. */
export const CASTLE_KIT_HEIGHTS = Object.freeze({
  'tower-square-roof': 2.01,
  'tower-base': 1.31,
  'tower-square-mid-open': 1.01,
  'tower-square-base': 1.01,
  wall: 1.31,
  'wall-half': 1.31,
  'wall-narrow': 1.31,
  'wall-doorway': 1.31,
  'rocks-large': 0.5,
  'rocks-small': 0.5,
  'tree-log': 0.28,
});

/** The stone and the wood each piece is made of, in the units of the map's rocks and trees: what the builders find once it is down. */
const CASTLE_PIECE_STOCKS = Object.freeze({
  'tower-square-roof': Object.freeze({ rock: 14, wood: 12 }),
  'tower-base': Object.freeze({ rock: 10, wood: 4 }),
  'tower-square-mid-open': Object.freeze({ rock: 8, wood: 4 }),
  'tower-square-base': Object.freeze({ rock: 8, wood: 2 }),
  wall: Object.freeze({ rock: 6, wood: 3 }),
  'wall-half': Object.freeze({ rock: 4, wood: 2 }),
  'wall-narrow': Object.freeze({ rock: 5, wood: 2 }),
  'wall-doorway': Object.freeze({ rock: 5, wood: 6 }),
  'rocks-large': Object.freeze({ rock: 6 }),
  'rocks-small': Object.freeze({ rock: 3 }),
  'tree-log': Object.freeze({ wood: 6 }),
});

/** @param {string} file a piece of the kit @returns {Readonly<Record<string, number>>} */
export function castlePieceStocks(file) {
  if (!Object.hasOwn(CASTLE_PIECE_STOCKS, file)) throw new Error(`[castle] what the piece "${file}" is made of is not said (CASTLE_PIECE_STOCKS)`);
  return CASTLE_PIECE_STOCKS[file];
}

/** The heaps the pieces leave, of the nature kit: nothing in them is the castle's any more, so a heap can be cleared and built on. */
const STONE_HEAP = 'nature-prop:stone_smallFlatA';
const BEAM_HEAP = 'nature-prop:log_stack';

/**
 * The model a piece of the map shows: its own, or the heap it became. The record keeps the piece it was.
 * @param {{ type: string, maxStocks?: Record<string, number>, piece: { assetId: string } }} row @returns {string}
 */
export function shownAssetOf({ type, maxStocks, piece }) {
  if (type !== CASTLE_RUBBLE_TYPE) return piece.assetId;
  const { rock = 0, wood = 0 } = maxStocks;
  return wood > rock ? BEAM_HEAP : STONE_HEAP;
}

/** The name of a piece in the catalog of props: the kit is in it, so it cannot be taken for a piece of the nature kit. @param {string} file */
export const castleGlbName = (file) => `castle-kit_${file}`;
const castle = (file, dx, dy, turns = 0) => Object.freeze({ assetId: `nature-prop:${castleGlbName(file)}`, dx, dy, turns });

/**
 * The ruin on its square of `side` tiles: `dx`/`dy` from its lowest corner, `turns` in quarter turns. A wall runs along dy, a quarter turn lays it along dx; the thin ones (`wall-narrow`, `wall-doorway`)
 * have their outer face on the low dx side, which three quarter turns bring to the low dy side.
 * The camera looks from the low corner: what still stands tall is at the back, the fallen front opens on the court, where a tree has grown.
 */
export const CASTLE_RUIN = Object.freeze({
  side: 4,
  pieces: Object.freeze([
    // The back: two walls that hold, and the tower where the treasure was
    castle('tower-square-roof', 3, 3),
    castle('wall', 2, 3, 1),
    castle('rocks-large', 1, 3),
    castle('tower-base', 0, 3),
    castle('wall', 3, 2),
    castle('wall-half', 3, 1),
    castle('tower-square-mid-open', 3, 0),
    // The front: the gate, and what is left of the rest
    castle('wall-doorway', 2, 0, 3),
    castle('rocks-small', 1, 0),
    castle('tower-square-base', 0, 0),
    castle('wall-narrow', 0, 1),
    // The court
    castle('tree-log', 1, 1, 1),
    castle('rocks-small', 2, 2, 1),
    Object.freeze({ assetId: 'nature-prop:tree_oak', dx: 1, dy: 2, turns: 0 }),
  ]),
});

/** The corner of the map it stands on: a tile from the far edges. @param {{ side: number }} landmark @param {number} citySize */
export const landmarkCornerOf = ({ side }, citySize) => citySize - 1 - side;

/** How many pieces there are to take down (the tree that grew in the court is none). */
export const CASTLE_PIECE_COUNT = CASTLE_RUIN.pieces.filter(({ assetId }) => assetId.startsWith(`nature-prop:${castleGlbName('')}`)).length;
