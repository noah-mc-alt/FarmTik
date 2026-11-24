/** Headless world checks: no renderer, no DOM, no external assets. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { FieldSnapshot, FieldStage, GameSnapshot } from '../types';
import { createWorld } from './index';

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
    expect(instanceCount(crops)).toBe(4); // furrows, stalks, heads, bales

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
