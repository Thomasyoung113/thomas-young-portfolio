import * as THREE from 'three';

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => clamp((v - a) / (b - a), 0, 1);
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
export const easeInOutSine = (t) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(t, 0, 1));
export const easeOutQuint = (t) => 1 - Math.pow(1 - t, 5);
export const easeInOutQuint = (t) => (t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.pow(-2 * t + 2, 5) / 2);

// frame-rate independent exponential smoothing toward a target
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));

/** Critically-damped-ish spring for a scalar. Call step(dt) each frame. */
export class Spring {
  constructor(value = 0, stiffness = 170, damping = 22) {
    this.value = value; this.target = value; this.v = 0;
    this.k = stiffness; this.c = damping;
  }
  step(dt) {
    // semi-implicit Euler, sub-stepped for stability at low frame rates
    const n = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      const a = this.k * (this.target - this.value) - this.c * this.v;
      this.v += a * h;
      this.value += this.v * h;
    }
    return this.value;
  }
  snap(v) { this.value = this.target = v; this.v = 0; }
  get settled() { return Math.abs(this.target - this.value) < 1e-4 && Math.abs(this.v) < 1e-3; }
}

// ── deterministic noise ────────────────────────────────────────────────
function hash2(ix, iy) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
export function vnoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy) * 2 - 1;
}
export function fbm(x, y, oct = 4) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x * f + i * 17.3, y * f - i * 9.1); f *= 2.03; a *= 0.5; }
  return s;
}
export function rng(seed = 1) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// signed distance to an axis-aligned box centred at origin (2D)
export function sdBox2(px, pz, hx, hz) {
  const dx = Math.abs(px) - hx, dz = Math.abs(pz) - hz;
  const ox = Math.max(dx, 0), oz = Math.max(dz, 0);
  return Math.hypot(ox, oz) + Math.min(Math.max(dx, dz), 0);
}

// ── canvas & textures ──────────────────────────────────────────────────
export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image failed: ' + src));
    img.src = src;
  });
}

/** draw an image "object-fit: cover" into a rect */
export function drawCover(ctx, img, x, y, w, h, fx = 0.5, fy = 0.5) {
  const ir = img.width / img.height, r = w / h;
  let sw, sh;
  if (ir > r) { sh = img.height; sw = sh * r; } else { sw = img.width; sh = sw / r; }
  const sx = (img.width - sw) * fx, sy = (img.height - sh) * fy;
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

export function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function canvasTexture(canvas, { srgb = true, aniso = 8, repeat = false, mipmaps = true } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  t.generateMipmaps = mipmaps;
  t.minFilter = mipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

/**
 * Turn a grayscale height canvas (white = high) into a tangent-space normal map.
 * strength scales the slope; blur is applied by the caller if needed.
 */
export function heightCanvasToNormal(src, strength = 2.0) {
  const w = src.width, h = src.height;
  const sctx = src.getContext('2d');
  const data = sctx.getImageData(0, 0, w, h).data;
  const H = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) H[i] = data[i * 4] / 255;
  const [c, ctx] = makeCanvas(w, h);
  const out = ctx.createImageData(w, h);
  const od = out.data;
  // the same central differences, wrapping at the edges, without a closure or a hypot per pixel (it runs at startup)
  for (let y = 0; y < h; y++) {
    const row = y * w, up = (y === 0 ? h - 1 : y - 1) * w, dn = (y === h - 1 ? 0 : y + 1) * w;
    for (let x = 0; x < w; x++) {
      const xl = x === 0 ? w - 1 : x - 1, xr = x === w - 1 ? 0 : x + 1;
      const dx = (H[row + xr] - H[row + xl]) * strength;
      const dy = (H[dn + x] - H[up + x]) * strength;
      const inv = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const o = (row + x) * 4;
      od[o] = (-dx * inv * 0.5 + 0.5) * 255;
      od[o + 1] = (dy * inv * 0.5 + 0.5) * 255;
      od[o + 2] = (inv * 0.5 + 0.5) * 255;
      od[o + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
  return c;
}

/** Fill a canvas with fine monochrome noise (for grain / roughness variation). */
export function noiseCanvas(size, { base = 128, amp = 40, seed = 3, blur = 0 } = {}) {
  const [c, ctx] = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const r = rng(seed);
  for (let i = 0; i < size * size; i++) {
    const v = clamp(base + (r() * 2 - 1) * amp, 0, 255);
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  if (blur) {
    const [c2, ctx2] = makeCanvas(size, size);
    ctx2.filter = `blur(${blur}px)`;
    // draw 3x3 tiled so the blur wraps seamlessly
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) ctx2.drawImage(c, x * size, y * size);
    return c2;
  }
  return c;
}

export const isTouch = () => window.matchMedia('(hover: none), (pointer: coarse)').matches;
export const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
