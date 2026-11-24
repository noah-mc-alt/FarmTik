/** Headless checks for 60x50 field plots and crop styling; no renderer, no DOM. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { CropKind, FieldSnapshot, FieldStage } from '../types';
import { createAssets, disposeAssets } from './assets';
import type { WorldAssets } from './assets';
import { createFieldLayer, cropLayout } from './fields';
import type { FieldLayer } from './fields';
import { DEFAULT_WORLD_LAYOUT } from './types';

const BIG = { x: 0, z: 20, width: 60, depth: 50 };

function field(crop: CropKind, stage: FieldStage, id = 'f1', progress = 1): FieldSnapshot {
  return { id, name: id, stage, progress, crop, bounds: { ...BIG } };
}

function setup(fields: FieldSnapshot[]): { assets: WorldAssets; layer: FieldLayer } {
  const assets = createAssets();
  const layer = createFieldLayer(assets, DEFAULT_WORLD_LAYOUT);
  for (const entry of fields) layer.ensure(entry);
  return { assets, layer };
}

function plot(layer: FieldLayer, id = 'f1'): THREE.Group {
  const found = layer.object.getObjectByName(`field-${id}`);
  if (!(found instanceof THREE.Group)) throw new Error(`field ${id} missing`);
  return found;
}

function instanced(group: THREE.Object3D, name: string): THREE.InstancedMesh {
  const found = group.getObjectByName(name);
  if (!(found instanceof THREE.InstancedMesh)) throw new Error(`${name} missing`);
  return found;
}

function firstColor(mesh: THREE.InstancedMesh): THREE.Color {
  const color = new THREE.Color();
  mesh.getColorAt(0, color);
  return color;
}

function stalkHeights(group: THREE.Object3D): number[] {
  const stalks = instanced(group, 'stalks');
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const heights: number[] = [];
  for (let i = 0; i < stalks.count; i += 1) {
    stalks.getMatrixAt(i, matrix);
    matrix.decompose(position, rotation, scale);
    heights.push(scale.y);
  }
  return heights;
}

describe('large field crop visuals', () => {
  it('lays out at most 5000 plants in narrow, deterministic rows', () => {
    for (const crop of ['corn', 'wheat', 'grass'] as CropKind[]) {
      const layout = cropLayout(crop, BIG);
      expect(layout).toEqual(cropLayout(crop, BIG));
      expect(layout.capacity).toBeLessThanOrEqual(5000);
      expect(layout.capacity).toBe(layout.rows * layout.perRow);
      expect(layout.rowSpacing).toBeLessThanOrEqual(0.7);
    }
    expect(cropLayout('corn', BIG).rows).toBeGreaterThanOrEqual(80);
    expect(cropLayout('wheat', BIG).rows).toBeGreaterThanOrEqual(100);
  });

  it('renders a 60x50 plot with bounded instance counts', () => {
    const { assets, layer } = setup([field('corn', 'growing', 'f1', 0.6)]);
    const group = plot(layer);
    const plotMesh = group.getObjectByName('plot') as THREE.Mesh;
    expect(plotMesh.scale.x).toBe(60);
    expect(plotMesh.scale.z).toBe(50);
    const stalks = instanced(group, 'stalks');
    expect(stalks.count).toBe(cropLayout('corn', BIG).capacity);
    expect(stalks.count).toBeLessThanOrEqual(5000);
    expect(group.getObjectByName('furrows')).toBeTruthy();
    expect(group.getObjectByName('field-fence-posts')).toBeTruthy();
    expect(group.getObjectByName('field-access-path')).toBeTruthy();
    layer.dispose();
    disposeAssets(assets);
  });

  it('gives ready maize a green wall with leaves, tassels and golden cobs', () => {
    const { assets, layer } = setup([field('corn', 'ready')]);
    const group = plot(layer);
    const stalks = instanced(group, 'stalks');
    expect(instanced(group, 'leaves').count).toBe(stalks.count);
    expect(instanced(group, 'heads').count).toBe(stalks.count);
    expect(instanced(group, 'cobs').count).toBe(stalks.count);

    const heights = stalkHeights(group);
    const tallest = heights.reduce((max, height) => Math.max(max, height), 0);
    const shortest = heights.reduce((min, height) => Math.min(min, height), Infinity);
    expect(tallest).toBeGreaterThan(2.4);
    expect(tallest - shortest).toBeGreaterThan(0.05);

    const cob = firstColor(instanced(group, 'cobs'));
    expect(cob.r).toBeGreaterThan(cob.b);
    expect(cob.g).toBeGreaterThan(cob.b);
    const tassel = firstColor(instanced(group, 'heads'));
    expect(tassel.r).toBeGreaterThan(tassel.b);
    layer.dispose();
    disposeAssets(assets);
  });

  it('gives ripe wheat golden ears and grass visible mowing circles', () => {
    const { assets, layer } = setup([
      field('wheat', 'ready', 'wheat'),
      field('grass', 'growing', 'grass', 0.7),
    ]);
    const wheat = plot(layer, 'wheat');
    const ears = firstColor(instanced(wheat, 'heads'));
    expect(ears.r).toBeGreaterThan(ears.b);
    expect(instanced(wheat, 'leaves').count).toBe(0);
    expect(instanced(wheat, 'cobs').count).toBe(0);
    expect(instanced(plot(layer, 'grass'), 'mow-circles').count).toBe(8);
    layer.dispose();
    disposeAssets(assets);
  });

  it('is deterministic across two layers with the same field', () => {
    const a = setup([field('corn', 'ready', 'same')]);
    const b = setup([field('corn', 'ready', 'same')]);
    const matrixA = new THREE.Matrix4();
    const matrixB = new THREE.Matrix4();
    instanced(plot(a.layer, 'same'), 'stalks').getMatrixAt(7, matrixA);
    instanced(plot(b.layer, 'same'), 'stalks').getMatrixAt(7, matrixB);
    expect(matrixA.elements).toEqual(matrixB.elements);
    a.layer.dispose();
    b.layer.dispose();
    disposeAssets(a.assets);
    disposeAssets(b.assets);
  });
});
