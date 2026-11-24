/** Public surface of src/world. Only `three` and the shared type contracts are used. */
import type * as THREE from 'three';
import type { ExpansionKind, FieldSnapshot, GameSnapshot, SiloState, Vec3 } from '../types';

/** Visual effects the world can emit. The first three mirror GameCommand viewer effects. */
export type WorldEffectKind = 'boost' | 'delivery' | 'confetti' | 'dust' | 'harvest';

export interface WorldLayout {
  /** Side length of the square terrain, centred on the origin. */
  terrainSize: number;
  /** Region intended for gameplay fields; vegetation avoids it. */
  fieldArea: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** Central farmyard with the structures. */
  yard: { x: number; z: number; width: number; depth: number };
  /** Z coordinate of the east-west main road and its width. */
  mainRoadZ: number;
  roadWidth: number;
}

/** Suggested layout for gameplay field bounds; snapshot bounds are authoritative. */
export const DEFAULT_WORLD_LAYOUT: WorldLayout = {
  terrainSize: 240,
  fieldArea: { minX: -55, maxX: 75, minZ: 10, maxZ: 68 },
  yard: { x: 0, z: -18, width: 46, depth: 26 },
  mainRoadZ: 2,
  roadWidth: 5,
};

export interface WorldOptions {
  /** Deterministic seed for terrain, trees and field detail. Default 1337. */
  seed?: number;
  /** Layout overrides; omitted fields fall back to DEFAULT_WORLD_LAYOUT. */
  layout?: Partial<WorldLayout>;
  /** Seconds for a full 24 h cycle. 0 (default) keeps time static. */
  dayCycleSeconds?: number;
  /** Starting hour in [0, 24). Default 9. */
  initialTimeOfDay?: number;
  /** Directional-light shadows. Default true. */
  shadows?: boolean;
  /** Shadow-map resolution. Default 2048. */
  shadowMapSize?: number;
  /** Vegetation amount multiplier in [0, 2]. Default 1. */
  vegetationDensity?: number;
  /** Master switch for the pooled particle system. Default true. */
  effects?: boolean;
  /** Distance haze. Default false so the harvest stays clearly visible. */
  fog?: boolean;
  /** Called once after the scene graph is ready (world.ready integration hook). */
  onReady?: (event: { sceneReady: true }) => void;
}

export interface WorldHandle {
  /** Root group added to the scene; remove/dispose via dispose(). */
  readonly root: THREE.Group;
  /** Diff snapshot fields into visible plots, crops and stage details. */
  update(snapshot: GameSnapshot, dt: number): void;
  /** Set the sun/moon hour in [0, 24). */
  setTimeOfDay(hour: number): void;
  /** Current hour in [0, 24). */
  getTimeOfDay(): number;
  /** 0 disables automatic day progression. */
  setDayCycleSeconds(seconds: number): void;
  /** Emit a pooled particle burst; optional world-space origin. */
  spawnEffect(kind: WorldEffectKind, at?: Vec3): void;
  /** Add or refresh an expansion field (plot, furrows, fence, gravel lane). */
  addExpansionField(field: FieldSnapshot): void;
  /** Add or refresh an expansion bunker silo (fill level follows fill/capacity). */
  addExpansionSilo(silo: SiloState): void;
  /** Play the construction animation at a world position and clear it when done. */
  playConstruction(kind: ExpansionKind, at: Vec3): void;
  /** Remove a single expansion field; teardown also removes everything. */
  removeExpansionField(id: string): void;
  /** Remove a single expansion silo; teardown also removes everything. */
  removeExpansionSilo(id: string): void;
  /** Terrain height at a world position, for machine/prop placement. */
  getGroundHeight(x: number, z: number): number;
  /** Remove the root group and release every geometry/material created here. */
  dispose(): void;
}
