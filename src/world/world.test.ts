/** Headless world checks: no renderer, no DOM, no external assets. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { FieldSnapshot, FieldStage, GameSnapshot, SiloState } from '../types';
import { createWorld } from './index';
import { DEFAULT_WORLD_LAYOUT, DEFAULT_YARD_PLAN } from './types';

const BOUNDS = { x: 0, z: 12, width: 12, depth: 10 };

function field(stage: FieldStage, progress = 0.5, id = 'f1'): FieldSnapshot {
  return { id, name: id, stage, progress, crop: 'wheat', bounds: { ...BOUNDS } };
}

function snapshot(fields: FieldSnapshot[]): GameSnapshot {
  return { version: 1, simulatedAtMs: 0, fields, machines: [], credits: 0 };
}

function plot(scene: THREE.Scene, id = 'f1'): THREE.Object3D {
  const found = scene.getObjectByName(`field-${id}`);
  if (!found) throw new Error(`field ${id} not found`);
  return found;
}

function mesh(group: THREE.Object3D, name: string): THREE.InstancedMesh {
  const found = group.getObjectByName(name);
  if (!(found instanceof THREE.InstancedMesh)) throw new Error(`${name} missing`);
  return found;
}

function maxStalkHeight(group: THREE.Object3D): number {
  const stalks = mesh(group, 'stalks');
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  let maximum = 0;
  for (let i = 0; i < stalks.count; i += 1) {
    stalks.getMatrixAt(i, matrix);
    matrix.decompose(position, rotation, scale);
    maximum = Math.max(maximum, scale.y);
  }
  return maximum;
}

describe('createWorld', () => {
  it('adds the world once, signals readiness and removes everything on dispose', () => {
    const scene = new THREE.Scene();
    let ready = false;
    const world = createWorld(scene, { onReady: () => { ready = true; }, effects: false });
    expect(ready).toBe(true);
    expect(scene.children).toContain(world.root);
    expect(scene.getObjectByName('barn')).toBeTruthy();
    expect(scene.getObjectByName('silo-west')).toBeTruthy();
    expect(scene.getObjectByName('bunker-silo')).toBeTruthy();
    expect(scene.getObjectByName('greenhouse')).toBeTruthy();
    expect(scene.getObjectByName('sky-dome')).toBeTruthy();
    world.dispose();
    expect(scene.children).not.toContain(world.root);
    expect(world.root.children.length).toBe(0);
    world.dispose(); // idempotent
  });

  it('maps every FieldStage to a distinct visible silhouette', () => {
    const scene = new THREE.Scene();
    const world = createWorld(scene, { effects: false, seed: 7 });
    const expectStage = (stage: FieldStage, progress = 0.5) => {
      world.update(snapshot([field(stage, progress)]), 1 / 60);
      const group = plot(scene);
      return {
        furrows: mesh(group, 'furrows').count,
        stalks: mesh(group, 'stalks').count,
        heads: mesh(group, 'heads').count,
        bales: mesh(group, 'bales').count,
        height: maxStalkHeight(group),
      };
    };

    const idle = expectStage('idle');
    expect(idle.furrows).toBe(0);
    expect(idle.stalks).toBe(0);

    const cultivated = expectStage('cultivated');
    expect(cultivated.furrows).toBeGreaterThan(0);
    expect(cultivated.stalks).toBe(0);

    const seeded = expectStage('seeded');
    expect(seeded.furrows).toBeGreaterThan(0);
    expect(seeded.stalks).toBeGreaterThan(0);
    expect(seeded.heads).toBe(0);

    const growing = expectStage('growing', 0.4);
    expect(growing.stalks).toBeGreaterThan(0);
    expect(growing.height).toBeGreaterThan(seeded.height);

    const mature = expectStage('growing', 0.95);
    expect(mature.height).toBeGreaterThan(growing.height);

    const ready = expectStage('ready');
    expect(ready.heads).toBe(ready.stalks);
    expect(ready.height).toBeGreaterThan(mature.height);

    const harvested = expectStage('harvested');
    expect(harvested.bales).toBe(4);
    expect(harvested.heads).toBe(0);
    expect(harvested.height).toBeLessThan(mature.height);
    expect(harvested.height).toBeLessThan(0.25);
    world.dispose();
  });

  it('uses instanced meshes for crops and vegetation and syncs field additions/removals', () => {
    const scene = new THREE.Scene();
    const world = createWorld(scene, { effects: false });
    const instanceCount = (object: THREE.Object3D | undefined): number => {
      let count = 0;
      object?.traverse((child) => {
        if (child instanceof THREE.InstancedMesh) count += 1;
      });
      return count;
    };
    world.update(snapshot([field('growing', 0.7, 'f1')]), 0.016);
    expect(instanceCount(scene.getObjectByName('world-vegetation') ?? undefined)).toBeGreaterThanOrEqual(4);
    const crops = plot(scene, 'f1');
    expect(instanceCount(crops)).toBeGreaterThanOrEqual(6); // furrows, stalks, heads, leaves, cobs, mow circles, bales, fence
    expect(crops.getObjectByName('field-access-path')).toBeTruthy();

    world.update(snapshot([...[field('ready', 1, 'f1')], field('idle', 0, 'f2')]), 0.016);
    expect(scene.getObjectByName('field-f2')).toBeTruthy();

    world.update(snapshot([]), 0.016);
    expect(scene.getObjectByName('field-f1')).toBeUndefined();
    expect(scene.getObjectByName('field-f2')).toBeUndefined();
    world.dispose();
  });

  it('exposes time-of-day, ground-height and effect hooks', () => {
    const scene = new THREE.Scene();
    const world = createWorld(scene, { initialTimeOfDay: 9, effects: true });
    const sun = scene.getObjectByName('sun') as THREE.DirectionalLight;
    world.setTimeOfDay(12);
    const noon = sun.intensity;
    world.setTimeOfDay(0);
    expect(sun.intensity).toBeLessThan(noon);
    expect(world.getTimeOfDay()).toBe(0);
    world.setDayCycleSeconds(24);
    world.update(snapshot([]), 1);
    expect(world.getTimeOfDay()).toBeGreaterThan(0);

    expect(Number.isFinite(world.getGroundHeight(10, 30))).toBe(true);
    expect(() => world.spawnEffect('confetti', { x: 0, y: 2, z: 0 })).not.toThrow();
    world.update(snapshot([]), 0.5);
    world.dispose();
  });
});

describe('expansion visuals', () => {
  it('adds and removes an expansion field with fence and gravel lane', () => {
    const scene = new THREE.Scene();
    const world = createWorld(scene, { effects: false });
    const expansion: FieldSnapshot = {
      id: 'field-expansion',
      name: 'Neues Feld',
      stage: 'cultivated',
      progress: 0,
      crop: 'corn',
      bounds: { x: -24, z: 20, width: 18, depth: 14 },
    };
    world.addExpansionField(expansion);
    const group = plot(scene, 'field-expansion');
    expect(group.getObjectByName('plot')).toBeTruthy();
    expect(group.getObjectByName('furrows')).toBeTruthy();
    expect(group.getObjectByName('field-fence-posts')).toBeTruthy();
    expect(group.getObjectByName('field-fence-rails')).toBeTruthy();
    expect(group.getObjectByName('field-access-path')).toBeTruthy();

    // Pinned expansion fields survive snapshot syncs that do not mention them.
    world.update(snapshot([]), 0.016);
    expect(plot(scene, 'field-expansion')).toBeTruthy();
    world.removeExpansionField('field-expansion');
    expect(scene.getObjectByName('field-field-expansion')).toBeUndefined();
    world.dispose();
  });

  it('adds, fills and removes a bunker silo', () => {
    const scene = new THREE.Scene();
    const world = createWorld(scene, { effects: false });
    const silo: SiloState = {
      id: 'silo-expansion',
      name: 'Neuer Bunker',
      crop: 'corn',
      capacity: 100,
      fill: 25,
      position: { x: 38, y: 0, z: -8 },
    };
    world.addExpansionSilo(silo);
    const group = scene.getObjectByName('expansion-silo-silo-expansion') as THREE.Group;
    expect(group).toBeTruthy();
    expect(group.getObjectByName('silo-slab')).toBeTruthy();
    expect(group.getObjectByName('silo-concrete-blocks')).toBeTruthy();
    expect(group.getObjectByName('silo-forecourt')).toBeTruthy();
    expect(group.getObjectByName('silo-floodlight')).toBeTruthy();
    const fill = group.getObjectByName('silo-fill') as THREE.Mesh;
    expect(fill.scale.y).toBeCloseTo(0.8, 5);
    expect(group.userData.crop).toBe('corn');

    world.addExpansionSilo({ ...silo, fill: 100, crop: 'grass' });
    expect(fill.scale.y).toBeCloseTo(3.2, 5);
    expect(group.userData.crop).toBe('grass');

    world.removeExpansionSilo('silo-expansion');
    expect(scene.getObjectByName('expansion-silo-silo-expansion')).toBeUndefined();
    world.dispose();
  });

  it('plays a construction animation and clears the site when finished', () => {
    const scene = new THREE.Scene();
    const world = createWorld(scene);
    world.playConstruction('silo', { x: 12, y: 0, z: 22 });
    const site = scene.getObjectByName('construction-silo') as THREE.Group;
    expect(site).toBeTruthy();
    expect(site.getObjectByName('construction-marker')).toBeTruthy();
    expect(site.getObjectByName('construction-excavator')).toBeTruthy();
    expect(site.getObjectByName('construction-scaffold')).toBeTruthy();

    world.update(snapshot([]), 2);
    expect(scene.getObjectByName('construction-silo')).toBeTruthy();
    world.update(snapshot([]), 3);
    expect(scene.getObjectByName('construction-silo')).toBeUndefined();
    world.dispose();
  });
});

describe('enlarged yard and roofs', () => {
  it('places every footprint collision-free inside the yard plan', () => {
    const { footprints, bounds } = DEFAULT_YARD_PLAN;
    const rect = (f: typeof footprints[number]) => ({
      minX: f.x - f.width / 2, maxX: f.x + f.width / 2,
      minZ: f.z - f.depth / 2, maxZ: f.z + f.depth / 2,
    });
    for (let i = 0; i < footprints.length; i += 1) {
      for (let j = i + 1; j < footprints.length; j += 1) {
        const a = rect(footprints[i]);
        const b = rect(footprints[j]);
        const overlapX = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
        const overlapZ = Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ);
        expect(overlapX > 0 && overlapZ > 0,
          `${footprints[i].id} overlaps ${footprints[j].id}`).toBe(false);
      }
    }
    const house = rect(footprints.find((f) => f.id === 'house')!);
    const greenhouse = rect(footprints.find((f) => f.id === 'greenhouse')!);
    const cowBarn = rect(footprints.find((f) => f.id === 'cowBarn')!);
    expect(greenhouse.minX).toBeGreaterThan(house.maxX);
    expect(cowBarn.minX).toBeGreaterThan(greenhouse.maxX);
    expect(footprints.find((f) => f.id === 'barn')!.z).toBeCloseTo(-32);
    expect(footprints.find((f) => f.id === 'bunker')!.x).toBeCloseTo(92);
    expect(bounds).toEqual({ minX: 10, maxX: 112, minZ: -42, maxZ: 2 });
    expect(DEFAULT_WORLD_LAYOUT.yard.width).toBeGreaterThanOrEqual(100);
  });

  it('lays a connected cross road and four driveways', () => {
    const scene = new THREE.Scene();
    const world = createWorld(scene, { effects: false });
    const cross = scene.getObjectByName('yard-cross-road') as THREE.Mesh;
    expect(cross).toBeTruthy();
    expect(cross.scale.x).toBeCloseTo(102);
    expect(cross.position.z).toBeCloseTo(-2);
    for (const sx of [20, 46, 76, 92]) {
      const spur = scene.getObjectByName(`yard-spur-${sx}`) as THREE.Mesh;
      expect(spur).toBeTruthy();
      expect(spur.position.x).toBeCloseTo(sx);
      expect(spur.scale.x).toBeCloseTo(36);
      expect(spur.position.z).toBeCloseTo(-20);
    }
    expect(scene.getObjectByName('yard-apron')).toBeTruthy();
    world.dispose();
  });

  it('builds a real gable: opposite slopes, ridge above eaves, filled ends', () => {
    const scene = new THREE.Scene();
    const world = createWorld(scene, { effects: false });
    const left = scene.getObjectByName('barn-roof-left') as THREE.Mesh;
    const right = scene.getObjectByName('barn-roof-right') as THREE.Mesh;
    const ridge = scene.getObjectByName('barn-roof-ridge') as THREE.Mesh;
    const front = scene.getObjectByName('barn-roof-gable-front') as THREE.Mesh;
    const back = scene.getObjectByName('barn-roof-gable-back') as THREE.Mesh;
    expect(left && right && ridge && front && back).toBeTruthy();
    expect(left.rotation.z).toBeGreaterThan(0.3);
    expect(right.rotation.z).toBeLessThan(-0.3);
    expect(left.rotation.z).toBeCloseTo(-right.rotation.z);
    expect(ridge.position.y).toBeGreaterThan(left.position.y);
    expect(ridge.position.y).toBeGreaterThan(right.position.y);
    expect((front.geometry as THREE.BufferGeometry).getAttribute('position').count).toBe(3);
    expect((back.geometry as THREE.BufferGeometry).getAttribute('position').count).toBe(3);
    for (const name of ['house-roof-ridge', 'cowbarn-roof-ridge', 'greenhouse-roof-ridge']) {
      expect(scene.getObjectByName(name)).toBeTruthy();
    }
    world.dispose();
    expect(scene.getObjectByName('barn-roof-ridge')).toBeUndefined();
  });
});
