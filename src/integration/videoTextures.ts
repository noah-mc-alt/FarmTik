/**
 * Boss-owned procedural textures derived from the reference video. Every map is
 * drawn into a canvas at runtime — no downloaded textures or external assets.
 */
import * as THREE from 'three';

function canvas(size: number): { el: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const el = document.createElement('canvas');
  el.width = size;
  el.height = size;
  const ctx = el.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D ist für die FarmTik-Texturen nicht verfügbar');
  return { el, ctx };
}

function texture(
  el: HTMLCanvasElement,
  repeatX: number,
  repeatY: number,
  colorSpace: THREE.ColorSpace = THREE.SRGBColorSpace
): THREE.CanvasTexture {
  const value = new THREE.CanvasTexture(el);
  value.wrapS = THREE.RepeatWrapping;
  value.wrapT = THREE.RepeatWrapping;
  value.repeat.set(repeatX, repeatY);
  value.colorSpace = colorSpace;
  value.anisotropy = 4;
  return value;
}

function speckle(ctx: CanvasRenderingContext2D, size: number, count: number, colors: string[]): void {
  for (let i = 0; i < count; i += 1) {
    ctx.fillStyle = colors[i % colors.length] ?? colors[0] ?? '#ffffff';
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 0.5 + Math.random() * 1.6;
    ctx.fillRect(x, y, r, r);
  }
}

/** Bright lime meadow with mowing stripes, as seen in the stream. */
export function grassTexture(): THREE.CanvasTexture {
  const { el, ctx } = canvas(256);
  ctx.fillStyle = '#8bd742';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    ctx.fillStyle = (y / 32) % 2 === 0 ? '#93dd48' : '#7dcc39';
    ctx.fillRect(0, y, 256, 16);
  }
  for (let i = 0; i < 34; i += 1) {
    ctx.fillStyle = i % 2 ? 'rgba(70,125,40,0.16)' : 'rgba(190,235,110,0.14)';
    ctx.beginPath();
    ctx.ellipse(Math.random() * 256, Math.random() * 256, 8 + Math.random() * 22, 5 + Math.random() * 14, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  speckle(ctx, 256, 1400, ['#a2e256', '#78c432', '#b6e86b']);
  return texture(el, 18, 18);
}

/** Golden ripe grain in tight parallel rows on tilled brown soil. */
export function cropTexture(): THREE.CanvasTexture {
  const { el, ctx } = canvas(256);
  ctx.fillStyle = '#8a6a3a';
  ctx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 8) {
    ctx.fillStyle = x % 16 === 0 ? '#f3cc45' : '#e3b733';
    ctx.fillRect(x + 1, 0, 5, 256);
    ctx.fillStyle = 'rgba(255,238,150,0.55)';
    ctx.fillRect(x + 2, 0, 1, 256);
  }
  speckle(ctx, 256, 900, ['#ffe07a', '#c99a2c', '#f7d662']);
  return texture(el, 1, 1);
}

/** Dark cultivated earth with plough furrows. */
export function soilTexture(): THREE.CanvasTexture {
  const { el, ctx } = canvas(256);
  ctx.fillStyle = '#6b4a2c';
  ctx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 16) {
    ctx.fillStyle = '#4c321f';
    ctx.fillRect(x, 0, 7, 256);
    ctx.fillStyle = '#8a6339';
    ctx.fillRect(x + 7, 0, 3, 256);
  }
  speckle(ctx, 256, 1200, ['#5d4027', '#7d5835', '#3f2b1b']);
  return texture(el, 2, 2);
}

/** Workyard: packed dirt, gravel and tyre tracks around the buildings. */
export function yardTexture(): THREE.CanvasTexture {
  const { el, ctx } = canvas(256);
  ctx.fillStyle = '#b7a480';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 26; i += 1) {
    ctx.fillStyle = i % 2 ? 'rgba(110,92,63,0.18)' : 'rgba(223,207,170,0.22)';
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    ctx.beginPath();
    ctx.ellipse(x, y, 14 + Math.random() * 26, 8 + Math.random() * 18, Math.random() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const x of [58, 74, 186, 202]) {
    ctx.fillStyle = 'rgba(72,58,40,0.22)';
    ctx.fillRect(x, 0, 6, 256);
  }
  speckle(ctx, 256, 3200, ['#9c8a66', '#d6c69f', '#8e7d5d', '#e3d6b3']);
  return texture(el, 5, 3);
}

/** Pale gravel lane. */
export function roadTexture(): THREE.CanvasTexture {
  const { el, ctx } = canvas(256);
  ctx.fillStyle = '#d8c9a4';
  ctx.fillRect(0, 0, 256, 256);
  speckle(ctx, 256, 2600, ['#c9b78d', '#e8dcbb', '#bda87c', '#efe4c6']);
  return texture(el, 4, 4);
}

/** Red corrugated barn roof. */
export function roofTexture(): THREE.CanvasTexture {
  const { el, ctx } = canvas(256);
  ctx.fillStyle = '#ad3f2d';
  ctx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 12) {
    ctx.fillStyle = '#8d2f22';
    ctx.fillRect(x, 0, 3, 256);
    ctx.fillStyle = '#c7523c';
    ctx.fillRect(x + 3, 0, 2, 256);
  }
  return texture(el, 2, 2);
}

/** Cream silo concrete with vertical panel seams. */
export function siloTexture(): THREE.CanvasTexture {
  const { el, ctx } = canvas(256);
  ctx.fillStyle = '#ddd6c2';
  ctx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 32) {
    ctx.fillStyle = '#b9b09a';
    ctx.fillRect(x, 0, 2, 256);
    ctx.fillStyle = '#f2ecda';
    ctx.fillRect(x + 2, 0, 4, 256);
  }
  for (let y = 24; y < 256; y += 48) {
    ctx.fillStyle = 'rgba(120,110,90,0.35)';
    ctx.fillRect(0, y, 256, 1);
  }
  return texture(el, 2, 1);
}

/** Pale plaster wall with dark red-brown timber framing. */
export function wallTexture(): THREE.CanvasTexture {
  const { el, ctx } = canvas(256);
  ctx.fillStyle = '#e6d6a6';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#7c3b2d';
  for (const x of [8, 120, 240]) ctx.fillRect(x, 0, 9, 256);
  for (const y of [8, 124, 240]) ctx.fillRect(0, y, 256, 9);
  speckle(ctx, 256, 500, ['#efe1b8', '#d9c693']);
  return texture(el, 1, 1);
}

/** Black-and-white cow hide. */
export function cowTexture(): THREE.CanvasTexture {
  const { el, ctx } = canvas(128);
  ctx.fillStyle = '#f5f2e9';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#1d211f';
  const patches: Array<[number, number, number, number]> = [
    [6, 10, 42, 34], [70, 18, 40, 28], [18, 66, 34, 46], [78, 74, 38, 40],
  ];
  for (const [x, y, w, h] of patches) ctx.fillRect(x, y, w, h);
  return texture(el, 1, 1);
}

export function disposeTextures(maps: THREE.Texture[]): void {
  for (const map of maps) map.dispose();
}
