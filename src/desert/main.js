import '../styles/desert.css';
import '../styles/tag.css';
import * as THREE from 'three';
import { createSky, createEnvironment, SUN_DIR } from './sky.js';
import { createSand, baseHeight } from './sand.js';
import { pickLayout, obstacles } from './layout.js';
import { createTableSet } from './table.js';
import { createCrates } from './crates.js';
import { createTV } from './tv.js';
import { createFlag } from './flag.js';
import { createPavilion } from './pavilion-ext.js';
import { createFlora } from './flora.js';
import { createStage } from './stage.js';
import { createAlbumRing } from './album.js';
import { createPages } from './pages.js';
import { createHints } from './hints.js';
import { createTurnPrompt } from './turn.js';
import { createDrag, makeMovers } from './drag.js';
import { createUI } from './ui.js';
import { PROJECTS, LINKS, GROUPS, GROUP_KEYS, STAGES, ALBUM } from './data.js';
import { generateAllProjectArt, generatePortrait, generateAlbumSlides } from './art.js';
import { openBroadcast as openTV, primeFilm } from './hire.js';
import { createSound } from './sound.js';
import { clamp, lerp, damp, smoothstep, easeInOutCubic, easeInOutSine, isTouch, prefersReducedMotion } from './util.js';

const sound = createSound();
const soundBtn = document.getElementById('sound-toggle');
if (soundBtn) {
  const lbl = soundBtn.querySelector('.sound-label');
  sound.onChange((on) => {
    soundBtn.setAttribute('aria-pressed', String(on));
    if (lbl) lbl.textContent = on ? 'Sound on' : 'Sound';
  });
  soundBtn.addEventListener('click', () => { sound.toggle(); });
}
document.addEventListener('keydown', (e) => {
  if (e.key.toLowerCase() !== 'm' || e.metaKey || e.ctrlKey || e.altKey) return;
  const tag = (document.activeElement && document.activeElement.tagName) || '';
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  sound.toggle();
});

const ui = createUI({
  onOverlayChange: (id) => {
    const prev = state.overlay;
    state.overlay = id;
    if (prev === 'hire' && id !== 'hire' && broadcast) {
      broadcast.close();
    }
  },
});
const turn = createTurnPrompt();
const state = { overlay: null, ready: false, navigating: false, atDoor: false };
const body = document.body;

/* ────────────────────────────────────────────────────────────────────────
   Quality & renderer
   ──────────────────────────────────────────────────────────────────────── */
const TOUCH = isTouch();
const SMALL = Math.min(innerWidth, innerHeight) < 700;
const REDUCED = prefersReducedMotion();
// dpr: 1.5 at most (on a Retina screen 2 drew 78% more pixels for a difference hard to see through the sand's grain,
// while the sand's shading is most of the frame); adapt() lowers it further on a GPU that cannot keep up
const Q = TOUCH || SMALL
  ? { dpr: Math.min(devicePixelRatio, 1.5), shadow: 2048, terrainSeg: 260, detailRes: 768, glint: true, archH: 0.02, flora: false }
  : { dpr: Math.min(devicePixelRatio, 1.5), shadow: 4096, terrainSeg: 320, detailRes: 1024, glint: true, archH: 0.0135, flora: true };

const canvas = document.getElementById('gl');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false });
} catch (e) {
  fallback('WebGL is not available in this browser.');
  throw e;
}
renderer.setPixelRatio(Q.dpr);
renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
// the shadow map is redrawn only when tick() asks: every frame while things move, ten times a second when calm
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); fallback('The 3D view was interrupted.'); });

function fallback(msg) {
  document.getElementById('loader')?.classList.add('done');
  body.classList.remove('is-loading', 'is-intro');
  ui.toast(msg + ' Here is the list view.');
  ui.open('work');
}

const scene = new THREE.Scene();
scene.background = new THREE.Color('#f2d9bf');
const camera = new THREE.PerspectiveCamera(44, canvas.clientWidth / canvas.clientHeight, 0.05, 3000);
const sky = createSky();
scene.add(sky.mesh);
scene.environment = createEnvironment(renderer);
scene.environmentIntensity = 0.95;

const sun = new THREE.DirectionalLight(new THREE.Color('#ffd2a1'), 3.3);
sun.castShadow = true;
sun.shadow.mapSize.set(Q.shadow, Q.shadow);
sun.shadow.bias = -0.00025;
sun.shadow.normalBias = 0.018;
sun.shadow.radius = 1.6;
sun.shadow.intensity = 0.8;
scene.add(sun, sun.target);

function fitShadow() {
  // long golden-hour shadows run right and a little back: leave them room
  const box = new THREE.Box3(new THREE.Vector3(-4.4, -0.6, -3.8), new THREE.Vector3(6.2, 2.4, 2.8));
  const c = box.getCenter(new THREE.Vector3());
  sun.position.copy(c).addScaledVector(SUN_DIR, 25);
  sun.target.position.copy(c);
  sun.updateMatrixWorld(); sun.target.updateMatrixWorld();
  const rot = new THREE.Matrix4().extractRotation(new THREE.Matrix4().lookAt(sun.position, sun.target.position, new THREE.Vector3(0, 1, 0)).invert());
  const lb = new THREE.Box3();
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
    lb.expandByPoint(new THREE.Vector3(x, y, z).sub(sun.position).applyMatrix4(rot));
  }
  const sc = sun.shadow.camera;
  sc.left = lb.min.x; sc.right = lb.max.x; sc.bottom = lb.min.y; sc.top = lb.max.y;
  sc.near = Math.max(0.1, -lb.max.z - 1); sc.far = -lb.min.z + 1;
  sc.updateProjectionMatrix();
}
fitShadow();

/* ────────────────────────────────────────────────────────────────────────
   Assets
   ──────────────────────────────────────────────────────────────────────── */
const photos = {}, covers = {}, thumbs = {};
const fonts3d = {};
let parsonsLogo = null;
async function loadAssets() {
  const fontSpecs = ['600 64px Geist', '700 64px Geist', '500 64px Geist', '500 24px "Geist Mono"', '600 24px "Geist Mono"'];
  ui.loader.progress(0.18, 'Sweeping the sand…');
  await Promise.race([Promise.all(fontSpecs.map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 2500))]);
  ui.loader.progress(0.42, 'Carving the desk…');
  const portrait = await generatePortrait();
  photos.portrait = portrait;
  photos.profile = portrait;
  photos.street = portrait;
  const aboutImg = document.getElementById('about-portrait');
  if (aboutImg && portrait.src) aboutImg.src = portrait.src;
  const slideUrls = await generateAlbumSlides();
  for (const item of ALBUM.photos) {
    if (slideUrls[item.src]) item.src = slideUrls[item.src];
  }
  ui.loader.progress(0.68, 'Pressing the records…');
  const art = await generateAllProjectArt();
  Object.assign(covers, art.covers);
  Object.assign(thumbs, art.thumbs);
  ui.setThumbs(art.thumbUrls);
  ui.loader.progress(0.84, 'Warming up the TV…');
}

/* ────────────────────────────────────────────────────────────────────────
   World
   ──────────────────────────────────────────────────────────────────────── */
let world = null;
function loadThumbs() {}
function makeGround(L) {
  const obs = obstacles(L);
  // the crates, the TV and the flag can be dragged about; the sand keeps their marks
  const movers = makeMovers(L, obs);
  return { L, obs, movers, sand: createSand({ L, obs, quality: Q, movers }) };
}
function buildWorld(L, ground = null) {
  const { obs, movers, sand } = ground && ground.L === L ? ground : makeGround(L);
  const table = createTableSet({ photos, layout: L, baseHeight, fonts: fonts3d, logo: parsonsLogo, roleCards: { size: 0.034, padX: 0.034, h: 0.17, step: 0.052, gap: 0.056 } });
  const crates = createCrates({ layout: L, baseHeight, covers, thumbs });
  const tv = createTV({ layout: L, baseHeight });
  const keys = table.keys;
  const flag = createFlag({ layout: L, baseHeight });
  const pavilion = createPavilion({ at: L.pavilion });
  const keepOut = [
    { x: L.table.x, z: L.table.z, r: 1.9 }, { x: L.tv.x, z: L.tv.z, r: 0.9 }, { x: L.flag.x, z: L.flag.z, r: 0.5 },
    ...GROUP_KEYS.map((k) => ({ x: L.crates[k].x, z: L.crates[k].z, r: 0.85 })),
  ];
  const flora = createFlora({ heightAt: sand.heightAt, keepOut, quality: Q });
  const group = new THREE.Group();
  group.add(sand.mesh, table.root, ...GROUP_KEYS.map((k) => crates.crates[k].group), crates.veil, tv.root, flag.root, pavilion.root, flora.group);
  scene.add(group);
  world = { L, sand, table, crates, tv, keys, flag, pavilion, flora, group };
  // some projects open on the sand itself; the album on the table opens in the air
  world.stage = createStage({ world, camera, view, heightClean: sand.heightClean, onLeave: stageLeft, onNavigate: (p) => go(p, { page: true }) });
  group.add(world.stage.root);
  world.album = createAlbumRing({ album: table.album.book, seat: table.album.seat, root: group, camera, view, photos: ALBUM.photos, look: () => rig.lookTarget, quick: true, pace: 1.4 });
  world.drag = createDrag({ world, movers, camera, scene: group });
  // touch: marks on what answers a tap (hover does this for a mouse)
  const hintsEl = document.getElementById('hints');
  hintsEl.textContent = '';
  world.hints = createHints({ el: hintsEl, world, camera, view });
  fitCamera();
}
function disposeWorld() {
  if (!world) return;
  world.stage.dispose();
  world.album.dispose();
  world.drag.dispose();
  world.sand.field.dispose();
  rig.stageCam.t = rig.stageCam.target = 0;
  for (const d of world.crates.discs) if (d.video) { d.video.pause(); d.video.removeAttribute('src'); d.video.load(); }
  world.group.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of mats) {
      for (const k of ['map', 'normalMap', 'roughnessMap', 'bumpMap', 'alphaMap', 'emissiveMap']) if (m[k]) m[k].dispose();
      m.dispose();
    }
  });
  scene.remove(world.group);
  world = null;
}

/* ────────────────────────────────────────────────────────────────────────
   Camera rig: orbit 30° above the set, gaze lifted so the horizon shows,
   mouse-look within a small cone, plus the TV and pavilion fly-ins
   ──────────────────────────────────────────────────────────────────────── */
const view = { w: canvas.clientWidth, h: canvas.clientHeight };
const rig = {
  target: new THREE.Vector3(), el: 30, pitch: 16, az: 0, dist: 7,
  look: { x: 0, y: 0 }, lookTarget: { x: 0, y: 0 },
  intro: { p: 1, speed: 1, active: false, dur: 5.2 },
  focus: { t: 0, target: 0, onArrive: null, arrived: false },
  door: { t: 0, target: 0, arrived: false, from: null },
  // up and over the cleared set, looking down at the prints on the sand
  stageCam: { t: 0, target: 0 },
  // what the visitor adds: drag to turn around the set, scroll to come closer
  user: { az: 0, el: 0, zoom: 1, taz: 0, tel: 0, tzoom: 1 },
};
const USER = { az: 34, elDown: -12, elUp: 10, zoomIn: 0.6, zoomOut: 1.16 };
const tmpV = new THREE.Vector3(), tmpT = new THREE.Vector3();
const X_AXIS = new THREE.Vector3(1, 0, 0), Y_AXIS = new THREE.Vector3(0, 1, 0);

function placeCamera(el, az, dist, target, pitch, yawOff = 0, pitchOff = 0) {
  const e = THREE.MathUtils.degToRad(el), a = THREE.MathUtils.degToRad(az);
  camera.position.set(target.x + dist * Math.sin(a) * Math.cos(e), target.y + dist * Math.sin(e), target.z + dist * Math.cos(a) * Math.cos(e));
  camera.up.set(0, 1, 0);
  camera.lookAt(target);
  // lift the gaze from the subject toward the horizon, then apply mouse-look
  camera.rotateOnWorldAxis(Y_AXIS, THREE.MathUtils.degToRad(yawOff));
  camera.rotateOnAxis(X_AXIS, THREE.MathUtils.degToRad(el - pitch + pitchOff));
}

function fitCamera() {
  const L = world.L;
  camera.fov = L.camera.fov;
  camera.aspect = view.w / view.h;
  camera.updateProjectionMatrix();
  const pts = [];
  // frame what can be seen: each visible mesh's own box, never the invisible hit volumes
  const add = (obj) => {
    obj.updateMatrixWorld(true);
    obj.traverseVisible((m) => {
      if (!m.isMesh || (m.material && m.material.visible === false)) return;
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      const b = m.geometry.boundingBox;
      for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
        const p = new THREE.Vector3(x, y, z).applyMatrix4(m.matrixWorld);
        p.y = Math.max(p.y, -0.05);
        pts.push(p);
      }
    });
  };
  add(world.table.root); for (const k of GROUP_KEYS) add(world.crates.crates[k].group);
  add(world.tv.root); add(world.keys.root); add(world.flag.root);
  const [mx, mt, mb] = L.camera.margin;
  const target = new THREE.Vector3(...L.camera.target);
  const fits = (dist) => {
    placeCamera(L.camera.elevation, L.camera.azimuth, dist, target, L.camera.pitch);
    camera.updateMatrixWorld();
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    for (const p of pts) {
      tmpV.copy(p).project(camera);
      x0 = Math.min(x0, tmpV.x); x1 = Math.max(x1, tmpV.x); y0 = Math.min(y0, tmpV.y); y1 = Math.max(y1, tmpV.y);
    }
    return { ok: x0 >= -mx && x1 <= mx && y1 <= mt && y0 >= -mb, x0, x1, y0, y1 };
  };
  const solve = () => {
    let lo = 2, hi = 40;
    for (let i = 0; i < 28; i++) { const mid = (lo + hi) / 2; if (fits(mid).ok) hi = mid; else lo = mid; }
    return hi;
  };
  let dist = solve();
  // centre the set between the margins, across and up-down, then come as close as it allows
  const yMid = (mt - mb) / 2;
  for (let k = 0; k < 3; k++) {
    const f = fits(dist);
    const cx = (f.x0 + f.x1) / 2, cy = (f.y0 + f.y1) / 2;
    const halfH = dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    target.addScaledVector(right, cx * halfH * camera.aspect * 0.9);
    target.addScaledVector(up, (cy - yMid) * halfH * 0.9);
    dist = solve();
  }
  rig.target.copy(target);
  // the crates' middle, at the height of the albums: where zooming in heads for
  const fp = new THREE.Vector3();
  for (const k of GROUP_KEYS) fp.add(world.crates.crates[k].group.position);
  rig.focusPt = fp.divideScalar(GROUP_KEYS.length).setY(0.55).lerp(target, 0.25);
  rig.el = L.camera.elevation;
  rig.pitch = L.camera.pitch;
  rig.az = L.camera.azimuth;
  rig.dist = dist * (L.camera.zoom || 1);
}

function restPose(outPos, outQuat) {
  const U = rig.user;
  let el = rig.el + U.el, az = rig.az + U.az, dist = rig.dist * U.zoom, pitch = rig.pitch + U.el * 0.6;
  // coming closer drifts the view down toward the crates, so they stay in frame
  const zt = clamp((1 - U.zoom) / (1 - USER.zoomIn), 0, 1);
  let t = tmpT.copy(rig.target);
  if (rig.focusPt) t.lerp(rig.focusPt, zt * 0.65);
  // the mouse only nudges the view (gentler since Oct 2026: 3.5° → 2°, look-up 16° → 9°)
  const yaw = rig.look.x * -2, pitchOff = rig.look.y > 0 ? 9 * smoothstep(0.05, 1, rig.look.y) : rig.look.y * 1.2;
  if (rig.intro.p < 1) {
    const p = rig.intro.p;
    const k = easeInOutCubic(smoothstep(0.08, 1, p));
    el = lerp(5, el, k);
    az = lerp(-24, az, easeInOutSine(p));
    pitch = lerp(1.5, pitch, k);
    dist = lerp(rig.dist * 2.6, rig.dist, easeInOutCubic(smoothstep(0, 0.97, p)));
    t = tmpV.copy(t).add(new THREE.Vector3(0, 0.6 * (1 - k), -0.8 * (1 - k)));
  }
  placeCamera(el, az + rig.look.x * 0.7, dist, t, pitch, yaw, pitchOff);
  outPos.copy(camera.position);
  outQuat.copy(camera.quaternion);
}

function focusPose() {
  const s = world.tv.screenPose();
  const vf = THREE.MathUtils.degToRad(camera.fov) / 2;
  const fill = 0.9;
  const d = Math.max((s.h / 2) / Math.tan(vf) / fill, (s.w / 2) / (Math.tan(vf) * camera.aspect) / fill);
  const pos = s.center.clone().addScaledVector(s.normal, d);
  const m = new THREE.Matrix4().lookAt(pos, s.center, s.up);
  return { pos, quat: new THREE.Quaternion().setFromRotationMatrix(m) };
}

const restP = new THREE.Vector3(), restQ = new THREE.Quaternion();
const bez = (a, b, c, d, t) => {
  const u = 1 - t;
  return new THREE.Vector3().addScaledVector(a, u * u * u).addScaledVector(b, 3 * u * u * t).addScaledVector(c, 3 * u * t * t).addScaledVector(d, t * t * t);
};
function updateCamera(dt) {
  if (rig.intro.active) {
    rig.intro.p = Math.min(1, rig.intro.p + (dt / rig.intro.dur) * rig.intro.speed);
    if (rig.intro.p >= 1) { rig.intro.active = false; endIntro(); }
    if (rig.intro.p > 0.04 && rig.intro.p < 0.48) ui.intro.show(); else ui.intro.hide();
  }
  // hold still while browsing albums or reading an overlay
  const calm = state.overlay || (world && (anyOpen() || world.crates.staged || world.stage.active || world.album.busy));
  const U = rig.user;
  U.az = damp(U.az, U.taz, 7, dt); U.el = damp(U.el, U.tel, 7, dt); U.zoom = damp(U.zoom, U.tzoom, 7, dt);
  const lx = calm ? rig.look.x * 0.0 : rig.lookTarget.x, ly = calm ? Math.min(rig.look.y, 0) * 0.0 : rig.lookTarget.y;
  rig.look.x = damp(rig.look.x, calm ? rig.look.x : lx, 2.0, dt);
  rig.look.y = damp(rig.look.y, calm ? rig.look.y : ly, 2.0, dt);
  restPose(restP, restQ);
  // TV fly-in
  const f = rig.focus;
  f.t = clamp(f.t + (f.target ? 1 / 1.15 : -1 / 0.95) * dt, 0, 1);
  if (f.t > 0) {
    const fp = focusPose();
    const e = easeInOutCubic(f.t);
    camera.position.lerpVectors(restP, fp.pos, e);
    camera.quaternion.slerpQuaternions(restQ, fp.quat, e);
  }
  if (f.target && f.t >= 1 && !f.arrived) { f.arrived = true; f.onArrive && f.onArrive(); }
  if (!f.target && f.t <= 0 && f.arrived) f.arrived = false;
  // the sand stage: rise in an arc and look down on the cleared set
  const SC = rig.stageCam;
  SC.target = world && (world.stage.phase === 'in' || world.stage.phase === 'on') ? 1 : 0;
  SC.t = clamp(SC.t + (SC.target ? 1 / 0.95 : -1 / 1.1) * dt, 0, 1);
  if (SC.t > 0 && world) {
    const sp = world.stage.pose;
    const e = easeInOutCubic(SC.t);
    const top = restP.clone().lerp(sp.pos, 0.5);
    top.y = Math.max(restP.y, sp.pos.y) + 0.8;
    camera.position.copy(bez(restP, restP.clone().lerp(top, 0.7), sp.pos.clone().lerp(top, 0.5), sp.pos, e));
    camera.quaternion.slerpQuaternions(restQ, sp.quat, e);
  }
  // pavilion flight: an arc over the dunes to the front door
  const D = rig.door;
  D.t = clamp(D.t + (D.target ? 1 / 2.4 : -1 / 2.2) * dt, 0, 1);
  if (D.t > 0) {
    const dv = world.pavilion.doorView();
    const e = easeInOutCubic(D.t);
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(restQ);
    const restLook = restP.clone().addScaledVector(fwd, 12);
    const c1 = restP.clone().lerp(dv.eye, 0.28).add(new THREE.Vector3(0, 9, 0));
    const c2 = dv.eye.clone().lerp(restP, 0.22).add(new THREE.Vector3(0, 5, 0));
    camera.position.copy(bez(restP, c1, c2, dv.eye, e));
    const look = restLook.lerp(dv.look, smoothstep(0.0, 0.62, D.t));
    camera.up.set(0, 1, 0);
    camera.lookAt(look);
    if (D.target) camera.rotateOnAxis(Y_AXIS, THREE.MathUtils.degToRad(-rig.look.x * 3 * D.t));
  }
  // the flight is the door: at its end you go straight in (the pavilion's files were fetched as you flew)
  if (D.target && D.t >= 1 && !D.arrived) { D.arrived = true; showDoor(true); }
  if (!D.target && D.arrived) { D.arrived = false; }
  camera.updateMatrixWorld();
}

/* ────────────────────────────────────────────────────────────────────────
   Intro
   ──────────────────────────────────────────────────────────────────────── */
function startIntro(short) {
  rig.intro.p = short ? 0.6 : 0;
  rig.intro.active = true;
  rig.intro.dur = short ? 1.8 : 5.6;
  rig.intro.speed = 1;
  body.classList.add('is-intro');
}
function endIntro() {
  body.classList.remove('is-intro');
  ui.intro.hide();
  state.ready = true;
  try { sessionStorage.setItem('desert:intro', '1'); } catch (e) { /* private mode */ }
  routeAfterIntro();
}
document.getElementById('skip').addEventListener('click', () => { rig.intro.speed = 5; });

/* ────────────────────────────────────────────────────────────────────────
   Door UI (pavilion)
   ──────────────────────────────────────────────────────────────────────── */
const doorEl = document.getElementById('door');
function showDoor(on) {
  state.atDoor = on;
  doorEl.hidden = false;
  requestAnimationFrame(() => doorEl.classList.toggle('on', on));
  if (!on) setTimeout(() => { if (!state.atDoor) doorEl.hidden = true; }, 600);
  body.classList.toggle('at-door', on);
}
/** start fetching the whole pavilion (its stone, its code, every picture in it) the moment you choose to go there */
function prefetchPavilion() {}
function flyToPavilion() {
  if (rig.door.target || state.overlay) return;
  closeAll();
  ui.caption.hide();
  body.classList.add('in-flight');
  rig.door.target = 1;
}
async function enterPavilion() {
  doorEl.classList.remove('entering');
  flyBack();
  ui.open('pavilion-modal');
}
function flyBack() {
  showDoor(false);
  rig.door.target = 0;
  setTimeout(() => body.classList.remove('in-flight'), 2600);
}
doorEl.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-door]');
  if (!b) return;
  if (b.dataset.door === 'back') flyBack();
  if (b.dataset.door === 'enter') { doorEl.classList.add('entering'); enterPavilion(); }
});

/* ────────────────────────────────────────────────────────────────────────
   Pointer + interaction
   ──────────────────────────────────────────────────────────────────────── */
const pointer = { x: -1, y: -1, ndc: new THREE.Vector2(9, 9), inside: false, type: 'mouse', down: false, dx: 0, dy: 0, moved: false, dragging: false, lx: 0, ly: 0 };
const raycaster = new THREE.Raycaster();
// a crate is hauled only by the middle of the face you press; its edges, and the records standing
// up out of it, still click (the crate opens) but a drag there turns the view instead
const grabInv = new THREE.Matrix4(), grabP = new THREE.Vector3();
function grabbable(h) {
  if (!h.crate || !h.point) return true;
  const m = h.crate.hit, p = m.geometry.parameters;
  grabP.copy(h.point).applyMatrix4(grabInv.copy(m.matrixWorld).invert());
  const hx = p.width / 2, hz = p.depth / 2, bottom = -p.height / 2, body = p.height - 0.28;
  const fx = Math.abs(grabP.x) / hx, fz = Math.abs(grabP.z) / hz;
  const fy = (grabP.y - bottom) / body; // 0 at the crate's foot, 1 at its rim
  if (fy > 0.82) return false; // the top: the records, the rim
  // the face it was pressed on is the one the point lies on; the other two must be well inside it
  return fz >= fx ? fx < 0.55 && fy > 0.2 : fz < 0.55 && fy > 0.2;
}
const st = { hover: null, hoverId: '', pressed: null };
const touches = new Map();
let pinch = null;

function setPointer(e) {
  const r = canvas.getBoundingClientRect();
  pointer.x = e.clientX - r.left; pointer.y = e.clientY - r.top;
  pointer.ndc.set((pointer.x / r.width) * 2 - 1, -(pointer.y / r.height) * 2 + 1);
  pointer.type = e.pointerType || 'mouse';
  pointer.inside = true;
  if (pointer.type === 'mouse' && !pointer.dragging) { rig.lookTarget.x = pointer.ndc.x; rig.lookTarget.y = pointer.ndc.y; }
}
/** may the visitor turn and zoom right now? */
function free() {
  return state.ready && !state.overlay && !rig.focus.target && !rig.door.target && rig.door.t === 0 && !state.navigating
    && !(world && (anyOpen() || world.stage.active || world.album.busy)) && rig.stageCam.t === 0;
}
function orbitBy(dx, dy) {
  const U = rig.user;
  U.taz = clamp(U.taz - dx * 0.11, -USER.az, USER.az);
  U.tel = clamp(U.tel + dy * 0.07, USER.elDown, USER.elUp);
}
function zoomBy(f) {
  const U = rig.user;
  U.tzoom = clamp(U.tzoom * f, USER.zoomIn, USER.zoomOut);
}
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch' && touches.has(e.pointerId)) {
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 2 && pinch) {
      const [a, b] = [...touches.values()];
      const dNow = Math.hypot(a.x - b.x, a.y - b.y);
      if (free()) zoomBy(pinch / Math.max(dNow, 1));
      pinch = dNow;
      pointer.moved = true;
      return;
    }
  }
  setPointer(e);
  // a press on something movable needs a firmer pull before it lets go of being a click
  const slop = pointer.type !== 'mouse' ? 10 : st.grab && free() ? 11 : 6;
  if (pointer.down && Math.hypot(e.clientX - pointer.dx, e.clientY - pointer.dy) > slop) {
    pointer.moved = true;
    // with a mouse, pressing on a thing and moving hauls it; a finger has to hold first (below)
    if (!pointer.dragging && st.grab && free() && pointer.type === 'mouse') {
      // pressed on something that can be pushed about: haul it instead of turning the view
      world.drag.begin(st.grab.drag, st.grab.point, pointer.ndc);
      pointer.dragging = 'object';
      body.classList.add('is-grabbing');
    } else if (!pointer.dragging && free()) { pointer.dragging = true; body.classList.add('is-grabbing'); }
  }
  if (pointer.dragging === 'object') world.drag.aim(pointer.ndc);
  else if (pointer.dragging) orbitBy(e.clientX - pointer.lx, e.clientY - pointer.ly);
  else if (pointer.down && pointer.moved && world && world.crates.scrollable) world.crates.scrollBy(e.clientY - pointer.ly);
  else if (pointer.down && pointer.moved && world && world.stage.active) world.stage.orbit(e.clientX - pointer.lx, e.clientY - pointer.ly);
  else if (pointer.down && pointer.moved && world && world.album.isOpen) world.album.spin(e.clientX - pointer.lx);
  pointer.lx = e.clientX; pointer.ly = e.clientY;
});
canvas.addEventListener('pointerdown', (e) => {
  if (!pages.isOpen && state.ready) renderer.setAnimationLoop(tick);   // never left paused under a page that is gone
  if (e.pointerType === 'touch') {
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size === 2) { const [a, b] = [...touches.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); clearTimeout(st.holdT); }
  }
  if (e.button !== undefined && e.button !== 0) return;
  setPointer(e);
  pointer.down = true; pointer.moved = false; pointer.dragging = false;
  pointer.dx = pointer.lx = e.clientX; pointer.dy = pointer.ly = e.clientY;
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  const h = pick();
  if (h && h.key) st.pressed = h.key.kind;
  st.grab = h && h.drag && free() && grabbable(h) ? h : null;
  clearTimeout(st.holdT);
  if (e.pointerType === 'touch' && world) world.hints.touch();
  // touch: a quick swipe turns the view; hold still a moment on something to pick it up
  if (st.grab && pointer.type !== 'mouse') {
    st.holdT = setTimeout(() => {
      if (!pointer.down || pointer.moved || !st.grab || !free() || touches.size > 1) return;
      world.drag.begin(st.grab.drag, st.grab.point, pointer.ndc);
      pointer.dragging = 'object'; pointer.moved = true;
      body.classList.add('is-grabbing');
      if (navigator.vibrate) navigator.vibrate(12);
    }, 320);
  }
});
function endPointer(e) {
  touches.delete(e.pointerId);
  if (touches.size < 2) pinch = null;
}
canvas.addEventListener('pointerup', (e) => {
  clearTimeout(st.holdT);
  endPointer(e);
  setPointer(e);
  const wasDown = pointer.down, moved = pointer.moved;
  pointer.down = false;
  if (pointer.dragging === 'object') world.drag.end();
  if (pointer.dragging) { pointer.dragging = false; body.classList.remove('is-grabbing'); }
  if (world && world.album.isOpen) world.album.release();
  if (world) world.crates.scrollRelease();
  st.grab = null;
  st.pressed = null;
  if (!wasDown || moved || !state.ready || rig.focus.target || rig.door.target) return;
  onClick(pick());
  if (pointer.type !== 'mouse') pointer.inside = false;
});
canvas.addEventListener('pointerleave', () => { if (!pointer.down) { pointer.inside = false; rig.lookTarget.x = rig.lookTarget.y = 0; } });
canvas.addEventListener('pointercancel', (e) => {
  clearTimeout(st.holdT);
  endPointer(e);
  if (pointer.dragging === 'object' && world) world.drag.end();
  if (world) world.crates.scrollRelease();
  pointer.inside = false; pointer.down = false; pointer.dragging = false; st.grab = null;
  body.classList.remove('is-grabbing');
});
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (world && world.crates.scrollable) { world.crates.wheel(e.deltaY * (e.deltaMode === 1 ? 40 : 1)); return; }
  if (!free()) return;
  const k = e.deltaMode === 1 ? 0.05 : 0.0016;
  zoomBy(Math.exp(clamp(e.deltaY, -120, 120) * k));
}, { passive: false });
ui.caption.el.addEventListener('click', (e) => {
  e.preventDefault();
  const d = world && world.crates.staged;
  if (d) go(d.p);
});
document.getElementById('fan-close')?.addEventListener('click', (e) => { e.preventDefault(); closeAll(); });

function anyOpen() {
  return !!world && GROUP_KEYS.some((k) => world.crates.crates[k].openTarget);
}
function hitList() {
  // on the sand, only the prints answer; with the album open, only its photographs
  if (world.stage.active) return world.stage.hits();
  if (world.album.busy) return world.album.hits();
  // with a crate open, only its albums answer
  if (anyOpen()) return world.crates.hits().filter((h) => h.disc);
  const D = world.drag.byId;
  const list = world.table.hits.map((h) => (h.slide ? { ...h, drag: D[h.id] } : h));
  list.push({ id: 'tv', mesh: world.tv.hit, drag: D.tv });
  list.push({ id: 'flag', mesh: world.flag.hit, drag: D.flag });
  list.push({ id: 'pavilion', mesh: world.pavilion.hit });
  for (const k of world.keys.keys) list.push({ id: 'key-' + k.kind, mesh: k.hit, key: k });
  for (const h of world.crates.hits()) list.push(h.crate ? { ...h, drag: D['crate-' + h.crate.key] } : h);
  return list;
}
const ringNdc = new THREE.Vector2();
function pick() {
  if (!world || !pointer.inside) return null;
  const list = hitList();
  const r = castAt(pointer.ndc, list);
  if (r || pointer.type === 'mouse') return r;
  // a fingertip is wide: just off something small, take the nearest thing within reach
  for (const px of [14, 26]) {
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      ringNdc.set(pointer.ndc.x + (Math.cos(a) * px * 2) / view.w, pointer.ndc.y + (Math.sin(a) * px * 2) / view.h);
      const near = castAt(ringNdc, list);
      if (near) return near;
    }
  }
  return null;
}
function castAt(ndc, list) {
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(list.map((h) => h.mesh), false);
  if (!hits.length) return null;
  let best = null, bestScore = Infinity, at = null;
  for (const it of hits) {
    const rec = list.find((h) => h.mesh === it.object);
    if (!rec) continue;
    const score = it.distance - (rec.stage ? 100 : rec.disc ? 50 : 0);
    if (score < bestScore) { bestScore = score; best = rec; at = it.point; }
  }
  // where it was touched: what a drag pulls by
  return best ? { ...best, point: at } : null;
}

function openCrate(key) {
  const C = world.crates;
  C.setStage(null);
  for (const k of GROUP_KEYS) if (k !== key) C.setOpen(k, false);
  C.setOpen(key, true);
  sound.playCrate(true);
}
function closeAll() {
  if (!world) return;
  const C = world.crates;
  const wasOpen = GROUP_KEYS.some((k) => C.crates[k] && C.crates[k].openTarget);
  C.setStage(null);
  for (const k of GROUP_KEYS) C.setOpen(k, false);
  if (wasOpen) sound.playCrate(false);
}

function interact() {
  const C = world.crates;
  const locked = !state.ready || state.overlay || rig.focus.target || rig.door.target || rig.door.t > 0 || state.navigating || pointer.dragging;
  const h = !locked && pointer.inside && pointer.type === 'mouse' ? pick() : null;
  st.hoverId = h ? h.id : '';
  st.hover = h;
  for (const t of world.table.hits) if (t.lift) t.lift.target = h && h.id === t.id ? 1 : 0;
  world.stage.setHover(h && h.print ? h.print : null);
  world.album.setHover(h && h.photo ? h.photo : null);
  if (h && h.album) world.album.preload();
  C.setHover(h && h.crate ? h.crate.key : null);
  const d = h && h.disc ? h.disc : null;
  if (d && d !== st.lastDisc) { sound.playSleeve(); }
  st.lastDisc = d;
  for (const disc of C.discs) disc.hover.target = disc === d && disc !== C.staged ? 1 : 0;
  body.classList.toggle('is-pointer', !!h && !locked);
  // the name block and the plaque only slide: a hand that grabs, not one that clicks
  body.classList.toggle('is-grab', !!h && !!h.slide && !locked);
  const open = anyOpen();
  body.classList.toggle('crate-open', open);
  if (open !== st.wasOpen) {
    st.wasOpen = open;
    const fc = document.getElementById('fan-close');
    if (fc) {
      const key = GROUP_KEYS.find((k) => C.crates[k].openTarget) || GROUP_KEYS[0];
      if (open) fc.querySelector('span').textContent = GROUPS[key].title;
      fc.classList.toggle('on', open);
    }
  }
}

/** one model for mouse and touch: click a crate to open it, an album to look at it, again to go in */
function onClick(h) {
  const C = world.crates;
  if (world.stage.active) { world.stage.click(h); return; }
  if (world.album.busy) { if (world.album.isOpen) world.album.click(h); return; }
  if (anyOpen()) {
    // a card goes straight into its project
    if (h && h.disc) { go(h.disc.p); return; }
    if (C.staged) C.setStage(null);
    else closeAll();
    return;
  }
  if (!h) { world.hints.peek(); return; }
  world.hints.used();
  if (h.crate) { openCrate(h.crate.key); return; }
  activate(h);
}
function activate(h) {
  if (h.id === 'tv') return openBroadcast();
  if (h.id === 'pavilion') return flyToPavilion();
  if (h.id === 'flag') return flyToPavilion();
  if (h.role) { sound.playPaper(); return ui.open('about'); }
  // the photo album comes forward, opens, and lays its prints out across the view
  if (h.album) { closeAll(); sound.playPaper(); return world.album.open(); }
  // a photograph: just the photograph, larger
  if (h.photo) { sound.playPaper(); return ui.lightbox(h.photo, h.caption); }
  // only the card file — the sheet and its box — opens the About dashboard
  if (h.id === 'intro' || h.id === 'card-file') { sound.playPaper(); return ui.open('about'); }
  // the envelope: a letter to write to me, sent to my inbox (assets/js/letter.js)
  if (h.id === 'envelope') { sound.playPaper(); return ui.open('letter'); }
  if (h.key) {
    const kind = h.key.kind;
    st.pressed = kind;
    sound.playKey();
    setTimeout(() => { if (st.pressed === kind) st.pressed = null; }, 180);
    if (!LINKS[kind]) ui.toast('Link coming soon');
    else window.open(LINKS[kind], '_blank', 'noopener');
  }
}

/** a sand project: the set goes under and the sand is swept, then its page (sand too) */
function openStage(p) {
  if (state.navigating || world.stage.active) return;
  ui.caption.hide();
  closeAll();
  new Image().src = 'assets/img/sand.jpg?v=430d1d1b03'; // the page's background, ready before the page is
  world.stage.open(p);
}
/** the set is back up: open the crate the project came from, as a page visit would.
    Coming back to a page the browser kept (restoring), the cards are simply there: no second flight. */
let restoring = false;
function stageLeft(p) {
  if (p && GROUPS[p.group] && !state.overlay) {
    if (restoring) world.crates.swapOpen(p.group, { fade: false });
    else openCrate(p.group);
  }
  restoring = false;
}

async function go(p) {
  if (!p) return;
  ui.caption.hide();
  ui.openProject(p);
}
/** back from a page: the desert as it was left (the crate open, the cards where they were) */
function cameBack() {
  try { sessionStorage.removeItem('desert:return'); sessionStorage.removeItem('nav:pending'); } catch (err) { /* ignore */ }
  ui.unwipe();
  doorEl.classList.remove('entering');
  if (world && world.stage.active) {
    restoring = true; world.stage.leave(true);
    rig.stageCam.t = rig.stageCam.target = 0; camera.position.copy(restP); camera.quaternion.copy(restQ);
  }
}
const pages = createPages({
  // nothing of the desert is drawn while a page covers it
  onOpen: () => { renderer.setAnimationLoop(null); },
  onClose: () => { cameBack(); last = performance.now(); renderer.setAnimationLoop(tick); },
});
window.addEventListener('pageshow', (e) => {
  if (e.persisted) {
    state.navigating = false;
    ui.unwipe();
    doorEl.classList.remove('entering');
    // back from the pavilion with the browser's back button: you are still at its door, so fly home
    if (rig.door.target) flyBack();
    // the browser kept this page as it was left: the crate stays open, the cards where they were.
    // A page that opened out of the sand: the set is simply back, its crate open.
    try { sessionStorage.removeItem('desert:return'); sessionStorage.removeItem('nav:pending'); } catch (err) { /* ignore */ }
    if (world && world.stage.active) {
      restoring = true; world.stage.leave(true);
      rig.stageCam.t = rig.stageCam.target = 0; camera.position.copy(restP); camera.quaternion.copy(restQ);
    }
    let after = '';
    try { after = sessionStorage.getItem('desert:after') || ''; sessionStorage.removeItem('desert:after'); } catch (err) { /* ignore */ }
    const crateOpen = world && GROUP_KEYS.some((k) => world.crates.crates[k].openTarget);
    if (after === 'about' || after === 'me' || after === 'contact') ui.open('about');
    else if (after === 'work' && !crateOpen) ui.open('work');
  }
});

/* ────────────────────────────────────────────────────────────────────────
   Why-hire-me broadcast (the TV)
   ──────────────────────────────────────────────────────────────────────── */
let broadcast = null;
function openBroadcast() {
  if (rig.focus.target || rig.door.target) return;
  closeAll();
  // the film's <video> is made inside the click, so it may play with sound once the camera arrives;
  // it also starts loading during the flight
  sound.playTvPower();
  const video = primeFilm();
  rig.focus.target = 1;
  rig.focus.onArrive = () => {
    broadcast = openTV(document.getElementById('hire'), {
      onClose: () => { rig.focus.target = 0; broadcast = null; },
      onChannelSwitch: () => sound.playTvStatic(),
      ui,
      video,
    });
    ui.open('hire');
  };
}

/* ────────────────────────────────────────────────────────────────────────
   UI wiring
   ──────────────────────────────────────────────────────────────────────── */
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-action]');
  if (!a) return;
  const act = a.dataset.action;
  e.preventDefault();
  if (act === 'home') { ui.close(); if (state.atDoor) flyBack(); return; }
  if (act === 'pavilion') { ui.close(); flyToPavilion(); return; }
  closeAll();
  ui.open(act === 'contact' ? 'about' : act);
});
document.addEventListener('click', (e) => {
  const w = e.target.closest('.work-item');
  if (!w) return;
  e.preventDefault();
  const p = PROJECTS.find((x) => x.slug === w.dataset.slug);
  if (!p) return;
  if (world && STAGES[p.slug]) ui.close();
  go(p);
});
document.addEventListener('click', (e) => {
  const ab = e.target.closest('[data-album]');
  if (ab && world) {
    if (ab.dataset.album === 'close') world.album.close();
    else world.album.step(ab.dataset.album === 'next' ? 1 : -1);
  }
});
document.addEventListener('keydown', (e) => {
  const S = world && world.stage;
  if (S && S.active && !state.overlay) {
    if (e.key === 'Escape') { if (S.held) S.putDown(); else if (S.phase === 'on' || S.phase === 'in') S.leave(); }
    if (S.phase === 'on' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { e.preventDefault(); S.step(e.key === 'ArrowRight' ? 1 : -1); }
    return;
  }
  if (world && world.album.isOpen && !state.overlay) {
    if (e.key === 'Escape') { world.album.close(); return; }
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); world.album.step(e.key === 'ArrowRight' ? 1 : -1); return; }
  }
  if (e.key === 'Escape') {
    if (state.overlay === 'hire') return;
    if (state.overlay) ui.close();
    else if (state.atDoor) flyBack();
    else if (world && world.crates.staged) world.crates.setStage(null);
    else if (world) closeAll();
  }
});

function routeAfterIntro() {
  const h = (location.hash || '').replace('#', '');
  if (['about', 'contact', 'me', 'work'].includes(h)) ui.open(h === 'work' ? 'work' : 'about');
  else if (h === 'letter') ui.open('letter');
  else if (h === 'lightbox') history.replaceState(null, '', location.pathname + location.search);
  else if (h === 'hire') openBroadcast();
  else if (h === 'pavilion' && !rig.door.target) flyToPavilion();
  let ret = null;
  try { ret = JSON.parse(sessionStorage.getItem('desert:return') || 'null'); sessionStorage.removeItem('desert:return'); } catch (e) { /* ignore */ }
  // back from a project on a fresh load: its crate is already open, no cards flying out again
  if (ret && GROUPS[ret.group] && !state.overlay) world.crates.swapOpen(ret.group, { fade: false });
}

/* ────────────────────────────────────────────────────────────────────────
   Frame
   ──────────────────────────────────────────────────────────────────────── */
let last = performance.now();
const frameTimes = [];
let dprLevel = Q.dpr;

/* Calm frames. The set is drawn at up to 60 fps while anything is happening; when nothing has been
   touched for two seconds and nothing is flying, opening or being dragged, at 30 (the flag and the grass
   still move, the GPU does half the work), and with a sheet over the desert, at 20. A skipped frame
   leaves `last` alone, so the next one moves by both. */
let frameN = 0, lastActive = performance.now();
const poke = () => { lastActive = performance.now(); };
for (const ev of ['pointermove', 'pointerdown', 'wheel']) canvas.addEventListener(ev, poke, { passive: true });
addEventListener('keydown', poke);
function busy() {
  if (!state.ready || !world || rig.intro.p < 1) return true;
  const moving = (o) => o.t !== (o.target ? 1 : 0);   // targets may be booleans; t settles on exactly 0 or 1
  if (moving(rig.door) || moving(rig.focus) || moving(rig.stageCam)) return true;
  return anyOpen() || !!world.crates.staged || world.stage.active || world.album.busy || !!world.drag.holding || pointer.down;
}

// the display's refresh, measured: on a 120 Hz screen (ProMotion, gaming monitors) the set is drawn at 60
let lastCall = performance.now(), callDt = 1 / 60;
let prevDragX = 0, prevDragY = 0, wasDragging = false;
function tick() {
  frameN++;
  const callNow = performance.now();
  callDt += (Math.min((callNow - lastCall) / 1000, 0.1) - callDt) * 0.05;
  lastCall = callNow;
  const base = callDt < 1 / 90 ? 2 : 1;
  const calm = !busy() && callNow - lastActive > 2000;
  const every = base * (state.overlay ? 3 : calm ? 2 : 1);
  if (every > 1 && frameN % every) return;
  const nowMs = performance.now();
  const dt = Math.min((nowMs - last) / 1000, 1 / 20);
  last = nowMs;
  const now = nowMs / 1000;
  if (!world) return;
  // shadows follow every frame while things move; when calm, ten times a second is plenty for a waving flag
  if (every === base || frameN % (every * 3) === 0) renderer.shadowMap.needsUpdate = true;
  updateCamera(dt);
  sky.update(camera, now);
  world.table.update(dt);
  world.tv.update(dt, st.hoverId === 'tv');
  world.flag.update(dt, st.hoverId === 'flag');
  sound.setWind(0.35 + 0.35 * Math.sin(now * 0.42) + 0.25 * Math.sin(now * 1.15));
  if (pointer.dragging) {
    const speed = wasDragging ? Math.hypot(pointer.x - prevDragX, pointer.y - prevDragY) / Math.max(dt * 1200, 1) : 0;
    sound.setDrag(Math.min(1, speed));
    prevDragX = pointer.x; prevDragY = pointer.y;
    wasDragging = true;
  } else if (wasDragging) {
    sound.setDrag(0);
    wasDragging = false;
  }
  world.flora.update(dt);
  world.pavilion.update(dt, st.hoverId === 'pavilion' || state.atDoor);
  world.keys.update(dt, st.hover && st.hover.key ? st.hover.key.kind : null, st.pressed);
  world.drag.update(dt);
  world.sand.field.update(dt);
  world.crates.update(dt, camera, view, world.L);
  world.stage.update(dt);
  world.album.update(dt);
  scene.updateMatrixWorld();
  interact();
  updateOverlays();
  if (!(state.overlay === 'hire' && broadcast && broadcast.covering)) renderer.render(scene, camera);
  if (every === base) adapt(dt);   // only full-rate frames say how fast the GPU is
}

const proj = new THREE.Vector3();
function toScreen(v) {
  proj.copy(v).project(camera);
  return { x: (proj.x * 0.5 + 0.5) * view.w, y: (-proj.y * 0.5 + 0.5) * view.h, behind: proj.z > 1 };
}

const plistEl = document.getElementById('plist');
const plistAt = new THREE.Vector3();
function updateOverlays() {
  const d = world.crates.staged;
  if (d && d.stage > 0.8 && d.screen && !state.overlay) ui.caption.show(d.screen, d.p);
  else ui.caption.hide();
  // the open crate's cards: their words, laid over them
  const shown = [];
  if (!state.overlay && !world.stage.active) {
    for (const disc of world.crates.discs) {
      if (disc.screen && disc.cardO > 0.02) shown.push({ p: disc.p, rect: disc.screen, vis: disc.cardO * disc.screen.vis, hover: disc.hover.value });
    }
  }
  ui.cards.update(shown);
  world.hints.update(state.ready && free() && !body.classList.contains('is-intro'));
  // the Project list button stands in the sand, in front of the crates, on the left
  if (plistEl) {
    // whichever crate stands furthest left, whatever its name
    const c = GROUP_KEYS.map((k) => world.crates.crates[k].group).reduce((a, b) => (b.position.x < a.position.x ? b : a));
    plistAt.set(-0.18, 0.02, 0.58).applyMatrix4(c.matrixWorld);
    const sp = toScreen(plistAt);
    const show = state.ready && !state.overlay && !anyOpen() && rig.door.t === 0 && !rig.focus.target && !sp.behind
      && Number.isFinite(sp.x) && Number.isFinite(sp.y)
      && !world.stage.active && rig.stageCam.t === 0 && !world.album.busy;
    plistEl.classList.toggle('on', show);
    if (show) plistEl.style.transform = `translate3d(${Math.round(clamp(sp.x, 90, view.w - 90))}px, ${Math.round(clamp(sp.y, 80, view.h - 40))}px, 0) translate(-50%, -50%)`;
  }
}

function adapt(dt) {
  if (!state.ready || state.overlay) return;
  frameTimes.push(dt);
  if (frameTimes.length < 60) return;
  const avg = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
  frameTimes.length = 0;
  // under 45 fps for a second: a quarter step down, to 1 at the least
  if (avg > 1 / 45 && dprLevel > 1) {
    dprLevel = Math.max(1, dprLevel - 0.25);
    renderer.setPixelRatio(dprLevel);
    renderer.setSize(view.w, view.h, false);
    // resizing empties the canvas, and this frame has already drawn: draw it again, or the page
    // shows one blank frame (a white flash on GPUs slow enough to get here)
    renderer.render(scene, camera);
  }
}

/* ────────────────────────────────────────────────────────────────────────
   Resize
   ──────────────────────────────────────────────────────────────────────── */
let resizeT = 0;
function onResize() {
  view.w = canvas.clientWidth; view.h = canvas.clientHeight;
  renderer.setSize(view.w, view.h, false);
  camera.aspect = view.w / view.h;
  camera.updateProjectionMatrix();
  if (!world) return;
  const L = pickLayout(view.w / view.h);
  if (L.name !== world.L.name) { disposeWorld(); buildWorld(L); renderer.shadowMap.needsUpdate = true; return; }
  // measure the set where it stands, even while it is under the sand
  if (world.stage.active) world.stage.withPropsAtRest(fitCamera); else fitCamera();
  world.stage.relayout();
  // the resize emptied the canvas: fill it now, as the camera stands, rather than at the next frame
  renderer.shadowMap.needsUpdate = true;
  renderer.render(scene, camera);
}
window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(onResize, 120); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden && world) for (const d of world.crates.discs) if (d.video) d.video.pause();
  last = performance.now();
});

/* ────────────────────────────────────────────────────────────────────────
   Boot
   ──────────────────────────────────────────────────────────────────────── */
// resolves on the next paint, or soon anyway if the tab is in the background
const nextFrame = () => new Promise((r) => { let done = false; const f = () => { if (!done) { done = true; r(); } }; requestAnimationFrame(f); setTimeout(f, 60); });

(async function boot() {
  try {
    const L0 = pickLayout(view.w / view.h);
    await loadAssets();
    ui.loader.progress(0.86, 'Shaping the dunes…');
    await nextFrame();
    // the build in two halves, so the page answers between them: the sand, then everything on it
    const ground = makeGround(L0);
    ui.loader.progress(0.92, 'Setting the table…');
    await nextFrame();
    buildWorld(L0, ground);
    ui.loader.progress(0.96, 'Letting the sun in…');
    await nextFrame();
    restPose(restP, restQ);
    // compile the shaders in parallel where the browser can (KHR_parallel_shader_compile), so the
    // loader keeps moving; give up waiting after a few seconds (the first frame compiles what is left)
    try { await Promise.race([renderer.compileAsync(scene, camera), new Promise((r) => setTimeout(r, 4000))]); }
    catch (e) { renderer.compile(scene, camera); }
    let seen = false;
    try { seen = sessionStorage.getItem('desert:intro') === '1'; } catch (e) { /* ignore */ }
    const hash = (location.hash || '').replace('#', '');
    let fromPavilion = false;
    try { fromPavilion = sessionStorage.getItem('desert:from') === 'pavilion-exit'; sessionStorage.removeItem('desert:from'); } catch (e) { /* ignore */ }
    startIntro(seen || REDUCED || !!hash);
    if (REDUCED) rig.intro.p = 0.999;
    if (fromPavilion && hash === 'pavilion') {
      // walking out of the pavilion: you start at its door and fly straight home, no card to dismiss
      rig.intro.p = 0.999;
      rig.door.t = 1;
      rig.door.target = 0;
      body.classList.add('in-flight');
      setTimeout(() => body.classList.remove('in-flight'), 2300);
      history.replaceState(null, '', location.pathname + location.search);
    }
    renderer.setAnimationLoop(tick);
    // the album's prints and the cards' thumbnails, fetched now, so neither opens empty while they arrive
    setTimeout(() => { world.album.preload(); loadThumbs(); }, 1500);
    ui.loader.progress(1, 'Ready');
    setTimeout(() => ui.loader.done(), 120);
  } catch (err) {
    console.error(err);
    fallback('Could not initialize the 3D view in this browser. Showing the 2D portfolio instead.');
  }
})();

window.__desert = {
  /** dev only: open a project as a click on its card would */
  open(slug) { const p = PROJECTS.find((x) => x.slug === slug); if (p) go(p); },
  get pages() { return pages; },
  get world() { return world; }, get broadcast() { return broadcast; }, camera, renderer, scene, rig, state, st, pointer,
  /** dev only: advance the simulation by hand (works while the tab is hidden) */
  step(n = 1, dt = 1 / 60) { for (let i = 0; i < n; i++) { last = performance.now() - dt * 1000; tick(); } },
  async shot(name = 'shot.jpg', crop) {
    renderer.render(scene, camera);
    const src = renderer.domElement;
    let out = src;
    if (crop) {
      out = document.createElement('canvas');
      out.width = crop[2]; out.height = crop[3];
      out.getContext('2d').drawImage(src, crop[0], crop[1], crop[2], crop[3], 0, 0, crop[2], crop[3]);
    }
    await fetch('/__shot/' + name, { method: 'POST', body: out.toDataURL('image/jpeg', 0.92) });
    return [src.width, src.height];
  },
};
