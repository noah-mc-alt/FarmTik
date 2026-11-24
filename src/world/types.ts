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

/** Axis-aligned footprint of one yard prop, in metres on the XZ ground plane. */
export interface YardFootprint {
  id: string;
  label: string;
  /** Centre coordinate. */
  x: number;
  z: number;
  /** Extent along X. */
  width: number;
  /** Extent along Z. */
  depth: number;
}

/**
 * The single source of truth for the enlarged, collision-free farmyard.
 * Both the procedural fallback in structures.ts and the Blender placement in
 * the integration layer read these metres; the GLB roof contract is shared
 * with tools/build_farm_models.py.
 */
export interface YardPlan {
  bounds: Rect2D;
  mainRoadZ: number;
  /** Internal east-west road just south of the main road. */
  crossRoadZ: number;
  crossRoadFromX: number;
  crossRoadToX: number;
  roadWidth: number;
  /** Driveways from the cross road down to the back of the building row. */
  spurX: number[];
  spurFromZ: number;
  spurToZ: number;
  /** Buildings and parked equipment; none of these rectangles overlap. */
  footprints: YardFootprint[];
  /** Declared orchard zone; only the planted row inside it is built. */
  orchard: Rect2D;
  orchardPlant: { x: number; radius: number; fromZ: number; toZ: number };
  /** Grazing strip; kept clear of buildings. */
  pasture: Rect2D;
  /** Roof invariants enforced in the GLB and in the procedural fallback. */
  roof: {
    ridgeRiseRatio: number;
    eaveOverhang: number;
    gablesFilled: true;
    oppositeSlopes: true;
  };
}

export const DEFAULT_YARD_PLAN: YardPlan = {
  bounds: { minX: 10, maxX: 112, minZ: -42, maxZ: 2 },
  mainRoadZ: 2,
  crossRoadZ: -2,
  crossRoadFromX: 10,
  crossRoadToX: 112,
  roadWidth: 4,
  spurX: [20, 46, 76, 92],
  spurFromZ: -2,
  spurToZ: -38,
  footprints: [
    { id: 'house', label: 'Hofhaus', x: 20, z: -32, width: 10, depth: 9 },
    { id: 'greenhouse', label: 'Gewächshaus', x: 31.5, z: -30, width: 11, depth: 10 },
    { id: 'cowBarn', label: 'Kuhstall', x: 46, z: -32, width: 16, depth: 11 },
    { id: 'barn', label: 'Scheune', x: 76, z: -32, width: 17, depth: 12 },
    { id: 'siloWest', label: 'Silo 1', x: 70, z: -16, width: 5, depth: 5 },
    { id: 'siloEast', label: 'Silo 2', x: 78, z: -16, width: 5, depth: 5 },
    { id: 'bunker', label: 'Bunkersilo', x: 92, z: -16, width: 16, depth: 9 },
    { id: 'windmill', label: 'Windmühle', x: 104, z: -28, width: 4, depth: 4 },
    { id: 'yardTractor', label: 'Hoftraktor', x: 24, z: -9, width: 3.5, depth: 6 },
    { id: 'chopper', label: 'Häcksler', x: 64, z: -8, width: 5, depth: 7 },
    { id: 'hauler', label: 'Abfahrer', x: 74, z: -8, width: 5, depth: 8 },
    { id: 'hayBales', label: 'Heuballen', x: 86, z: -8, width: 6, depth: 2 },
    { id: 'expansionSilo1', label: 'Reserve-Silo 1', x: 106, z: -16, width: 5, depth: 5 },
    { id: 'expansionSilo2', label: 'Reserve-Silo 2', x: 112, z: -16, width: 5, depth: 5 },
  ],
  orchard: { minX: 12, maxX: 18, minZ: -38, maxZ: -20 },
  // One row at x≈13 keeps the planted crowns clear of the Hofhaus at x=15.
  orchardPlant: { x: 12.6, radius: 1.3, fromZ: -37, toZ: -21 },
  pasture: { minX: 40, maxX: 54, minZ: -22, maxZ: -14 },
  roof: { ridgeRiseRatio: 0.22, eaveOverhang: 0.6, gablesFilled: true, oppositeSlopes: true },
};

/** Verbandlicher Großfeld-Plan v2: 60x50 m Felder, 8 m Wege, Außengürtel für Vegetation. */
export const DEFAULT_WORLD_LAYOUT: WorldLayout = {
  terrainSize: 560,
  fieldArea: { minX: -72, maxX: 68, minZ: 10, maxZ: 262 },
  yard: { x: 61, z: -20, width: 102, depth: 44 },
  mainRoadZ: DEFAULT_YARD_PLAN.mainRoadZ,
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
