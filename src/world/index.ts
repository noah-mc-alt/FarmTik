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
import type { ExpansionKind, FieldSnapshot, GameSnapshot, SiloState, Vec3 } from '../types';
import { createAssets, disposeAssets } from './assets';
import { createConstructionLayer } from './construction';
import { createEffects } from './effects';
import { createFieldLayer } from './fields';
import { createLighting } from './lighting';
import { createSiloLayer } from './silos';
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
  const fields = createFieldLayer(assets, layout);
  root.add(fields.object);
  const silos = createSiloLayer(assets, terrain.groundHeight);
  root.add(silos.object);
  const construction = createConstructionLayer(assets, terrain.groundHeight);
  root.add(construction.object);
  const vegetation = createVegetation(assets, layout, terrain.groundHeight, seed, density);
  root.add(vegetation.object);
  const lighting = createLighting(
    scene,
    {
      dayCycleSeconds: options.dayCycleSeconds ?? 0,
      initialTimeOfDay: options.initialTimeOfDay ?? 9,
      shadows: options.shadows ?? true,
      shadowMapSize: options.shadowMapSize ?? 2048,
      fog: options.fog ?? false,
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
      construction.update(dt);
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
    addExpansionField(field: FieldSnapshot) {
      if (disposed) return;
      fields.ensure(field);
    },
    addExpansionSilo(silo: SiloState) {
      if (disposed) return;
      silos.upsert(silo);
    },
    playConstruction(kind: ExpansionKind, at: Vec3) {
      if (disposed) return;
      effects?.spawn('dust', at);
      construction.play(kind, at, (finishedKind, position) => {
        effects?.spawn(finishedKind === 'silo' ? 'delivery' : 'confetti', position);
      });
    },
    removeExpansionField(id) {
      if (disposed) return;
      fields.remove(id);
    },
    removeExpansionSilo(id) {
      if (disposed) return;
      silos.remove(id);
    },
    getGroundHeight(x, z) {
      return terrain.groundHeight(x, z);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      fields.dispose();
      silos.dispose();
      construction.dispose();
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
