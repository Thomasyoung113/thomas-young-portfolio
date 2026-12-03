import * as THREE from 'three';
import { fbm, vnoise, smoothstep, sdBox2, rng, clamp } from './util.js';
import { SUN_DIR, SKY } from './sky.js';
import { PAVILION } from './layout.js';
import { createSandField } from './sandfield.js';

const WIND = new THREE.Vector2(0.83, -0.55).normalize(); // blowing toward +x / -z

/* ────────────────────────────────────────────────────────────────────────
   Height field
   ──────────────────────────────────────────────────────────────────────── */

/** gentle ground the objects are placed on (no mounds) */
export function baseHeight(x, z) {
  return 0.085 * fbm(x * 0.2 + 3.1, z * 0.2 - 1.7, 3) + 0.03 * fbm(x * 0.6 - 2.0, z * 0.6 + 5.0, 2) + 0.012 * vnoise(x * 1.3, z * 1.3);
}

// irregular hills scattered through the middle distance, mostly ahead of the camera
const HILLS = (() => {
  const r = rng(91);
  const list = [];
  for (let i = 0; i < 28; i++) {
    const ang = (r() - 0.5) * Math.PI * 1.5;
    const dist = 17 + Math.pow(r(), 0.8) * 85;
    list.push({
      x: Math.sin(ang) * dist * 1.1, z: -Math.cos(ang) * dist - 3,
      rx: 6 + r() * 18, rz: 5 + r() * 12, rot: r() * Math.PI, h: 0.8 + r() * r() * 5.2, sharp: r(),
    });
  }
  return list;
})();
function hills(x, z) {
  let h = 0;
  for (const H of HILLS) {
    const dx = x - H.x, dz = z - H.z;
    const c = Math.cos(H.rot), s = Math.sin(H.rot);
    const u = (c * dx - s * dz) / H.rx, v = (s * dx + c * dz) / H.rz;
    const d2 = u * u + v * v;
    if (d2 > 9) continue;
    const g = Math.exp(-d2);
    // some hills carry a wind-sharpened crest
    h += H.h * (H.sharp > 0.55 ? Math.pow(g, 0.62) * (1 - 0.25 * Math.abs(Math.sin(u * 1.4 + v))) : g);
  }
  return h;
}

function dunes(x, z) {
  const wx = WIND.x, wz = WIND.y;
  let u = x * wx + z * wz;
  const v = -x * wz + z * wx;
  u += 9.0 * fbm(v * 0.014, u * 0.01, 3) + 2.6 * fbm(v * 0.045 + 7.0, u * 0.035, 2);
  const lambda = 46;
  const f = (((u / lambda) % 1) + 1) % 1;
  const k = 0.78; // long windward ramp, short steep slip face
  let p;
  if (f < k) { const t = f / k; p = t * t * (1.6 - 0.6 * t); } else { const t = (1 - f) / (1 - k); p = t * t * (3 - 2 * t); }
  const amp = 4.2 * (0.5 + 0.5 * (fbm(v * 0.01, 4.2, 2) * 0.5 + 0.5));
  return amp * p + 1.1 * fbm(x * 0.025, z * 0.025, 3) + 0.25 * fbm(x * 0.12, z * 0.12, 2);
}

// keep a clear view to the pavilion, and give it a low plateau to stand on
function clearing(x, z, pav = PAVILION) {
  const px = pav.x, pz = pav.z;
  const dPav = Math.hypot(x - px, z - pz);
  const ax = 0, az = 4;
  const t = clamp(((x - ax) * (px - ax) + (z - az) * (pz - az)) / ((px - ax) ** 2 + (pz - az) ** 2), 0, 1);
  const dl = Math.hypot(x - (ax + (px - ax) * t), z - (az + (pz - az) * t));
  const lineMask = 1 - smoothstep(6, 26, dl);
  const pavMask = 1 - smoothstep(26, 60, dPav);
  return { flatten: Math.max(lineMask * 0.82, pavMask), plateau: 1.2 * (1 - smoothstep(22, 52, dPav)) };
}

export function makeHeightField(obs, pav = PAVILION) {
  return function heightAt(x, z) {
    let h = baseHeight(x, z);
    const r = Math.hypot(x * 0.9, z - 0.6);
    const far = smoothstep(7, 30, r);
    const mid = smoothstep(7, 22, r);
    if (mid > 0) {
      const c = clearing(x, z, pav);
      h += mid * hills(x, z) * (1 - c.flatten * 0.75);
      h += far * (dunes(x, z) * (1 - c.flatten) * 0.75 + c.plateau);
    }
    // the pavilion stands on a level plaza; the desert eases into it
    const dPav = Math.hypot(x - pav.x, z - pav.z);
    if (dPav < 75) h += ((pav.y ?? 0) - h) * (1 - smoothstep(46, 75, dPav));
    for (const o of obs) h += moundAt(o, x, z);
    return h;
  };
}

/** the sand an object has heaped round itself (and the wind's tail behind it), at x, z */
export function moundAt(o, x, z) {
  if (!o.mound) return 0;
  const dx = x - o.x, dz = z - o.z;
  if (Math.abs(dx) > 2 || Math.abs(dz) > 2) return 0;
  const c = Math.cos(o.rot), s = Math.sin(o.rot);
  const lx = c * dx - s * dz, lz = s * dx + c * dz;
  const d = sdBox2(lx, lz, o.hx, o.hz);
  const w = o.moundW * (1 + 0.35 * vnoise(x * 5 + o.x, z * 5 - o.z));
  let h = d < 0 ? o.mound : o.mound * Math.exp(-((d / w) ** 2));
  if (o.tail) {
    const along = dx * WIND.x + dz * WIND.y, across = -dx * WIND.y + dz * WIND.x;
    const half = Math.max(o.hx, o.hz) * 0.9;
    if (along > 0 && d > 0) h += o.tail * Math.exp(-along / 0.6) * Math.exp(-((across / half) ** 2)) * smoothstep(0, 0.12, d);
  }
  return h;
}

function buildTerrain(heightAt, { seg, half, warp, cx, cz }) {
  const n = seg + 1;
  const coord = new Float32Array(n);
  const sw = Math.sinh(warp);
  for (let i = 0; i < n; i++) coord[i] = (half * Math.sinh(warp * ((i / seg) * 2 - 1))) / sw;
  const pos = new Float32Array(n * n * 3);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = coord[i] + cx, z = coord[j] + cz, k = (j * n + i) * 3;
      pos[k] = x; pos[k + 1] = heightAt(x, z); pos[k + 2] = z;
    }
  }
  const idx = new Uint32Array(seg * seg * 6);
  let p = 0;
  for (let j = 0; j < seg; j++) {
    for (let i = 0; i < seg; i++) {
      const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
      if ((i + j) & 1) { idx[p++] = a; idx[p++] = c; idx[p++] = b; idx[p++] = b; idx[p++] = c; idx[p++] = d; }
      else { idx[p++] = a; idx[p++] = c; idx[p++] = d; idx[p++] = a; idx[p++] = d; idx[p++] = b; }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/* ────────────────────────────────────────────────────────────────────────
   Baked detail around the set: R height (footprints), G ambient occlusion,
   B ripple mask (0 = disturbed sand), A the same mask from footprints only
   ──────────────────────────────────────────────────────────────────────── */

function footprintsFromPath(steps, seed = 7) {
  const r = rng(seed);
  const pts = [];
  for (let i = 0; i < steps.length - 1; i++) {
    const p0 = steps[Math.max(0, i - 1)], p1 = steps[i], p2 = steps[i + 1], p3 = steps[Math.min(steps.length - 1, i + 2)];
    for (let t = 0; t < 1; t += 0.02) {
      const t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      pts.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  pts.push(steps[steps.length - 1]);
  const prints = [];
  let acc = 0, side = 1;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i][0] - pts[i - 1][0], dz = pts[i][1] - pts[i - 1][1];
    acc += Math.hypot(dx, dz);
    if (acc >= 0.36) {
      acc = 0;
      const ang = Math.atan2(dx, dz);
      const nx = Math.cos(ang), nz = -Math.sin(ang);
      prints.push({ x: pts[i][0] + nx * 0.09 * side, z: pts[i][1] + nz * 0.09 * side, ang: ang + (r() - 0.5) * 0.16 + side * 0.07, side, depth: 0.8 + r() * 0.35, age: r() });
      side = -side;
    }
  }
  return prints;
}

// a shoe sole: rounded heel, narrow waist, broad ball, flat-bottomed with a crisp wall
function footHeight(u, v, side) {
  const L = 0.15;
  const t = clamp(u / L, -1, 1);
  const half = 0.047 + 0.012 * smoothstep(-0.2, 0.55, t) - 0.012 * Math.exp(-(((t + 0.12) / 0.22) ** 2)) - 0.006 * smoothstep(0.7, 1.0, t);
  const vv = v - side * 0.006 * t;
  const s = Math.pow(Math.pow(Math.abs(u / L), 4) + Math.pow(Math.abs(vv / half), 4), 0.25);
  const floor = -0.016 * (1 + 0.35 * smoothstep(0.1, 0.8, t));
  const bowl = floor * (1 - smoothstep(0.82, 1.02, s));
  const rim = 0.003 * Math.exp(-(((s - 1.12) / 0.1) ** 2));
  return { h: bowl + rim, disturb: 1 - smoothstep(1.0, 1.45, s) };
}

function bakeDetail(L, obs, res) {
  const rect = L.detailRect || { x0: -4.6, z0: -3.2, size: 9.2 };
  const N = res * res;
  // A: the ripple mask from footprints alone, for when the objects are gone
  const R = new Float32Array(N), G = new Float32Array(N).fill(1), B = new Float32Array(N).fill(1), A = new Float32Array(N).fill(1);
  const px = rect.size / res;
  const toPix = (v, o) => Math.floor((v - o) / px);

  for (const o of obs) {
    const reach = Math.max(o.hx, o.hz) + 0.8;
    const i0 = clamp(toPix(o.x - reach, rect.x0), 0, res - 1), i1 = clamp(toPix(o.x + reach, rect.x0), 0, res - 1);
    const j0 = clamp(toPix(o.z - reach, rect.z0), 0, res - 1), j1 = clamp(toPix(o.z + reach, rect.z0), 0, res - 1);
    const c = Math.cos(o.rot), s = Math.sin(o.rot);
    for (let j = j0; j <= j1; j++) {
      const z = rect.z0 + (j + 0.5) * px;
      for (let i = i0; i <= i1; i++) {
        const x = rect.x0 + (i + 0.5) * px;
        const dx = x - o.x, dz = z - o.z;
        const lx = c * dx - s * dz, lz = s * dx + c * dz;
        const d = sdBox2(lx, lz, o.hx, o.hz);
        const k = j * res + i;
        if (o.canopy) { G[k] *= 1 - o.canopy * (1 - smoothstep(-0.06, o.canopyW, d)); continue; }
        G[k] *= 1 - o.ao * Math.exp(-Math.max(d, 0) / o.aoW);
        if (o.clear) B[k] *= smoothstep(0.0, o.clear, d);
      }
    }
  }

  for (const f of footprintsFromPath(L.steps)) {
    const reach = 0.26;
    const i0 = clamp(toPix(f.x - reach, rect.x0), 0, res - 1), i1 = clamp(toPix(f.x + reach, rect.x0), 0, res - 1);
    const j0 = clamp(toPix(f.z - reach, rect.z0), 0, res - 1), j1 = clamp(toPix(f.z + reach, rect.z0), 0, res - 1);
    const c = Math.cos(f.ang), s = Math.sin(f.ang);
    for (let j = j0; j <= j1; j++) {
      const z = rect.z0 + (j + 0.5) * px;
      for (let i = i0; i <= i1; i++) {
        const x = rect.x0 + (i + 0.5) * px;
        const dx = x - f.x, dz = z - f.z;
        const u = dx * s + dz * c;
        const v = dx * c - dz * s;
        const { h, disturb } = footHeight(u, v, f.side);
        const k = j * res + i;
        R[k] += h * f.depth * (1 - f.age * 0.35);
        B[k] *= 1 - 0.85 * disturb;
        A[k] *= 1 - 0.85 * disturb;
      }
    }
  }

  const halfData = new Uint16Array(N * 4);
  const toHalf = THREE.DataUtils.toHalfFloat;
  for (let k = 0; k < N; k++) {
    halfData[k * 4] = toHalf(R[k]); halfData[k * 4 + 1] = toHalf(G[k]); halfData[k * 4 + 2] = toHalf(B[k]); halfData[k * 4 + 3] = toHalf(A[k]);
  }
  const tex = new THREE.DataTexture(halfData, res, res, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return { tex, rect };
}

/* ────────────────────────────────────────────────────────────────────────
   Tiling textures: colour grain, micro normal, glints
   ──────────────────────────────────────────────────────────────────────── */

function grainTexture(size = 512) {
  const r = rng(11);
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    data[i * 4] = 128 + (r() - 0.5) * 140;
    data[i * 4 + 1] = 128 + vnoise((i % size) * 0.05, Math.floor(i / size) * 0.05) * 90;
    data[i * 4 + 2] = r() > 0.985 ? 40 : r() > 0.97 ? 120 : 255;
    data[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

// lumpy grain-scale normals: what makes sand read as sand up close
function microNormalTexture(size = 512) {
  const r = rng(77);
  const H = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) H[i] = r();
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let s = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += H[((y + dy + size) % size) * size + ((x + dx + size) % size)];
    out[y * size + x] = s / 9;
  }
  const data = new Uint8Array(size * size * 4);
  const at = (x, y) => out[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * 2.2, dy = (at(x, y + 1) - at(x, y - 1)) * 2.2;
    const nx = -dx, ny = -dy, nz = 1, l = Math.hypot(nx, ny, nz);
    const o = (y * size + x) * 4;
    data[o] = (nx / l * 0.5 + 0.5) * 255; data[o + 1] = (ny / l * 0.5 + 0.5) * 255; data[o + 2] = (nz / l * 0.5 + 0.5) * 255; data[o + 3] = 255;
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

function glintTexture(size = 256) {
  const r = rng(29);
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size * 4; i++) data[i] = r() * 255;
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

/* ────────────────────────────────────────────────────────────────────────
   Material
   ──────────────────────────────────────────────────────────────────────── */

const fragPars = /* glsl */`
uniform sampler2D tGrain, tGlint, tDetail, tMicro;
uniform vec4 uDetailRect;
uniform vec3 uSunW, uHaze;
uniform float uRippleAmp, uGlint, uClean, uHoleOn;
uniform vec4 uHole[3];
uniform vec2 uHoleRot[3];
uniform sampler2D tField;
uniform vec4 uFieldRect;
uniform sampler2D tStage;
uniform vec4 uStageRect, uStageTexel;
uniform vec2 uStage;
varying vec3 vSandW;
float sandGlint = 0.0;
float sandAO = 1.0;

float sh21(vec2 p){ p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
float svn(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(sh21(i), sh21(i+vec2(1,0)), u.x), mix(sh21(i+vec2(0,1)), sh21(i+vec2(1,1)), u.x), u.y); }
const vec2 WIND = vec2(${WIND.x.toFixed(4)}, ${WIND.y.toFixed(4)});
float macroH(vec2 p){ return (svn(p * 0.6) - 0.5) * 0.045 + (svn(p * 1.8 + 3.0) - 0.5) * 0.016 + (svn(p * 4.6 - 1.0) - 0.5) * 0.005; }
float ripPhase(vec2 p){
  float along = dot(p, WIND);
  float warp = svn(p * 0.42) * 3.6 + svn(p * 1.25 + 7.0) * 1.2 + svn(p * 3.1 - 3.0) * 0.25;
  return along * 17.5 + warp * 2.7;
}
// writing pressed into the sand (R), the order it is written in (G), a raised rim (B)
float stageH(vec2 uv){
  vec4 s = texture2D(tStage, uv);
  float vis = 1.0 - smoothstep(uStage.y - 0.03, uStage.y, s.g);
  return (-s.r * vis * 0.005 + s.b * 0.02) * uStage.x;
}
float ripD(float f){
  float a = smoothstep(0.6, 0.78, f);
  float b = smoothstep(0.0, 0.1, f) * (1.0 - smoothstep(0.9, 1.0, f));
  return mix(1.0 / 0.7, -1.0 / 0.3, a) * b;
}
`;

const fragMain = /* glsl */`
  vec2 P = vSandW.xz;
  if (uHoleOn > 0.5) for (int i = 0; i < 3; i++) {
    vec2 d = P - uHole[i].xy;
    vec2 l = vec2(uHoleRot[i].x * d.x - uHoleRot[i].y * d.y, uHoleRot[i].y * d.x + uHoleRot[i].x * d.y);
    if (abs(l.x) < uHole[i].z && abs(l.y) < uHole[i].w) discard;
  }
  vec3 nGeo = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
  vec2 g0 = -nGeo.xz / max(nGeo.y, 0.2);
  float dist = length(cameraPosition - vSandW);

  vec2 duv = (P - uDetailRect.xy) * uDetailRect.z;
  vec4 det = vec4(0.0, 1.0, 1.0, 1.0);
  vec2 gD = vec2(0.0);
  if (duv.x > 0.004 && duv.y > 0.004 && duv.x < 0.996 && duv.y < 0.996) {
    det = texture2D(tDetail, duv);
    float tx = 1.0 / uDetailRect.w;
    float mpt = 1.0 / (uDetailRect.w * uDetailRect.z);
    gD.x = (texture2D(tDetail, duv + vec2(tx, 0.0)).r - texture2D(tDetail, duv - vec2(tx, 0.0)).r) / (2.0 * mpt);
    gD.y = (texture2D(tDetail, duv + vec2(0.0, tx)).r - texture2D(tDetail, duv - vec2(0.0, tx)).r) / (2.0 * mpt);
  }
  // swept clean: no contact shade, ripples back wherever only the objects had stilled them
  det.g = mix(det.g, 1.0, uClean);
  det.b = mix(det.b, det.a, uClean);
  // the live sand: what dragging has heaped, carved and churned, and the shade of things that move
  vec2 fuv = (P - uFieldRect.xy) * uFieldRect.z;
  vec4 fld = vec4(0.0, 1.0, 1.0, 1.0);
  vec2 gF = vec2(0.0);
  if (fuv.x > 0.002 && fuv.y > 0.002 && fuv.x < 0.998 && fuv.y < 0.998) {
    fld = texture2D(tField, fuv);
    float ft = 1.0 / uFieldRect.w;
    float fm = 1.0 / (uFieldRect.w * uFieldRect.z);
    gF.x = (texture2D(tField, fuv + vec2(ft, 0.0)).r - texture2D(tField, fuv - vec2(ft, 0.0)).r) / (2.0 * fm);
    gF.y = (texture2D(tField, fuv + vec2(0.0, ft)).r - texture2D(tField, fuv - vec2(0.0, ft)).r) / (2.0 * fm);
    gF *= 1.0 - uClean;
  }
  fld.g = mix(fld.g, 1.0, uClean);
  fld.b = mix(fld.b, 1.0, uClean);
  det.b *= fld.b;
  sandAO = det.g * fld.g;
  vec2 gS = vec2(0.0);
  float sMask = 0.0;
  // the writing only exists while a stage is on: a uniform test, the same for every pixel, so it costs nothing
  // when off; when on, sampled everywhere in the rect (no per-pixel branch, so the mip choice holds), faded at its border
  if (uStage.x > 0.0001) {
    vec2 suv = (P - uStageRect.xy) / uStageRect.zw;
    float sEdge = smoothstep(0.0, 0.012, min(min(suv.x, suv.y), min(1.0 - suv.x, 1.0 - suv.y)));
    vec2 cuv = clamp(suv, 0.0, 1.0);
    gS.x = (stageH(cuv + vec2(uStageTexel.x, 0.0)) - stageH(cuv - vec2(uStageTexel.x, 0.0))) / (2.0 * uStageTexel.z);
    gS.y = (stageH(cuv + vec2(0.0, uStageTexel.y)) - stageH(cuv - vec2(0.0, uStageTexel.y))) / (2.0 * uStageTexel.w);
    gS *= sEdge;
    vec4 sv = texture2D(tStage, cuv);
    sMask = sv.r * (1.0 - smoothstep(uStage.y - 0.03, uStage.y, sv.g)) * uStage.x * sEdge;
    sandAO *= 1.0 - 0.3 * sMask;
    det.b *= 1.0 - sMask;
  }

  vec2 gM = vec2(0.0);
  if (dist < 40.0) {   // faded to nothing by 40 m: not worked out past there
    float em = 0.035;
    gM = vec2(macroH(P + vec2(em, 0.0)) - macroH(P - vec2(em, 0.0)), macroH(P + vec2(0.0, em)) - macroH(P - vec2(0.0, em))) / (2.0 * em);
    gM *= 1.0 - smoothstep(14.0, 40.0, dist);
  }

  float ph = ripPhase(P);
  float f = fract(ph / 6.28318);
  float fw = fwidth(ph) / 6.28318;
  float ripFade = 1.0 - smoothstep(0.18, 0.45, fw);
  // where the ripples are finer than a pixel they are faded out entirely: their slope, field and crests are not worked out there
  float field = 0.0, crestBreak = 0.0;
  vec2 gR = vec2(0.0);
  if (ripFade > 0.0) {
    float e = 0.006;
    vec2 gph = vec2(ripPhase(P + vec2(e, 0.0)) - ph, ripPhase(P + vec2(0.0, e)) - ph) / e;
    field = smoothstep(0.52, 0.8, svn(P * 0.12 + 4.0)) * smoothstep(0.25, 0.65, svn(P * 0.5 - 2.0));
    crestBreak = smoothstep(0.2, 0.6, svn(P * 2.4 + 9.0));
    float amp = uRippleAmp * det.b * field * crestBreak * ripFade;
    gR = amp * ripD(f) * gph / 6.28318;
  }

  vec2 gT = g0 + gD + gF + gS + gM + gR;
  vec3 nW = normalize(vec3(-gT.x, 1.0, -gT.y));
  vec2 dPx = dFdx(P), dPy = dFdy(P);
  vec2 gMicro = vec2(0.0);
  if (dist < 16.0) {   // faded to nothing by 16 m
    vec3 m1 = textureGrad(tMicro, P * 3.1, dPx * 3.1, dPy * 3.1).xyz * 2.0 - 1.0;
    vec3 m2 = textureGrad(tMicro, P * 0.83 + 0.5, dPx * 0.83, dPy * 0.83).xyz * 2.0 - 1.0;
    gMicro = (m1.xy * 0.16 + m2.xy * 0.08) * (1.0 - smoothstep(4.0, 16.0, dist));
  }
  nW = normalize(nW + vec3(gMicro.x, 0.0, gMicro.y));
  normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);

  vec4 gr1 = texture2D(tGrain, P * 2.37);
  vec4 gr2 = texture2D(tGrain, P * 0.31 + 0.37);
  float streak = svn(vec2(dot(P, WIND) * 0.18, dot(P, vec2(-WIND.y, WIND.x)) * 1.7));
  float var = (gr1.r - 0.5) * 0.07 + (gr2.g - 0.5) * 0.07 + (streak - 0.5) * 0.05;
  diffuseColor.rgb *= 1.0 + var;
  diffuseColor.rgb *= mix(vec3(0.82, 0.78, 0.72), vec3(1.0), gr1.b);
  // pressed sand is a shade darker
  diffuseColor.rgb *= 1.0 - 0.22 * sMask;
  diffuseColor.rgb *= 1.0 - 0.04 * field * crestBreak * smoothstep(0.75, 1.0, f) * ripFade;

  vec3 V = normalize(cameraPosition - vSandW);
  if (uGlint > 0.0 && dist < 14.0) {   // gone by 14 m
    vec4 gl = textureGrad(tGlint, P * 1.02, dPx * 1.02, dPy * 1.02);
    if (gl.a > 0.985) {
      vec3 gn = normalize(vec3(gl.r * 2.0 - 1.0, 1.7, gl.g * 2.0 - 1.0));
      vec3 Hh = normalize(V + uSunW);
      sandGlint = pow(max(dot(gn, Hh), 0.0), 1100.0) * 18.0 * uGlint * (1.0 - smoothstep(6.0, 14.0, dist));
    }
  }
`;

/** how far the objects' mounds lifted each vertex, and how they turned its normal, so the
    sand can be swept back to bare ground (uClean) when the set is cleared away */
function addMoundDelta(geo, heightClean, obs) {
  const pos = geo.attributes.position, n = pos.count;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const o of obs) { x0 = Math.min(x0, o.x); x1 = Math.max(x1, o.x); z0 = Math.min(z0, o.z); z1 = Math.max(z1, o.z); }
  x0 -= 2.3; x1 += 2.3; z0 -= 2.3; z1 += 2.3;
  const dy = new Float32Array(n), dn = new Float32Array(n * 3);
  const flat = new Float32Array(pos.array);
  let any = false;
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    if (x < x0 || x > x1 || z < z0 || z > z1) continue;
    const h0 = heightClean(x, z), d = pos.getY(i) - h0;
    if (Math.abs(d) > 1e-6) { dy[i] = d; flat[i * 3 + 1] = h0; any = true; }
  }
  if (any) {
    const bare = new THREE.BufferGeometry();
    bare.setAttribute('position', new THREE.BufferAttribute(flat, 3));
    bare.setIndex(geo.index);
    bare.computeVertexNormals();
    const a = geo.attributes.normal.array, b = bare.attributes.normal.array;
    for (let i = 0; i < n * 3; i++) dn[i] = a[i] - b[i];
  }
  geo.setAttribute('aMound', new THREE.BufferAttribute(dy, 1));
  geo.setAttribute('aMoundN', new THREE.BufferAttribute(dn, 3));
}

/**
 * movers: the things that can be dragged about (crates, TV, flag), as obstacles with a
 * bottom (how deep their foot sits below the bare ground), a bow-wave band and pit flag.
 * Their mounds, shade and the crates' holes live in the sand field, not in the bake.
 */
export function createSand({ L, obs, quality, movers = [] }) {
  const pav = { ...PAVILION, ...(L.pavilion || {}) };
  const heightAt = makeHeightField(obs, pav);
  const heightClean = makeHeightField([], pav);
  const geo = buildTerrain(heightAt, { seg: quality.terrainSeg, half: 380, warp: 6.6, cx: 0, cz: -1.0 });
  // the geometry is the bare ground; every mound is the field's
  addMoundDelta(geo, heightClean, obs.filter((o) => o.mound));
  const statics = obs.filter((o) => o.kind === 'leg' || o.kind === 'canopy');
  const { tex: detail, rect } = bakeDetail(L, statics, quality.detailRes);
  const field = createSandField({ obs, movers, moundAt, res: quality.fieldRes || 256 });

  const uHole = [0, 1, 2].map(() => new THREE.Vector4(999, 999, 0, 0));
  const uHoleRot = [0, 1, 2].map(() => new THREE.Vector2(1, 0));

  const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#ebdec5'), roughness: 0.94, metalness: 0 });
  const uniforms = {
    tGrain: { value: grainTexture() },
    tGlint: { value: glintTexture() },
    tMicro: { value: microNormalTexture() },
    tDetail: { value: detail },
    uDetailRect: { value: new THREE.Vector4(rect.x0, rect.z0, 1 / rect.size, quality.detailRes) },
    uSunW: { value: SUN_DIR.clone() },
    uHaze: { value: SKY.horizon.clone().multiplyScalar(1.02) },
    uRippleAmp: { value: 0.0042 },
    uGlint: { value: quality.glint ? 1 : 0 },
    uHole: { value: uHole },
    uHoleRot: { value: uHoleRot },
    uClean: { value: 0 },
    uHoleOn: { value: 1 },
    tField: { value: field.tex },
    tStage: { value: null },
    uStageRect: { value: new THREE.Vector4(0, 0, 1, 1) },
    uStageTexel: { value: new THREE.Vector4(1, 1, 1, 1) },
    uStage: { value: new THREE.Vector2(0, 0) },
    uFieldRect: { value: new THREE.Vector4(field.rect.x0, field.rect.z0, 1 / field.rect.size, field.res) },
  };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSandW;\nattribute float aMound;\nattribute vec3 aMoundN;\nuniform float uClean;\nuniform sampler2D tField;\nuniform vec4 uFieldRect;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = normalize(objectNormal - aMoundN);')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec2 fuvV = (position.xz - uFieldRect.xy) * uFieldRect.z;
        float fhV = 0.0;
        if (fuvV.x > 0.0 && fuvV.y > 0.0 && fuvV.x < 1.0 && fuvV.y < 1.0) fhV = texture2D(tField, fuvV).r;
        transformed.y += fhV * (1.0 - uClean) - aMound;`)
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvSandW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    const RE = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + fragPars)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n' + fragMain)
      .replace('#include <lights_fragment_begin>',
        THREE.ShaderChunk.lights_fragment_begin.split(RE).join(RE + '\n reflectedLight.directSpecular += directLight.color * sandGlint;'))
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        reflectedLight.indirectDiffuse *= sandAO;
        reflectedLight.indirectSpecular *= sandAO;
        reflectedLight.directDiffuse *= mix(1.0, sandAO, 0.4);`)
      .replace('#include <opaque_fragment>', `
        float hz = smoothstep(22.0, 300.0, dist);
        outgoingLight = mix(outgoingLight, uHaze, hz * 0.9);
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'desert-sand-v6';

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'sand';
  return {
    mesh, heightAt, heightClean, uniforms, field,
    /** 0: the set's sand, mounds and shade · 1: swept bare (the crates' holes close at once) */
    setClean(v) { uniforms.uClean.value = v; uniforms.uHoleOn.value = v > 0 ? 0 : 1; },
    /** writing in the sand: a texture over a world rect { x0, z0, w, h } (R letters, G order, B rim) */
    setStage(tex, rect) {
      uniforms.tStage.value = tex;
      if (tex && rect) {
        const W = tex.image.width, H = tex.image.height;
        uniforms.uStageRect.value.set(rect.x0, rect.z0, rect.w, rect.h);
        uniforms.uStageTexel.value.set(1 / W, 1 / H, rect.w / W, rect.h / H);
      } else uniforms.uStage.value.set(0, 0);
    },
    /** how much of the writing shows (0..1), and how far it has been written (0..1) */
    setStageAmount(on, reveal) { uniforms.uStage.value.set(on, reveal); },
    /** the open tops of the crates, wherever they stand: [{ x, z, rot, hx, hz }] */
    setHoles(list) {
      for (let i = 0; i < 3; i++) {
        const h = list[i];
        if (h) { uHole[i].set(h.x, h.z, h.hx, h.hz); uHoleRot[i].set(Math.cos(h.rot), Math.sin(h.rot)); } else uHole[i].set(999, 999, 0, 0);
      }
    },
  };
}
