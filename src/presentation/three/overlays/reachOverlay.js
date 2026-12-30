import * as THREE from 'three';
import { WORLD_PLATFORM_Y } from '../../../shared/terrain-catalog/terrainWorldContract.js';
import { groundShearMatrix } from '../placement/groundShear.js';

/**
 * The "range" mode's picture: the roads a building reaches lit blue (as in Caesar III), and the
 * buildings themselves tinted, those that receive what it gives in violet, those that give what it takes
 * in amber. Pure display of a `computeBuildingReach` result — it knows no rule of the game.
 *
 * A building is tinted by drawing its own model a second time over itself, in one flat translucent colour. Only the surface the camera sees passes the depth
 * test, so the colour is laid once everywhere: from the ground to the roof, with no seam between two tiles and no part darker than another.
 */

const ROAD_COLOR = 0x2ec4ff;
const OUT_COLOR = 0xa24bff;
const IN_COLOR = 0xffb020;
const ROAD_LIFT = 0.2;
const ROAD_OPACITY = 0.55;
const BUILDING_OPACITY = 0.45;
/** Before the other translucent things: the status icons that float in front of a building are not tinted with it. */
const BUILDING_RENDER_ORDER = -1;

/**
 * The same shape as a mesh of a building, to lay over it. The geometry is the building's: it is never disposed here.
 * @param {THREE.Mesh} source
 * @param {THREE.Material} material
 * @returns {THREE.Mesh}
 */
function createTintOf(source, material) {
  const materials = Array.isArray(source.material) ? source.material.map(() => material) : material;
  if (!source.isInstancedMesh) return new THREE.Mesh(source.geometry, materials);
  // The plants of a field: the places are copied, the tint's own are freed with it
  const tint = new THREE.InstancedMesh(source.geometry, materials, source.instanceMatrix.count);
  tint.instanceMatrix.copy(source.instanceMatrix);
  tint.count = source.count;
  return tint;
}

/**
 * @param {{ scene: THREE.Scene, getGroundPose: (x: number, y: number) => { elevation: number, slope: { dx: number, dy: number, rise: number } | null }, findBuildingMeshes: (buildings: Array<{ instanceId: string, tiles: Array<{ x: number, y: number }> }>) => Map<string, THREE.Object3D> }} deps
 *   `getGroundPose`: how the ground of a tile lies (how high above the flat ground, and its slope if it is one): the light lies on it, not in it
 *   `findBuildingMeshes`: the models that stand on the map, by building; one whose model is still loading is not among them, and there is nothing of it to tint
 */
export function createReachOverlay({ scene, getGroundPose, findBuildingMeshes }) {
  /** @type {THREE.InstancedMesh | null} */
  let roadLight = null;
  /** @type {THREE.Mesh[]} */
  let tints = [];
  /** @type {THREE.Material[]} */
  let tintMaterials = [];

  function lightRoads(tiles) {
    const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const material = new THREE.MeshBasicMaterial({ color: ROAD_COLOR, transparent: true, opacity: ROAD_OPACITY, depthWrite: false });
    roadLight = new THREE.InstancedMesh(geometry, material, tiles.length);
    const matrix = new THREE.Matrix4();
    tiles.forEach((tile, index) => {
      const pose = getGroundPose(tile.x, tile.y);
      if (pose.slope) groundShearMatrix(pose.slope, matrix);
      else matrix.identity();
      matrix.setPosition(tile.x, WORLD_PLATFORM_Y + ROAD_LIFT + pose.elevation, tile.y);
      roadLight.setMatrixAt(index, matrix);
    });
    roadLight.instanceMatrix.needsUpdate = true;
    roadLight.renderOrder = 10;
    // Never picked: a click on the overlay is a click on what lies under it.
    roadLight.raycast = () => {};
    scene.add(roadLight);
  }

  /** @param {THREE.Object3D[]} buildings @param {number} color */
  function tintBuildings(buildings, color) {
    /** One material per side drawn: a model that shows both sides of its faces is tinted on both. @type {Map<THREE.Side, THREE.Material>} */
    const bySide = new Map();
    const materialFor = (side) => {
      if (!bySide.has(side)) {
        const material = new THREE.MeshBasicMaterial({
          color, side, transparent: true, opacity: BUILDING_OPACITY, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
        });
        bySide.set(side, material);
        tintMaterials.push(material);
      }
      return bySide.get(side);
    };
    for (const building of buildings) {
      const sources = [];
      building.traverse((node) => { if (node.isMesh) sources.push(node); });
      for (const source of sources) {
        const { side } = Array.isArray(source.material) ? source.material[0] : source.material;
        const tint = createTintOf(source, materialFor(side));
        tint.renderOrder = BUILDING_RENDER_ORDER;
        tint.frustumCulled = source.frustumCulled;
        tint.castShadow = false;
        tint.userData.castsNoShadow = true;
        tint.raycast = () => {};
        // A child of what it covers: it turns with a mill's sails, and goes with the building
        source.add(tint);
        tints.push(tint);
      }
    }
  }

  function clear() {
    if (roadLight) {
      scene.remove(roadLight);
      roadLight.geometry.dispose();
      roadLight.material.dispose();
      roadLight.dispose();
      roadLight = null;
    }
    for (const tint of tints) {
      tint.removeFromParent();
      if (tint.isInstancedMesh) tint.dispose();
    }
    for (const material of tintMaterials) material.dispose();
    tints = [];
    tintMaterials = [];
  }

  /**
   * @param {{ roads: Array<{ x: number, y: number }>, buildings: Array<{ instanceId: string, tiles: Array<{ x: number, y: number }>, direction: 'out' | 'in' }> }} reach
   */
  function show(reach) {
    clear();
    if (reach.roads.length) lightRoads(reach.roads);
    const meshes = findBuildingMeshes(reach.buildings);
    for (const [direction, color] of [['out', OUT_COLOR], ['in', IN_COLOR]]) {
      const reached = reach.buildings.filter((b) => b.direction === direction && meshes.has(b.instanceId)).map((b) => meshes.get(b.instanceId));
      if (reached.length) tintBuildings(reached, color);
    }
  }

  return { show, clear };
}
