import * as THREE from 'three';
import { sdBox2, smoothstep } from './util.js';

/*
  The live sand around the set. A grid over the middle of the desert holds:
    H   how far the surface sits above or below the bare ground (mounds, pits, berms, trails)
    G   the contact shade round each movable thing (recomputed as it moves)
    D   how disturbed the sand is (0 = churned, no ripples; 1 = wind-combed)
  When something is dragged, its foot carves the sand down to its own bottom, and the sand
  it moves is heaped round its leading edge. Anything steeper than dry sand can stand
  then slides until it is not (the angle of repose), so walls slump and furrows soften.
  The sand material reads the grid as a texture: height in the vertex shader, slope,
  shade and ripples in the fragment shader. What it is shown eases toward the simulated
  sand (SHOW_RATE), so a dragged thing parts the sand smoothly instead of popping it cell
  by cell; the bow wave follows the haul's smoothed speed and heading, not each frame's.
*/

const REPOSE = Math.tan(THREE.MathUtils.degToRad(33));
const SHOW_RATE = 12;   // 1/s: how fast the shown sand catches up with the simulated sand
const HAUL_RATE = 6;    // 1/s: how fast the bow wave follows a change of speed or heading
const toHalf = THREE.DataUtils.toHalfFloat;

export function createSandField({ obs, movers, moundAt, res = 256 }) {
  // a square over everything that can move, with room to move it in
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const o of obs) { x0 = Math.min(x0, o.x); x1 = Math.max(x1, o.x); z0 = Math.min(z0, o.z); z1 = Math.max(z1, o.z); }
  const size = Math.max(x1 - x0, z1 - z0) + 6;
  const rect = { x0: (x0 + x1) / 2 - size / 2, z0: (z0 + z1) / 2 - size / 2, size };
  const cell = size / res, N = res * res;
  const H = new Float32Array(N), G = new Float32Array(N).fill(1), C = new Float32Array(N).fill(1), D = new Float32Array(N).fill(1);
  // what the sand material is shown: eases toward H and D
  const HS = new Float32Array(N), DS = new Float32Array(N).fill(1);
  const solidStatic = new Uint8Array(N), solid = new Uint8Array(N);
  const data = new Uint16Array(N * 4);
  const tex = new THREE.DataTexture(data, res, res, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;

  const cx = (i) => rect.x0 + (i + 0.5) * cell, cz = (j) => rect.z0 + (j + 0.5) * cell;
  const ci = (x) => Math.floor((x - rect.x0) / cell), cj = (z) => Math.floor((z - rect.z0) / cell);
  const clampI = (i) => Math.max(1, Math.min(res - 2, i));
  const local = (m, x, z) => {
    const dx = x - m.x, dz = z - m.z, c = Math.cos(m.rot), s = Math.sin(m.rot);
    return [c * dx - s * dz, s * dx + c * dz];
  };
  const footBox = (m, pad) => {
    const r = Math.hypot(m.hx, m.hz) + pad;
    return [clampI(ci(m.x - r)), clampI(ci(m.x + r)), clampI(cj(m.z - r)), clampI(cj(m.z + r))];
  };

  // ── the starting sand: the mounds everything has gathered, and pits under the crates ──
  const statics = obs.filter((o) => o.kind === 'leg');
  for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) {
    const x = cx(i), z = cz(j), k = j * res + i;
    let h = 0;
    for (const o of statics) h += moundAt(o, x, z);
    for (const m of movers) h += moundAt(m, x, z);
    H[k] = h;
    for (const o of statics) { const [lx, lz] = local(o, x, z); if (sdBox2(lx, lz, o.hx, o.hz) < 0) solidStatic[k] = 1; }
  }
  for (const m of movers) {
    if (!m.pit) continue;
    const [a, b, c, d] = footBox(m, 0);
    for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) {
      const [lx, lz] = local(m, cx(i), cz(j));
      if (sdBox2(lx, lz, m.hx, m.hz) < 0) H[j * res + i] = m.bottom;
    }
  }

  // ── dirty bookkeeping ──────────────────────────────────────────────
  const dirty = { i0: res, i1: -1, j0: res, j1: -1 };
  const markDirty = (i0, i1, j0, j1) => { dirty.i0 = Math.min(dirty.i0, i0); dirty.i1 = Math.max(dirty.i1, i1); dirty.j0 = Math.min(dirty.j0, j0); dirty.j1 = Math.max(dirty.j1, j1); };
  const relax = { i0: res, i1: -1, j0: res, j1: -1, t: 0 };
  const markRelax = (i0, i1, j0, j1) => { relax.i0 = Math.min(relax.i0, i0); relax.i1 = Math.max(relax.i1, i1); relax.j0 = Math.min(relax.j0, j0); relax.j1 = Math.max(relax.j1, j1); relax.t = 1.6; };

  function shade(i0, i1, j0, j1) {
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = cx(i), z = cz(j), k = j * res + i;
      let g = 1, c = 1;
      for (const m of movers) {
        if (Math.abs(x - m.x) > 1.6 || Math.abs(z - m.z) > 1.6) continue;
        const [lx, lz] = local(m, x, z);
        const d = sdBox2(lx, lz, m.hx, m.hz);
        g *= 1 - m.ao * Math.exp(-Math.max(d, 0) / m.aoW);
        if (m.clear) c *= smoothstep(0, m.clear, d);
      }
      G[k] = g; C[k] = c;
    }
  }
  function write(i0, i1, j0, j1) {
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * res + i, o = k * 4;
      data[o] = toHalf(HS[k]); data[o + 1] = toHalf(G[k]); data[o + 2] = toHalf(DS[k] * C[k]); data[o + 3] = 15360; // 1.0
    }
    tex.needsUpdate = true;
  }
  HS.set(H);
  shade(0, res - 1, 0, res - 1);
  write(0, res - 1, 0, res - 1);

  // ── a thing moving through the sand ────────────────────────────────
  /** carve its foot down to its bottom, with walls no steeper than sand can hold;
      heap what it moved round the leading edge, never under something else */
  function plough(m, dirX, dirZ, speed) {
    const band = m.band + Math.min(speed, 2) * 0.04;
    const [a, b, c, d] = footBox(m, band + cell * 2);
    const others = movers.filter((o) => o !== m && Math.abs(o.x - m.x) < 2.2 && Math.abs(o.z - m.z) < 2.2);
    let moved = 0;
    const ring = [];
    let wsum = 0;
    for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) {
      const k = j * res + i;
      if (solidStatic[k]) continue;
      const x = cx(i), z = cz(j);
      let under = false;
      for (const o of others) { const [ox, oz] = local(o, x, z); if (sdBox2(ox, oz, o.hx, o.hz) < 0) { under = true; break; } }
      if (under) continue;
      const [lx, lz] = local(m, x, z);
      const sd = sdBox2(lx, lz, m.hx, m.hz);
      // the cut: flat under the foot, then a slope out from its edge
      const cap = m.bottom + Math.max(0, sd + cell * 0.5) * REPOSE * 1.25;
      if (H[k] > cap) {
        moved += H[k] - cap; H[k] = cap;
        D[k] = Math.min(D[k], sd < 0 ? 0.15 : 0.4);
      } else if (sd > 0 && sd < band) {
        // the bow wave: most of it ahead, some to the sides, little behind
        const nx = x - m.x, nz = z - m.z, nl = Math.hypot(nx, nz) || 1;
        const ahead = (nx * dirX + nz * dirZ) / nl;
        const w = (0.3 + 1.2 * Math.max(0, ahead)) * (1 - sd / band);
        ring.push(k, w); wsum += w;
      }
    }
    if (moved > 0 && wsum > 0) {
      for (let n = 0; n < ring.length; n += 2) {
        const k = ring[n];
        H[k] += moved * (ring[n + 1] / wsum);
        D[k] = Math.min(D[k], 0.35);
      }
    }
    markEase(a, b, c, d);
    markRelax(a - 3, b + 3, c - 3, d + 3);
    return moved;
  }

  /** dry sand slides until no slope is steeper than it can stand */
  function settle(passes) {
    if (relax.t <= 0 || relax.i1 < relax.i0) return;
    const i0 = clampI(relax.i0), i1 = clampI(relax.i1), j0 = clampI(relax.j0), j1 = clampI(relax.j1);
    // what is solid right now: the table legs, and every movable thing where it stands
    for (let j = j0 - 1; j <= j1 + 1; j++) for (let i = i0 - 1; i <= i1 + 1; i++) solid[j * res + i] = solidStatic[j * res + i];
    for (const m of movers) {
      const [a, b, c, d] = footBox(m, 0);
      for (let j = Math.max(c, j0 - 1); j <= Math.min(d, j1 + 1); j++) for (let i = Math.max(a, i0 - 1); i <= Math.min(b, i1 + 1); i++) {
        const [lx, lz] = local(m, cx(i), cz(j));
        if (sdBox2(lx, lz, m.hx, m.hz) < 0) solid[j * res + i] = 1;
      }
    }
    const lim = REPOSE * cell, limD = lim * Math.SQRT2;
    let most = 0;
    const pair = (k, n, L) => {
      if (solid[n]) return;
      const diff = H[k] - H[n];
      if (diff > L) { const t = (diff - L) * 0.16; H[k] -= t; H[n] += t; if (t > most) most = t; D[n] *= 0.99; }
      else if (diff < -L) { const t = (-diff - L) * 0.16; H[k] += t; H[n] -= t; if (t > most) most = t; D[k] *= 0.99; }
    };
    for (let p = 0; p < passes; p++) {
      const flip = p & 1;
      for (let jj = j0; jj <= j1; jj++) {
        const j = flip ? j1 - (jj - j0) : jj;
        for (let ii = i0; ii <= i1; ii++) {
          const i = flip ? i1 - (ii - i0) : ii;
          const k = j * res + i;
          if (solid[k]) continue;
          pair(k, k + 1, lim); pair(k, k + res, lim); pair(k, k + res + 1, limD); pair(k, k + res - 1, limD);
        }
      }
    }
    markEase(i0 - 1, i1 + 1, j0 - 1, j1 + 1);
    if (most < 2e-5) relax.t -= 0.25;
  }

  // ── the shown sand easing toward the simulated sand ─────────────────
  const ease = { i0: res, i1: -1, j0: res, j1: -1 };
  function markEase(i0, i1, j0, j1) { ease.i0 = Math.min(ease.i0, i0); ease.i1 = Math.max(ease.i1, i1); ease.j0 = Math.min(ease.j0, j0); ease.j1 = Math.max(ease.j1, j1); }
  function show(dt) {
    if (ease.i1 < ease.i0) return;
    const i0 = clampI(ease.i0) - 1, i1 = clampI(ease.i1) + 1, j0 = clampI(ease.j0) - 1, j1 = clampI(ease.j1) + 1;
    const a = 1 - Math.exp(-SHOW_RATE * dt);
    let most = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * res + i;
      const dh = H[k] - HS[k], dd = D[k] - DS[k];
      HS[k] += dh * a; DS[k] += dd * a;
      most = Math.max(most, Math.abs(dh), Math.abs(dd) * 0.01);
    }
    markDirty(i0, i1, j0, j1);
    // settled: show exactly what is there, and stop
    if (most < 2e-5) {
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * res + i; HS[k] = H[k]; DS[k] = D[k]; }
      ease.i0 = ease.j0 = res; ease.i1 = ease.j1 = -1;
    }
  }

  const last = new Map();
  return {
    tex, rect, res, cell,
    /** after the movers have moved: carve, slump, shade, upload */
    update(dt) {
      for (const m of movers) {
        const prev = last.get(m);
        const moved = !prev || Math.abs(prev.x - m.x) > 1e-5 || Math.abs(prev.z - m.z) > 1e-5 || Math.abs(prev.rot - m.rot) > 1e-5 || Math.abs(prev.bottom - m.bottom) > 1e-5;
        if (!moved) { if (prev) prev.haul = null; continue; }
        if (prev) {
          // the haul, smoothed: a hand on a mouse is never steady, the sand should not show it
          const dx = m.x - prev.x, dz = m.z - prev.z;
          const vx = dx / Math.max(dt, 1e-3), vz = dz / Math.max(dt, 1e-3);
          const h0 = prev.haul, follow = 1 - Math.exp(-HAUL_RATE * dt);
          const haul = h0 ? { vx: h0.vx + (vx - h0.vx) * follow, vz: h0.vz + (vz - h0.vz) * follow } : { vx, vz };
          const l = Math.hypot(haul.vx, haul.vz);
          m.ploughed = plough(m, l > 1e-6 ? haul.vx / l : 0, l > 1e-6 ? haul.vz / l : 0, l);
          m._haul = haul;
          // shade where it was and where it is
          const pad = Math.max(m.aoW * 5, m.clear || 0) + 0.15;
          const [a, b, c, d] = footBox(prev, pad), [e, f, g, h] = footBox(m, pad);
          const box = [Math.min(a, e), Math.max(b, f), Math.min(c, g), Math.max(d, h)];
          shade(...box);
          markDirty(...box);
        }
        last.set(m, { x: m.x, z: m.z, rot: m.rot, hx: m.hx, hz: m.hz, bottom: m.bottom, haul: m._haul || null });
      }
      if (relax.t > 0) { settle(4); relax.t -= dt; if (relax.t <= 0) { relax.i0 = relax.j0 = res; relax.i1 = relax.j1 = -1; } }
      show(dt);
      if (dirty.i1 >= dirty.i0) {
        write(clampI(dirty.i0) - 1, clampI(dirty.i1) + 1, clampI(dirty.j0) - 1, clampI(dirty.j1) + 1);
        dirty.i0 = dirty.j0 = res; dirty.i1 = dirty.j1 = -1;
      }
    },
    /** the surface height offset at a point (for setting things down on it) */
    heightAt(x, z) {
      const i = ci(x), j = cj(z);
      if (i < 0 || j < 0 || i >= res || j >= res) return 0;
      return HS[j * res + i];
    },
    inside(x, z, margin = 0) {
      return x > rect.x0 + margin && x < rect.x0 + rect.size - margin && z > rect.z0 + margin && z < rect.z0 + rect.size - margin;
    },
    dispose() { tex.dispose(); },
  };
}
