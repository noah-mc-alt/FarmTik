/** Shared, procedurally built geometries/materials; disposed once by the world. */
import * as THREE from 'three';

export interface WorldAssets {
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  soil: THREE.MeshStandardMaterial;
  soilBase: THREE.MeshStandardMaterial;
  furrow: THREE.MeshStandardMaterial;
  road: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  woodDark: THREE.MeshStandardMaterial;
  roof: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  silo: THREE.MeshStandardMaterial;
  silage: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  trunk: THREE.MeshStandardMaterial;
  leaves: THREE.MeshStandardMaterial;
  grass: THREE.MeshStandardMaterial;
  crop: THREE.MeshStandardMaterial;
  cropHead: THREE.MeshStandardMaterial;
  cropLeaf: THREE.MeshStandardMaterial;
  cropCob: THREE.MeshStandardMaterial;
  mownGrass: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  gravel: THREE.MeshStandardMaterial;
  hazardYellow: THREE.MeshStandardMaterial;
  hazardBlack: THREE.MeshStandardMaterial;
  machineYellow: THREE.MeshStandardMaterial;
  lampGlow: THREE.MeshBasicMaterial;
  marker: THREE.MeshBasicMaterial;
  markerFrame: THREE.MeshBasicMaterial;
  fillWheat: THREE.MeshStandardMaterial;
  fillCorn: THREE.MeshStandardMaterial;
  fillGrass: THREE.MeshStandardMaterial;
  unitBox: THREE.BoxGeometry;
  stalk: THREE.CylinderGeometry;
  head: THREE.ConeGeometry;
  leaf: THREE.ConeGeometry;
  cob: THREE.CylinderGeometry;
  mowCircle: THREE.CircleGeometry;
  bale: THREE.CylinderGeometry;
  treeTrunk: THREE.CylinderGeometry;
  treeCrown: THREE.IcosahedronGeometry;
  grassTuft: THREE.ConeGeometry;
  siloBody: THREE.CylinderGeometry;
  siloRoof: THREE.ConeGeometry;
  particle: THREE.TetrahedronGeometry;
}

function standard(color: number, roughness = 0.85, metalness = 0): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

export function createAssets(): WorldAssets {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const geo = <T extends THREE.BufferGeometry>(value: T): T => {
    geometries.push(value);
    return value;
  };
  const mat = <T extends THREE.Material>(value: T): T => {
    materials.push(value);
    return value;
  };

  return {
    geometries,
    materials,
    soil: mat(standard(0x5d4630)),
    soilBase: mat(standard(0x6b543a)),
    furrow: mat(standard(0x4a3524)),
    road: mat(standard(0x9b9689)),
    wood: mat(standard(0x9a6b42)),
    woodDark: mat(standard(0x5d3d27)),
    roof: mat(standard(0x8c3f31)),
    metal: mat(standard(0x7c8791, 0.45, 0.6)),
    silo: mat(standard(0xb9c0c4, 0.5, 0.45)),
    silage: mat(standard(0x9aa348, 0.95)),
    glass: mat(new THREE.MeshStandardMaterial({
      color: 0xbfe3ef,
      roughness: 0.12,
      metalness: 0.05,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
      depthWrite: false,
    })),
    trunk: mat(standard(0x6b4a2f)),
    leaves: mat(standard(0x4a7a3c)),
    grass: mat(standard(0x6f9a4b)),
    crop: mat(standard(0xffffff, 0.9)),
    cropHead: mat(standard(0xffffff, 0.85)),
    cropLeaf: mat(new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 0.9, side: THREE.DoubleSide,
    })),
    cropCob: mat(standard(0xffffff, 0.85)),
    mownGrass: mat(new THREE.MeshStandardMaterial({
      color: 0xbdd39a, roughness: 1, side: THREE.DoubleSide,
    })),
    concrete: mat(standard(0xb5b2a6, 0.95)),
    gravel: mat(standard(0xa8a396, 1)),
    hazardYellow: mat(standard(0xf0c33f, 0.7)),
    hazardBlack: mat(standard(0x2d2a25, 0.8)),
    machineYellow: mat(standard(0xe8a92e, 0.65, 0.15)),
    lampGlow: mat(new THREE.MeshBasicMaterial({ color: 0xffdf9a })),
    marker: mat(new THREE.MeshBasicMaterial({
      color: 0x4de3a0, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide,
    })),
    markerFrame: mat(new THREE.MeshBasicMaterial({
      color: 0xffe08a, transparent: true, opacity: 0.85, depthWrite: false,
    })),
    fillWheat: mat(standard(0xc9a74e, 1)),
    fillCorn: mat(standard(0xcfb552, 1)),
    fillGrass: mat(standard(0x7ba44c, 1)),
    unitBox: geo(new THREE.BoxGeometry(1, 1, 1)),
    stalk: geo(new THREE.CylinderGeometry(0.035, 0.055, 1, 5, 1)),
    head: geo(new THREE.ConeGeometry(0.12, 1, 6)),
    leaf: geo(new THREE.ConeGeometry(0.22, 1, 4)),
    cob: geo(new THREE.CylinderGeometry(0.09, 0.12, 1, 6)),
    mowCircle: geo(new THREE.CircleGeometry(1, 24)),
    bale: geo(new THREE.CylinderGeometry(0.42, 0.42, 0.75, 10)),
    treeTrunk: geo(new THREE.CylinderGeometry(0.18, 0.26, 1, 6)),
    treeCrown: geo(new THREE.IcosahedronGeometry(1, 1)),
    grassTuft: geo(new THREE.ConeGeometry(0.14, 1, 4)),
    siloBody: geo(new THREE.CylinderGeometry(1, 1, 1, 16)),
    siloRoof: geo(new THREE.ConeGeometry(1, 1, 16)),
    particle: geo(new THREE.TetrahedronGeometry(1, 0)),
  };
}

export function disposeAssets(assets: WorldAssets): void {
  for (const geometry of assets.geometries) geometry.dispose();
  for (const material of assets.materials) material.dispose();
}
