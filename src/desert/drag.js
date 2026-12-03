import * as THREE from 'three';
import { clamp } from './util.js';
import { DIM } from './layout.js';
import { createDust } from './stage.js';

/*
  Things that can be pushed about. On the sand: the three crates, the TV and the flag.
  On the table top: the name block and the Parsons plaque. Each is a flat rigid body,
  pulled by the point that was grabbed: pull a crate by its corner and it turns; let go
  and it slides on until the sand (or the stone) stops it; run it into another and that
  one is shoved too. Things standing in the sand lean as they are hauled and rock back
  when they stop; the flag swings on its buried foot. The sand itself is the field's.
*/

// the key carries where the crates stand in the layout itself, so things moved in an older layout
// (before the crates swapped places, say) are not put back over the new one
const KEY = (L) => 'desert:moved:' + L.name + ':' + Object.entries(L.crates).map(([k, c]) => `${k}${c.x},${c.z}`).join(';');
const savedPoses = (L) => { try { return JSON.parse(sessionStorage.getItem(KEY(L)) || '{}'); } catch (e) { return {}; } };

/** the movable things, as the sand field sees them, in the places they were last left */
export function makeMovers(L, obs) {
  const saved = savedPoses(L);
  const C = DIM.crate, sc = C.scale || 1;
  const list = [];
  for (const o of obs) {
    if (o.kind !== 'crate' && o.kind !== 'tv' && o.kind !== 'flag') continue;
    const id = o.kind === 'crate' ? 'crate-' + o.key : o.kind;
    const m = {
      ...o, id,
      bottom: o.kind === 'crate' ? -C.sink * sc : o.kind === 'tv' ? -0.09 : -0.22,
      band: o.kind === 'flag' ? 0.05 : 0.1,
      pit: o.kind === 'crate',
      home: { x: o.x, z: o.z, rot: o.rot },
    };
    const s = saved[id];
    if (s) { m.x = s[0]; m.z = s[1]; m.rot = s[2]; }
    list.push(m);
  }
  return list;
}

/* ── 2D boxes: separating axes ───────────────────────────────────────── */
function axes(b) { const c = Math.cos(b.rot), s = Math.sin(b.rot); return [[c, -s], [s, c]]; }
/** how to push box a out of box b: { nx, nz, depth } along the shallowest axis, or null */
function overlap(a, b) {
  const A = axes(a), B = axes(b);
  const dx = b.x - a.x, dz = b.z - a.z;
  let best = null;
  for (const [ux, uz] of [...A, ...B]) {
    const proj = (box, BX) => box.hx * Math.abs(BX[0][0] * ux + BX[0][1] * uz) + box.hz * Math.abs(BX[1][0] * ux + BX[1][1] * uz);
    const d = dx * ux + dz * uz;
    const o = proj(a, A) + proj(b, B) - Math.abs(d);
    if (o <= 0) return null;
    if (!best || o < best.depth) best = { nx: d > 0 ? -ux : ux, nz: d > 0 ? -uz : uz, depth: o };
  }
  return best;
}

export function createDrag({ world, movers, camera, scene }) {
  const L = world.L, T = DIM.table;
  const heightClean = world.sand.heightClean;
  const field = world.sand.field;
  const dust = createDust(900);
  scene.add(dust.points);
  const C = DIM.crate, sc = C.scale || 1;
  const sink = C.sink * sc;
  const TVY = 0.24, FLAGY = -0.3 * 0.78; // as tv.js and flag.js plant them
  // how deep each sits in the sand, and how far it is lifted while hauled: a crate rides up to
  // skim the surface (a shallow furrow); the flag's pole stays deep and draws a groove like a stick
  const DEPTH = { crate: -sink, tv: -0.09, flag: -0.22 };
  const RIDE = { crate: sink - 0.014, tv: 0.07, flag: 0.1 };

  // ── the bodies ────────────────────────────────────────────────────
  const bodies = [];
  const make = (b) => {
    Object.assign(b, { vx: 0, vz: 0, w: 0, lift: 0, liftV: 0, leanX: 0, leanZ: 0, leanVX: 0, leanVZ: 0, held: false, ax: 0, az: 0, kick: 0 });
    bodies.push(b);
    return b;
  };
  for (const m of movers) {
    const b = make({ ...m, m, ground: true });
    if (m.kind === 'crate') {
      const crate = world.crates.crates[m.key];
      Object.assign(b, { obj: crate.group, crate, mass: 1, tilt: [crate.spec.tiltX, crate.spec.tiltZ], lean: { k: 150, c: 16, v: 0.035, a: 0.004, max: 0.11 } });
    } else if (m.kind === 'tv') {
      Object.assign(b, { obj: world.tv.root, mass: 1.5, tilt: [-0.4, -0.04], lean: { k: 130, c: 15, v: 0.03, a: 0.004, max: 0.09 } });
    } else {
      // the flag: light, tall, planted; it swings rather than tips, and never turns
      Object.assign(b, { obj: world.flag.root, mass: 0.45, tilt: [0, 0], fixedRot: true, lean: { k: 26, c: 2.6, v: 0.16, a: 0.02, max: 0.42 } });
    }
    b.I = (b.mass * (b.hx * b.hx + b.hz * b.hz)) / 3 * 1.7;
  }
  // on the table top, in the table's own space
  const tableSpace = world.table.root;
  const saved = savedPoses(L);
  for (const s of world.table.sliders) {
    const sv = saved[s.id];
    make({ id: s.id, kind: 'slider', obj: s.obj, x: sv ? sv[0] : s.obj.position.x, z: sv ? sv[1] : s.obj.position.z, rot: sv ? sv[2] : s.obj.rotation.y, hx: s.hx, hz: s.hz, mass: 0.6, ground: false, tilt: [0, 0] });
  }
  for (const b of bodies) if (!b.ground) b.I = (b.mass * (b.hx * b.hx + b.hz * b.hz)) / 3;
  const blockers = world.table.blockers; // table-space boxes that do not move
  const legs = [-1, 1].map((s) => ({ x: L.table.x + s * T.legX, z: L.table.z, rot: L.table.rot, hx: T.legW / 2 + 0.02, hz: T.legD / 2 + 0.02 }));
  const slab = { x: L.table.x, z: L.table.z, rot: L.table.rot, hx: T.len / 2, hz: T.depth / 2 };

  /** put each body's 3D object where its body is */
  function place(b) {
    const o = b.obj;
    if (b.ground) {
      const gy = heightClean(b.x, b.z);
      o.position.x = b.x; o.position.z = b.z;
      const c = Math.cos(b.rot), s = Math.sin(b.rot);
      const ux = c * b.leanX - s * b.leanZ, uz = s * b.leanX + c * b.leanZ;
      o.rotation.set(b.tilt[0] + uz, b.fixedRot ? o.rotation.y : b.rot, b.tilt[1] - ux);
      // held, a thing is hauled up to ride the surface; let go, it settles back into the sand
      const rise = b.lift * RIDE[b.kind];
      if (b.kind === 'crate') b.crate.baseY = gy - sink + rise;
      else if (b.kind === 'tv') o.position.y = gy + TVY + rise;
      else o.position.y = gy + FLAGY + rise;
      // the field's view of it
      b.m.x = b.x; b.m.z = b.z; b.m.rot = b.rot;
      b.m.bottom = DEPTH[b.kind] + rise;
    } else {
      o.position.x = b.x; o.position.z = b.z;
      o.position.y = T.top + b.lift * 0.006;
      o.rotation.y = b.rot;
    }
  }
  bodies.forEach(place);

  // ── grabbing ──────────────────────────────────────────────────────
  const grab = { b: null, gx: 0, gz: 0, planeY: 0, tx: 0, tz: 0, ok: false };
  const ray = new THREE.Raycaster(), plane = new THREE.Plane(), hitV = new THREE.Vector3();
  const toTable = new THREE.Matrix4();
  function aimAt(ndc) {
    ray.setFromCamera(ndc, camera);
    plane.set(new THREE.Vector3(0, 1, 0), -grab.planeY);
    if (!ray.ray.intersectPlane(plane, hitV)) return;
    if (!grab.b.ground) { toTable.copy(tableSpace.matrixWorld).invert(); hitV.applyMatrix4(toTable); }
    grab.tx = hitV.x; grab.tz = hitV.z; grab.ok = true;
  }

  // ── stepping ──────────────────────────────────────────────────────
  function stepBody(b, h) {
    const fr = b.ground ? { visc: 3.2, coul: 2.2, aVisc: 4, aCoul: 2.5 } : { visc: 2.2, coul: 1.2, aVisc: 3, aCoul: 2 };
    let fx = 0, fz = 0, tq = 0;
    if (b.held && grab.ok) {
      const c = Math.cos(b.rot), s = Math.sin(b.rot);
      const rx = c * grab.gx + s * grab.gz, rz = -s * grab.gx + c * grab.gz;
      const gx = b.x + rx, gz = b.z + rz;
      const vgx = b.vx + b.w * rz, vgz = b.vz - b.w * rx;
      const k = 85 * b.mass, cdamp = 2 * Math.sqrt(k * b.mass) * 0.85;
      fx = k * (grab.tx - gx) - cdamp * vgx;
      fz = k * (grab.tz - gz) - cdamp * vgz;
      tq = (rz * fx - rx * fz) * 0.6;
    }
    const ax = fx / b.mass, az = fz / b.mass;
    b.vx += ax * h; b.vz += az * h;
    if (!b.fixedRot) b.w += (tq / b.I) * h;
    // the sand (or the stone) holds it back
    const sp = Math.hypot(b.vx, b.vz);
    if (sp > 0) {
      const ns = Math.max(0, sp * Math.exp(-fr.visc * h) - fr.coul * h);
      b.vx *= ns / sp; b.vz *= ns / sp;
    }
    const ws = Math.abs(b.w);
    if (ws > 0) b.w = Math.sign(b.w) * Math.max(0, ws * Math.exp(-fr.aVisc * h) - fr.aCoul * h);
    const vmax = 4;
    const v2 = Math.hypot(b.vx, b.vz);
    if (v2 > vmax) { b.vx *= vmax / v2; b.vz *= vmax / v2; }
    b.x += b.vx * h; b.z += b.vz * h; b.rot += b.w * h;
    b.ax = ax; b.az = az;
  }
  function collide(b) {
    const others = b.ground
      ? [...bodies.filter((o) => o !== b && o.ground), ...legs, ...(b.kind === 'flag' ? [slab] : [])]
      : [...bodies.filter((o) => o !== b && !o.ground), ...blockers];
    for (const o of others) {
      const hit = overlap(b, o);
      if (!hit) continue;
      if (o.mass && !o.held) {
        // shove it: share the overlap by weight, trade momentum along the contact
        const wa = o.mass / (b.mass + o.mass), wb = 1 - wa;
        b.x += hit.nx * hit.depth * wa; b.z += hit.nz * hit.depth * wa;
        o.x -= hit.nx * hit.depth * wb; o.z -= hit.nz * hit.depth * wb;
        const rel = (b.vx - o.vx) * hit.nx + (b.vz - o.vz) * hit.nz;
        if (rel < 0) {
          const j = -(1.15 * rel) / (1 / b.mass + 1 / o.mass);
          b.vx += (j / b.mass) * hit.nx; b.vz += (j / b.mass) * hit.nz;
          o.vx -= (j / o.mass) * hit.nx; o.vz -= (j / o.mass) * hit.nz;
          o.w += (Math.random() - 0.5) * Math.abs(rel) * 0.6;
        }
      } else {
        b.x += hit.nx * hit.depth; b.z += hit.nz * hit.depth;
        const vn = b.vx * hit.nx + b.vz * hit.nz;
        if (vn < 0) { b.vx -= vn * hit.nx * 1.2; b.vz -= vn * hit.nz * 1.2; b.w *= 0.7; }
      }
    }
    // keep it where it can be seen, and on the table if it is a table thing
    if (b.ground) {
      const r = field.rect, mgn = 1.1;
      const nx = clamp(b.x, r.x0 + mgn, r.x0 + r.size - mgn), nz = clamp(b.z, r.z0 + mgn, r.z0 + r.size - mgn);
      if (nx !== b.x) { b.x = nx; b.vx *= -0.3; }
      if (nz !== b.z) { b.z = nz; b.vz *= -0.3; }
    } else {
      const c = Math.abs(Math.cos(b.rot)), s = Math.abs(Math.sin(b.rot));
      const ex = c * b.hx + s * b.hz, ez = s * b.hx + c * b.hz;
      const nx = clamp(b.x, -T.len / 2 + ex + 0.02, T.len / 2 - ex - 0.02), nz = clamp(b.z, -T.depth / 2 + ez + 0.02, T.depth / 2 - ez - 0.02);
      if (nx !== b.x) { b.x = nx; b.vx *= -0.25; }
      if (nz !== b.z) { b.z = nz; b.vz *= -0.25; }
    }
  }

  let emitAcc = 0;
  function update(dt) {
    // the sand stage owns the set while it is out
    if (world.stage && world.stage.active) return;
    const h = dt / 4;
    for (let s = 0; s < 4; s++) {
      for (const b of bodies) {
        const awake = b.held || Math.abs(b.vx) + Math.abs(b.vz) + Math.abs(b.w) > 1e-4;
        if (!awake) continue;
        stepBody(b, h);
        collide(b);
      }
    }
    for (const b of bodies) {
      // lifted a little while held, settling back when let go
      const lt = b.held ? 1 : 0;
      b.liftV += (120 * (lt - b.lift) - 18 * b.liftV) * dt; b.lift += b.liftV * dt;
      if (b.ground) {
        // lean into the haul and against the jerk, on a spring, so it rocks when it stops
        const P = b.lean;
        let tx = b.vx * P.v - b.ax * P.a, tz = b.vz * P.v - b.az * P.a;
        const tl = Math.hypot(tx, tz);
        if (tl > P.max) { tx *= P.max / tl; tz *= P.max / tl; }
        b.leanVX += (P.k * (tx - b.leanX) - P.c * b.leanVX) * dt; b.leanX += b.leanVX * dt;
        b.leanVZ += (P.k * (tz - b.leanZ) - P.c * b.leanVZ) * dt; b.leanZ += b.leanVZ * dt;
        // grains thrown off the leading edge
        const sp = Math.hypot(b.vx, b.vz);
        if (sp > 0.22) {
          emitAcc += sp * dt * (b.kind === 'flag' ? 14 : 34);
          const dx = b.vx / sp, dz = b.vz / sp;
          const reach = b.kind === 'flag' ? 0.04 : Math.abs(dx * Math.cos(b.rot) - dz * Math.sin(b.rot)) * b.hx + Math.abs(dx * Math.sin(b.rot) + dz * Math.cos(b.rot)) * b.hz;
          while (emitAcc >= 1) {
            emitAcc -= 1;
            const side = (Math.random() - 0.5) * 2 * (b.kind === 'flag' ? 0.03 : Math.max(b.hx, b.hz) * 0.9);
            const at = new THREE.Vector3(b.x + dx * reach - dz * side, 0, b.z + dz * reach + dx * side);
            at.y = heightClean(at.x, at.z) + field.heightAt(at.x, at.z);
            dust.burst(at, 1, { speed: sp * 0.7, up: 0.6 + sp * 0.3, radius: 0.02, grain: 0.014, dir: new THREE.Vector3(dx, 0, dz) });
          }
        }
        // set down: a puff where it lands
        if (b.wasHeld && !b.held && b.lift < 0.15 && !b.thud) {
          b.thud = true;
          for (let i = 0; i < 14; i++) {
            const a = (i / 14) * Math.PI * 2;
            const at = new THREE.Vector3(b.x + Math.cos(a) * (b.hx + 0.03), 0, b.z + Math.sin(a) * (b.hz + 0.03));
            at.y = heightClean(at.x, at.z);
            dust.burst(at, 2, { speed: 0.5, up: 0.4, radius: 0.02, grain: 0.012, dir: new THREE.Vector3(Math.cos(a), 0, Math.sin(a)) });
          }
        }
        if (b.held) { b.wasHeld = true; b.thud = false; }
      }
      place(b);
      // tufts and stones it runs over end up under its foot
      if (b.ground && b.held) world.flora.bury((x, z) => {
        const dx = x - b.x, dz = z - b.z, c = Math.cos(b.rot), s = Math.sin(b.rot);
        return Math.abs(c * dx - s * dz) < b.hx + 0.06 && Math.abs(s * dx + c * dz) < b.hz + 0.06;
      }, 'drag');
    }
    // the crates' open tops follow them
    world.sand.setHoles(bodies.filter((b) => b.kind === 'crate').map((b) => ({ x: b.x, z: b.z, rot: b.rot, hx: (C.w / 2 - C.slat * 1.4) * sc, hz: (C.d / 2 - C.slat * 1.4) * sc })));
    dust.update(dt, (innerHeight * Math.min(devicePixelRatio, 2)) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)));
  }

  function save() {
    try {
      const out = savedPoses(L);
      for (const b of bodies) out[b.id] = [+b.x.toFixed(4), +b.z.toFixed(4), +b.rot.toFixed(4)];
      sessionStorage.setItem(KEY(L), JSON.stringify(out));
    } catch (e) { /* private mode */ }
  }

  const byId = Object.fromEntries(bodies.map((b) => [b.id, b]));
  return {
    byId,
    get holding() { return grab.b; },
    /** start pulling body b by the point p (world) */
    begin(b, p, ndc) {
      if (!b) return;
      grab.b = b; b.held = true; grab.ok = false;
      let lx = p.x, lz = p.z;
      if (!b.ground) { toTable.copy(tableSpace.matrixWorld).invert(); const q = p.clone().applyMatrix4(toTable); lx = q.x; lz = q.z; }
      const dx = lx - b.x, dz = lz - b.z, c = Math.cos(b.rot), s = Math.sin(b.rot);
      grab.gx = b.fixedRot ? 0 : clamp(c * dx - s * dz, -b.hx, b.hx);
      grab.gz = b.fixedRot ? 0 : clamp(s * dx + c * dz, -b.hz, b.hz);
      grab.planeY = p.y;
      aimAt(ndc);
    },
    aim(ndc) { if (grab.b) aimAt(ndc); },
    end() {
      if (!grab.b) return;
      grab.b.held = false; grab.b = null; grab.ok = false;
      save();
    },
    update,
    dispose() { dust.dispose(); scene.remove(dust.points); },
  };
}
