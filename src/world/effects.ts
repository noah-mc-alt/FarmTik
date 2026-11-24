/** Pooled particle bursts for viewer effects and field feedback. */
import * as THREE from 'three';
import type { Vec3 } from '../types';
import type { WorldAssets } from './assets';
import { createRng } from './random';
import type { WorldEffectKind } from './types';

export interface EffectSystem {
  object: THREE.Group;
  spawn(kind: WorldEffectKind, at?: Vec3): void;
  update(dt: number): void;
  readonly activeCount: number;
  dispose(): void;
}

interface BurstConfig {
  count: number;
  colors: number[];
  speed: number;
  spread: number;
  gravity: number;
  life: number;
  size: number;
  lift: number;
}

const BURSTS: Record<WorldEffectKind, BurstConfig> = {
  boost: { count: 28, colors: [0x7ce8b0, 0xa6f06c, 0x4fd2c8], speed: 4, spread: 2, gravity: 2, life: 1.1, size: 0.16, lift: 3 },
  delivery: { count: 34, colors: [0xffd76a, 0xffb347, 0xfff1b0], speed: 5, spread: 2.5, gravity: 3, life: 1.3, size: 0.2, lift: 4 },
  confetti: { count: 72, colors: [0xff6b6b, 0x62d0ff, 0xffe066, 0xb98bff, 0x7bffab], speed: 7, spread: 5, gravity: 7, life: 2.2, size: 0.18, lift: 6 },
  dust: { count: 20, colors: [0xbfa77c, 0x9c8a6a, 0xd4c2a0], speed: 2, spread: 1.6, gravity: 1.2, life: 0.9, size: 0.22, lift: 0.8 },
  harvest: { count: 26, colors: [0xe6c85c, 0xf3e2a0, 0xbfa64b], speed: 3.5, spread: 2.5, gravity: 4, life: 1.2, size: 0.17, lift: 3 },
};

const CAPACITY = 512;
const dummy = new THREE.Object3D();
const color = new THREE.Color();

function randomSigned(rng: () => number): number {
  return rng() * 2 - 1;
}

export function createEffects(assets: WorldAssets): EffectSystem {
  const rng = createRng(0x0ff3c7);
  const group = new THREE.Group();
  group.name = 'world-effects';
  const material = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const mesh = new THREE.InstancedMesh(assets.particle, material, CAPACITY);
  mesh.name = 'effect-particles';
  mesh.frustumCulled = false;
  dummy.scale.setScalar(0);
  dummy.updateMatrix();
  for (let i = 0; i < CAPACITY; i += 1) mesh.setMatrixAt(i, dummy.matrix);
  mesh.instanceMatrix.needsUpdate = true;
  group.add(mesh);

  const positions = new Float32Array(CAPACITY * 3);
  const velocities = new Float32Array(CAPACITY * 3);
  const gravity = new Float32Array(CAPACITY);
  const life = new Float32Array(CAPACITY);
  const maxLife = new Float32Array(CAPACITY);
  const size = new Float32Array(CAPACITY);
  const alive = new Uint8Array(CAPACITY);
  let cursor = 0;
  let active = 0;
  let elapsed = 0;

  return {
    object: group,
    get activeCount() {
      return active;
    },
    spawn(kind, at) {
      const config = BURSTS[kind];
      const origin = at ?? { x: 0, y: 1.2, z: 0 };
      for (let n = 0; n < config.count; n += 1) {
        const index = cursor;
        cursor = (cursor + 1) % CAPACITY;
        if (alive[index]) active -= 1;
        alive[index] = 1;
        active += 1;
        const base = index * 3;
        positions[base] = origin.x + randomSigned(rng) * 0.6;
        positions[base + 1] = origin.y + randomSigned(rng) * 0.3;
        positions[base + 2] = origin.z + randomSigned(rng) * 0.6;
        velocities[base] = randomSigned(rng) * config.spread;
        velocities[base + 1] = config.lift + rng() * config.speed;
        velocities[base + 2] = randomSigned(rng) * config.spread;
        gravity[index] = config.gravity;
        life[index] = config.life * (0.7 + rng() * 0.6);
        maxLife[index] = life[index];
        size[index] = config.size * (0.7 + rng() * 0.7);
        color.setHex(config.colors[Math.floor(rng() * config.colors.length)]);
        mesh.setColorAt(index, color);
      }
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
    update(dt) {
      if (active === 0 || dt <= 0) return;
      elapsed += dt;
      for (let i = 0; i < CAPACITY; i += 1) {
        if (!alive[i]) continue;
        life[i] -= dt;
        if (life[i] <= 0) {
          alive[i] = 0;
          active -= 1;
          dummy.scale.setScalar(0);
          dummy.position.set(0, -1000, 0);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
          continue;
        }
        const base = i * 3;
        velocities[base + 1] -= gravity[i] * dt;
        positions[base] += velocities[base] * dt;
        positions[base + 1] += velocities[base + 1] * dt;
        positions[base + 2] += velocities[base + 2] * dt;
        const fraction = life[i] / maxLife[i];
        dummy.position.set(positions[base], positions[base + 1], positions[base + 2]);
        dummy.rotation.set(elapsed + i, elapsed * 0.7 + i, 0);
        dummy.scale.setScalar(size[i] * (0.3 + fraction * 0.7));
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      group.removeFromParent();
      material.dispose();
    },
  };
}
