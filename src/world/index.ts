/**
 * FarmTik procedural world entry point.
 *
 * Usage:
 *   const world = createWorld(scene, { seed: 1337, dayCycleSeconds: 120 });
 *   // every render frame:
 *   world.update(store.getSnapshot(), dtSeconds);
 *   // on teardown:
 *   world.dispose();
 *
 * Dependencies: three + shared src/types contracts only.
 */
import * as THREE from 'three';
import type { GameSnapshot } from '../types';
import { createAssets, disposeAssets } from './assets';
import { createEffects } from './effects';
import { createFieldLayer } from './fields';
import { createLighting } from './lighting';
import { createStructures } from './structures';
import { createTerrain } from './terrain';
import { DEFAULT_WORLD_LAYOUT } from './types';
import type { WorldHandle, WorldOptions } from './types';
import { createVegetation } from './vegetation';

export * from './types';
export type { WorldHandle, WorldOptions } from './types';

export function createWorld(scene: THREE.Scene, options: WorldOptions = {}): WorldHandle {
  const layout = {
    ...DEFAULT_WORLD_LAYOUT,
    ...options.layout,
    fieldArea: { ...DEFAULT_WORLD_LAYOUT.fieldArea, ...options.layout?.fieldArea },
    yard: { ...DEFAULT_WORLD_LAYOUT.yard, ...options.layout?.yard },
  };
  const seed = options.seed ?? 1337;
  const density = Math.min(2, Math.max(0, options.vegetationDensity ?? 1));

  const assets = createAssets();
  const root = new THREE.Group();
  root.name = 'farmtik-world';
  scene.add(root);

  const terrain = createTerrain(assets, layout);
  root.add(terrain.object);
  const structures = createStructures(assets, layout, terrain.groundHeight);
  root.add(structures.object);
  const fields = createFieldLayer(assets);
  root.add(fields.object);
  const vegetation = createVegetation(assets, layout, terrain.groundHeight, seed, density);
  root.add(vegetation.object);
  const lighting = createLighting(
    scene,
    {
      dayCycleSeconds: options.dayCycleSeconds ?? 0,
      initialTimeOfDay: options.initialTimeOfDay ?? 9,
      shadows: options.shadows ?? true,
      shadowMapSize: options.shadowMapSize ?? 2048,
    },
    layout.terrainSize,
  );
  root.add(lighting.object);
  const effects = options.effects === false ? null : createEffects(assets);
  if (effects) root.add(effects.object);

  let disposed = false;

  const handle: WorldHandle = {
    root,
    update(snapshot: GameSnapshot, dt: number) {
      if (disposed) return;
      fields.sync(snapshot);
      structures.update(dt);
      lighting.update(dt);
      effects?.update(dt);
    },
    setTimeOfDay(hour) {
      lighting.setTimeOfDay(hour);
    },
    getTimeOfDay() {
      return lighting.getTimeOfDay();
    },
    setDayCycleSeconds(seconds) {
      lighting.setDayCycleSeconds(seconds);
    },
    spawnEffect(kind, at) {
      effects?.spawn(kind, at);
    },
    getGroundHeight(x, z) {
      return terrain.groundHeight(x, z);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      fields.dispose();
      structures.dispose();
      vegetation.dispose();
      terrain.dispose();
      lighting.dispose();
      effects?.dispose();
      root.removeFromParent();
      disposeAssets(assets);
    },
  };

  options.onReady?.({ sceneReady: true });
  return handle;
}
