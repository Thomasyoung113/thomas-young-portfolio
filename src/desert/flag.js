import * as THREE from 'three';
import { makeCanvas, canvasTexture, rng, Spring } from './util.js';
import { weather } from './weather.js';

const FW = 1.05, FH = 0.66; // flag cloth
const POLE = 2.25;
const SCALE = 0.78; // a trail marker, not a banner: the crates are the point

function clothTexture(words = ['Systems', '& Stack →']) {
  const W = 1024, H = 640;
  const [c, ctx] = makeCanvas(W, H);
  const r = rng(17);
  ctx.fillStyle = '#e6dcc5'; ctx.fillRect(0, 0, W, H);
  // canvas weave
  for (let y = 0; y < H; y += 3) { ctx.fillStyle = `rgba(120,100,70,${0.03 + r() * 0.04})`; ctx.fillRect(0, y, W, 1); }
  for (let x = 0; x < W; x += 3) { ctx.fillStyle = `rgba(255,255,255,${0.02 + r() * 0.04})`; ctx.fillRect(x, 0, 1, H); }
  // sun-faded stains
  for (let i = 0; i < 7; i++) {
    const x = r() * W, y = r() * H, rad = 60 + r() * 160;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, `rgba(160,130,90,${0.08 + r() * 0.08})`); g.addColorStop(1, 'rgba(160,130,90,0)');
    ctx.fillStyle = g; ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // hem along the pole side
  ctx.fillStyle = 'rgba(150,125,90,0.35)'; ctx.fillRect(0, 0, 46, H);
  // painted lettering: a trail marker toward the Pavilion
  ctx.fillStyle = 'rgba(38,32,27,0.92)';
  ctx.textBaseline = 'middle';
  ctx.letterSpacing = '-3px';
  // the longer of the two words sets the size, so both fit the cloth
  let fs = 150;
  ctx.font = `600 ${fs}px Geist, sans-serif`;
  while (fs > 70 && Math.max(...words.map((w) => ctx.measureText(w).width)) > W - 150) { fs -= 6; ctx.font = `600 ${fs}px Geist, sans-serif`; }
  ctx.fillText(words[0], 96, H * 0.33);
  ctx.fillText(words[1], 96, H * 0.64);
  ctx.letterSpacing = '0px';
  // paint wear
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 900; i++) { ctx.fillStyle = `rgba(0,0,0,${r() * 0.35})`; ctx.fillRect(92 + r() * 860, H * 0.18 + r() * H * 0.62, 1 + r() * 2, 1 + r() * 2); }
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = '#e6dcc5'; ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'source-over';
  // frayed free edge: alpha mask
  const [a, actx] = makeCanvas(W, H);
  actx.fillStyle = '#fff'; actx.fillRect(0, 0, W, H);
  actx.fillStyle = '#000';
  for (let y = 0; y < H; y += 2) {
    const fray = 6 + Math.abs(Math.sin(y * 0.05)) * 10 + r() * 22 + (r() > 0.93 ? 30 : 0);
    actx.fillRect(W - fray, y, fray, 2);
  }
  return { map: canvasTexture(c), alpha: canvasTexture(a, { srgb: false }) };
}

// travelling waves, stronger toward the free edge; also gives the slope for normals
const waveGLSL = /* glsl */`
uniform float uTime, uGust;
vec3 flagWave(vec3 p, out vec2 grad) {
  float k = clamp(p.x / ${FW.toFixed(3)}, 0.0, 1.0);
  float a1 = 0.075 * (0.7 + 0.3 * uGust), a2 = 0.024;
  float ph1 = p.x * 6.5 - uTime * 5.2 + p.y * 1.4;
  float ph2 = p.x * 13.0 - uTime * 8.7 + p.y * 3.1;
  float z = (sin(ph1) * a1 + sin(ph2) * a2) * k;
  float dzdx = (cos(ph1) * 6.5 * a1 + cos(ph2) * 13.0 * a2) * k + (sin(ph1) * a1 + sin(ph2) * a2) / ${FW.toFixed(3)};
  float dzdy = (cos(ph1) * 1.4 * a1 + cos(ph2) * 3.1 * a2) * k;
  grad = vec2(dzdx, dzdy);
  vec3 q = p;
  q.z += z;
  q.y -= k * k * 0.07 * (1.0 - 0.5 * uGust);   // the free corner sags
  q.x *= 1.0 - 0.035 * k * (1.0 + sin(uTime * 1.7));
  return q;
}
`;

export function createFlag({ layout, baseHeight, wind = new THREE.Vector2(0.83, -0.55), words }) {
  const L = layout.flag;
  const root = new THREE.Group();
  root.name = 'flag';
  root.position.set(L.x, baseHeight(L.x, L.z) - 0.3 * SCALE, L.z);
  root.scale.setScalar(SCALE);
  root.rotation.order = 'YXZ';
  root.rotation.set(0.0, 0, 0.0);

  const lean = new THREE.Group();
  lean.rotation.set(-0.05, 0, 0.07); // planted a little crooked
  root.add(lean);

  const wood = weather(new THREE.MeshStandardMaterial({ color: '#c3ae8c', roughness: 0.85 }), { dust: 0.4, bleach: 0.2, grime: 0.6, wear: 0.3, ground: 0 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, POLE, 14), wood);
  pole.position.y = POLE / 2;
  pole.castShadow = true; pole.receiveShadow = true;
  lean.add(pole);
  const brass = new THREE.MeshStandardMaterial({ color: '#b8935a', metalness: 1, roughness: 0.35 });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.032, 20, 14), brass);
  ball.position.y = POLE + 0.025;
  ball.castShadow = true;
  lean.add(ball);
  const rope = weather(new THREE.MeshStandardMaterial({ color: '#cbb995', roughness: 0.95 }), { dust: 0.4 });
  for (const off of [0.026, -0.022]) {
    const rp = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0028, POLE * 0.62, 6), rope);
    rp.position.set(off, POLE * 0.62, 0.012);
    rp.rotation.z = off > 0 ? 0.01 : -0.008;
    lean.add(rp);
  }

  // the cloth: pivots on the pole and turns downwind
  const hang = new THREE.Group();
  hang.position.y = POLE - 0.04;
  hang.rotation.y = Math.atan2(-wind.y, wind.x) - lean.rotation.y;
  lean.add(hang);
  const { map, alpha } = clothTexture(words);
  const geo = new THREE.PlaneGeometry(FW, FH, 48, 26);
  geo.translate(FW / 2 + 0.02, -FH / 2, 0);
  const u = { uTime: { value: 0 }, uGust: { value: 0 } };
  const inject = (sh, withNormal) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + waveGLSL)
      .replace('#include <begin_vertex>', 'vec2 fg; vec3 transformed = flagWave(position, fg);');
    if (withNormal) {
      sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', 'vec2 fg0; flagWave(position, fg0); vec3 objectNormal = normalize(vec3(-fg0.x, -fg0.y, 1.0));');
    }
  };
  const cloth = weather(new THREE.MeshStandardMaterial({ map, alphaMap: alpha, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.92 }), { dust: 0.15, bleach: 0.1, grime: 0, wear: 0.1 });
  const prevCloth = cloth.onBeforeCompile;
  cloth.onBeforeCompile = (sh, r) => {
    prevCloth(sh, r);
    inject(sh, true);
    // read the same way from both sides
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', `
        vec2 fuv = vMapUv; if (!gl_FrontFacing) fuv.x = 1.0 - fuv.x;
        vec4 sampledDiffuseColor = texture2D(map, fuv);
        diffuseColor *= sampledDiffuseColor;`)
      .replace('#include <alphamap_fragment>', 'diffuseColor.a *= texture2D(alphaMap, vMapUv).g;');
  };
  const key = cloth.customProgramCacheKey;
  cloth.customProgramCacheKey = () => key() + '|flag1';
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, alphaMap: alpha, alphaTest: 0.5, side: THREE.DoubleSide });
  depth.onBeforeCompile = (sh) => inject(sh, false);
  const flag = new THREE.Mesh(geo, cloth);
  flag.customDepthMaterial = depth;
  flag.castShadow = true; flag.receiveShadow = true;
  hang.add(flag);

  const hit = new THREE.Mesh(new THREE.BoxGeometry(1.2, POLE + 0.2, 0.5), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.set(0.4, POLE / 2 + 0.3, 0);
  lean.add(hit);

  const hover = new Spring(0, 90, 12);
  let t = Math.random() * 10;
  return {
    root, hit,
    update(dt, hovering) {
      hover.target = hovering ? 1 : 0;
      const v = hover.step(dt);
      t += dt * (1 + v * 0.6);
      u.uTime.value = t;
      u.uGust.value = 0.5 + 0.5 * Math.sin(t * 0.37) * Math.sin(t * 0.23 + 1.0) + v * 0.4;
    },
    anchor() { return lean.localToWorld(new THREE.Vector3(0.1, POLE + 0.12, 0)); },
  };
}
