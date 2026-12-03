import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { DIM } from './layout.js';
import { makeCanvas, canvasTexture, roundRectPath, Spring } from './util.js';
import { weather } from './weather.js';

const SW = 0.54, SH = 0.405; // screen, 4:3

function roundedRectShape(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/** the title card drawn on the CRT; ~30 fps */
function makeScreen() {
  const W = 512, H = 384;
  const [c, ctx] = makeCanvas(W, H);
  const tex = canvasTexture(c, { mipmaps: false });
  // scanlines + vignette overlay, drawn once
  const [ov, octx] = makeCanvas(W, H);
  for (let y = 0; y < H; y += 3) { octx.fillStyle = 'rgba(0,0,0,0.22)'; octx.fillRect(0, y, W, 1); }
  const vg = octx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.68);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.6)');
  octx.fillStyle = vg; octx.fillRect(0, 0, W, H);

  let acc = 0;

  function title(t, hover) {
    ctx.fillStyle = '#0d1016'; ctx.fillRect(0, 0, W, H);
    const g = ctx.createRadialGradient(W * 0.5, H * 0.45, 10, W * 0.5, H * 0.45, W * 0.6);
    g.addColorStop(0, 'rgba(232,84,31,0.35)'); g.addColorStop(1, 'rgba(232,84,31,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#f4efe6';
    ctx.textAlign = 'left';
    ctx.font = '500 20px "Geist Mono", monospace';
    ctx.fillText('CH 05', 34, 44);
    ctx.fillStyle = (Math.floor(t * 2) % 2) ? '#ff4b3a' : 'rgba(255,75,58,0.25)';
    ctx.beginPath(); ctx.arc(W - 96, 38, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f4efe6';
    ctx.fillText('LIVE', W - 82, 44);
    ctx.textAlign = 'center';
    ctx.font = '700 64px Geist, sans-serif';
    ctx.fillText('WHY HIRE', W / 2, H * 0.43);
    ctx.font = '700 70px Geist, sans-serif';
    ctx.fillStyle = '#ff7a3d';
    ctx.fillText('Thomas?', W / 2, H * 0.62);
    // play pill
    const pulse = hover ? 1 : 0.55 + 0.45 * Math.sin(t * 4.2) ** 2;
    ctx.globalAlpha = pulse;
    const pw = hover ? 230 : 210, ph = 46;
    ctx.fillStyle = hover ? '#ff5a24' : 'rgba(244,239,230,0.12)';
    roundRectPath(ctx, W / 2 - pw / 2, H * 0.74, pw, ph, 23); ctx.fill();
    ctx.fillStyle = '#f4efe6';
    ctx.font = '600 20px "Geist Mono", monospace';
    const label = hover ? 'PRESS TO PLAY' : 'LIVE BROADCAST';
    const lw = ctx.measureText(label).width;
    const x0 = W / 2 - (lw + 26) / 2, ty = H * 0.74 + 23;
    ctx.beginPath(); ctx.moveTo(x0, ty - 8); ctx.lineTo(x0 + 13, ty); ctx.lineTo(x0, ty + 8); ctx.closePath(); ctx.fill();
    ctx.textAlign = 'left';
    ctx.fillText(label, x0 + 26, H * 0.74 + 30);
    ctx.textAlign = 'center';
    ctx.globalAlpha = 1;
  }

  // always on the one channel: Why hire Thomas?
  function draw(t, mode, hover) {
    title(t, hover);
    ctx.drawImage(ov, 0, 0);
    tex.needsUpdate = true;
  }

  return {
    tex,
    update(dt, t, mode, hover) {
      acc += dt;
      if (acc < 1 / 30) return;
      acc = 0;
      draw(t, mode, hover);
    },
  };
}

function logoTex() {
  const [c, ctx] = makeCanvas(512, 64);
  ctx.fillStyle = '#fff';
  ctx.font = '600 36px Geist, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('Thomas·Vision', 256, 34);
  return canvasTexture(c);
}


function grilleTexture() {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#1c1b1a'; ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#060606';
  for (let y = 8; y < 256; y += 14) for (let x = 8 + ((y / 14) % 2) * 7; x < 256; x += 14) { ctx.beginPath(); ctx.arc(x, y, 3.6, 0, Math.PI * 2); ctx.fill(); }
  return canvasTexture(c);
}
function dialTexture(labels) {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#d8d4cc'; ctx.beginPath(); ctx.arc(128, 128, 126, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2a2724'; ctx.font = '600 22px "Geist Mono", monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  labels.forEach((l, i) => {
    const a = -Math.PI * 0.8 + (i / (labels.length - 1)) * Math.PI * 1.6;
    ctx.fillText(l, 128 + Math.sin(a) * 98, 128 - Math.cos(a) * 98);
  });
  return canvasTexture(c);
}

export function createTV({ layout, baseHeight }) {
  const D = DIM.tv;
  const L = layout.tv;
  const root = new THREE.Group();
  root.name = 'tv';
  root.rotation.order = 'YXZ';
  root.position.set(L.x, baseHeight(L.x, L.z) + 0.2, L.z);
  root.rotation.set(-0.4, L.rot, -0.04);
  root.scale.setScalar(D.scale || 1);
  root.position.y += 0.04;

  const wobble = new THREE.Group();
  root.add(wobble);

  const plastic = weather(new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#c86b47'), roughness: 0.46, clearcoat: 0.32, clearcoatRoughness: 0.34, sheen: 0.25, sheenColor: new THREE.Color('#ffc8a8'),
  }), { dust: 0.55, bleach: 0.22, grime: 0.7, wear: 0.35 });
  const dark = weather(new THREE.MeshPhysicalMaterial({ color: '#1d1c1b', roughness: 0.55, clearcoat: 0.25, clearcoatRoughness: 0.35 }), { dust: 0.35, grime: 0.4, wear: 0.15 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#e6e6e6', metalness: 1, roughness: 0.16 });

  const cab = new THREE.Mesh(new RoundedBoxGeometry(D.w, D.h, D.d, 6, 0.05), plastic);
  cab.castShadow = true; cab.receiveShadow = true;
  wobble.add(cab);

  const scx = -0.088, scy = 0.02;
  const bez = roundedRectShape(SW + 0.07, SH + 0.07, 0.05);
  bez.holes.push(roundedRectShape(SW, SH, 0.045));
  const bezel = new THREE.Mesh(new THREE.ExtrudeGeometry(bez, { depth: 0.014, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.005, bevelSegments: 3, curveSegments: 14 }), dark);
  bezel.position.set(scx, scy, D.d / 2 - 0.002);
  bezel.castShadow = true; bezel.receiveShadow = true;
  wobble.add(bezel);
  // chrome trim around the bezel
  const trimShape = roundedRectShape(SW + 0.094, SH + 0.094, 0.058);
  trimShape.holes.push(roundedRectShape(SW + 0.074, SH + 0.074, 0.05));
  const trim = new THREE.Mesh(new THREE.ExtrudeGeometry(trimShape, { depth: 0.01, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 2, curveSegments: 14 }), chrome);
  trim.position.set(scx, scy, D.d / 2 - 0.004);
  wobble.add(trim);
  // curved glass
  const sg = new THREE.PlaneGeometry(SW, SH, 32, 24);
  const pp = sg.attributes.position;
  for (let i = 0; i < pp.count; i++) {
    const x = pp.getX(i) / (SW / 2), y = pp.getY(i) / (SH / 2);
    pp.setZ(i, 0.02 * (1 - 0.5 * x * x) * (1 - 0.5 * y * y));
  }
  sg.computeVertexNormals();
  const screen = makeScreen();
  const glass = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({
    color: '#050505', emissive: 0xffffff, emissiveMap: screen.tex, emissiveIntensity: 1.35, roughness: 0.06, envMapIntensity: 0.5,
  }));
  glass.position.set(scx, scy, D.d / 2 + 0.003);
  wobble.add(glass);

  // control strip
  const kx = 0.32;
  const knobDefs = [[0.17, 1, ['2', '4', '5', '7', '9', '11', '13']], [0.06, 0.82, ['–', '', '', '', '', '', '+']]];
  for (const [y, s, labels] of knobDefs) {
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.05 * s, 48), new THREE.MeshStandardMaterial({ map: dialTexture(labels), roughness: 0.5 }));
    face.position.set(kx, y, D.d / 2 + 0.001);
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.028 * s, 0.031 * s, 0.03, 40), chrome);
    knob.rotation.x = Math.PI / 2;
    knob.position.set(kx, y, D.d / 2 + 0.016);
    knob.castShadow = true;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.022 * s, 0.022 * s, 0.008, 40), dark);
    cap.rotation.x = Math.PI / 2;
    cap.position.set(kx, y, D.d / 2 + 0.033);
    const tick = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.018 * s, 0.003), chrome);
    tick.position.set(kx, y + 0.01 * s, D.d / 2 + 0.038);
    tick.rotation.z = -0.5;
    wobble.add(face, knob, cap, tick);
  }
  const grille = new THREE.Mesh(new RoundedBoxGeometry(0.13, 0.2, 0.01, 2, 0.008), new THREE.MeshStandardMaterial({ map: grilleTexture(), roughness: 0.7 }));
  grille.position.set(kx, -0.13, D.d / 2 + 0.002);
  wobble.add(grille);
  const logo = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.025), new THREE.MeshStandardMaterial({ color: '#f2f2f2', metalness: 1, roughness: 0.2, alphaMap: logoTex(), transparent: true }));
  logo.position.set(scx, scy - SH / 2 - 0.058, D.d / 2 + 0.002);
  wobble.add(logo);

  // chrome carry handle
  const hPts = [];
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    hPts.push(new THREE.Vector3(-0.26 + t * 0.52, D.h / 2 + 0.012 + Math.sin(Math.PI * t) * 0.07, 0.06));
  }
  const handle = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hPts), 48, 0.009, 10), chrome);
  handle.castShadow = true;
  wobble.add(handle);
  for (const sx of [-1, 1]) {
    const lug = new THREE.Mesh(new RoundedBoxGeometry(0.04, 0.02, 0.05, 2, 0.006), dark);
    lug.position.set(sx * 0.26, D.h / 2 + 0.005, 0.06);
    wobble.add(lug);
  }

  // rabbit ears: telescoping chrome rods
  const antenna = new THREE.Group();
  antenna.position.set(0.12, D.h / 2 + 0.005, -0.12);
  wobble.add(antenna);
  const base = new THREE.Mesh(new THREE.SphereGeometry(0.05, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), dark);
  base.scale.y = 0.55;
  base.castShadow = true;
  antenna.add(base);
  const rods = [];
  for (const sgn of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.y = 0.02;
    pivot.rotation.set(-0.1, 0, sgn * 0.4);
    let y = 0;
    [[0.0042, 0.16], [0.0032, 0.15], [0.0024, 0.14]].forEach(([r, len]) => {
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 10), chrome);
      seg.position.y = y + len / 2;
      seg.castShadow = true;
      pivot.add(seg);
      y += len - 0.008;
    });
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.007, 12, 8), chrome);
    tip.position.y = y + 0.004;
    pivot.add(tip);
    antenna.add(pivot);
    rods.push({ pivot, base: sgn * 0.4 });
  }

  // power cord, disappearing into the sand
  const cordCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.2, -0.12, -D.d / 2 - 0.005), new THREE.Vector3(-0.28, -0.2, -D.d / 2 - 0.12),
    new THREE.Vector3(-0.42, -0.28, -D.d / 2 - 0.1), new THREE.Vector3(-0.58, -0.35, -D.d / 2 + 0.05), new THREE.Vector3(-0.7, -0.5, -D.d / 2 + 0.12),
  ]);
  const cord = new THREE.Mesh(new THREE.TubeGeometry(cordCurve, 60, 0.008, 8), weather(new THREE.MeshStandardMaterial({ color: '#191817', roughness: 0.6 }), { dust: 0.6, grime: 0.6 }));
  cord.castShadow = true;
  wobble.add(cord);

  const hit = new THREE.Mesh(new THREE.BoxGeometry(D.w + 0.08, D.h + 0.2, D.d + 0.1), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.y = 0.06;
  wobble.add(hit);

  const hover = new Spring(0, 200, 14);
  let t = 0;
  return {
    root, hit, screenMesh: glass,
    update(dt, hovering) {
      t += dt;
      hover.target = hovering ? 1 : 0;
      const v = hover.step(dt);
      wobble.rotation.z = Math.sin(t * 22) * 0.01 * v;
      wobble.position.y = v * 0.015;
      rods.forEach((r, i) => { r.pivot.rotation.z = r.base + Math.sin(t * 9 + i) * 0.05 * v + Math.sin(t * 0.9 + i) * 0.01; });
      glass.material.emissiveIntensity = 1.35 + v * 0.35;
      screen.update(dt, t, 'idle', hovering);
    },
    screenPose() {
      const c = glass.getWorldPosition(new THREE.Vector3());
      const q = glass.getWorldQuaternion(new THREE.Quaternion());
      return { center: c, normal: new THREE.Vector3(0, 0, 1).applyQuaternion(q), up: new THREE.Vector3(0, 1, 0).applyQuaternion(q), w: SW, h: SH };
    },
    anchor() { return wobble.localToWorld(new THREE.Vector3(0.0, D.h / 2 + 0.12, 0.08)); },
  };
}
