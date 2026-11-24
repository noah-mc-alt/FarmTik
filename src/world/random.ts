/** Deterministic helpers: no Math.random anywhere in the world module. */

export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Smooth pseudo-noise in [-1, 1], stable across calls. */
export function noise2D(x: number, z: number): number {
  const a = Math.sin(x * 1.7 + z * 0.9) * Math.cos(z * 1.3 - x * 0.4);
  const b = Math.sin(x * 0.31 - z * 0.57) * 0.6;
  return (a + b) / 1.6;
}
