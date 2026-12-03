// The ivory arch, sculpted as a signed distance field and meshed with
// surface nets. Plain JS (no three.js) so it can also be baked offline in Node.
//
// Coordinates: metres, y up, sand at y = 0, arch centred on the origin.

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

// ── 3D value noise ──────────────────────────────────────────────────────
function hash3(x, y, z) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}
function vn3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
  const a = hash3(ix, iy, iz), b = hash3(ix + 1, iy, iz), c = hash3(ix, iy + 1, iz), d = hash3(ix + 1, iy + 1, iz);
  const e = hash3(ix, iy, iz + 1), f = hash3(ix + 1, iy, iz + 1), g = hash3(ix, iy + 1, iz + 1), h = hash3(ix + 1, iy + 1, iz + 1);
  const x1 = mix(a, b, ux), x2 = mix(c, d, ux), x3 = mix(e, f, ux), x4 = mix(g, h, ux);
  return mix(mix(x1, x2, uy), mix(x3, x4, uy), uz) * 2 - 1;
}
function fbm3(x, y, z, oct) {
  let s = 0, a = 0.5;
  for (let i = 0; i < oct; i++) { s += a * vn3(x, y, z); x = x * 2.03 + 5.1; y = y * 2.03 - 3.7; z = z * 2.03 + 1.3; a *= 0.5; }
  return s;
}

// ── SDF primitives ──────────────────────────────────────────────────────
const smin = (a, b, k) => { const h = clamp(0.5 + 0.5 * (b - a) / k, 0, 1); return mix(b, a, h) - k * h * (1 - h); };
const smax = (a, b, k) => -smin(-a, -b, k);

function sdRoundBox(px, py, pz, bx, by, bz, r) {
  const qx = Math.abs(px) - bx + r, qy = Math.abs(py) - by + r, qz = Math.abs(pz) - bz + r;
  const ox = Math.max(qx, 0), oy = Math.max(qy, 0), oz = Math.max(qz, 0);
  return Math.hypot(ox, oy, oz) + Math.min(Math.max(qx, Math.max(qy, qz)), 0) - r;
}
// round cone between a and b (radii ra, rb); z squashed so legs are elliptical
function sdLeg(px, py, pz, ax, ay, bx, by, ra, rb, zs) {
  pz *= zs;
  // segment a->b in the xy plane (legs are vertical-ish), with z
  const bax = bx - ax, bay = by - ay;
  const pax = px - ax, pay = py - ay;
  const l2 = bax * bax + bay * bay;
  const t = clamp((pax * bax + pay * bay) / l2, 0, 1);
  const cx = pax - bax * t, cy = pay - bay * t;
  const r = mix(ra, rb, smoothstep(0, 1, t));
  return (Math.hypot(cx, cy, pz) - r) / zs;
}

// ── the bent tusk ───────────────────────────────────────────────────────
// centreline in the xy plane, sampled once (Catmull-Rom), with per-sample
// radii: ry in the plane of the arc, rz across it (wide where it is a table)
const CL = [[-1.26, -0.46], [-1.21, 0.18], [-1.09, 0.6], [-0.82, 0.8], [-0.32, 0.845], [0.3, 0.85], [0.84, 0.8], [1.11, 0.58], [1.21, 0.16], [1.27, -0.46]];
const TUSK = (() => {
  const pts = [];
  const seg = 18;
  for (let i = 0; i < CL.length - 1; i++) {
    const p0 = CL[Math.max(0, i - 1)], p1 = CL[i], p2 = CL[i + 1], p3 = CL[Math.min(CL.length - 1, i + 2)];
    for (let k = 0; k < seg; k++) {
      const t = k / seg, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      pts.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  pts.push(CL[CL.length - 1]);
  // arc length parameter
  const L = [0];
  for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = L[L.length - 1];
  const bump = (t, c, w) => Math.exp(-(((t - c) / w) ** 2));
  return pts.map((p, i) => {
    const t = L[i] / total;
    // thick shoulders, a slimmer crown, tips that taper into the sand; the left side is a touch heavier
    const ry = 0.085 + 0.1 * bump(t, 0.24, 0.13) + 0.088 * bump(t, 0.77, 0.12) + 0.05 * bump(t, 0.5, 0.2) - 0.01 * (t - 0.5);
    const rz = ry * (1.05 + 1.5 * bump(t, 0.5, 0.26));
    return { x: p[0], y: p[1], t, ry, rz };
  });
})();

// angle around the arc (0 at the crown, + toward the left tip) indexes the
// centreline, so each lookup only tests the few segments nearby
const ARC_CY = 0.05;
const PHI = TUSK.map((p) => Math.atan2(-p.x, p.y - ARC_CY));
function nearestIndex(phi) {
  let lo = 0, hi = PHI.length - 1; // PHI decreases along the curve
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (PHI[mid] > phi) lo = mid; else hi = mid; }
  return lo;
}

function sdTuskArch(px, py, pz) {
  const i0 = nearestIndex(Math.atan2(-px, py - ARC_CY));
  let best = 1e9;
  const a0 = Math.max(0, i0 - 9), a1 = Math.min(TUSK.length - 2, i0 + 9);
  for (let i = a0; i <= a1; i++) {
    const a = TUSK[i], b = TUSK[i + 1];
    const sx = b.x - a.x, sy = b.y - a.y;
    const qx = px - a.x, qy = py - a.y;
    const h = clamp((qx * sx + qy * sy) / (sx * sx + sy * sy), 0, 1);
    const dx = qx - sx * h, dy = qy - sy * h;
    const dn = Math.hypot(dx, dy);
    const ry = a.ry + (b.ry - a.ry) * h, rz = a.rz + (b.rz - a.rz) * h;
    const e = Math.hypot(dn / ry, pz / rz);
    const d = (e - 1) * Math.min(ry, rz);
    if (d < best) best = d;
  }
  return best;
}

/** the sculpture: wide, low and a little wild — with a deep, generous top to set things on */
export const ARCH_TOP = 1.0;
export const ARCH_TOP_DEPTH = 0.5;   // half-depth of the slab
export function sdArch(x, y, z) {
  const T = ARCH_TOP;
  const bow = 0.06 * (1 - Math.min(1, (x / 1.75) * (x / 1.75)));
  z -= bow;
  const tilt = -0.006 * x;
  const s01 = clamp(1 - (y + 0.4) / 1.2, 0, 1);
  const splay = x > 0 ? 0.09 * s01 * s01 : -0.03 * s01 * s01;
  const lx = x - splay;
  // a deep crown block; the opening is carved out of it, so the haunches stay heavy
  const taper = 0.24 * Math.pow(smoothstep(T - 0.08, T - 0.56, y), 1.6);
  const crown = sdRoundBox(x + 0.01, y - (T - 0.25) - tilt, z, 1.72 - taper, 0.25, ARCH_TOP_DEPTH, 0.09);
  // legs: the left heavier and planted, the right slimmer and splayed; deep enough to carry the slab
  const legL = sdLeg(lx, y, z, -1.48, -0.55, -1.4, T - 0.27, 0.3, 0.19, 0.64);
  const legR = sdLeg(lx, y, z, 1.52, -0.55, 1.4, T - 0.27, 0.265, 0.175, 0.68);
  let d = smin(crown, legL, 0.26);
  d = smin(d, legR, 0.24);
  // a wide, slightly lopsided parabolic opening
  const ox = x + 0.06;
  const yu = (T - 0.15) - 0.5 * Math.pow(Math.abs(ox) / 1.22, 2.15) - tilt;
  const under = (y - yu) / Math.sqrt(1 + Math.pow(0.9 * ox / 1.22, 2));
  d = smax(d, -Math.max(under, Math.abs(ox) - 1.21), 0.07);
  // feet flare where they meet the sand
  d -= 0.045 * (1 - smoothstep(-0.3, 0.1, y)) * smoothstep(1.05, 1.45, Math.abs(x));
  // a broken corner, one chip at the front edge, wind-cut holes in the legs
  d = smax(d, -(sdRoundBox(x - 1.73, y - (T + 0.02), z - 0.47, 0.13, 0.09, 0.12, 0.03)), 0.02);
  d = smax(d, -(Math.hypot(x + 0.36, y - (T - 0.05), z - 0.53) - 0.04), 0.012);
  d = smax(d, -(Math.hypot((x + 1.5) * 1.1, y - 0.3) - 0.05), 0.025);
  d = smax(d, -(Math.hypot(x - 1.36, y - (T - 0.42), (z + 0.05) * 0.0) - 0.028), 0.02);
  // relief: long, low swells; growth ridges on the legs; the top stays calm and flat
  const calm = 1 - 0.9 * smoothstep(T - 0.07, T - 0.01, y) * (1 - smoothstep(ARCH_TOP_DEPTH - 0.08, ARCH_TOP_DEPTH, Math.abs(z)));
  const n1 = fbm3(x * 1.1 + 3.3, y * 1.1, z * 1.1 - 1.1, 2);
  const ridges = Math.sin(y * 26 + n1 * 4 + x * 2) * 0.0018 * smoothstep(0.75, 0.15, y);
  d += (n1 * 0.014 + ridges) * calm;
  return d;
}

/**
 * Surface nets over a regular grid. Returns flat typed arrays.
 * Normals come from the SDF gradient; ao/cavity are baked per vertex.
 */
export function meshArch({ h = 0.014, sdf = sdArch } = {}) {
  const x0 = -2.04, x1 = 2.04, y0 = -0.42, y1 = 1.1, z0 = -0.68, z1 = 0.74;
  const nx = Math.ceil((x1 - x0) / h) + 1, ny = Math.ceil((y1 - y0) / h) + 1, nz = Math.ceil((z1 - z0) / h) + 1;
  const f = new Float32Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) {
    const z = z0 + k * h;
    for (let j = 0; j < ny; j++) {
      const y = y0 + j * h;
      for (let i = 0; i < nx; i++) f[i + nx * (j + ny * k)] = sdf(x0 + i * h, y, z);
    }
  }
  const cx = nx - 1, cy = ny - 1, cz = nz - 1;
  const cellV = new Int32Array(cx * cy * cz).fill(-1);
  const P = [];
  const corner = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const v = new Float32Array(8);
  for (let k = 0; k < cz; k++) for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) {
    let neg = 0;
    for (let c = 0; c < 8; c++) {
      const [a, b, e] = corner[c];
      v[c] = f[(i + a) + nx * ((j + b) + ny * (k + e))];
      if (v[c] < 0) neg++;
    }
    if (neg === 0 || neg === 8) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of edges) {
      if ((v[a] < 0) === (v[b] < 0)) continue;
      const t = v[a] / (v[a] - v[b]);
      const ca = corner[a], cb = corner[b];
      sx += ca[0] + (cb[0] - ca[0]) * t; sy += ca[1] + (cb[1] - ca[1]) * t; sz += ca[2] + (cb[2] - ca[2]) * t;
      n++;
    }
    cellV[i + cx * (j + cy * k)] = P.length / 3;
    P.push(x0 + (i + sx / n) * h, y0 + (j + sy / n) * h, z0 + (k + sz / n) * h);
  }
  const I = [];
  const cell = (i, j, k) => cellV[i + cx * (j + cy * k)];
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) I.push(a, c, b, a, d, c); else I.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < cz; k++) for (let j = 1; j < cy; j++) for (let i = 0; i < cx; i++) {
    const s0 = f[i + nx * (j + ny * k)] < 0, s1 = f[i + 1 + nx * (j + ny * k)] < 0;
    if (s0 === s1) continue;
    quad(cell(i, j - 1, k - 1), cell(i, j, k - 1), cell(i, j, k), cell(i, j - 1, k), s0);
  }
  for (let k = 1; k < cz; k++) for (let j = 0; j < cy; j++) for (let i = 1; i < cx; i++) {
    const s0 = f[i + nx * (j + ny * k)] < 0, s1 = f[i + nx * (j + 1 + ny * k)] < 0;
    if (s0 === s1) continue;
    quad(cell(i - 1, j, k - 1), cell(i - 1, j, k), cell(i, j, k), cell(i, j, k - 1), s0);
  }
  for (let k = 0; k < cz; k++) for (let j = 1; j < cy; j++) for (let i = 1; i < cx; i++) {
    const s0 = f[i + nx * (j + ny * k)] < 0, s1 = f[i + nx * (j + ny * (k + 1))] < 0;
    if (s0 === s1) continue;
    quad(cell(i - 1, j - 1, k), cell(i, j - 1, k), cell(i, j, k), cell(i - 1, j, k), s0);
  }

  const nv = P.length / 3;
  const positions = new Float32Array(P);
  const normals = new Float32Array(nv * 3);
  const ao = new Float32Array(nv);
  const cav = new Float32Array(nv);
  const e = h * 0.5;
  for (let q = 0; q < nv; q++) {
    const x = positions[q * 3], y = positions[q * 3 + 1], z = positions[q * 3 + 2];
    let gx = sdf(x + e, y, z) - sdf(x - e, y, z);
    let gy = sdf(x, y + e, z) - sdf(x, y - e, z);
    let gz = sdf(x, y, z + e) - sdf(x, y, z - e);
    const gl = Math.hypot(gx, gy, gz) || 1;
    gx /= gl; gy /= gl; gz /= gl;
    normals[q * 3] = gx; normals[q * 3 + 1] = gy; normals[q * 3 + 2] = gz;
    // SDF ambient occlusion (Quilez), plus the sand plane
    let occ = 0, sca = 1;
    for (let s = 1; s <= 5; s++) {
      const hd = 0.015 + 0.075 * s;
      const px = x + gx * hd, py = y + gy * hd, pz = z + gz * hd;
      const dd = Math.min(sdf(px, py, pz), py + 0.0);
      occ += (hd - dd) * sca;
      sca *= 0.72;
    }
    ao[q] = clamp(1 - 1.25 * occ, 0, 1) * (0.62 + 0.38 * smoothstep(-0.02, 0.32, y));
    const dc = sdf(x + gx * 0.03, y + gy * 0.03, z + gz * 0.03);
    cav[q] = clamp((0.03 - dc) / 0.03, 0, 1);
  }
  // make sure every triangle faces along the field gradient
  const idx = new Uint32Array(I);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    const ux = positions[b * 3] - positions[a * 3], uy = positions[b * 3 + 1] - positions[a * 3 + 1], uz = positions[b * 3 + 2] - positions[a * 3 + 2];
    const wx = positions[c * 3] - positions[a * 3], wy = positions[c * 3 + 1] - positions[a * 3 + 1], wz = positions[c * 3 + 2] - positions[a * 3 + 2];
    const nx2 = uy * wz - uz * wy, ny2 = uz * wx - ux * wz, nz2 = ux * wy - uy * wx;
    const dot = nx2 * (normals[a * 3] + normals[b * 3] + normals[c * 3]) + ny2 * (normals[a * 3 + 1] + normals[b * 3 + 1] + normals[c * 3 + 1]) + nz2 * (normals[a * 3 + 2] + normals[b * 3 + 2] + normals[c * 3 + 2]);
    if (dot < 0) { idx[t + 1] = c; idx[t + 2] = b; }
  }
  return { positions, normals, ao, cav, indices: idx };
}

/** top surface height of the arch at (x, z), by marching down the field */
export function archTopAt(x, z, sdf = sdArch) {
  let y = 1.3;
  for (let i = 0; i < 64; i++) {
    const d = sdf(x, y, z);
    if (d < 0.0005) break;
    y -= Math.max(d * 0.9, 0.0005);
    if (y < -0.5) return 0;
  }
  return y;
}

/** front surface of the slab at (x, y): z where the field crosses zero, marching out from inside */
export function archFrontAt(x, y, sdf = sdArch) {
  let z = 0;
  for (let i = 0; i < 80; i++) {
    const d = sdf(x, y, z);
    if (d > -0.0005 && d < 0.0005) break;
    z += d < 0 ? Math.max(-d * 0.9, 0.002) : -Math.max(d * 0.5, 0.0005);
    if (z > 1.2) break;
  }
  return z;
}
