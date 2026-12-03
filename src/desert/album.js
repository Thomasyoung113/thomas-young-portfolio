import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { clamp, smoothstep, easeInOutCubic, easeOutCubic, loadImage, makeCanvas, canvasTexture, drawCover, rng, Spring } from './util.js';

/*
  The photo album on the table: a linen-bound photobook with the portrait on its
  cover, standing on a walnut book stand. Click it and it comes forward; its cover
  swings open and a small whirl of sand lifts the prints out of the pages. The book,
  emptied, slips away below, and the prints stand on a ring in the air, tilted toward
  you: the one in front large and close, the ones at the sides turned away, the ones
  behind smaller and higher, on a band of drifting sand. Drag the ring round, click a
  print, or use the arrows and the arrow keys; it turns on a spring and settles with
  the drag's own momentum, a print always coming to rest in front. That one leans a
  little toward the pointer. Closing, the book comes back, the prints go into it, and
  the cover shuts.
*/

export const ALBUM_DIM = { w: 0.5, h: 0.64, t: 0.075, lean: 0.2 };

function linenCanvas(tint = '#2f2a25') {
  const S = 256;
  const [c, ctx] = makeCanvas(S, S);
  ctx.fillStyle = tint; ctx.fillRect(0, 0, S, S);
  const r = rng(23);
  // a plain weave: fine warp and weft threads, a little uneven
  for (let y = 0; y < S; y += 2) { ctx.fillStyle = `rgba(255,240,220,${0.025 + r() * 0.035})`; ctx.fillRect(0, y, S, 1); }
  for (let x = 0; x < S; x += 2) { ctx.fillStyle = `rgba(0,0,0,${0.04 + r() * 0.05})`; ctx.fillRect(x, 0, 1, S); }
  for (let i = 0; i < 500; i++) { ctx.fillStyle = `rgba(255,235,210,${r() * 0.05})`; ctx.fillRect(r() * S, r() * S, 1 + r() * 6, 1); }
  return c;
}

/** the cover: the photograph full bleed, the linen of the spine wrapping round the left */
function coverTexture(img, W, H) {
  const PX = 900, PY = Math.round(PX * H / W);
  const [c, ctx] = makeCanvas(PX, PY);
  ctx.fillStyle = '#d8d0c3'; ctx.fillRect(0, 0, PX, PY);
  if (img) drawCover(ctx, img, 0, 0, PX, PY, 0.5, 0.25);
  const strip = Math.round(PX * 0.085);
  ctx.drawImage(linenCanvas(), 0, 0, strip, PY);
  // the hinge, pressed into the board just past the spine
  const g = ctx.createLinearGradient(strip, 0, strip + 22, 0);
  g.addColorStop(0, 'rgba(0,0,0,0.35)'); g.addColorStop(0.35, 'rgba(255,255,255,0.12)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(strip, 0, 22, PY);
  // a soft sheen across the print
  const s = ctx.createLinearGradient(0, 0, PX, PY);
  s.addColorStop(0, 'rgba(255,255,255,0.06)'); s.addColorStop(0.5, 'rgba(255,255,255,0)'); s.addColorStop(1, 'rgba(0,0,0,0.08)');
  ctx.fillStyle = s; ctx.fillRect(0, 0, PX, PY);
  return canvasTexture(c);
}

function pageEdgeTexture() {
  const [c, ctx] = makeCanvas(64, 256);
  ctx.fillStyle = '#efe7d6'; ctx.fillRect(0, 0, 64, 256);
  const r = rng(3);
  for (let x = 0; x < 64; x += 2) { ctx.fillStyle = `rgba(120,100,70,${0.05 + r() * 0.08})`; ctx.fillRect(x, 0, 1, 256); }
  return canvasTexture(c, { repeat: true });
}

/** the first page: black album paper, the cream corners the photographs were tucked into,
    and the patches where they kept the light off the paper */
function firstPageTexture(W, H) {
  const PX = 700, PY = Math.round(PX * H / W);
  const [c, ctx] = makeCanvas(PX, PY);
  ctx.fillStyle = '#1d1b19'; ctx.fillRect(0, 0, PX, PY);
  const r = rng(9);
  for (let i = 0; i < 2600; i++) { ctx.fillStyle = `rgba(255,245,230,${r() * 0.035})`; ctx.fillRect(r() * PX, r() * PY, 1 + r() * 3, 1); }
  const slot = (x, y, w, h) => {
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(255,240,220,0.06)'; ctx.lineWidth = 2; ctx.strokeRect(x, y, w, h);
    const s = 30;
    ctx.fillStyle = '#e9e1d2';
    for (const [cx, cy, dx, dy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) {
      ctx.beginPath(); ctx.moveTo(cx - dx * 3, cy - dy * 3); ctx.lineTo(cx + dx * s, cy - dy * 3); ctx.lineTo(cx - dx * 3, cy + dy * s); ctx.closePath(); ctx.fill();
    }
  };
  slot(PX * 0.15, PY * 0.07, PX * 0.7, PY * 0.4);
  slot(PX * 0.1, PY * 0.54, PX * 0.38, PY * 0.37);
  slot(PX * 0.55, PY * 0.6, PX * 0.35, PY * 0.3);
  return canvasTexture(c);
}

/** the book, its origin at the middle of its bottom edge, back face on z = 0, cover facing +z.
    The cover hangs on a hinge at the spine (userData.hinge); it opens toward the viewer, to the left. */
export function buildAlbum(coverImg) {
  const { w: W, h: H, t: T } = ALBUM_DIM;
  const g = new THREE.Group();
  g.name = 'photo-album';
  const linenTex = canvasTexture(linenCanvas(), { repeat: true });
  linenTex.repeat.set(3, 3);
  const linen = new THREE.MeshStandardMaterial({ map: linenTex, roughness: 0.93, metalness: 0 });
  const cover = new THREE.MeshStandardMaterial({ map: coverTexture(coverImg, W, H), roughness: 0.5, metalness: 0, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.06 });
  cover.emissiveMap = cover.map;
  const endpaper = linen;
  const edges = new THREE.MeshStandardMaterial({ map: pageEdgeTexture(), roughness: 0.9 });
  const page = new THREE.MeshStandardMaterial({ map: firstPageTexture(W, H), roughness: 0.92 });
  const BT = 0.006;
  const back = new THREE.Mesh(new RoundedBoxGeometry(W, H, BT, 2, 0.0025), linen);
  back.position.set(0, H / 2, BT / 2);
  const hinge = new THREE.Group();
  hinge.position.set(-W / 2, 0, T - BT / 2);
  const front = new THREE.Mesh(new RoundedBoxGeometry(W, H, BT, 2, 0.0025), [linen, linen, linen, linen, cover, endpaper]);
  front.position.set(W / 2, H / 2, 0);
  hinge.add(front);
  const block = new THREE.Mesh(new THREE.BoxGeometry(W - 0.01, H - 0.009, T - BT * 2), [edges, edges, edges, edges, page, edges]);
  block.position.set(0.004, H / 2, T / 2);
  const spine = new THREE.Mesh(new THREE.CylinderGeometry(T / 2, T / 2, H, 18, 1, false, Math.PI, Math.PI), linen);
  spine.position.set(-W / 2, H / 2, T / 2);
  for (const m of [back, front, block, spine]) { m.castShadow = true; m.receiveShadow = true; }
  g.add(back, hinge, block, spine);
  g.userData.hinge = hinge;
  g.userData.hitMeshes = [front, block];
  return g;
}

/** a walnut book stand: a riser with a lip, and a slanted back the album leans on;
    the riser lifts the book clear of the name block in front of it */
export function buildStand(material) {
  const { w: W, t: T, lean } = ALBUM_DIM;
  const g = new THREE.Group();
  g.name = 'album-stand';
  const BW = W * 0.86, BD = 0.17, RH = 0.09;
  const base = new THREE.Mesh(new RoundedBoxGeometry(BW, RH, BD, 3, 0.008), material);
  base.position.set(0, RH / 2, -0.012);
  const lip = new THREE.Mesh(new RoundedBoxGeometry(BW, 0.024, 0.014, 2, 0.004), material);
  lip.position.set(0, RH + 0.012 - 0.002, BD / 2 - 0.02);
  const backH = 0.3;
  const plate = new THREE.Mesh(new RoundedBoxGeometry(BW * 0.7, backH, 0.012, 2, 0.004), material);
  const pivot = new THREE.Group();
  pivot.position.set(0, RH, -0.006);
  pivot.rotation.x = -lean;
  plate.position.set(0, backH / 2, -0.006);
  pivot.add(plate);
  g.add(base, lip, pivot);
  g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  // where the album rests: on the riser, behind the lip, leaning on the plate
  const seat = new THREE.Group();
  seat.position.set(0, RH, -0.004);
  seat.rotation.x = -lean;
  g.add(seat);
  return { group: g, seat, depth: T };
}

/* ────────────────────────────────────────────────────────────────────────
   The prints
   ──────────────────────────────────────────────────────────────────────── */

/** a print: the photograph with a narrow paper border */
function printTexture(img) {
  const ar = img.width / img.height;
  const long = Math.min(1600, Math.max(img.width, img.height));
  const W = ar >= 1 ? long : Math.round(long * ar), H = ar >= 1 ? Math.round(long / ar) : long;
  const b = Math.round(Math.min(W, H) * 0.035);
  const [c, ctx] = makeCanvas(W + b * 2, H + b * 2);
  ctx.fillStyle = '#f7f3ea'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, b, b, W, H);
  // a whisper of sheen across the paper
  const s = ctx.createLinearGradient(0, 0, c.width, c.height);
  s.addColorStop(0, 'rgba(255,255,255,0.05)'); s.addColorStop(0.55, 'rgba(255,255,255,0)'); s.addColorStop(1, 'rgba(0,0,0,0.04)');
  ctx.fillStyle = s; ctx.fillRect(0, 0, c.width, c.height);
  return { tex: canvasTexture(c, { aniso: 8 }), aspect: c.width / c.height };
}

/** the soft shadow a print casts on the air behind it */
function shadowTexture() {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.filter = 'blur(22px)';
  ctx.fillStyle = 'rgba(46, 32, 14, 0.62)';
  ctx.fillRect(52, 56, 152, 152);
  return canvasTexture(c, { aniso: 1 });
}

/** i mod n, always 0..n-1 */
const wrap = (i, n) => ((i % n) + n) % n;
/** how far print i sits from position p round a ring of n, the short way: -n/2..n/2 */
const ringOffset = (i, p, n) => { const o = wrap(i - p, n); return o > n / 2 ? o - n : o; };

/** a band of sand grains drifting round the ring */
function sandDrift(n) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 3), alpha = new Float32Array(n), size = new Float32Array(n);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uColor: { value: new THREE.Color('#c39a5e') }, uScale: { value: 600 } },
    vertexShader: /* glsl */`
      attribute float aAlpha; attribute float aSize; varying float vA; uniform float uScale;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        vA = aAlpha;
        gl_PointSize = aSize * uScale / max(-mv.z, 0.1);
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; varying float vA;
      void main() {
        vec2 d = gl_PointCoord - 0.5; float r = dot(d, d);
        if (r > 0.25 || vA <= 0.0) discard;
        gl_FragColor = vec4(uColor, vA * (1.0 - r * 3.2));
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 6;
  const r = rng(41);
  const grains = Array.from({ length: n }, () => ({
    a: r() * Math.PI * 2, rad: 0.62 + Math.pow(r(), 0.7) * 0.75, y: (r() - 0.5) * 2, z: (r() - 0.5) * 0.3,
    sp: (0.05 + r() * 0.12) * (r() < 0.5 ? -1 : 1), wob: r() * 6.28, k: 0, delay: r() * 0.6,
  }));
  grains.forEach((g, i) => { size[i] = 0.0018 + Math.pow(r(), 3) * 0.005; });
  geo.attributes.aSize.needsUpdate = true;
  return { points, grains, pos, alpha, geo, mat };
}

export function createAlbumRing({ album, seat, root, camera, view, photos, look = () => ({ x: 0, y: 0 }), pace = 1, fill = 1, ring = 1, quick = false, lift = 1 }) {
  const el = document.getElementById('album-ui');
  const label = el && el.querySelector('.album-label');
  const countEl = el && el.querySelector('.album-count b');
  const totalEl = el && el.querySelector('.album-count span');
  const hinge = album.userData.hinge;
  const { w: W, h: H, t: T } = ALBUM_DIM;
  const S = {
    state: 'shelf', t: 0, cover: 0, away: 0, flow: false, flowT: 0,
    pos: 0, vel: 0, target: 0, dragging: false, dragV: 0, lastDragT: 0,
    hover: null, items: [], loading: null, lookX: 0, lookY: 0, shown: -1,
  };
  const fwd = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), e3 = new THREE.Euler();
  const startP = new THREE.Vector3(), startQ = new THREE.Quaternion(), startS = new THREE.Vector3();

  // a soft veil behind it all, so it reads against the scene
  // drawn over the whole scene whatever its depth (a crate nearer than the veil must not poke through); the prints draw after it
  const veil = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#f1ebe1', transparent: true, opacity: 0, depthWrite: false, depthTest: false, toneMapped: false }));
  veil.renderOrder = 1;
  veil.frustumCulled = false;
  veil.visible = false;
  root.add(veil);
  const group = new THREE.Group();
  group.name = 'album-prints';
  root.add(group);
  const sand = sandDrift(260);
  sand.points.visible = false;
  group.add(sand.points);
  const shadowTex = shadowTexture();

  function load() {
    if (!S.loading) {
      S.loading = Promise.all(photos.map((p) => loadImage(p.src).then(printTexture).catch(() => null))).then((res) => {
        const ok = res.map((r, i) => (r ? { r, i } : null)).filter(Boolean);
        S.items = ok.map(({ r, i }, n) => {
          const g = new THREE.Group();
          // prints draw over the book and each other in their own order (nearest last), never cut by it
          const mat = new THREE.MeshBasicMaterial({ map: r.tex, transparent: true, opacity: 0, toneMapped: false, side: THREE.DoubleSide, depthTest: false });
          const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1 / r.aspect), mat);
          const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.34, 1.34 / r.aspect), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0, depthWrite: false, depthTest: false, toneMapped: false }));
          shadow.position.set(0.035, -0.06 / r.aspect, -0.02);
          g.add(shadow, mesh);
          g.visible = false;
          group.add(g);
          return { ...photos[i], i: n, aspect: r.aspect, g, mesh, shadow, k: 0, wait: 0, hover: new Spring(0, 260, 26), seed: rng(7 + n)() - 0.5 };
        });
        if (totalEl) totalEl.textContent = String(S.items.length).padStart(2, '0');
      });
    }
    return S.loading;
  }

  const depth = 1.95;
  const frameH = () => 2 * depth * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
  const worldPerPx = () => frameH() / view.h;
  const tall = () => view.w / view.h < 0.82;
  const X = new THREE.Vector3(), Y = new THREE.Vector3(), F = new THREE.Vector3();
  function frame() {
    X.set(1, 0, 0).applyQuaternion(camera.quaternion);
    Y.set(0, 1, 0).applyQuaternion(camera.quaternion);
    camera.getWorldDirection(F);
  }
  /** a point in the view at screen offset (px) and depth (world, from the camera) */
  function at(xPx, yPx, d, out) {
    const wpp = (2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / view.h;
    return out.copy(camera.position).addScaledVector(F, d).addScaledVector(X, xPx * wpp).addScaledVector(Y, yPx * wpp);
  }
  /** how big a print is in the middle (px, its height) */
  const printPx = (aspect) => (tall() ? Math.min(view.h * 0.46 * fill, (view.w * 0.74 * fill) / aspect) : Math.min(view.h * 0.5, (view.w * 0.4) / aspect));
  /** how far apart neighbours sit (px) */
  const spreadPx = () => (tall() ? view.w * 0.5 : Math.min(view.w * 0.33, view.h * 0.62));

  /** where the book hangs while it opens, and where it goes once it has given up its prints */
  function albumTarget(outP, outQ) {
    const hPx = view.h * (tall() ? 0.2 : 0.34);
    const s = (hPx * worldPerPx()) / H;
    const c = at(0, view.h * 0.03 - view.h * 0.78 * easeInOutCubic(S.away), depth, new THREE.Vector3());
    outQ.copy(camera.quaternion);
    // as the cover swings out to the left, slide the book right so its spine stays in the middle
    const right = X.clone();
    const b = c.clone().addScaledVector(right, W * s * 0.5 * easeInOutCubic(S.cover));
    outP.copy(b).sub(new THREE.Vector3(0, H / 2, T / 2).multiplyScalar(s).applyQuaternion(outQ));
    return { s, page: c.clone().addScaledVector(right, W * s * 0.5 * easeInOutCubic(S.cover)).addScaledVector(F, -0.04) };
  }

  let time = 0;
  const tp = new THREE.Vector3(), tq = new THREE.Quaternion(), P = new THREE.Vector3(), Q = new THREE.Quaternion();
  function update(dt) {
    time += dt;
    const L = look();
    S.lookX += ((L.x || 0) - S.lookX) * Math.min(1, dt * 4);
    S.lookY += ((L.y || 0) - S.lookY) * Math.min(1, dt * 4);
    const n = S.items.length;

    // ── the sequence ────────────────────────────────────────────────
    const anyOut = S.items.some((it) => it.k > 0.02);
    if (quick && (S.state === 'out' || S.state === 'open')) {
      S.t = Math.min(1, S.t + (dt * pace) / 0.35); S.cover = 1; S.flow = n > 0; S.away = 1;
      if (S.t >= 1) S.state = 'open';
    } else if (quick && S.state === 'back') {
      S.flow = false;
      if (!anyOut) S.t = Math.max(0, S.t - (dt * pace) / 0.3);
      if (S.t <= 0 && !anyOut) { home(); return; }
    } else if (S.state === 'out' || S.state === 'open') {
      S.t = Math.min(1, S.t + (dt * pace) / 0.8);
      if (S.t > 0.55) S.cover = Math.min(1, S.cover + (dt * pace) / 0.55);
      if (S.cover > 0.5 && n) S.flow = true;
      // as the prints leave it, the book slips away below
      if (S.flow) S.flowT += dt * pace;
      if (S.flowT > 0.18) S.away = Math.min(1, S.away + (dt * pace) / 0.6);
      if (S.t >= 1 && S.cover >= 1 && S.away >= 1) S.state = 'open';
    } else if (S.state === 'back') {
      // the book comes back up first; then the prints go in; then it shuts and goes home
      S.away = Math.max(0, S.away - (dt * pace) / 0.5);
      S.flow = S.away > 0.25;
      S.flowT = 0;
      if (!anyOut && S.away <= 0) S.cover = Math.max(0, S.cover - (dt * pace) / 0.4);
      if (S.cover <= 0 && !anyOut) S.t = Math.max(0, S.t - (dt * pace) / 0.7);
      if (S.t <= 0 && S.cover <= 0) { home(); return; }
    }
    if (S.state === 'shelf') return;
    frame();

    // ── the veil ────────────────────────────────────────────────────
    const v = smoothstep(0, 0.7, S.t);
    veil.visible = v > 0.001;
    if (veil.visible) {
      const vd = 3.4;
      veil.position.copy(camera.position).addScaledVector(F, vd);
      veil.quaternion.copy(camera.quaternion);
      const vh = 2 * vd * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
      veil.scale.set(vh * camera.aspect * 1.1, vh * 1.1, 1);
      veil.material.opacity = easeInOutCubic(v) * 0.8;
    }

    // ── the book: off its stand, forward, open, then away (quick: it stays where it is) ──
    let page;
    if (quick) {
      page = album.localToWorld(new THREE.Vector3(0, H * 0.6, T));
    } else {
    const at = albumTarget(tp, tq);
    const s = at.s; page = at.page;
    const e = easeInOutCubic(S.t);
    const lift = startP.clone().add(new THREE.Vector3(0, 0.35, 0.1));
    const u = 1 - e;
    album.position.set(0, 0, 0)
      .addScaledVector(startP, u * u * u).addScaledVector(lift, 3 * u * u * e)
      .addScaledVector(tp, 3 * u * e * e).addScaledVector(tp, e * e * e);
    album.quaternion.slerpQuaternions(startQ, tq, smoothstep(0.1, 0.9, S.t));
    album.quaternion.multiply(tmpQ.setFromEuler(e3.set(-0.18 * easeInOutCubic(S.away), Math.sin(time * 0.5) * 0.02 * e, 0)));
    album.scale.copy(startS).lerp(new THREE.Vector3(s, s, s), e);
    hinge.rotation.y = -1.95 * easeInOutCubic(S.cover);
    album.visible = S.away < 0.999;
    }

    // ── how far round the ring has turned: a spring toward the chosen print, or the hand ──
    if (!S.dragging) {
      const k = 80, c = 16;
      const steps = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / steps;
      for (let i = 0; i < steps; i++) { S.vel += (k * (S.target - S.pos) - c * S.vel) * h; S.pos += S.vel * h; }
    } else if (performance.now() - S.lastDragT > 120) {
      S.dragV *= Math.exp(-8 * dt);
    }
    const cur = n ? wrap(Math.round(S.pos), n) : 0;
    if (cur !== S.shown && n) {
      S.shown = cur;
      if (countEl) countEl.textContent = String(cur + 1).padStart(2, '0');
      const cap = S.items[cur].caption || '';
      if (label) { label.textContent = cap; el.classList.toggle('captioned', !!cap); }
    }

    // ── the ring: tilted toward you, its front print at the reading distance ──
    const fh = frameH(), fw = (fh * view.w) / view.h, wpp = worldPerPx();
    const R = (tall() ? fw * 0.66 : Math.min(fw * 0.5, fh * 0.92)) * ring;
    const tilt = R * (tall() ? 0.14 : 0.13) * lift;   // how far the back of the ring rises above the front
    // raised so the front print sits in the middle, clear of the caption and the bar below
    const C = camera.position.clone().addScaledVector(F, depth + R).addScaledVector(Y, view.h * (tall() ? 0.07 : 0.12) * wpp);
    for (const it of S.items) {
      if (S.flow) {
        if (!it.started) { it.started = true; it.wait = (0.04 + Math.abs(ringOffset(it.i, S.target, n)) * 0.1) / pace; }
        if (it.wait > 0) it.wait -= dt; else it.k = Math.min(1, it.k + (dt * pace) / 0.95);
      } else { it.started = false; it.k = Math.max(0, it.k - (dt * pace) / 0.6); }
      it.g.visible = it.k > 0.001;
      if (!it.g.visible) continue;
      const k = it.k, ek = easeOutCubic(k);

      const th = (ringOffset(it.i, S.pos, n) * Math.PI * 2) / n;
      const sx = Math.sin(th), cz = Math.cos(th);
      const front = (cz + 1) / 2;            // 1 in front, 0 at the back
      const hv = it.hover.step(dt);
      it.hover.target = S.hover === it ? 1 : 0;
      P.copy(C).addScaledVector(X, R * sx).addScaledVector(F, -R * cz).addScaledVector(Y, -tilt * cz + Math.sin(time * 0.8 + it.seed * 9) * 0.004);
      P.addScaledVector(F, -0.05 * hv);
      // facing you, turned with the ring as it goes round; the front one leans toward the pointer
      Q.copy(camera.quaternion).multiply(tmpQ.setFromEuler(e3.set(
        -S.lookY * 0.07 * front * front,
        -sx * 0.62 + S.lookX * 0.09 * front * front,
        it.seed * 0.08 * (1 - front),
      )));

      // rising out of the book: from the page, on a short arc, small and tumbling, into place
      if (k < 1) {
        P.lerpVectors(page, P, ek).addScaledVector(Y, Math.sin(Math.PI * k) * 0.22);
        Q.multiply(tmpQ.setFromEuler(e3.set((1 - ek) * 1.1 * (it.seed + 0.6), (1 - ek) * (sx >= 0 ? 1.6 : -1.6), (1 - ek) * it.seed * 1.4)));
      }
      it.g.position.copy(P);
      it.g.quaternion.copy(Q);
      // every print the same size in the air; distance does the rest
      const wsz = printPx(it.aspect) * wpp * it.aspect * (0.22 + 0.78 * ek) * (1 + hv * 0.03);
      it.g.scale.set(wsz, wsz, wsz);
      it.mesh.material.opacity = smoothstep(0, 0.15, k) * (0.72 + 0.28 * front);
      it.shadow.material.opacity = smoothstep(0.4, 1, k) * (0.18 + 0.36 * front);
      // nearer draws over farther
      it.mesh.renderOrder = 10 + Math.round(front * 40) * 2;
      it.shadow.renderOrder = it.mesh.renderOrder - 1;
    }

    // ── sand: a band of grains drifting round the ring with the prints ──
    sand.points.visible = n > 0 && (S.flow || sand.grains.some((g) => g.k > 0));
    if (sand.points.visible) {
      const turn = (-S.pos * Math.PI * 2) / Math.max(n, 1);
      sand.grains.forEach((g, i) => {
        g.k = S.flow ? Math.min(1, g.k + dt / (0.9 + g.delay)) : Math.max(0, g.k - dt / 0.5);
        g.a += dt * g.sp * 0.5;
        const a = g.a + turn, r = R * (0.86 + g.rad * 0.36) * (0.4 + 0.6 * easeOutCubic(g.k));
        P.copy(C).addScaledVector(X, r * Math.sin(a)).addScaledVector(F, -r * Math.cos(a))
          .addScaledVector(Y, -tilt * Math.cos(a) * (r / R) + g.y * 0.05 + Math.sin(time * 0.9 + g.wob) * 0.012 - 0.12);
        sand.pos[i * 3] = P.x; sand.pos[i * 3 + 1] = P.y; sand.pos[i * 3 + 2] = P.z;
        sand.alpha[i] = easeOutCubic(g.k) * (0.22 + 0.4 * (Math.cos(a) + 1) / 2) * (0.75 + 0.25 * Math.sin(time * 1.3 + g.wob));
      });
      sand.geo.attributes.position.needsUpdate = true;
      sand.geo.attributes.aAlpha.needsUpdate = true;
      sand.mat.uniforms.uScale.value = (view.h * Math.min(devicePixelRatio, 2)) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    }
  }

  function home() {
    S.state = 'shelf';
    seat.attach(album);
    album.position.set(0, 0, 0); album.quaternion.identity(); album.scale.set(1, 1, 1);
    album.visible = true;
    hinge.rotation.y = 0;
    album.traverse((m) => { if (m.isMesh) m.receiveShadow = true; });
    for (const it of S.items) { it.g.visible = false; it.k = 0; }
    for (const g of sand.grains) g.k = 0;
    sand.points.visible = false;
    veil.visible = false;
    if (el) el.hidden = true;
    // the desert's own chrome comes back once the book is home
    document.body.classList.remove('album-open');
  }
  /** turn the ring the short way round to print i */
  const go = (i) => { const n = S.items.length; if (!n) return; S.target += ringOffset(i, S.target, n); };

  return {
    get isOpen() { return S.state === 'out' || S.state === 'open'; },
    get busy() { return S.state !== 'shelf'; },
    preload: load,
    async open() {
      if (S.state === 'out' || S.state === 'open') return;
      load();
      if (S.state === 'shelf' && quick) {
        S.t = 0; S.cover = 1; S.away = 1; S.flowT = 0;
        S.pos = S.target = 0; S.vel = 0; S.shown = -1;
      } else if (S.state === 'shelf') {
        album.updateMatrixWorld(true);
        root.attach(album);
        startP.copy(album.position); startQ.copy(album.quaternion); startS.copy(album.scale);
        S.t = 0; S.cover = 0; S.away = 0; S.flowT = 0;
        S.pos = S.target = 0; S.vel = 0; S.shown = -1;
        album.traverse((m) => { if (m.isMesh) m.receiveShadow = false; });
      }
      S.state = 'out';
      if (el) { el.hidden = false; requestAnimationFrame(() => el.classList.add('on')); }
      document.body.classList.add('album-open');
    },
    close() {
      if (S.state !== 'out' && S.state !== 'open') return;
      S.state = 'back';
      S.hover = null; S.dragging = false;
      if (el) el.classList.remove('on', 'captioned');
    },
    /** a sideways drag turns the ring with the hand */
    spin(dxPx) {
      if (!this.isOpen || !S.items.length) return;
      const now = performance.now(), dtD = Math.max(1, now - (S.lastDragT || now - 16)) / 1000;
      S.dragging = true; S.lastDragT = now;
      const d = -dxPx / spreadPx();
      S.pos += d;
      S.dragV = S.dragV * 0.6 + (d / dtD) * 0.4;
      S.vel = S.dragV;
    },
    /** let go: settle on the print the drag was heading for */
    release() {
      if (!S.dragging) return;
      S.dragging = false;
      const fresh = performance.now() - S.lastDragT < 120 ? S.dragV : 0;
      S.target = Math.round(S.pos + clamp(fresh * 0.22, -1.6, 1.6));
      S.vel = fresh;
    },
    /** one print round (the arrows, the keys) */
    step(dir) { if (this.isOpen) S.target = Math.round(S.target) + dir; },
    update,
    hits() {
      if (S.state !== 'open') return [];
      return S.items.filter((it) => it.k > 0.9).map((it) => ({ id: 'photo-' + it.i, mesh: it.mesh, photo: it }));
    },
    setHover(it) { S.hover = it || null; },
    click(h) {
      if (h && h.photo) {
        // a print comes round to the front; the one in front hands over to the next
        if (h.photo.i !== wrap(Math.round(S.target), S.items.length)) go(h.photo.i); else this.step(1);
        return;
      }
      this.close();
    },
    dispose() {
      for (const it of S.items) { it.mesh.geometry.dispose(); it.mesh.material.map.dispose(); it.mesh.material.dispose(); it.shadow.geometry.dispose(); it.shadow.material.dispose(); }
      shadowTex.dispose();
      sand.geo.dispose(); sand.mat.dispose();
      veil.geometry.dispose(); veil.material.dispose();
      document.body.classList.remove('album-open');
      if (el) { el.hidden = true; el.classList.remove('on', 'captioned'); }
    },
  };
}
