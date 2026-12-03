import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { DIM } from './layout.js';
import { GROUPS, GROUP_KEYS, byGroup } from './data.js';
import { makeCanvas, canvasTexture, drawCover, rng, clamp, lerp, damp, smoothstep, easeInOutCubic, Spring, heightCanvasToNormal, prefersReducedMotion } from './util.js';
import { weather } from './weather.js';

const S = DIM.sleeve / 2;               // sleeve half-size (m)
const RECT = new THREE.Vector2(16 / 9, 1); // screen half-extents in sleeve half-sizes

/* ────────────────────────────────────────────────────────────────────────
   Weathered wood
   ──────────────────────────────────────────────────────────────────────── */

function woodCanvas(seed) {
  const W = 1024, H = 256;
  const [c, ctx] = makeCanvas(W, H);
  const r = rng(seed);
  ctx.fillStyle = '#7b5537'; ctx.fillRect(0, 0, W, H);
  // long grain, oiled
  for (let i = 0; i < 260; i++) {
    const y = r() * H, a = 0.04 + r() * 0.1, lw = 0.6 + r() * 2.4;
    ctx.strokeStyle = r() > 0.45 ? `rgba(48,30,18,${a * 1.4})` : `rgba(196,150,108,${a})`;
    ctx.lineWidth = lw;
    ctx.beginPath();
    for (let x = -10; x <= W + 10; x += 24) {
      const yy = y + Math.sin(x * 0.006 + i) * 5 + Math.sin(x * 0.021 + i * 1.7) * 1.4;
      x === -10 ? ctx.moveTo(x, yy) : ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  // knots
  for (let i = 0; i < 3; i++) {
    const x = r() * W, y = r() * H, rx = 10 + r() * 14;
    for (let k = 4; k >= 0; k--) {
      ctx.strokeStyle = `rgba(95,72,50,${0.12 + k * 0.06})`; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(x, y, rx + k * 7, rx * 0.45 + k * 3, 0, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(80,60,40,0.55)'; ctx.beginPath(); ctx.ellipse(x, y, rx * 0.6, rx * 0.3, 0, 0, Math.PI * 2); ctx.fill();
  }
  // checks / cracks along the grain
  for (let i = 0; i < 14; i++) {
    const x = r() * W, y = r() * H, len = 40 + r() * 160;
    ctx.strokeStyle = 'rgba(60,45,30,0.45)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + len, y + (r() - 0.5) * 4); ctx.stroke();
  }
  // bleached top, darker where sand sat
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, 'rgba(255,250,240,0.18)'); g.addColorStop(1, 'rgba(90,70,45,0.12)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  return c;
}

function woodMaterials() {
  const mats = [];
  for (let i = 0; i < 4; i++) {
    const c = woodCanvas(11 + i * 7);
    const [h, hctx] = makeCanvas(c.width, c.height);
    hctx.filter = 'grayscale(1) contrast(1.8) blur(0.6px)';
    hctx.drawImage(c, 0, 0);
    const m = new THREE.MeshStandardMaterial({
      map: canvasTexture(c), normalMap: canvasTexture(heightCanvasToNormal(h, 1.6), { srgb: false }),
      normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.62,
    });
    mats.push(weather(m, { dust: 0.22, bleach: 0.04, grime: 0.35, wear: 0.15, ground: 0 }));
  }
  return mats;
}

function ropeMaterial() {
  const [c, ctx] = makeCanvas(256, 64);
  ctx.fillStyle = '#b8603c'; ctx.fillRect(0, 0, 256, 64);
  for (let x = -64; x < 256; x += 12) {
    ctx.strokeStyle = 'rgba(90,70,45,0.55)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 40, 64); ctx.stroke();
    ctx.strokeStyle = 'rgba(240,228,200,0.45)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x + 5, 0); ctx.lineTo(x + 45, 64); ctx.stroke();
  }
  const t = canvasTexture(c, { repeat: true });
  t.repeat.set(6, 1);
  return weather(new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 }), { dust: 0.5, grime: 0.3 });
}

function stencil(word, count) {
  const W = 1500, H = 300;
  const [c, ctx] = makeCanvas(W, H);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let fs = 168;
  ctx.font = `600 ${fs}px Geist, sans-serif`;
  ctx.letterSpacing = '-2px';
  while (ctx.measureText(word).width > W * 0.9 && fs > 60) { fs -= 6; ctx.font = `600 ${fs}px Geist, sans-serif`; }
  // burned in: a soft scorch, then the letters
  ctx.filter = 'blur(6px)';
  ctx.fillStyle = 'rgba(20,12,6,0.28)';
  ctx.fillText(word, W / 2, 132);
  ctx.filter = 'none';
  ctx.fillStyle = 'rgba(24,15,8,0.9)';
  ctx.fillText(word, W / 2, 132);
  ctx.letterSpacing = '0px';
  ctx.font = '600 34px "Geist Mono", monospace';
  ctx.fillStyle = 'rgba(24,15,8,0.6)';
  ctx.fillText(`${count} PROJECTS`, W / 2, 262);
  return c;
}

/* ────────────────────────────────────────────────────────────────────────
   Album sleeves + vinyl
   ──────────────────────────────────────────────────────────────────────── */

function coverArt(p, img, index, group) {
  const W = 768;
  const [c, ctx] = makeCanvas(W, W);
  if (p.typographic || !img) {
    ctx.fillStyle = p.disc; ctx.fillRect(0, 0, W, W);
    ctx.fillStyle = 'rgba(0,0,0,0.13)';
    for (let y = 24; y < W; y += 26) for (let x = 24; x < W; x += 26) { ctx.beginPath(); ctx.arc(x, y, 1.8, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = p.ink; ctx.beginPath(); ctx.arc(W * 0.7, W * 0.36, W * 0.15, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#16140f';
    ctx.font = '700 104px Geist, sans-serif';
    ctx.fillText('EMBODIED', 46, W * 0.66);
    ctx.fillText('AI', 46, W * 0.66 + 104);
  } else {
    drawCover(ctx, img, 0, 0, W, W);
  }
  // album typography: the title and the year, nothing else
  const bot = ctx.createLinearGradient(0, W * 0.55, 0, W);
  bot.addColorStop(0, 'rgba(0,0,0,0)'); bot.addColorStop(1, 'rgba(0,0,0,0.62)');
  ctx.fillStyle = bot; ctx.fillRect(0, W * 0.55, W, W * 0.45);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'left';
  const name = p.short || p.title;
  ctx.font = `600 ${name.length > 10 ? 70 : 86}px Geist, sans-serif`;
  ctx.letterSpacing = '-2px';
  ctx.fillText(name, 38, W - 96);
  ctx.letterSpacing = '0px';
  ctx.font = '500 24px "Geist Mono", monospace';
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.fillText(String(p.year), 42, W - 46);
  // ring wear: the record has pressed its outline into the card
  ctx.strokeStyle = 'rgba(255,255,255,0.09)'; ctx.lineWidth = 16;
  ctx.beginPath(); ctx.arc(W / 2, W / 2, W * 0.43, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  ctx.beginPath(); ctx.arc(W / 2, W / 2, W * 0.13, 0, Math.PI * 2); ctx.fill();
  // corner whitening
  const r = rng(index * 13 + 7);
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  for (const [x, y] of [[0, 0], [W, 0], [0, W], [W, W]]) for (let i = 0; i < 40; i++) ctx.fillRect(x + (r() - 0.5) * 34, y + (r() - 0.5) * 34, 2, 2);
  return c;
}

function backCover(p) {
  const W = 512;
  const [c, ctx] = makeCanvas(W, W);
  ctx.fillStyle = '#efe8da'; ctx.fillRect(0, 0, W, W);
  ctx.fillStyle = '#1d1b18';
  ctx.font = '600 20px "Geist Mono", monospace';
  ctx.fillText('SIENNA CHEN', 34, 54);
  ctx.font = '600 42px Geist, sans-serif';
  ctx.fillText(p.short || p.title, 32, 118);
  ctx.font = '500 19px "Geist Mono", monospace';
  const tracks = [p.kicker, ...p.tags.slice(0, 4), String(p.year)];   // one side of six tracks: A1–A3, B1–B3
  tracks.forEach((t, i) => {
    ctx.fillText(`${i < 3 ? 'A' : 'B'}${(i % 3) + 1}  ${t.toUpperCase()}`, 34, 190 + i * 36);
  });
  ctx.fillRect(34, W - 80, 120, 34);
  ctx.fillStyle = '#efe8da';
  ctx.fillText('33⅓ RPM', 44, W - 57);
  return c;
}

function grooveNormal() {
  const N = 512;
  const [c, ctx] = makeCanvas(N, N);
  const img = ctx.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = x - N / 2 + 0.5, dy = y - N / 2 + 0.5, r = Math.hypot(dx, dy);
    const g = Math.sin(r * 1.9) * 0.35;
    const nx = (dx / (r || 1)) * g, ny = (dy / (r || 1)) * g;
    const o = (y * N + x) * 4;
    img.data[o] = (nx * 0.5 + 0.5) * 255; img.data[o + 1] = (-ny * 0.5 + 0.5) * 255; img.data[o + 2] = 255; img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvasTexture(c, { srgb: false });
}

function vinylLabel(p) {
  const W = 256;
  const [c, ctx] = makeCanvas(W, W);
  ctx.fillStyle = p.ink; ctx.fillRect(0, 0, W, W);
  ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(W / 2, W / 2, W * 0.46, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = 'rgba(0,0,0,0.78)';
  ctx.textAlign = 'center';
  ctx.font = '600 22px Geist, sans-serif';
  ctx.fillText((p.short || p.title).toUpperCase(), W / 2, W / 2 - 34);
  ctx.font = '500 15px "Geist Mono", monospace';
  ctx.fillText('SIENNA CHEN · ' + p.year, W / 2, W / 2 + 46);
  ctx.fillStyle = '#0b0b0b';
  ctx.beginPath(); ctx.arc(W / 2, W / 2, W * 0.035, 0, Math.PI * 2); ctx.fill();
  return canvasTexture(c);
}

// the card an album becomes when its crate opens: a catalogue card from the same desert —
// warm paper, the picture mounted like a print (16:9, so a card video drops straight in),
// the title with its year at the right, two lines, the tags
const CARD_W = 1200, CARD_H = 1050, CARD_A = CARD_H / CARD_W;
const CARD_M = 24, CARD_IW = CARD_W - CARD_M * 2, CARD_IH = Math.round(CARD_IW * 9 / 16), CARD_R = 16;
function projectCard(p, img) {
  const W = CARD_W, H = CARD_H, m = CARD_M, IW = CARD_IW, IH = CARD_IH, pad = 46, TW = W - pad * 2;
  const [c, ctx] = makeCanvas(W, H);
  ctx.fillStyle = '#faf8f4'; ctx.beginPath(); ctx.roundRect(0, 0, W, H, 30); ctx.fill();
  // the print
  ctx.save();
  ctx.beginPath(); ctx.roundRect(m, m, IW, IH, CARD_R); ctx.clip();
  if (img) drawCover(ctx, img, m, m, IW, IH, 0.5, 0.4); else { ctx.fillStyle = '#e8e0d2'; ctx.fillRect(m, m, IW, IH); }
  ctx.restore();
  ctx.strokeStyle = 'rgba(60,40,20,0.1)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(m, m, IW, IH, CARD_R); ctx.stroke();
  // the words are HTML laid over the card (see ui.js), so they stay sharp
  ctx.strokeStyle = 'rgba(60,40,20,0.12)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(1.5, 1.5, W - 3, H - 3, 29); ctx.stroke();
  return c;
}

const labelPars = /* glsl */`
uniform sampler2D uArt, uPoster, uVideo;
uniform float uMorph, uVideoMix, uHover, uPosterReady;
uniform vec2 uRect;
varying vec2 vL;
float sdRBox(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
vec3 scr;
float scrW;
`;
const labelMap = /* glsl */`
  float lm = uMorph;
  float lms = lm * lm * (3.0 - 2.0 * lm);
  float sd = mix(sdRBox(vL, vec2(1.0), 0.03), sdRBox(vL, uRect, 0.1), lms);
  float aa = max(fwidth(sd), 1e-4);
  float lAlpha = 1.0 - smoothstep(-aa, aa, sd);
  if (lAlpha < 0.003) discard;
  vec4 art = texture2D(uArt, clamp(vL * 0.5 + 0.5, 0.0, 1.0));
  diffuseColor.rgb *= art.rgb * (1.0 + uHover * 0.08);
  diffuseColor.a *= lAlpha;
  vec2 uvS = vL / uRect * 0.5 + 0.5;
  // until the poster arrives, fill the frame with the album art (cover-fit), never black
  vec3 artFill = sRGBTransferOETF(vec4(texture2D(uArt, clamp(vec2(vL.x / uRect.x, vL.y / uRect.x) * 0.5 + 0.5, 0.0, 1.0)).rgb, 1.0)).rgb;
  scr = mix(mix(artFill, texture2D(uPoster, uvS).rgb, uPosterReady), texture2D(uVideo, uvS).rgb, uVideoMix);
  scrW = max(smoothstep(0.08, 0.7, lm), smoothstep(0.99, 1.03, max(abs(vL.x), abs(vL.y))) * step(0.001, lm));
`;

function labelMaterial(artTex) {
  const u = {
    uArt: { value: artTex }, uPoster: { value: null }, uVideo: { value: null },
    uMorph: { value: 0 }, uVideoMix: { value: 0 }, uHover: { value: 0 }, uPosterReady: { value: 0 }, uRect: { value: RECT },
  };
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0, transparent: true });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vL;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvL = position.xy / ${S.toFixed(5)};`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + labelPars)
      .replace('#include <map_fragment>', labelMap)
      .replace('#include <colorspace_fragment>', '#include <colorspace_fragment>\ngl_FragColor.rgb = mix(gl_FragColor.rgb, scr, scrW);');
  };
  m.customProgramCacheKey = () => 'sleeve-label-v2';
  weather(m, { dust: 0.1, grime: 0, wear: 0.15 });
  return { material: m, u };
}


/** where the words go on a card: the band under the picture, as fractions of its height */
export const CARD_TEXT_TOP = (CARD_M + CARD_IH) / CARD_H;

export function createCrates({ layout, baseHeight, covers, thumbs = {} }) {
  const C = DIM.crate;
  const woods = woodMaterials();
  const edgeMat = woods[1];
  const rope = ropeMaterial();
  const nailMat = new THREE.MeshStandardMaterial({ color: '#4b4038', metalness: 0.6, roughness: 0.6 });
  const card = weather(new THREE.MeshStandardMaterial({ color: '#e9e1d2', roughness: 0.85 }), { dust: 0.25, grime: 0.2, wear: 0.2 });
  const grooves = grooveNormal();
  const vinylMat = new THREE.MeshPhysicalMaterial({ color: '#0d0d0f', roughness: 0.32, metalness: 0.1, normalMap: grooves, normalScale: new THREE.Vector2(0.5, 0.5), clearcoat: 1, clearcoatRoughness: 0.14 });
  const sleeveGeo = new RoundedBoxGeometry(S * 2, S * 2, 0.02, 2, 0.004); // a proper sleeve, thick enough to read in the crate
  const labelGeo = new THREE.PlaneGeometry(S * 2 * RECT.x, S * 2 * RECT.y);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide });
  const hitSqGeo = new THREE.PlaneGeometry(S * 2.12, S * 2.12);
  const hitRectGeo = new THREE.PlaneGeometry(S * 2 * RECT.x, S * 2 * RECT.y);
  const cardGeo = new THREE.PlaneGeometry(S * 2, S * 2 * CARD_A);
  // a card's moving picture: a plane over the print, rounded by an alpha mask
  const cardVidGeo = new THREE.PlaneGeometry((S * 2 * CARD_IW) / CARD_W, (S * 2 * CARD_IH) / CARD_W);
  const cardVidY = S * 2 * CARD_A * (0.5 - (CARD_M + CARD_IH / 2) / CARD_H);
  const cardVidMask = (() => {
    const w = 640, h = Math.round((w * CARD_IH) / CARD_IW);
    const [mc, mx] = makeCanvas(w, h);
    mx.fillStyle = '#000'; mx.fillRect(0, 0, w, h);
    mx.fillStyle = '#fff'; mx.beginPath(); mx.roundRect(0, 0, w, h, (CARD_R * w) / CARD_IW); mx.fill();
    return canvasTexture(mc, { srgb: false, mipmaps: false });
  })();
  const vinylGeo = new THREE.CylinderGeometry(S * 0.9, S * 0.9, 0.003, 96);
  vinylGeo.rotateX(Math.PI / 2);

  const crates = {};
  const discs = []; // the albums (kept as "discs" for the interaction API)

  for (const key of GROUP_KEYS) {
    const spec = layout.crates[key];
    const g = new THREE.Group();
    g.name = 'crate-' + key;
    g.rotation.order = 'YXZ';
    const SC = C.scale || 1;
    g.position.set(spec.x, baseHeight(spec.x, spec.z) - C.sink * SC, spec.z);
    g.rotation.set(spec.tiltX, spec.rot, spec.tiltZ);
    g.scale.setScalar(SC);
    const r = rng(key.length * 31);
    const pickWood = () => woods[Math.floor(r() * woods.length)];
    const add = (m) => { m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };

    const sl = C.slat, post = 0.04;
    const innerW = C.w - sl * 2, innerD = C.d - sl * 2;
    // solid ends (front carries the stencil), slatted long sides
    const endShape = (withHandle) => {
      const sh = new THREE.Shape();
      sh.moveTo(-C.w / 2, 0); sh.lineTo(C.w / 2, 0); sh.lineTo(C.w / 2, C.h); sh.lineTo(-C.w / 2, C.h); sh.lineTo(-C.w / 2, 0);
      if (withHandle) {
        const p = new THREE.Path();
        const hw = 0.07, hh = 0.02, cy = C.h - 0.055;
        p.moveTo(-hw, cy - hh); p.lineTo(hw, cy - hh); p.absarc(hw, cy, hh, -Math.PI / 2, Math.PI / 2, false);
        p.lineTo(-hw, cy + hh); p.absarc(-hw, cy, hh, Math.PI / 2, Math.PI * 1.5, false);
        sh.holes.push(p);
      }
      const geo = new THREE.ExtrudeGeometry(sh, { depth: sl, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 1, curveSegments: 12 });
      geo.translate(0, 0, -sl / 2);
      const uv = geo.attributes.uv, pos = geo.attributes.position;
      for (let i = 0; i < uv.count; i++) {
        if (Math.abs(Math.abs(pos.getZ(i)) - sl / 2) < 0.004) uv.setXY(i, pos.getX(i) / C.w + 0.5, pos.getY(i) / C.h);
        else uv.setXY(i, uv.getX(i) * 3, uv.getY(i) * 30);
      }
      return geo;
    };
    const frontEnd = add(new THREE.Mesh(endShape(true), [pickWood(), edgeMat]));
    frontEnd.position.z = C.d / 2 - sl / 2;
    const backEnd = add(new THREE.Mesh(endShape(true), [pickWood(), edgeMat]));
    backEnd.position.z = -C.d / 2 + sl / 2;
    const slH = 0.1, gap = 0.035;
    for (let i = 0; i < 3; i++) {
      const y = 0.012 + slH / 2 + i * (slH + gap);
      for (const sx of [-1, 1]) {
        const m = add(new THREE.Mesh(new RoundedBoxGeometry(sl, slH, C.d - sl * 2 + 0.004, 2, 0.005), pickWood()));
        m.position.set(sx * (C.w / 2 - sl / 2), y, 0);
        m.rotation.x = (r() - 0.5) * 0.01;
      }
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const m = add(new THREE.Mesh(new RoundedBoxGeometry(post, C.h - 0.02, post, 2, 0.006), pickWood()));
      m.position.set(sx * (C.w / 2 - sl - post / 2 + 0.004), C.h / 2, sz * (C.d / 2 - sl - post / 2 + 0.004));
    }
    const floor = add(new THREE.Mesh(new THREE.BoxGeometry(innerW, 0.018, innerD), pickWood()));
    floor.position.y = 0.009;
    // nail heads along the ends
    const nailGeo = new THREE.SphereGeometry(0.0055, 8, 6);
    for (const sz of [-1, 1]) for (const sx of [-1, 1]) for (const y of [0.06, 0.2, 0.34]) {
      const n = new THREE.Mesh(nailGeo, nailMat);
      n.position.set(sx * (C.w / 2 - sl * 0.5), y, sz * (C.d / 2 + 0.0015));
      n.scale.set(1, 1, 0.4);
      g.add(n);
    }
    // stencil high on the front end, where the sand can't reach
    const st = new THREE.Mesh(
      new THREE.PlaneGeometry(C.w * 0.94, C.w * 0.94 * (300 / 1500)),
      new THREE.MeshStandardMaterial({ map: canvasTexture(stencil(GROUPS[key].stencil, byGroup(key).length)), transparent: true, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 })
    );
    st.position.set(0, C.h - 0.17, C.d / 2 + 0.0045);
    st.receiveShadow = true;
    g.add(st);
    // a little sand has blown into the front corner
    const drift = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), weather(new THREE.MeshStandardMaterial({ color: '#e3d4b6', roughness: 0.96 }), { dust: 0 }));
    drift.scale.set(0.16, 0.05, 0.11);
    drift.position.set(-innerW / 2 + 0.11, 0.016, innerD / 2 - 0.08);
    drift.receiveShadow = true;
    g.add(drift);

    const hit = new THREE.Mesh(new THREE.BoxGeometry(C.w + 0.08, C.h + 0.28, C.d + 0.08), hitMat);
    hit.position.y = (C.h + 0.28) / 2;
    g.add(hit);

    const crate = { key, group: g, hit, discs: [], openTarget: 0, spec, baseY: g.position.y, lift: new Spring(0, 260, 20), scroll: 0, scrollV: 0, scrollMax: 0, scrollT: 0, held: false };
    crates[key] = crate;

    // lean angles from front to back, the back one nearly upright against the crate;
    // computed dynamically for ANY n >= 1 so records never produce NaN or overflow the crate
    const n = byGroup(key).length;
    const leans = Array.from({ length: n }, (_, idx) => (n <= 1 ? 0.14 : lerp(0.37, 0.1, idx / (n - 1))));
    const zb = new Array(n);
    const backInner = -C.d / 2 + sl;
    const frontLimit = C.d / 2 - sl - 0.02;
    zb[n - 1] = backInner + S * 2 * Math.sin(leans[n - 1]) + 0.016;
    const maxSpan = Math.max(0.12, frontLimit - zb[n - 1]);
    const rawStep = n > 1 ? Math.min(0.05, (maxSpan - S * 2 * (Math.sin(leans[0]) - Math.sin(leans[n - 1]))) / (n - 1)) : 0;
    const step = Math.max(0.018, rawStep);
    for (let i = n - 2; i >= 0; i--) zb[i] = zb[i + 1] + S * 2 * (Math.sin(leans[i]) - Math.sin(leans[i + 1])) + step;
    const sway = [0.0, 0.026, -0.022, 0.03, -0.018, 0.02];
    byGroup(key).forEach((p, i) => {
      const lean = leans[i];
      const rest = new THREE.Object3D();
      rest.position.set(sway[i % sway.length] + (r() - 0.5) * 0.008, 0.018 + S * Math.cos(lean), zb[i] - S * Math.sin(lean));
      rest.rotation.set(-lean, (r() - 0.5) * 0.05, (r() - 0.5) * 0.02);
      g.add(rest);

      const disc = new THREE.Group();
      disc.name = 'album-' + p.slug;
      const back = new THREE.MeshStandardMaterial({ map: canvasTexture(backCover(p)), roughness: 0.8 });
      const body = new THREE.Mesh(sleeveGeo, [card, card, card, card, card, weather(back, { dust: 0.15, grime: 0, wear: 0.2 })]);
      body.castShadow = true; body.receiveShadow = true;
      body.rotation.y = Math.PI; // printed back faces away from the cover
      const art = canvasTexture(coverArt(p, covers[p.slug], i, key));
      const { material, u } = labelMaterial(art);
      const label = new THREE.Mesh(labelGeo, material);
      label.position.z = 0.0107;
      label.receiveShadow = true;
      label.renderOrder = 0;
      // the record inside: it slides out when you look at it
      const vinyl = new THREE.Group();
      const disk = new THREE.Mesh(vinylGeo, vinylMat);
      disk.castShadow = true;
      const vlabel = new THREE.Mesh(new THREE.CircleGeometry(S * 0.31, 48), new THREE.MeshStandardMaterial({ map: vinylLabel(p), roughness: 0.6 }));
      vlabel.position.z = 0.0016;
      vinyl.add(disk, vlabel);
      vinyl.visible = false;
      const hitC = new THREE.Mesh(hitSqGeo, hitMat);
      hitC.position.z = 0.0125;
      const hitR = new THREE.Mesh(hitRectGeo, hitMat);
      hitR.position.z = 0.0125;
      hitR.userData.disabled = true;
      // the card it becomes when the crate opens (drawn the first time it is needed)
      const cardMesh = new THREE.Mesh(cardGeo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, toneMapped: false, depthWrite: false }));
      cardMesh.position.z = 0.0155;
      cardMesh.visible = false;
      cardMesh.renderOrder = 3;
      let cardVid = null;
      if (p.cardVideo) {
        cardVid = new THREE.Mesh(cardVidGeo, new THREE.MeshBasicMaterial({ alphaMap: cardVidMask, transparent: true, opacity: 0, toneMapped: false, depthWrite: false }));
        cardVid.position.set(0, cardVidY, 0.0004);
        cardVid.visible = false;
        cardVid.renderOrder = 4;
        cardMesh.add(cardVid);
      }
      const hitK = new THREE.Mesh(cardGeo, hitMat);
      hitK.position.z = 0.0165;
      disc.add(vinyl, body, label, hitC, hitR, cardMesh, hitK);
      disc.position.copy(rest.position);
      disc.quaternion.copy(rest.quaternion);
      g.add(disc);
      const d = {
        p, i, crate, disc, body, label, u, rest, hitC, hitR, vinyl, card: cardMesh, hitK, cardO: 0,
        t: new Spring(0, 95, 14.5), delay: 0, hover: new Spring(0, 240, 22), slide: new Spring(0, 120, 16),
        stage: 0, stageTarget: 0, video: null, videoTex: null, poster: null,
        cardVid, cv: null, cvReady: false, cvMix: 0,
      };
      crate.discs.push(d);
      discs.push(d);
    });
  }

  // ── an open crate: its albums in a calm grid in front of the camera ──
  const fwd = new THREE.Vector3();
  function ndcToWorld(camera, x, y, depth, out) {
    out.set(x, y, 0.5).unproject(camera).sub(camera.position).normalize();
    camera.getWorldDirection(fwd);
    const k = depth / Math.max(out.dot(fwd), 1e-3);
    return out.multiplyScalar(k).add(camera.position);
  }
  const worldPerPx = (camera, depth, vh) => (2 * depth * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / vh;

  // a phone held upright: the cards in one column, each nearly the width of the screen, the stack
  // scrolling under the finger (STACK_TOP leaves room for the crate's name at the top)
  const STACK_SIDE = 26, STACK_TOP = 96, STACK_BOTTOM = 84, STACK_GAP = 26;
  let stacked = false;
  /** target rects in px (y up, origin at the screen centre): a grid of cards, or one album large */
  function gridLayout(crate, view, L) {
    const tall = L.name === 'tall';
    const n = crate.discs.length;
    stacked = tall;
    if (tall) {
      const cell = Math.min(view.w - STACK_SIDE * 2, 520), ch = cell * CARD_A;
      const top = view.h / 2 - STACK_TOP;
      crate.scrollMax = Math.max(0, n * ch + (n - 1) * STACK_GAP + STACK_TOP + STACK_BOTTOM - view.h);
      for (const d of crate.discs) { d.homeX = 0; d.homeY = top - ch / 2 - d.i * (ch + STACK_GAP); d.tw = cell; d.th = ch; }
      return;
    }
    const cols = n === 4 ? 2 : Math.min(3, n), rows = Math.ceil(n / cols);
    // cards are sized for two rows at most; a third row waits below and the grid scrolls to it
    const fit = Math.min(rows, 2);
    const gap = 22;
    const rw = Math.min(view.w * 0.92, 1480), rh = view.h * 0.8;
    const cell = Math.min((rw - gap * (cols - 1)) / cols, (rh - gap * (fit - 1)) / fit / CARD_A);
    const ch = cell * CARD_A;
    const gh = fit * ch + (fit - 1) * gap;
    const cy = -view.h * 0.025;
    crate.scrollMax = (rows - fit) * (ch + gap);
    const hov = staged && staged.crate === crate ? staged : null;
    for (const d of crate.discs) {
      const col = d.i % cols, row = Math.floor(d.i / cols);
      // a short last row sits centred
      const inRow = Math.min(cols, n - row * cols);
      const rowW = inRow * cell + (inRow - 1) * gap;
      d.homeX = -rowW / 2 + cell / 2 + col * (cell + gap);
      d.homeY = cy + gh / 2 - ch / 2 - row * (ch + gap);
      d.tw = cell; d.th = ch;
      if (d === hov) {
        // the chosen one, large, a little above centre so its caption fits below
        let th = clamp(view.h * 0.48, 200, 460), tw = th * RECT.x;
        if (tw > view.w - 32) { tw = view.w - 32; th = tw / RECT.x; }
        d.tw = tw; d.th = th;
        d.homeX = 0; d.homeY = view.h * 0.1 - crate.scroll;
      }
    }
  }
  /** the stack under a finger: dy in screen px (down is positive); past either end it gives a little */
  function scrollBy(dy) {
    const c = Object.values(crates).find((x) => x.openTarget);
    if (!c || !(stacked || c.scrollMax > 0)) return;
    const now = performance.now(), dt = (now - c.scrollT) / 1000;
    const over = c.scroll < 0 || c.scroll > c.scrollMax;
    c.scroll -= dy * (over ? 0.35 : 1);
    c.scrollV = dt > 0.1 ? 0 : lerp(c.scrollV, -dy / Math.max(dt, 1e-3), 0.45);
    c.scrollT = now; c.held = true;
  }
  /** a mouse wheel over a grid taller than the screen: dy in px, down is positive */
  function wheel(dy) {
    const c = Object.values(crates).find((x) => x.openTarget);
    if (c) { c.scroll = clamp(c.scroll + dy, 0, c.scrollMax); c.scrollV = 0; }
  }
  /** the finger lifts: the stack keeps going a little, and comes back from past the end */
  function scrollRelease() {
    for (const c of Object.values(crates)) {
      if (c.held && performance.now() - c.scrollT > 80) c.scrollV = 0;
      c.held = false;
    }
  }
  function scrollStep(c, dt) {
    if (c.held || !(stacked || c.scrollMax > 0)) return;
    const bound = clamp(c.scroll, 0, c.scrollMax);
    if (bound !== c.scroll) { c.scroll = damp(c.scroll, bound, 16, dt); c.scrollV = 0; if (Math.abs(c.scroll - bound) < 0.2) c.scroll = bound; return; }
    if (Math.abs(c.scrollV) < 2) { c.scrollV = 0; return; }
    c.scroll += c.scrollV * dt;
    c.scrollV *= Math.exp(-dt * 3.2);
    // a fling past the end: let it run on a touch, then spring back
    if (c.scroll < 0 || c.scroll > c.scrollMax) c.scrollV *= Math.exp(-dt * 30);
  }
  function solve(crate, view, L, dt) {
    gridLayout(crate, view, L);
    const k = 1 - Math.exp(-dt * 10);
    for (const d of crate.discs) {
      if (d.sx === undefined || (!crate.openTarget && d.t.value < 0.02)) { d.sx = d.homeX; d.sy = d.homeY; d.w = d.tw; d.h = d.th; }
      d.sx += (d.homeX - d.sx) * k;
      d.sy += (d.homeY - d.sy) * k;
      d.w += (d.tw - d.w) * k;
      d.h += (d.th - d.h) * k;
    }
  }

  // a soft veil behind the open albums, so they read against the scene
  const veil = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#f4f0e8', transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
  veil.renderOrder = 1;
  veil.frustumCulled = false;
  veil.visible = false;
  let veilT = 0;

  // ── video ─────────────────────────────────────────────────────────
  const loader = new THREE.TextureLoader();
  const videoCache = [];
  function ensurePoster(d) {
    if (!d.p.hasVideo || d.poster) return;
    d.poster = loader.load(`assets/video/${d.p.slug}.jpg`, () => { d.u.uPosterReady.value = 1; });
    d.poster.colorSpace = THREE.NoColorSpace;
    d.u.uPoster.value = d.poster;
  }
  function startVideo(d) {
    if (!d.p.hasVideo) return;
    ensurePoster(d);
    if (!d.video) {
      const v = document.createElement('video');
      v.muted = true; v.loop = true; v.playsInline = true; v.preload = 'auto';
      v.setAttribute('playsinline', ''); v.setAttribute('muted', '');
      v.src = `assets/video/${d.p.slug}.mp4?v=e5830fd054`;
      const tex = new THREE.VideoTexture(v);
      tex.colorSpace = THREE.NoColorSpace;
      tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
      d.video = v; d.videoTex = tex; d.videoReady = false;
      const ready = () => { if (v.readyState >= 2) d.videoReady = true; };
      v.addEventListener('playing', ready);
      v.addEventListener('timeupdate', ready);
      v.addEventListener('loadeddata', ready);
      videoCache.push(d);
      if (videoCache.length > 4) {
        const old = videoCache.shift();
        if (old !== d && old.stageTarget === 0 && old.video) {
          old.video.pause(); old.video.removeAttribute('src'); old.video.load();
          old.videoTex.dispose(); old.video = null; old.videoTex = null; old.videoReady = false;
          old.u.uVideo.value = null; old.u.uVideoMix.value = 0;
        }
      }
    }
    d.u.uVideo.value = d.videoTex;
    try { d.video.currentTime = 0; } catch (e) { /* not seekable yet */ }
    const pr = d.video.play();
    if (pr && pr.catch) pr.catch(() => {});
  }
  function stopVideo(d) { if (d.video && !d.video.paused) d.video.pause(); }

  function ensureCard(d) {
    const thumb = thumbs[d.p.slug];
    // a card first drawn from the square cover is drawn again once its 16:9 thumbnail is here
    if (d.card.material.map && (d.cardThumb || !thumb)) return;
    if (d.card.material.map) d.card.material.map.dispose();
    d.card.material.map = canvasTexture(projectCard(d.p, thumb || covers[d.p.slug]));
    d.cardThumb = !!thumb;
    d.card.material.needsUpdate = true;
  }
  /** a thumbnail has arrived: redraw its card if one was already made from the cover */
  function refreshCard(slug) {
    for (const d of discs) if (d.p.slug === slug && d.card.material.map) ensureCard(d);
  }
  // card videos loop silently while their card is on screen; the printed still (the clip's
  // first frame) holds the place until the video has a frame of its own
  const stillCards = prefersReducedMotion();
  function playCardVideo(d) {
    if (!d.cardVid || stillCards) return;
    if (!d.cv) {
      const v = document.createElement('video');
      v.muted = true; v.loop = true; v.playsInline = true; v.preload = 'auto';
      v.setAttribute('playsinline', ''); v.setAttribute('muted', '');
      v.src = `assets/video/card-${d.p.slug}.mp4?v=e5830fd054`;
      const tex = new THREE.VideoTexture(v);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
      const ready = () => { if (v.readyState >= 2 && !v.paused) d.cvReady = true; };
      v.addEventListener('playing', ready);
      v.addEventListener('timeupdate', ready);
      d.cv = v;
      d.cardVid.material.map = tex;
      d.cardVid.material.needsUpdate = true;
    }
    if (d.cv.paused && !d.cvBlocked) {
      const pr = d.cv.play();
      // a play() cut short by a pause() is not a refusal; only autoplay policy is
      if (pr && pr.catch) pr.catch((e) => { if (e && e.name === 'NotAllowedError') d.cvBlocked = true; });
    }
  }
  function pauseCardVideo(d) {
    if (d.cv && !d.cv.paused) d.cv.pause();
  }
  // where autoplay is refused, the first touch lets the cards move
  addEventListener('pointerdown', () => { for (const d of discs) d.cvBlocked = false; }, { passive: true });

  // ── state ─────────────────────────────────────────────────────────
  let staged = null;

  function setOpen(key, open) {
    const c = crates[key];
    const target = open ? 1 : 0;
    if (c.openTarget === target) return;
    c.openTarget = target;
    c.scroll = 0; c.scrollV = 0; c.held = false;
    const n = c.discs.length;
    c.discs.forEach((d, i) => {
      d.delay = open ? i * 0.06 : (n - 1 - i) * 0.035;
      d.pending = target;
      if (open) { ensurePoster(d); ensureCard(d); }
    });
    if (!open && staged && staged.crate === c) setStage(null);
  }

  /** choose an album: it grows into its video, the others go back into the crate */
  function setStage(d) {
    if (staged === d) return;
    const prev = staged;
    if (prev) { prev.stageTarget = 0; prev.hitR.userData.disabled = true; }
    staged = d;
    if (d) {
      d.stageTarget = 1;
      d.pending = 1; d.delay = 0;
      d.hitR.userData.disabled = false;
      startVideo(d);
    }
  }
  /** an open crate swapped for another at once: the old cards vanish, the new ones are in place, fading in
      (fade: false, coming back to the desert: they are simply there; rise: the phone's way of opening a
      crate, the cards rising a little into place one after another instead of flying out of it) */
  function swapOpen(key, { fade = true, rise = false } = {}) {
    staged = null;
    for (const c of Object.values(crates)) {
      const on = c.key === key;
      c.openTarget = on ? 1 : 0;
      c.scroll = 0; c.scrollV = 0; c.held = false;
      for (const d of c.discs) {
        d.pending = undefined; d.delay = 0; d.stage = 0; d.stageTarget = 0;
        d.t.snap(on ? 1 : 0);
        d.sx = undefined;
        d.fold = false;
        d.rise = on && rise;
        d.fade = on && fade ? (d.rise ? -d.i * 0.22 : 0) : 1;
        if (on) { ensurePoster(d); ensureCard(d); }
      }
    }
  }
  /** the phone closing a crate: the cards fade where they are, then go back into it unseen */
  function fold() {
    staged = null;
    for (const c of Object.values(crates)) {
      if (!c.openTarget) continue;
      c.openTarget = 0;
      for (const d of c.discs) { d.pending = undefined; d.fold = true; d.fade = Math.min(1, d.fade ?? 1); }
    }
  }
  let hoverKey = null;
  function setHover(key) { hoverKey = key; }

  const tmpQ = new THREE.Quaternion(), qCam = new THREE.Quaternion(), qTilt = new THREE.Quaternion(), eul = new THREE.Euler();
  const p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), p2 = new THREE.Vector3(), slot = new THREE.Vector3(), pos = new THREE.Vector3();
  const upW = new THREE.Vector3(), camUp = new THREE.Vector3(), q0 = new THREE.Quaternion(), q = new THREE.Quaternion();

  function update(dt, camera, view, L) {
    const time = performance.now() / 1000;
    for (const c of Object.values(crates)) {
      if (c.openTarget || c.discs.some((d) => d.t.value > 0.001)) { solve(c, view, L, dt); scrollStep(c, dt); }
      c.lift.target = hoverKey === c.key && !c.openTarget ? 1 : 0;
      // sinkY: set by the sand stage while the crate goes under and comes back
      c.group.position.y = c.baseY + c.lift.step(dt) * 0.035 - (c.sinkY || 0);
    }
    // the veil sits just behind the albums and follows the camera
    const anyOpen = Object.values(crates).some((c) => c.openTarget);
    veilT = clamp(veilT + (anyOpen ? dt / 0.35 : -dt / 0.3), 0, 1);
    veil.visible = veilT > 0.001;
    if (veil.visible) {
      const vd = 2.1;
      camera.getWorldDirection(fwd);
      veil.position.copy(camera.position).addScaledVector(fwd, vd);
      veil.quaternion.copy(camera.quaternion);
      const vh = 2 * vd * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
      veil.scale.set(vh * camera.aspect * 1.1, vh * 1.1, 1);
      veil.material.opacity = easeInOutCubic(veilT) * (stacked ? 0.74 : 0.62);   // a phone: the cards read against the sand alone
    }
    for (const d of discs) {
      if (d.pending !== undefined) {
        d.delay -= dt;
        if (d.delay <= 0) { d.t.target = d.pending; d.pending = undefined; }
      }
      d.t.step(dt);
      d.hover.step(dt);
      d.slide.target = d.hover.target > 0 && d.stageTarget === 0 ? 1 : 0;
      d.slide.step(dt);
      d.stage = clamp(d.stage + (d.stageTarget ? 1 / 0.5 : -1 / 0.38) * dt, 0, 1);
      if (d.stage === 0 && !d.stageTarget) stopVideo(d);

      const t = clamp(d.t.value, -0.05, 1.08);
      const g = d.crate.group;
      d.screen = null;
      if (t <= 0.0005 && d.stage === 0) {
        if (d.disc.parent !== g) g.attach(d.disc);
        d.disc.position.copy(d.rest.position);
        d.disc.quaternion.copy(d.rest.quaternion);
        d.disc.scale.setScalar(1);
        d.u.uMorph.value = 0;
        d.body.visible = true;
        d.label.visible = true;
        d.label.renderOrder = 0;
        d.vinyl.visible = false;
        d.card.visible = false; d.cardO = 0;
        if (d.cardVid) { pauseCardVideo(d); d.cvMix = 0; d.cardVid.visible = false; }
        continue;
      }
      if (d.disc.parent !== g.parent) g.parent.attach(d.disc);
      d.rest.getWorldPosition(p0);
      d.rest.getWorldQuaternion(q0);
      // where the solver put it
      const depth = d === staged ? 1.55 : 1.75;
      // folding (phone): fade out, then back into the crate at once
      if (d.fold) {
        d.fade -= dt / 0.2;
        if (d.fade <= 0) { d.fold = false; d.rise = false; d.fade = 1; d.t.snap(0); d.sx = undefined; d.crate.scroll = 0; d.screen = null; d.card.visible = false; d.cardO = 0; if (d.cardVid) { pauseCardVideo(d); d.cardVid.visible = false; } continue; }
      } else d.fade = Math.min(1, (d.fade ?? 1) + dt / (d.rise ? 0.34 : 0.22));
      const fv = clamp(d.fade, 0, 1);
      // rising (phone): from a little below its place, easing in
      const sy = d.sy + d.crate.scroll - (d.rise && !d.fold ? Math.pow(1 - fv, 3) * 34 : 0);   // the stack's scroll, on a phone
      ndcToWorld(camera, (d.sx * 2) / view.w, (sy * 2) / view.h, depth, slot);
      // chosen (or still letting go): it is a screen, S*2*RECT.x wide; otherwise a card, S*2 wide
      const isStaged = d === staged || d.stage > 0.001;
      const fanScale = (d.w * worldPerPx(camera, depth, view.h)) / (S * 2 * (isStaged ? RECT.x : 1));
      upW.set(0, 1, 0).applyQuaternion(g.getWorldQuaternion(tmpQ));
      p1.copy(p0).addScaledVector(upW, 0.85);
      camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
      p2.copy(slot).addScaledVector(camUp, -0.3);
      const e = clamp(t, 0, 1), u1 = 1 - e;
      pos.set(0, 0, 0)
        .addScaledVector(p0, u1 * u1 * u1).addScaledVector(p1, 3 * u1 * u1 * e)
        .addScaledVector(p2, 3 * u1 * e * e).addScaledVector(slot, e * e * e);
      if (t > 1) pos.copy(slot).addScaledVector(camUp, (t - 1) * 0.3);
      qCam.copy(camera.quaternion);
      const calm = 1 - d.stage;
      eul.set(-d.hover.value * 0.06 * calm, 0, 0);
      qTilt.setFromEuler(eul);
      qCam.multiply(qTilt);
      q.copy(q0).slerp(qCam, smoothstep(0.08, 0.82, e));
      const scale = THREE.MathUtils.lerp(g.scale.x, fanScale, smoothstep(0.1, 0.9, e)) * (1 + d.hover.value * 0.04 * (1 - d.stage));
      const morph = isStaged ? 1 : 0;
      d.u.uMorph.value = morph;
      // in the grid: a card. Chosen: the card dissolves into its video, the others fade where they stand.
      const dim = staged && staged !== d && staged.crate === d.crate ? smoothstep(0.0, 0.5, staged.stage) : 0;
      d.cardO = smoothstep(0.55, 0.95, e) * (1 - smoothstep(0.0, 0.45, d.stage)) * (1 - dim) * fv;
      d.card.visible = d.cardO > 0.01;
      d.card.material.opacity = d.cardO;
      d.card.scale.setScalar(isStaged ? RECT.x : 1);
      if (d.cardVid) {
        if (d.card.visible) playCardVideo(d); else pauseCardVideo(d);
        d.cvMix = clamp(d.cvMix + (d.card.visible && d.cvReady ? dt * 4 : -dt * 4), 0, 1);
        d.cardVid.material.opacity = d.cardO * d.cvMix;
        d.cardVid.visible = d.cardVid.material.opacity > 0.01;
      }
      // the sleeve itself only shows while it flies, or as the screen once chosen
      const flying = e < 0.97;
      d.label.visible = isStaged || flying;
      d.label.material.opacity = isStaged ? smoothstep(0.12, 0.6, d.stage) : 1;
      d.body.visible = !isStaged && flying;
      d.body.castShadow = t < 0.35;
      const sv = d.slide.value * (1 - smoothstep(0.0, 0.25, d.stage)) * (1 - d.cardO);
      d.vinyl.visible = sv > 0.01;
      d.vinyl.position.set(sv * S * 0.32, 0, -0.0005); // a peek: in the grid it must not cover its neighbour
      d.vinyl.rotation.z = -time * 1.2;
      d.u.uVideoMix.value = clamp(d.u.uVideoMix.value + (d.videoReady && d.stageTarget ? dt * 3 : -dt * 4), 0, 1);
      d.u.uHover.value = d.hover.value;
      d.disc.position.copy(pos);
      d.disc.quaternion.copy(q);
      d.disc.scale.setScalar(scale);
      d.label.renderOrder = d === staged ? 12 : 2 + d.i;
      // screen rect (px, top-left origin) for the DOM labels, caption and tags
      const vis = smoothstep(0.86, 1, e);
      const wNow = d.h * (1 + (RECT.x - 1) * morph), hNow = d.h;
      d.screen = { x: view.w / 2 + d.sx - (d === staged ? wNow : d.w) / 2, y: view.h / 2 - sy - hNow / 2, w: d === staged ? wNow : d.w, h: hNow, vis };
    }
  }

  const box = new THREE.Box3(), tv = new THREE.Vector3();
  function zoneRect(key, camera, view) {
    const c = crates[key];
    box.setFromObject(c.hit);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
      tv.set(x, y, z).project(camera);
      const sx = (tv.x * 0.5 + 0.5) * view.w, sy = (-tv.y * 0.5 + 0.5) * view.h;
      x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
    }
    if (c.openTarget) for (const d of c.discs) if (d.screen) {
      x0 = Math.min(x0, d.screen.x); y0 = Math.min(y0, d.screen.y);
      x1 = Math.max(x1, d.screen.x + d.screen.w); y1 = Math.max(y1, d.screen.y + d.screen.h + 26);
    }
    const pad = c.openTarget ? 48 : 10;
    return { x0: x0 - pad, y0: y0 - pad, x1: x1 + pad, y1: y1 + pad };
  }

  return {
    crates, discs,
    get staged() { return staged; },
    veil,
    setOpen, setStage, setHover, update, zoneRect, scrollBy, scrollRelease, wheel, refreshCard, swapOpen, fold,
    /** on a phone, with a crate open: a drag moves the stack of cards */
    get scrollable() { return Object.values(crates).some((c) => c.openTarget && (stacked || c.scrollMax > 0)); },
    hits() {
      const list = [];
      for (const c of Object.values(crates)) list.push({ id: 'crate-' + c.key, mesh: c.hit, crate: c });
      for (const d of discs) {
        if (d.t.target > 0.5 || d.stage > 0) {
          if (staged && staged !== d && staged.crate === d.crate) continue; // faded while another is chosen
          if (d === staged && d.u.uMorph.value > 0.4) list.push({ id: 'stage-' + d.p.slug, mesh: d.hitR, disc: d, stage: true });
          else list.push({ id: 'disc-' + d.p.slug, mesh: d.cardO > 0.5 ? d.hitK : d.hitC, disc: d });
        }
      }
      return list;
    },
  };
}
