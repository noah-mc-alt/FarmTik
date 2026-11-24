/** Public surface of src/world. Only `three` and the shared type contracts are used. */
import type * as THREE from 'three';
import type { ExpansionKind, FieldSnapshot, GameSnapshot, SiloState, Vec3 } from '../types';

/** Minimal-corner rectangle in world XZ units (fields, lanes and clearance zones). */
export interface Rect2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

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
  /** Roads to render and keep clear; omitted entries fall back to DEFAULT_FIELD_LANES. */
  lanes?: Rect2D[];
  /** Gameplay field plots to keep clear; omitted entries fall back to DEFAULT_FIELD_RECTS. */
  fields?: Rect2D[];
}

/** Verbandlicher Großfeld-Plan v2: 60x50 m Felder, 8 m Wege, Außengürtel für Vegetation. */
export const DEFAULT_WORLD_LAYOUT: WorldLayout = {
  terrainSize: 560,
  fieldArea: { minX: -72, maxX: 68, minZ: 10, maxZ: 262 },
  yard: { x: 0, z: -18, width: 46, depth: 26 },
  mainRoadZ: 2,
  roadWidth: 8,
};

/** X position of the yard entrance off the main road. */
export const YARD_ENTRANCE_X = 61;

/** Hauptstraße, Mittelspur, drei Querspuren und Hofeinfahrt (alle 8 m breit). */
export const DEFAULT_FIELD_LANES: Rect2D[] = [
  { minX: -100, maxX: 120, minZ: -2, maxZ: 6 },   // Hauptstraße z=2
  { minX: -6, maxX: 2, minZ: 2, maxZ: 199 },        // Mittelspur x=-2
  { minX: -80, maxX: 72, minZ: 67, maxZ: 75 },     // Querspur z=71
  { minX: -80, maxX: 72, minZ: 131, maxZ: 139 },   // Querspur z=135
  { minX: -80, maxX: 72, minZ: 195, maxZ: 203 },   // Querspur z=199
  { minX: 57, maxX: 65, minZ: -2, maxZ: 2 },       // Hofeinfahrt x=61
];

/** Acht große Felder: zwei Spalten zu je vier Zeilen, jeweils 60x50 m. */
export const DEFAULT_FIELD_RECTS: Rect2D[] = [
  { minX: -66, maxX: -6, minZ: 14, maxZ: 64 },
  { minX: 2, maxX: 62, minZ: 14, maxZ: 64 },
  { minX: -66, maxX: -6, minZ: 78, maxZ: 128 },
  { minX: 2, maxX: 62, minZ: 78, maxZ: 128 },
  { minX: -66, maxX: -6, minZ: 142, maxZ: 192 },
  { minX: 2, maxX: 62, minZ: 142, maxZ: 192 },
  { minX: -66, maxX: -6, minZ: 206, maxZ: 256 },
  { minX: 2, maxX: 62, minZ: 206, maxZ: 256 },
];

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
