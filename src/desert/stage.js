import * as THREE from 'three';
import { clamp, smoothstep, rng } from './util.js';

/*
  The sand stage: how some projects open. The set sinks into the dunes, the sand is swept
  bare and the camera rises to look straight down on it; then the project's page takes over
  with no transition, because its background is this same view of the sand, footprints and
  all (assets/img/sand.jpg?v=430d1d1b03). About a second. Coming back (the browser's back button), the
  set rises out of the sand again.
*/

const UP = new THREE.Vector3(0, 1, 0);
const easeIn = (t) => t * t * t;

/* ── dust: grains thrown up wherever something lands or goes under ────── */
export function createDust(max = 1600) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(max * 3), life = new Float32Array(max), size = new Float32Array(max);
  const vel = new Float32Array(max * 3), age = new Float32Array(max), ttl = new Float32Array(max).fill(1);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aLife', new THREE.BufferAttribute(life, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uColor: { value: new THREE.Color('#e6d3b0') }, uScale: { value: 600 } },
    vertexShader: /* glsl */`
      attribute float aLife; attribute float aSize; varying float vA; uniform float uScale;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        vA = aLife;
        gl_PointSize = aSize * uScale / max(-mv.z, 0.1) * (0.55 + 0.45 * aLife);
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; varying float vA;
      void main() {
        vec2 d = gl_PointCoord - 0.5; float r = dot(d, d);
        if (r > 0.25 || vA <= 0.0) discard;
        gl_FragColor = vec4(uColor, vA * (1.0 - r * 4.0) * 0.85);
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 5;
  const r = rng(17);
  let head = 0, alive = 0, sizesDirty = false;
  return {
    points,
    /** a puff of grains at a point, thrown outward and up */
    burst(at, n, { speed = 1.1, up = 1.0, radius = 0.05, grain = 0.016, dir = null } = {}) {
      for (let k = 0; k < n; k++) {
        const i = head; head = (head + 1) % max;
        const a = r() * Math.PI * 2, rr = radius * Math.sqrt(r());
        pos[i * 3] = at.x + Math.cos(a) * rr; pos[i * 3 + 1] = at.y + 0.01; pos[i * 3 + 2] = at.z + Math.sin(a) * rr;
        const sp = speed * (0.35 + r() * 0.65);
        let vx = Math.cos(a) * sp, vz = Math.sin(a) * sp;
        if (dir) { vx = vx * 0.5 + dir.x * sp; vz = vz * 0.5 + dir.z * sp; }
        vel[i * 3] = vx; vel[i * 3 + 1] = up * (0.4 + r() * 0.9); vel[i * 3 + 2] = vz;
        age[i] = 0; ttl[i] = 0.55 + r() * 0.7; life[i] = 1; size[i] = grain * (0.6 + r() * 0.8);
      }
      alive = max; sizesDirty = true;
    },
    update(dt, scale) {
      mat.uniforms.uScale.value = scale;
      if (!alive) return;
      let any = 0;
      for (let i = 0; i < max; i++) {
        if (life[i] <= 0) continue;
        age[i] += dt;
        const k = age[i] / ttl[i];
        if (k >= 1) { life[i] = 0; continue; }
        any++;
        vel[i * 3 + 1] -= 3.2 * dt;
        const drag = Math.exp(-2.4 * dt);
        vel[i * 3] *= drag; vel[i * 3 + 2] *= drag;
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] = Math.max(pos[i * 3 + 1] + vel[i * 3 + 1] * dt, -0.2); pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
        life[i] = 1 - k * k;
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.aLife.needsUpdate = true;
      if (sizesDirty) { geo.attributes.aSize.needsUpdate = true; sizesDirty = false; }
      if (!any) alive = 0;
    },
    dispose() { geo.dispose(); mat.dispose(); },
  };
}

/* ────────────────────────────────────────────────────────────────────── */

export function createStage({ world, camera, view, heightClean, onLeave, onNavigate }) {
  const root = new THREE.Group();
  root.name = 'sand-stage';
  const dust = createDust();
  root.add(dust.points);

  const S = {
    active: false, // the stage owns the scene (from the first sink to the last rise)
    phase: 'idle', // idle | in | on | out
    t: 0, p: null, props: [], gone: false,
    cam: { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), target: new THREE.Vector3() },
  };
  const tall = () => world.L.name === 'tall';

  /* ── the view the camera ends on: straight down on the swept sand. The sand pages use a
        picture of this very view as their background, so keep the two in step. ── */
  function framing() {
    const f = tall() ? { T: new THREE.Vector3(0, 0, -1.05), w: 1.9, h: 2.61 } : { T: new THREE.Vector3(0.12, 0, -0.42), w: 2.9, h: 2.67 };
    f.T.y = heightClean(f.T.x, f.T.z);
    f.rect = { x0: f.T.x - f.w / 2 - 0.35, z0: f.T.z - f.h / 2 - 0.3, w: f.w + 0.7, h: f.h + 0.6 };
    return f;
  }
  function computePose() {
    if (!S.view) return;
    const { T, w, h } = S.view;
    const vf = THREE.MathUtils.degToRad(camera.fov) / 2;
    const asp = view.w / view.h;
    const dist = Math.max((h / 2 + 0.4) / Math.tan(vf), (w / 2 + 0.45) / (Math.tan(vf) * asp));
    const pos = new THREE.Vector3(T.x, T.y + dist * Math.sin(THREE.MathUtils.degToRad(89)), T.z + dist * Math.cos(THREE.MathUtils.degToRad(89)));
    S.cam.pos.copy(pos);
    S.cam.quat.setFromRotationMatrix(new THREE.Matrix4().lookAt(pos, T, UP));
    S.cam.target.copy(T);
  }

  /* ── the props: the set that goes under ──────────────────────────── */
  function gatherProps() {
    const list = [];
    const add = (obj, kind, crate = null) => {
      obj.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(obj);
      list.push({
        obj, kind, crate, box, baseY: crate ? crate.baseY : obj.position.y, baseRot: obj.rotation.clone(),
        depth: box.max.y - (crate ? crate.baseY : obj.position.y) + 0.25, k: 0, dir: 0, delay: 0, tilt: (Math.random() - 0.5) * 0.08,
      });
    };
    add(world.table.root, 'table');
    for (const c of Object.values(world.crates.crates)) add(c.group, 'crate', c);
    add(world.tv.root, 'tv');
    add(world.flag.root, 'flag');
    return list;
  }
  function applyProp(pr) {
    const k = pr.k;
    const e = pr.dir > 0 ? easeIn(k) * 0.85 + k * 0.15 : k;
    const dy = pr.depth * e;
    if (pr.crate) pr.crate.sinkY = dy;
    else pr.obj.position.y = pr.baseY - dy;
    const wob = Math.sin(k * Math.PI) * pr.tilt;
    pr.obj.rotation.set(pr.baseRot.x + wob * 0.5, pr.baseRot.y, pr.baseRot.z + wob);
    pr.obj.visible = k < 0.999;
  }
  function puffBox(cx, cz, hx, hz, n, speed = 1.0) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const at = new THREE.Vector3(cx + Math.cos(a) * hx, 0, cz + Math.sin(a) * hz);
      at.y = heightClean(at.x, at.z);
      dust.burst(at, 3, { speed, up: 0.9, radius: 0.04, grain: 0.02, dir: new THREE.Vector3(Math.cos(a), 0, Math.sin(a)) });
    }
  }
  const puffAround = (box, n, speed) => { const c = box.getCenter(new THREE.Vector3()); puffBox(c.x, c.z, (box.max.x - box.min.x) * 0.45, (box.max.z - box.min.z) * 0.45, n, speed); };

  /* ── open / close ────────────────────────────────────────────────── */
  function open(p) {
    if (S.phase !== 'idle') return;
    S.phase = 'in'; S.active = true; S.t = 0; S.p = p; S.gone = false;
    S.view = framing();
    computePose();
    S.props = gatherProps();
    S.props.forEach((pr, i) => { pr.dir = 1; pr.delay = pr.kind === 'crate' ? 0.16 + i * 0.03 : 0.04 + i * 0.03; pr.puffed = false; });
    // the sweep takes the stones and tufts from the middle, as in the page's picture
    const R = S.view.rect;
    world.flora.bury((x, z) => x > R.x0 && x < R.x0 + R.w && z > R.z0 && z < R.z0 + R.h);
    document.body.classList.add('on-stage');
  }
  function leave(instant = false) {
    if (S.phase !== 'on' && S.phase !== 'in') return;
    S.phase = 'out'; S.t = 0;
    document.body.classList.remove('on-stage');
    // back to a page the browser kept: the set is simply standing again, no second show
    if (instant) { for (const pr of S.props) { pr.k = 0; applyProp(pr); } finish(); return; }
    S.props.forEach((pr, i) => { pr.dir = -1; pr.delay = 0.3 + i * 0.05; pr.puffed = false; });
  }

  /* ── per frame ────────────────────────────────────────────────────── */
  function update(dt) {
    dust.update(dt, (view.h * Math.min(devicePixelRatio, 2)) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)));
    if (S.phase === 'idle') return;
    S.t += dt;
    computePose();
    // the set goes under (or comes back up)
    let propsDone = true;
    for (const pr of S.props) {
      if (S.t < pr.delay) { propsDone = false; continue; }
      const dur = pr.dir > 0 ? 0.6 : 0.9;
      if (!pr.puffed) { pr.puffed = true; puffAround(pr.box, pr.kind === 'table' ? 26 : pr.kind === 'flag' ? 6 : 14, pr.dir > 0 ? 0.9 : 1.2); if (pr.dir < 0) pr.obj.visible = true; }
      pr.k = clamp(pr.k + (pr.dir * dt) / dur, 0, 1);
      applyProp(pr);
      if (pr.dir < 0 && pr.k > 0) propsDone = false;
      if (pr.dir > 0 && pr.k < 1) propsDone = false;
    }
    const sinkProgress = S.props.length ? S.props.reduce((a, pr) => a + pr.k, 0) / S.props.length : 0;
    world.sand.setClean(smoothstep(0.02, 0.85, sinkProgress));
    if (S.phase === 'in' && propsDone) S.phase = 'on';
    // swept, and the camera is overhead (main takes 0.95 s to get there): the page takes over
    if (S.phase === 'on' && !S.gone && S.t > 1.05) { S.gone = true; onNavigate && onNavigate(S.p); }
    if (S.phase === 'out' && propsDone) finish();
  }

  function finish() {
    for (const pr of S.props) { if (pr.crate) pr.crate.sinkY = 0; else pr.obj.position.y = pr.baseY; pr.obj.rotation.copy(pr.baseRot); pr.obj.visible = true; }
    world.sand.setClean(0);
    world.flora.restore();
    const p = S.p;
    S.props = []; S.phase = 'idle'; S.active = false; S.p = null; S.view = null;
    onLeave && onLeave(p);
  }

  return {
    root,
    get active() { return S.active; },
    get phase() { return S.phase; },
    get held() { return null; },
    /** the camera's place on the stage (main blends toward it) */
    get pose() { return S.cam; },
    open, leave, update,
    step() {}, putDown() {},
    orbit() {},
    hits() { return []; },
    setHover() {},
    click() {},
    withPropsAtRest(fn) {
      const saved = S.props.map((pr) => pr.k);
      S.props.forEach((pr) => { pr.k = 0; applyProp(pr); if (pr.crate) pr.obj.position.y = pr.crate.baseY; });
      try { fn(); } finally { S.props.forEach((pr, i) => { pr.k = saved[i]; applyProp(pr); }); }
    },
    relayout() { if (S.active) computePose(); },
    dispose() {
      dust.dispose();
      document.body.classList.remove('on-stage');
    },
  };
}
