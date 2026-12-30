import { describe, expect, test } from '@jest/globals';
import * as THREE from 'three';
import { createReachOverlay } from '../../../src/presentation/three/overlays/reachOverlay.js';

/** The range mode used to lay one translucent box per tile over a building: they added up where they met, and left the roof out. */
describe('reachOverlay — a reached building is tinted once, in its own shape', () => {
  test('each part of the building gets one tint of its own geometry, and clearing leaves the building as it was', () => {
    const walls = new THREE.Mesh(new THREE.BoxGeometry(2, 3, 2), new THREE.MeshLambertMaterial());
    const plants = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshLambertMaterial(), 4);
    const building = new THREE.Group().add(walls, plants);
    const scene = new THREE.Scene().add(building);
    let freed = 0;
    for (const mesh of [walls, plants]) mesh.geometry.addEventListener('dispose', () => { freed += 1; });

    const overlay = createReachOverlay({
      scene,
      getGroundPose: () => ({ elevation: 0, slope: null }),
      findBuildingMeshes: () => new Map([['b1', building]]),
    });
    const tiles = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }];
    const reach = { roads: [], buildings: [{ instanceId: 'b1', tiles, direction: 'out' }, { instanceId: 'loading', tiles, direction: 'in' }] };
    overlay.show(reach);
    overlay.show(reach);

    expect(scene.children).toEqual([building]);
    for (const source of [walls, plants]) {
      expect(source.children).toHaveLength(1);
      expect(source.children[0].geometry).toBe(source.geometry);
    }
    expect(plants.children[0].count).toBe(4);
    expect(plants.children[0].instanceMatrix).not.toBe(plants.instanceMatrix);

    overlay.clear();
    expect(walls.children).toHaveLength(0);
    expect(plants.children).toHaveLength(0);
    expect(freed).toBe(0);
  });
});
