import * as THREE from 'three';
import { WORLD_PLATFORM_Y } from '../../../shared/terrain-catalog/terrainWorldContract.js';
import { groundShearMatrix } from '../placement/groundShear.js';

/**
 * The road being dragged, before it is laid: a flat tint on every tile it would cover — green where it can be
 * built, red where something stops it. The eraser uses it too: red is what it will take (the whole of each building it
 * touches), amber the area the player drew. A road drawn point by point shows its points in white, and in amber the stretch that follows the cursor;
 * violet is what would have to be destroyed for the road to pass (the player is asked first).
 * Pure display of a plan; it knows no rule of the game.
 */

const VALID_COLOR = 0x35d07f;
const BLOCKED_COLOR = 0xe5484d;
const AREA_COLOR = 0xf0b429;
const SACRIFICE_COLOR = 0x9c4dff;
const POINT_COLOR = 0xffffff;
const LIFT = 0.16;
/** A tint covers its tile; a point is a small mark in the middle of it, drawn over the tint. */
const TINT = Object.freeze({ size: 0.92, opacity: 0.6, renderOrder: 11 });
const POINT = Object.freeze({ size: 0.42, opacity: 0.95, renderOrder: 12 });

/**
 * @param {{ scene: THREE.Scene, getGroundPose: (x: number, y: number) => { elevation: number, slope: { dx: number, dy: number, rise: number } | null }, validColor?: number }} deps
 *   `getGroundPose`: how the ground of a tile lies (how high above the flat ground, and its slope if it is one): the tint lies on it, not in it
 *   `validColor`: the tint of the `valid` tiles when it is not the default green (the land the companies own is dark green: see scene.js)
 */
export function createRoadPaintPreview({ scene, getGroundPose, validColor = VALID_COLOR }) {
  /** @type {THREE.InstancedMesh[]} */
  let meshes = [];

  function layer(tiles, color, { size, opacity, renderOrder } = TINT) {
    if (!tiles.length) return;
    const geometry = new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2);
    const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
    const mesh = new THREE.InstancedMesh(geometry, material, tiles.length);
    const matrix = new THREE.Matrix4();
    tiles.forEach((tile, index) => {
      const pose = getGroundPose(tile.x, tile.y);
      if (pose.slope) groundShearMatrix(pose.slope, matrix);
      else matrix.identity();
      matrix.setPosition(tile.x, WORLD_PLATFORM_Y + LIFT + pose.elevation, tile.y);
      mesh.setMatrixAt(index, matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.renderOrder = renderOrder;
    // Never picked: a click on the preview is a click on the ground under it.
    mesh.raycast = () => {};
    scene.add(mesh);
    meshes.push(mesh);
  }

  function clear() {
    for (const mesh of meshes) {
      scene.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.dispose?.();
    }
    meshes = [];
  }

  /**
   * @param {{ valid: Array<{ x: number, y: number }>, blocked: Array<{ x: number, y: number }>, area?: Array<{ x: number, y: number }>, sacrificed?: Array<{ x: number, y: number }>, points?: Array<{ x: number, y: number }> }} plan
   *   `area`: the tiles of a drawn area that hold nothing to take (the eraser's square), or a road's stretch not chosen yet. `sacrificed`: the whole of each
   *   obstacle a road goes through. A tile is in one of these four lists only. `points`: the tiles the player clicked, marked over their tint
   */
  function show({ valid, blocked, area = [], sacrificed = [], points = [] }) {
    clear();
    layer(area, AREA_COLOR);
    layer(sacrificed, SACRIFICE_COLOR);
    layer(valid, validColor);
    layer(blocked, BLOCKED_COLOR);
    layer(points, POINT_COLOR, POINT);
  }

  return { show, clear };
}
