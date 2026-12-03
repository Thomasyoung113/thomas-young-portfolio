import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js';
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';
import { stoneMaterial } from './arch.js';
import { ROLES, INTRO } from './data.js';
import { createKeys } from './keys.js';
import { DIM } from './layout.js';
import { buildAlbum, buildStand, ALBUM_DIM } from './album.js';
import { makeCanvas, canvasTexture, drawCover, heightCanvasToNormal, rng, Spring } from './util.js';

/*
  The still life on the stone table. A few materials and nothing else:
  stone and concrete, paper, walnut, brass, black, and aluminium.
    left    — a stone card file: a sheet of A4 with the introduction at the
              back, the four roles on stone cards in front of it
    middle  — a linen photo album on a walnut stand, and in front, a small envelope (a letter to me)
    right   — GitHub, Instagram and LinkedIn: three keys standing in a stand
  The University of Uyo plaque and walnut nameplate sit at the front of the table.
*/

// ── surfaces ────────────────────────────────────────────────────────────
function woodTexture(seed, tint, vertical = false) {
  const W = 512, H = 512;
  const [c, ctx] = makeCanvas(W, H);
  const r = rng(seed);
  ctx.fillStyle = tint; ctx.fillRect(0, 0, W, H);
  if (vertical) { ctx.translate(W, 0); ctx.rotate(Math.PI / 2); }
  for (let i = 0; i < 150; i++) {
    const y = r() * H, a = 0.035 + r() * 0.08;
    ctx.strokeStyle = r() > 0.45 ? `rgba(40,24,12,${a})` : `rgba(255,232,205,${a * 0.5})`;
    ctx.lineWidth = 0.6 + r() * 2.2;
    ctx.beginPath();
    for (let x = -10; x <= W + 10; x += 16) {
      const yy = y + Math.sin(x * 0.011 + i) * 3.2 + Math.sin(x * 0.037 + i * 2) * 0.9;
      x === -10 ? ctx.moveTo(x, yy) : ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  const [h, hctx] = makeCanvas(W, H);
  hctx.filter = 'grayscale(1) contrast(1.6)';
  hctx.drawImage(c, 0, 0);
  return { map: canvasTexture(c, { repeat: true }), normal: canvasTexture(heightCanvasToNormal(h, 1.0), { srgb: false, repeat: true }) };
}
function walnutMat(vertical = false) {
  const w = woodTexture(41, '#432a1b', vertical);
  return new THREE.MeshPhysicalMaterial({ map: w.map, normalMap: w.normal, normalScale: new THREE.Vector2(0.3, 0.3), roughness: 0.48, clearcoat: 0.45, clearcoatRoughness: 0.32 });
}

/** 3D lettering, baseline on y = 0, back face at z = 0; centred on x unless align = 'left' */
function letters(font, str, { size, depth, bevel = 0, align = 'center' }) {
  const g = new TextGeometry(str, { font, size, depth, curveSegments: 10, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * 0.7, bevelSegments: 3 });
  g.computeBoundingBox();
  const b = g.boundingBox;
  g.translate(align === 'left' ? -b.min.x : -(b.min.x + b.max.x) / 2, 0, bevel);
  g.computeBoundingBox();
  return g;
}

/** canvas fallback when a 3D font could not load */
function flatText(str, { family, weight = 600, color = '#151413', w = 1024, h = 256, align = 'center' }) {
  const [c, ctx] = makeCanvas(w, h);
  ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle';
  let fs = h * 0.7;
  ctx.font = `${weight} ${fs}px ${family}`;
  while (ctx.measureText(str).width > w * 0.96 && fs > 10) { fs *= 0.94; ctx.font = `${weight} ${fs}px ${family}`; }
  ctx.fillText(str, align === 'left' ? 0 : w / 2, h / 2);
  return canvasTexture(c);
}

/** a sheet of A4, printed like the old homepage's About dashboard: photo, hello, degree, what I do */
function a4Sheet(text, img, W = 1240) {
  const H = Math.round(W * Math.SQRT2);
  const [c, ctx] = makeCanvas(W, H);
  ctx.fillStyle = '#faf8f3'; ctx.fillRect(0, 0, W, H);
  const r = rng(5);
  for (let i = 0; i < 2200; i++) { ctx.fillStyle = `rgba(120,110,95,${r() * 0.022})`; ctx.fillRect(r() * W, r() * H, 1 + r() * 2, 1); }
  const pad = 70, gap = 22, ACC = '#c4532f';
  const card = (x, y, w, h, fill = '#ffffff', stroke = 'rgba(25,24,22,0.1)') => {
    ctx.save();
    ctx.shadowColor = 'rgba(25,24,22,0.08)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 4;
    ctx.fillStyle = fill; ctx.beginPath(); ctx.roundRect(x, y, w, h, 28); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(x, y, w, h, 28); ctx.stroke();
  };
  const wrap = (str, x, y, maxW, lh) => {
    let line = '';
    for (const w of str.split(/\s+/)) {
      const test = line ? line + ' ' + w : w;
      if (ctx.measureText(test).width > maxW && line) { ctx.fillText(line, x, y); line = w; y += lh; } else line = test;
    }
    if (line) ctx.fillText(line, x, y);
    return y + lh;
  };
  const pill = (label, x, y) => {
    ctx.font = '600 22px Geist, sans-serif';
    const w = ctx.measureText(label.toUpperCase()).width + 36;
    ctx.fillStyle = 'rgba(196,83,47,0.1)'; ctx.beginPath(); ctx.roundRect(x, y, w, 40, 20); ctx.fill();
    ctx.fillStyle = ACC; ctx.textBaseline = 'middle'; ctx.fillText(label.toUpperCase(), x + 18, y + 21);
    ctx.textBaseline = 'top';
  };
  ctx.textBaseline = 'top';
  // row 1: photo · hello
  const pw = 330, ph = 420, y1 = pad;
  card(pad, y1, pw, ph);
  ctx.save(); ctx.beginPath(); ctx.roundRect(pad, y1, pw, ph - 92, [28, 28, 0, 0]); ctx.clip();
  if (img) drawCover(ctx, img, pad, y1, pw, ph - 92, 0.5, 0.2); else { ctx.fillStyle = '#e6ddd0'; ctx.fillRect(pad, y1, pw, ph - 92); }
  ctx.restore();
  ctx.fillStyle = '#1d1b19'; ctx.font = '650 28px Geist, sans-serif'; ctx.fillText('Thomas Young', pad + 22, y1 + ph - 78);
  ctx.fillStyle = ACC; ctx.font = '600 20px Geist, sans-serif'; ctx.fillText('Web3 & Quant Engineer', pad + 22, y1 + ph - 42);
  const bx = pad + pw + gap, bw = W - pad - bx;
  card(bx, y1, bw, ph);
  ctx.fillStyle = '#1d1b19'; ctx.font = '700 62px Geist, sans-serif'; ctx.letterSpacing = '-2px';
  ctx.fillText('Hi, I’m Thomas.', bx + 40, y1 + 40);
  ctx.letterSpacing = '0px';
  ctx.fillStyle = '#46413b'; ctx.font = '500 29px Geist, sans-serif';
  wrap(text, bx + 40, y1 + 140, bw - 80, 44);
  // row 2: degree · what I do · get in touch
  const y2 = y1 + ph + gap, h2 = 330, cw = (W - pad * 2 - gap * 2) / 3;
  card(pad, y2, cw, h2, '#fbf1ea', 'rgba(196,83,47,0.25)');
  ctx.fillStyle = ACC; ctx.font = '800 70px Geist, sans-serif'; ctx.fillText('B.Sc.', pad + 30, y2 + 30);
  ctx.fillStyle = '#1d1b19'; ctx.font = '650 26px Geist, sans-serif'; ctx.fillText('Systems, Web3', pad + 30, y2 + 128); ctx.fillText('& Quantitative Dev', pad + 30, y2 + 160);
  ctx.fillStyle = ACC; ctx.font = '650 28px Geist, sans-serif'; ctx.fillText('University of Uyo', pad + 30, y2 + 212);
  ctx.fillStyle = '#8a847b'; ctx.font = '500 22px Geist, sans-serif'; ctx.fillText('Uyo, Nigeria', pad + 30, y2 + 256);
  const x2 = pad + cw + gap;
  card(x2, y2, cw, h2);
  pill('What I build', x2 + 26, y2 + 26);
  let cx = x2 + 26, cy = y2 + 90;
  ctx.font = '500 21px Geist, sans-serif';
  for (const chip of ['Quant Bots', 'Polymarket', 'Solana & EVM', 'AI Agents', 'Full-Stack']) {
    const w = ctx.measureText(chip).width + 30;
    if (cx + w > x2 + cw - 20) { cx = x2 + 26; cy += 52; }
    ctx.fillStyle = '#f2f0ec'; ctx.beginPath(); ctx.roundRect(cx, cy, w, 40, 20); ctx.fill();
    ctx.fillStyle = '#46413b'; ctx.textBaseline = 'middle'; ctx.fillText(chip, cx + 15, cy + 21); ctx.textBaseline = 'top';
    cx += w + 10;
  }
  const x3 = x2 + cw + gap;
  card(x3, y2, cw, h2);
  pill('Get in touch', x3 + 26, y2 + 26);
  ctx.fillStyle = '#46413b'; ctx.font = '500 22px Geist, sans-serif';
  wrap('Open to Web3, quant, and full-stack engineering roles.', x3 + 26, y2 + 90, cw - 52, 32);
  ctx.fillStyle = ACC; ctx.beginPath(); ctx.roundRect(x3 + 26, y2 + h2 - 76, cw - 52, 50, 25); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = '600 22px Geist, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('Get in Touch', x3 + cw / 2, y2 + h2 - 50);
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  // the rest of the page, as a page would have it
  ctx.fillStyle = 'rgba(30,27,24,0.1)';
  const y3 = y2 + h2 + 60;
  for (let k = 0; k < 12; k++) ctx.fillRect(pad, y3 + k * 46, (k % 4 === 3 ? 0.55 : 1) * (W - pad * 2), 14);
  return canvasTexture(c);
}

function roundedRect(hw, hd, r) {
  const s = new THREE.Shape();
  s.moveTo(-hw + r, -hd); s.lineTo(hw - r, -hd); s.quadraticCurveTo(hw, -hd, hw, -hd + r);
  s.lineTo(hw, hd - r); s.quadraticCurveTo(hw, hd, hw - r, hd); s.lineTo(-hw + r, hd);
  s.quadraticCurveTo(-hw, hd, -hw, hd - r); s.lineTo(-hw, -hd + r); s.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
  return s;
}

/* ────────────────────────────────────────────────────────────────────────
   Build
   ──────────────────────────────────────────────────────────────────────── */
/** a granite block, built in table space so the stone's pattern and the sand at its feet line up */
function stoneBlock(w, h, d, x, y, z, r, mat) {
  const g = new RoundedBoxGeometry(w, h, d, 3, r);
  g.translate(x, y, z);
  const n = g.attributes.normal, p = g.attributes.position;
  const ao = new Float32Array(n.count), cav = new Float32Array(n.count);
  for (let i = 0; i < n.count; i++) {
    // the underside sits in its own shade; the feet a little too
    ao[i] = n.getY(i) < -0.5 ? 0.55 : 1 - 0.25 * Math.max(0, 1 - p.getY(i) / 0.25);
  }
  g.setAttribute('aAO', new THREE.BufferAttribute(ao, 1));
  g.setAttribute('aCav', new THREE.BufferAttribute(cav, 1));
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true; m.receiveShadow = true;
  return m;
}

export function createTableSet({ photos, layout, baseHeight, fonts = {}, logo = null, roleCards = {} }) {
  const root = new THREE.Group();
  root.name = 'table-set';
  const L = layout.table;
  const T = DIM.table;
  root.rotation.order = 'YXZ';
  root.position.set(L.x, baseHeight(L.x, L.z) - 0.03, L.z);
  root.rotation.set(0, L.rot, 0);

  // a slab of granite with crisp, softened edges, on two blocks
  const granite = stoneMaterial();
  root.add(stoneBlock(T.len, T.slab, T.depth, 0, T.top - T.slab / 2, 0, 0.022, granite));
  for (const side of [-1, 1]) root.add(stoneBlock(T.legW, T.top - T.slab + 0.06, T.legD, side * T.legX, (T.top - T.slab + 0.06) / 2 - 0.06, 0, 0.018, granite));
  const TOP = T.top;

  const hits = [];
  const anim = [];
  // the two things that slide about the table top, and the ones they bump into
  const sliders = [];
  const blockers = [
    { x: -1.07, z: -0.06, rot: 0.14, hx: 0.315, hz: 0.19 }, // the card file
    { x: -0.12, z: -0.2, rot: 0.06, hx: 0.225, hz: 0.12 }, // the album on its stand
    { x: 0.44, z: 0.22, rot: -0.16, hx: 0.11, hz: 0.08 }, // the envelope
    { x: 1.06, z: -0.22, rot: -0.12, hx: 0.4, hz: 0.085 }, // the key rail
  ];

  /** set an object down on the table top */
  function rest(obj, x, z, rotY) {
    obj.rotation.order = 'YXZ';
    obj.position.set(x, TOP, z);
    obj.rotation.set(0, rotY, 0);
    return obj;
  }

  // the palette
  const walnut = walnutMat(false);
  const walnutLong = walnutMat(true);
  const brass = new THREE.MeshPhysicalMaterial({ color: '#f3c46c', metalness: 0.9, roughness: 0.24, clearcoat: 0.3, clearcoatRoughness: 0.2, envMapIntensity: 0.8 });

  const ink = new THREE.MeshPhysicalMaterial({ color: '#141312', roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.25 });

  // ── the middle, at the back: a photo album on a walnut book stand ──
  const bookStand = buildStand(walnut);
  rest(bookStand.group, -0.12, -0.17, 0.06);   // forward, now the name block is gone from in front of it
  root.add(bookStand.group);
  // seat → albumSeat (the hover lift) → the book; the book leaves the seat when it is opened
  const albumSeat = new THREE.Group();
  bookStand.seat.add(albumSeat);
  const albumBook = buildAlbum(photos.portrait);
  albumSeat.add(albumBook);
  const albumLift = new Spring(0, 160, 18);
  anim.push((dt) => { const l = albumLift.step(dt); albumSeat.position.y = l * 0.03; albumSeat.rotation.x = l * 0.05; });
  {
    const { w, h, t } = ALBUM_DIM;
    const hit = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, h + 0.04, t + 0.06), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.set(0, h / 2, t / 2);
    albumSeat.add(hit);
    hits.push({ id: 'album', album: true, mesh: hit, lift: albumLift, anchor: new THREE.Vector3(0, h + 0.04, 0), obj: albumSeat });
  }

  // ── front, right of the album: a small envelope, its far edge raised a little, stamped with the mask
  //    that turns while the site loads (platinum on blue, as on the tag). It opens a letter to write to me (#letter) ──
  {
    const EW = 0.2, ED = 0.135, ET = 0.006;
    const [c, ctx] = makeCanvas(600, 405);
    const front = () => {
      ctx.fillStyle = '#f4ede1'; ctx.fillRect(0, 0, 600, 405);
      const r = rng(77);
      for (let i = 0; i < 2800; i++) { ctx.fillStyle = `rgba(90,70,40,${0.02 + r() * 0.04})`; ctx.fillRect(r() * 600, r() * 405, 1.4, 1.4); }
      // a postmark beside the stamp: a ring and four waves
      ctx.strokeStyle = 'rgba(38,64,150,0.32)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(372, 104, 46, 0, Math.PI * 2); ctx.stroke();
      for (let k = 0; k < 4; k++) {
        ctx.beginPath();
        for (let x = 280; x <= 450; x += 6) { const y = 165 + k * 14 + Math.sin(x * 0.07) * 4; x === 300 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
        ctx.stroke();
      }
      // procedural TY postage stamp
      ctx.fillStyle = '#1d3557';
      ctx.fillRect(434, 34, 130, 156);
      ctx.strokeStyle = '#f4ede1';
      ctx.lineWidth = 4;
      ctx.strokeRect(444, 44, 110, 136);
      ctx.fillStyle = '#f3c46c';
      ctx.font = '700 54px Geist, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('TY', 499, 108);
      ctx.font = '500 16px "Geist Mono", monospace';
      ctx.fillStyle = '#f4ede1';
      ctx.fillText('UYO · NG', 499, 154);
    };
    front();
    const tex = canvasTexture(c);
    const top = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92 });
    const paper = new THREE.MeshStandardMaterial({ color: '#efe6d6', roughness: 0.95 });
    const envelope = new THREE.Group();
    envelope.name = 'envelope';
    const seat = new THREE.Group();   // the hover lift
    envelope.add(seat);
    const body = new THREE.Mesh(new THREE.BoxGeometry(EW, ET, ED), [paper, paper, top, paper, paper, paper]);
    body.position.y = ET / 2;
    body.castShadow = true; body.receiveShadow = true;
    seat.add(body);
    rest(envelope, 0.44, 0.22, -0.16);
    root.add(envelope);
    const lift = new Spring(0, 160, 18);
    // at rest it is propped up a little; under the pointer it rises and tips further toward the visitor
    anim.push((dt) => { const l = lift.step(dt); seat.position.y = 0.024 + l * 0.016; seat.rotation.x = 0.32 + l * 0.14; });
    const hit = new THREE.Mesh(new THREE.BoxGeometry(EW + 0.05, 0.06, ED + 0.05), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.y = 0.03;
    seat.add(hit);
    hits.push({ id: 'envelope', mesh: hit, lift, anchor: new THREE.Vector3(0, 0.06, 0), obj: seat });
  }

  // ── left: a stone card file — a sheet of A4 standing at the back, four role cards in front ──
  const file = new THREE.Group();
  file.name = 'card-file';
  const A4W = 0.42, A4H = A4W * Math.SQRT2;
  const FW = A4W + 0.13, FD = 0.32, FH = 0.15, WALL = 0.034, BASE = 0.03;
  const concrete = new THREE.MeshPhysicalMaterial({ color: '#a39e96', roughness: 0.88, specularIntensity: 0.4 });
  {
    const outer = roundedRect(FW / 2, FD / 2, 0.05);
    const ring = roundedRect(FW / 2, FD / 2, 0.05);
    const hole = new THREE.Path(roundedRect(FW / 2 - WALL, FD / 2 - WALL, 0.025).getPoints(12).reverse());
    ring.holes.push(hole);
    const walls = new THREE.ExtrudeGeometry(ring, { depth: FH - 0.006, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.005, bevelSegments: 3, curveSegments: 10 });
    walls.rotateX(-Math.PI / 2);
    const wm = new THREE.Mesh(walls, concrete);
    wm.castShadow = true; wm.receiveShadow = true;
    file.add(wm);
    const base = new THREE.ExtrudeGeometry(outer, { depth: BASE, bevelEnabled: false, curveSegments: 10 });
    base.rotateX(-Math.PI / 2);
    const bm = new THREE.Mesh(base, concrete);
    bm.receiveShadow = true;
    file.add(bm);
  }
  const STEP = 0;
  // the sheet: A4, standing at the back, the introduction at the top where it shows
  const sheetTex = a4Sheet(INTRO, photos.profile || photos.portrait);
  const sheetGeo = new THREE.PlaneGeometry(A4W, A4H, 10, 14);
  sheetGeo.translate(0, A4H / 2, 0);
  {
    const p = sheetGeo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, -Math.pow(p.getY(i) / A4H, 2) * 0.018 + Math.sin(p.getX(i) * 7) * 0.0015);
    sheetGeo.computeVertexNormals();
  }
  const sheet = new THREE.Mesh(sheetGeo, new THREE.MeshStandardMaterial({ map: sheetTex, roughness: 0.88, side: THREE.DoubleSide, emissiveMap: sheetTex, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.1 }));
  sheet.castShadow = true;
  const sheetPivot = new THREE.Group();
  sheetPivot.position.set(0, BASE, -FD / 2 + WALL + 0.012);
  sheetPivot.rotation.x = -0.1;
  sheetPivot.add(sheet);
  file.add(sheetPivot);
  const sheetLift = new Spring(0, 200, 20);
  anim.push((dt) => { sheet.position.y = sheetLift.step(dt) * 0.04; });
  {
    const hit = new THREE.Mesh(new THREE.BoxGeometry(A4W + 0.02, A4H - 0.3, 0.05), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.y = 0.3 + (A4H - 0.3) / 2;
    sheetPivot.add(hit);
    hits.push({ id: 'intro', mesh: hit, lift: sheetLift, anchor: new THREE.Vector3(0, A4H + 0.03, 0), obj: sheetPivot });
  }
  // the four roles: stone index cards, front to back, each a step taller so every name shows
  {
    const CT = 0.01, SIZE = roleCards.size ?? 0.028, PADX = roleCards.padX ?? 0.024;
    const textGeos = ROLES.map((role) => (fonts.sans ? letters(fonts.sans, role.title, { size: SIZE, depth: 0.0022, bevel: 0.0005, align: 'left' }) : null));
    const widest = Math.max(...textGeos.map((g) => (g ? g.boundingBox.max.x : 0.3)));
    const CW = widest + PADX * 2;
    const tones = ['#cfcac2', '#c5c0b8', '#d4d0c9', '#c9c4bc'];
    const inkMat = new THREE.MeshStandardMaterial({ color: '#2a2724', roughness: 0.6 });
    const n = ROLES.length;
    ROLES.forEach((role, j) => {
      const i = n - 1 - j; // the first role stands at the back, tallest
      const CH = (roleCards.h ?? 0.16) + i * (roleCards.step ?? 0.038);
      const shape = new THREE.Shape();
      const r = 0.022, hw = CW / 2;
      shape.moveTo(-hw, 0); shape.lineTo(hw, 0); shape.lineTo(hw, CH - r);
      shape.quadraticCurveTo(hw, CH, hw - r, CH); shape.lineTo(-hw + r, CH);
      shape.quadraticCurveTo(-hw, CH, -hw, CH - r); shape.lineTo(-hw, 0);
      const cardGeo = new THREE.ExtrudeGeometry(shape, { depth: CT - 0.003, bevelEnabled: true, bevelThickness: 0.0015, bevelSize: 0.0015, bevelSegments: 2, curveSegments: 8 });
      cardGeo.translate(0, 0, -(CT - 0.003) / 2);
      const g = new THREE.Group();
      g.position.set((i % 2 ? 0.006 : -0.006), BASE, (roleCards.z0 ?? 0.085) - i * (roleCards.gap ?? 0.05));
      g.rotation.set(-0.08, 0, (i % 2 ? -0.012 : 0.01));
      const inner = new THREE.Group();
      g.add(inner);
      const card = new THREE.Mesh(cardGeo, new THREE.MeshPhysicalMaterial({ color: tones[i], roughness: 0.78, specularIntensity: 0.45 }));
      card.castShadow = true; card.receiveShadow = true;
      inner.add(card);
      const y0 = CH - 0.016 - SIZE * 0.72;
      if (fonts.sans) {
        const m = new THREE.Mesh(textGeos[j], inkMat);
        m.position.set(-CW / 2 + PADX, y0, CT / 2);
        inner.add(m);
      } else {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(CW - 0.04, SIZE * 1.4), new THREE.MeshStandardMaterial({ map: flatText(role.title, { family: 'Geist, sans-serif', color: '#2a2724', align: 'left' }), transparent: true }));
        m.position.set(0, y0 + SIZE * 0.35, CT / 2 + 0.001);
        inner.add(m);
      }
      file.add(g);
      const lift = new Spring(0, 240, 18);
      anim.push((dt) => { inner.position.y = lift.step(dt) * 0.05; });
      const hit = new THREE.Mesh(new THREE.BoxGeometry(CW, 0.05, 0.03), new THREE.MeshBasicMaterial({ visible: false }));
      hit.position.set(0, CH - 0.025, 0.01);
      inner.add(hit);
      hits.push({ id: 'role-' + role.id, role, mesh: hit, lift, anchor: new THREE.Vector3(0, CH + 0.04, 0), obj: g });
    });
  }
  // the box itself opens the About dashboard too
  {
    const hit = new THREE.Mesh(new THREE.BoxGeometry(FW, FH, FD), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.y = FH / 2;
    file.add(hit);
    hits.push({ id: 'card-file', mesh: hit, anchor: new THREE.Vector3(0, FH + 0.05, 0), obj: file });
  }
  const FS = 1.1;
  file.scale.setScalar(FS);
  rest(file, -1.07, -0.06, 0.14);
  root.add(file);

  const alu = new THREE.MeshPhysicalMaterial({ color: '#d4d3cf', metalness: 1, roughness: 0.34, clearcoat: 0.15 });

  // ── right, at the back: GitHub, Instagram, LinkedIn — aluminium tiles in a rail ──
  const u = DIM.key.u;
  const stand = new THREE.Group();
  stand.name = 'key-rail';
  const SW = u * 3 + 0.12, SD = 0.12, SH = 0.03, LEAN = 0.12;
  {
    const base = new THREE.Mesh(new RoundedBoxGeometry(SW, SH, SD, 4, 0.01), alu);
    base.position.y = SH / 2;
    base.castShadow = true; base.receiveShadow = true;
    stand.add(base);
    const groove = new THREE.Mesh(new THREE.PlaneGeometry(SW - 0.04, 0.03), new THREE.MeshStandardMaterial({ color: '#2b2b2b', roughness: 0.7 }));
    groove.rotation.x = -Math.PI / 2;
    groove.position.set(0, SH + 0.0006, -0.01);
    stand.add(groove);
  }
  const keys = createKeys({
    arrange(g, i) {
      g.rotation.set(-LEAN, 0, 0);
      g.position.set((i - 1) * (u + 0.022), SH - 0.012, -0.01);
    },
  });
  stand.add(keys.root);
  rest(stand, 1.06, -0.22, -0.12);
  root.add(stand);

  // ── center-front: walnut desk nameplate ("Thomas Young" in warm brass) ──
  {
    const NP = new THREE.Group();
    NP.name = 'nameplate';
    const NL = 0.88, NH = 0.16, ZB = -0.075, ZF = 0.08, ZT = -0.02;
    const prof = new THREE.Shape();
    prof.moveTo(ZB, 0); prof.lineTo(ZF, 0); prof.lineTo(ZT, NH); prof.lineTo(ZB, NH); prof.lineTo(ZB, 0);
    const bev = 0.006;
    const geo = new THREE.ExtrudeGeometry(prof, { depth: NL - bev * 2, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 3, curveSegments: 4 });
    geo.rotateY(-Math.PI / 2);
    geo.translate((NL - bev * 2) / 2, bev, 0);
    const body = new THREE.Mesh(geo, walnutLong);
    body.castShadow = true; body.receiveShadow = true;
    NP.add(body);
    const dz = ZT - ZF, dy = NH, len = Math.hypot(dz, dy);
    const face = new THREE.Group();
    const along = 0.09;
    face.position.set(0, bev + (dy / len) * along + (-dz / len) * (bev + 0.001), ZF + (dz / len) * along + (dy / len) * (bev + 0.001));
    face.rotation.x = -Math.atan2(-dz, dy);
    const plateTex = flatText('Thomas Young', { family: 'Geist, sans-serif', weight: 700, color: '#e9bf72', w: 1024, h: 220 });
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(NL * 0.86, 0.125),
      new THREE.MeshStandardMaterial({ map: plateTex, transparent: true, roughness: 0.35, metalness: 0.55 })
    );
    face.add(plate);
    NP.add(face);
    rest(NP, -0.14, 0.25, 0.02);
    root.add(NP);
    const hit = new THREE.Mesh(new THREE.BoxGeometry(NL + 0.04, NH + 0.03, ZF - ZB + 0.04), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.set(0, NH / 2, (ZF + ZB) / 2);
    NP.add(hit);
    hits.push({ id: 'nameplate', slide: true, mesh: hit, obj: NP });
    sliders.push({ id: 'nameplate', obj: NP, hx: NL / 2 + 0.015, hz: (ZF - ZB) / 2 + 0.015 });
  }

  // ── right, at the front: porcelain credential plaque (University of Uyo · B.Sc.) ──
  {
    const plaque = new THREE.Group();
    plaque.name = 'uniuyo';
    const PL = 0.48, PH = 0.105, ZB = -0.062, ZF = 0.07, ZT = -0.03;
    const prof = new THREE.Shape();
    prof.moveTo(ZB, 0); prof.lineTo(ZF, 0); prof.lineTo(ZT, PH); prof.lineTo(ZB, PH); prof.lineTo(ZB, 0);
    const bev = 0.005;
    const geo = new THREE.ExtrudeGeometry(prof, { depth: PL - bev * 2, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 3, curveSegments: 4 });
    geo.rotateY(-Math.PI / 2);
    geo.translate((PL - bev * 2) / 2, bev, 0);
    const porcelain = new THREE.MeshPhysicalMaterial({ color: '#f4f2ed', roughness: 0.32, clearcoat: 0.6, clearcoatRoughness: 0.2 });
    const body = new THREE.Mesh(geo, porcelain);
    body.castShadow = true; body.receiveShadow = true;
    plaque.add(body);
    const foot = new THREE.Mesh(new RoundedBoxGeometry(PL + 0.02, 0.012, ZF - ZB + 0.02, 2, 0.004), alu);
    foot.position.set(0, 0.006, (ZF + ZB) / 2);
    plaque.add(foot);
    const dz = ZT - ZF, dy = PH, len = Math.hypot(dz, dy);
    const face = new THREE.Group();
    const along = 0.068;
    face.position.set(0, bev + (dy / len) * along + (-dz / len) * (bev + 0.001), ZF + (dz / len) * along + (dy / len) * (bev + 0.001));
    face.rotation.x = -Math.atan2(-dz, dy);
    const [pc, pctx] = makeCanvas(768, 220);
    pctx.textAlign = 'center'; pctx.textBaseline = 'middle';
    pctx.fillStyle = '#c43e22'; pctx.font = '700 54px Geist, sans-serif';
    pctx.fillText('UNIVERSITY OF UYO', 384, 78);
    pctx.fillStyle = '#1b1917'; pctx.fillRect(140, 122, 488, 5);
    pctx.fillStyle = '#2d2926'; pctx.font = '600 32px "Geist Mono", monospace';
    pctx.fillText('B.SC. · NIGERIA', 384, 166);
    const mark = new THREE.Mesh(
      new THREE.PlaneGeometry(PL * 0.84, 0.088),
      new THREE.MeshStandardMaterial({ map: canvasTexture(pc), transparent: true, roughness: 0.45 })
    );
    face.add(mark);
    plaque.add(face);
    rest(plaque, 0.92, 0.24, -0.16);
    root.add(plaque);
    const hit = new THREE.Mesh(new THREE.BoxGeometry(PL + 0.04, PH + 0.03, ZF - ZB + 0.04), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.set(0, PH / 2, (ZF + ZB) / 2);
    plaque.add(hit);
    hits.push({ id: 'uniuyo', slide: true, mesh: hit, obj: plaque });
    sliders.push({ id: 'uniuyo', obj: plaque, hx: PL / 2 + 0.012, hz: (ZF - ZB) / 2 + 0.012 });
  }

  return {
    root,
    hits,
    sliders,
    blockers,
    keys,
    update(dt) {
      const time = performance.now() / 1000;
      for (const f of anim) f(dt, time);
    },
    /** the photo album: the book, and the seat on its stand it comes home to */
    album: { book: albumBook, seat: albumSeat },
    anchors: {
      album: () => albumSeat.localToWorld(new THREE.Vector3(0, ALBUM_DIM.h + 0.06, 0)),
      intro: () => sheetPivot.localToWorld(new THREE.Vector3(0, A4H + 0.04, 0)),
    },
  };
}
