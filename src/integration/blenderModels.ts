/**
 * Blender-built prop library. The models are exported from
 * tools/build_farm_models.py into public/models/farm.glb and cloned into the
 * scene here. Loading is asynchronous and optional: every consumer keeps a
 * procedural fallback until `ready` flips to true.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export type FarmModelName =
  | 'Tractor'
  | 'Harvester'
  | 'Seeder'
  | 'Trailer'
  | 'YardRobot'
  | 'Barn'
  | 'Farmhouse'
  | 'Silo'
  | 'BunkerSilo'
  | 'Windmill'
  | 'CowBarn'
  | 'Cow'
  | 'HayBale'
  | 'FlowerStrip'
  | 'Truck'
  | 'Hauler'
  | 'Chopper';

export interface FarmModels {
  readonly ready: boolean;
  /** Clone of a named model with identity transform and shadows enabled. */
  spawn(name: FarmModelName): THREE.Group;
  dispose(): void;
}

/** GLB lives in public/ so Vite copies it verbatim into dist/models/. */
export function farmModelUrl(): string {
  const base = typeof document === 'undefined' ? './' : document.baseURI;
  return new URL('models/farm.glb', base).href;
}

export function loadFarmModels(
  url: string = farmModelUrl(),
  onError?: (reason: string) => void
): FarmModels {
  const templates = new Map<FarmModelName, THREE.Object3D>();
  const pending = new Map<FarmModelName, THREE.Group[]>();
  let ready = false;
  let disposed = false;

  function fill(group: THREE.Group, name: FarmModelName): void {
    const template = templates.get(name);
    if (!template) return;
    const clone = template.clone(true);
    clone.position.set(0, 0, 0);
    clone.rotation.set(0, 0, 0);
    clone.scale.set(1, 1, 1);
    clone.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.castShadow = true;
      object.receiveShadow = true;
    });
    group.clear();
    group.add(clone);
  }

  const library: FarmModels = {
    get ready() {
      return ready;
    },
    spawn(name) {
      const group = new THREE.Group();
      group.name = `blender:${name}`;
      group.userData.farmModel = name;
      const template = templates.get(name);
      if (template) {
        fill(group, name);
      } else {
        const list = pending.get(name) ?? [];
        list.push(group);
        pending.set(name, list);
      }
      return group;
    },
    dispose() {
      disposed = true;
      templates.clear();
      pending.clear();
    },
  };

  new GLTFLoader().load(
    url,
    (gltf) => {
      if (disposed) return;
      for (const name of Object.keys(MODEL_NAMES) as FarmModelName[]) {
        const node = gltf.scene.getObjectByName(name);
        if (!node) continue;
        node.updateWorldMatrix(true, true);
        templates.set(name, node);
      }
      ready = templates.size > 0;
      if (!ready) {
        onError?.('Keine Modelle in farm.glb gefunden');
        return;
      }
      for (const [name, groups] of pending) {
        for (const group of groups) fill(group, name);
      }
      pending.clear();
    },
    undefined,
    (error: unknown) => {
      if (disposed) return;
      onError?.(error instanceof Error ? error.message : String(error));
    }
  );

  return library;
}

const MODEL_NAMES: Record<FarmModelName, true> = {
  Tractor: true,
  Harvester: true,
  Seeder: true,
  Trailer: true,
  YardRobot: true,
  Barn: true,
  Farmhouse: true,
  Silo: true,
  BunkerSilo: true,
  Windmill: true,
  CowBarn: true,
  Cow: true,
  HayBale: true,
  FlowerStrip: true,
  Truck: true,
  Hauler: true,
  Chopper: true,
};
