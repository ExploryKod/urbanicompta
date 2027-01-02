import * as THREE from 'three';

/** How many flames and puffs of smoke a fire has, from the weakest to the strongest. */
const FLAMES = Object.freeze({ least: 10, most: 34 });
const SMOKE = Object.freeze({ least: 4, most: 14 });
/** From the heart of a flame to its tip, as it rises. */
const FLAME_COLORS = Object.freeze([new THREE.Color(0xffe27a), new THREE.Color(0xff9a2e), new THREE.Color(0xd63a1c)]);
const SMOKE_COLOR = 0x4b4642;
/** A building lower than this (a field) still burns this high, in tiles. */
const LOWEST_FIRE = 0.15;

const between = (least, most) => least + Math.random() * (most - least);
const unpicked = () => {};

/** Where the walls and the roof of a model are on the map; empty while the model is still loading. @param {THREE.Object3D} mesh */
function wallsOf(mesh) {
  const walls = new THREE.Box3();
  const part = new THREE.Box3();
  mesh.updateWorldMatrix(true, true);
  mesh.traverse((object) => {
    // The icons over a building are no part of it
    if (!object.isMesh || !object.visible || object.name.endsWith('-bg')) return;
    if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
    walls.union(part.copy(object.geometry.boundingBox).applyMatrix4(object.matrixWorld));
  });
  return walls;
}

/**
 * The flames and the smoke over the buildings that burn (docs/gameplay/FIRES.md), more of them and taller as the fire grows. Pure display, in the low-poly look of the models: one instanced mesh for all the flames of the city,
 * one for all the smoke, moved on the page's own clock.
 * @param {{ scene: THREE.Scene }} deps
 */
export function createFlames({ scene }) {
  /** @type {Array<{ mesh: THREE.InstancedMesh, particles: object[], isSmoke: boolean }>} */
  let layers = [];
  /** What is drawn now, to change nothing while nothing changes. */
  let drawn = '';
  const place = new THREE.Object3D();
  const color = new THREE.Color();

  function clear() {
    for (const { mesh } of layers) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.dispose();
    }
    layers = [];
    drawn = '';
  }

  /** A flame or a puff begins again, somewhere else on the building. */
  function light(particle, isSmoke) {
    const { walls: { min, max }, force } = particle;
    const height = Math.max(LOWEST_FIRE, max.y - min.y);
    particle.age = 0;
    particle.life = isSmoke ? between(1.8, 3.2) : between(0.5, 1.1);
    particle.x = between(min.x, max.x) * 0.9 + ((min.x + max.x) / 2) * 0.1;
    particle.z = between(min.z, max.z) * 0.9 + ((min.z + max.z) / 2) * 0.1;
    // The smoke comes out of the top, the flames out of the whole upper part
    particle.y = min.y + height * (isSmoke ? 1 : between(0.35, 1));
    particle.rise = (isSmoke ? between(0.7, 1.3) : between(0.2, 0.45)) * (0.6 + force);
    particle.size = (isSmoke ? between(0.08, 0.16) : between(0.06, 0.14)) * (0.6 + force);
    particle.turn = between(0, Math.PI * 2);
  }

  function layerOf(burning, { least, most }, isSmoke) {
    const particles = burning.flatMap(({ walls, strength }) => {
      const force = strength / 100;
      return Array.from({ length: Math.round(least + (most - least) * force) }, () => {
        const particle = { walls, force };
        light(particle, isSmoke);
        // Not all lit at once
        particle.age = Math.random() * particle.life;
        return particle;
      });
    });
    const geometry = isSmoke ? new THREE.IcosahedronGeometry(1, 0) : new THREE.OctahedronGeometry(1, 0);
    const material = isSmoke
      ? new THREE.MeshBasicMaterial({ color: SMOKE_COLOR, transparent: true, opacity: 0.4, depthWrite: false })
      : new THREE.MeshBasicMaterial({ color: 0xffffff });
    const mesh = new THREE.InstancedMesh(geometry, material, particles.length);
    mesh.name = isSmoke ? 'fire-smoke' : 'fire-flames';
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (!isSmoke) particles.forEach((_, at) => mesh.setColorAt(at, FLAME_COLORS[0]));
    mesh.frustumCulled = false;
    // Never picked: a click on the flames is a click on the building
    mesh.raycast = unpicked;
    scene.add(mesh);
    return { mesh, particles, isSmoke };
  }

  return {
    /** The buildings that burn now. @param {ReadonlyArray<{ instanceId: string, strength: number, mesh: THREE.Object3D }>} fires `strength`: 0 to 100 */
    show(fires) {
      const says = JSON.stringify(fires.map(({ instanceId, strength, mesh }) => [instanceId, strength, mesh.uuid]));
      if (says === drawn) return;
      clear();
      const burning = fires.map(({ mesh, strength }) => ({ strength, walls: wallsOf(mesh) })).filter(({ walls }) => !walls.isEmpty());
      // A model still on its way is read again the next day, or as soon as the map is refreshed
      drawn = burning.length === fires.length ? says : '';
      if (burning.length > 0) layers = [layerOf(burning, FLAMES, false), layerOf(burning, SMOKE, true)];
      this.update(0);
    },

    /** @param {number} seconds since the last frame */
    update(seconds) {
      for (const { mesh, particles, isSmoke } of layers) {
        particles.forEach((particle, at) => {
          particle.age += seconds;
          if (particle.age >= particle.life) light(particle, isSmoke);
          const done = particle.age / particle.life;
          // It grows, then goes out to nothing
          const size = particle.size * Math.sin(Math.PI * Math.min(1, 0.15 + done * 0.85));
          place.position.set(particle.x, particle.y + particle.rise * done, particle.z);
          place.rotation.set(0, particle.turn + done * 2, 0);
          place.scale.set(size, isSmoke ? size : size * 1.9, size);
          place.updateMatrix();
          mesh.setMatrixAt(at, place.matrix);
          if (!isSmoke) {
            const step = done * (FLAME_COLORS.length - 1);
            const from = Math.min(FLAME_COLORS.length - 2, Math.floor(step));
            mesh.setColorAt(at, color.copy(FLAME_COLORS[from]).lerp(FLAME_COLORS[from + 1], step - from));
          }
        });
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    },

    clear,
  };
}
