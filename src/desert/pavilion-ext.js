import * as THREE from 'three';
import { PAVILION } from './layout.js';
import { SKY } from './sky.js';
import { makeCanvas, canvasTexture } from './util.js';

/*
  The Pavilion from the outside: one stone on the horizon, the same stone the
  rooms inside are carved from. A reclining form the wind left: a shoulder
  rising over the Hall with a crest leaning out over the mouth, a hip that
  ends in a horn, a long tail thinning to a fin with a hole through it. Its
  shape is baked once from the Pavilion's own field (node _tools/bake_far.mjs
  writes assets/data/pavilion-far.bin), so what you see from here is what
  you walk into.
*/

export const MOUTH = { x: 0, y: 5.2, z: 16.5, rx: 7.2, ry: 5.2, rz: 6 };
const CREST = { x: -5, y: 29, z: 6 };
const SIZE = { x: 130, y: 30, z: 58 };
const FAR_SCALE = 0.72;

async function inflate(buf) {
  const u8 = new Uint8Array(buf);
  if (!(u8[0] === 0x1f && u8[1] === 0x8b)) return buf;
  const ds = new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'));
  return await new Response(ds).arrayBuffer();
}
/** the baked outside: positions as delta-coded steps from the box corner, normals, occlusion, quads as varints */
async function loadFar(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(url + ': ' + res.status);
  const buf = await inflate(await res.arrayBuffer());
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x52414646) throw new Error(url + ': bad file');
  const nv = dv.getUint32(4, true), nq = dv.getUint32(8, true);
  const org = [dv.getFloat32(12, true), dv.getFloat32(16, true), dv.getFloat32(20, true)];
  const step = dv.getFloat32(24, true), vbLen = dv.getUint32(28, true);
  const pad4 = (n) => (n + 3) & ~3;
  let o = 40;
  const take = (Ctor, n) => { const a = new Ctor(buf, o, n); o += pad4(n * Ctor.BYTES_PER_ELEMENT); return a; };
  const q16 = take(Uint16Array, nv * 3), n8 = take(Int8Array, nv * 3), ao8 = take(Uint8Array, nv), vb = take(Uint8Array, vbLen);
  const pos = new Float32Array(nv * 3);
  const acc = [0, 0, 0];
  for (let q = 0; q < nv; q++) for (let k = 0; k < 3; k++) { acc[k] = (acc[k] + q16[q * 3 + k]) & 0xffff; pos[q * 3 + k] = org[k] + acc[k] * step; }
  const idx = nv < 65536 ? new Uint16Array(nq * 6) : new Uint32Array(nq * 6);
  let p = 0, lastA = 0, w = 0;
  const read = () => { let z = 0, mul = 1, b; do { b = vb[p++]; z += (b & 0x7f) * mul; mul *= 128; } while (b & 0x80); return z % 2 ? -(z + 1) / 2 : z / 2; };
  for (let q = 0; q < nq; q++) {
    const a = lastA + read(); lastA = a;
    const b = a + read(), c = a + read(), d = a + read();
    idx[w++] = a; idx[w++] = b; idx[w++] = c; idx[w++] = a; idx[w++] = c; idx[w++] = d;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(n8), 3, true));
  g.setAttribute('aAO', new THREE.BufferAttribute(new Uint8Array(ao8), 1, true));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  return g;
}

function sandstone() {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.93, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uHaze = { value: SKY.horizon.clone() };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aAO;\nvarying float vAO;\nvarying vec3 vMp;\nvarying float vDist;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAO = aAO; vMp = position;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvDist = length((modelMatrix * vec4(transformed, 1.0)).xyz - cameraPosition);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec3 uHaze;
varying float vAO;
varying vec3 vMp;
varying float vDist;
float mh(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float mn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(mh(i), mh(i+vec3(1,0,0)), f.x), mix(mh(i+vec3(0,1,0)), mh(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(mh(i+vec3(0,0,1)), mh(i+vec3(1,0,1)), f.x), mix(mh(i+vec3(0,1,1)), mh(i+vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  // layered sandstone: ochre, tan and rose, a darker cap, pale sand at the foot
  float t = vMp.y * 0.9 + mn(vMp * vec3(0.06, 0.02, 0.06)) * 2.2 + mn(vMp * vec3(0.3, 0.1, 0.3)) * 0.4;
  vec3 c0 = vec3(0.82, 0.62, 0.45), c1 = vec3(0.85, 0.66, 0.49), c2 = vec3(0.8, 0.59, 0.42), c3 = vec3(0.86, 0.68, 0.51);
  float s = fract(t), k = floor(mod(t, 4.0));
  vec3 a = k < 1.0 ? c0 : k < 2.0 ? c1 : k < 3.0 ? c2 : c3;
  vec3 b = k < 1.0 ? c1 : k < 2.0 ? c2 : k < 3.0 ? c3 : c0;
  vec3 col = mix(a, b, smoothstep(0.5, 0.95, s));
  col *= 0.9 + 0.14 * mn(vMp * 0.7);
  // streaks of desert varnish running down from the cap
  float streak = smoothstep(0.55, 0.9, mn(vec3(vMp.x * 0.9, vMp.y * 0.05, vMp.z * 0.9)));
  col *= 1.0 - 0.16 * streak * smoothstep(2.0, 10.0, vMp.y);
  col = mix(col, vec3(0.9, 0.82, 0.7), smoothstep(3.5, 0.5, vMp.y));
  diffuseColor.rgb *= col;
}`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
reflectedLight.indirectDiffuse *= vAO;
reflectedLight.directDiffuse *= mix(0.55, 1.0, vAO);`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
// distance: the air between here and there
gl_FragColor.rgb = mix(gl_FragColor.rgb, uHaze, clamp((vDist - 60.0) / 340.0, 0.0, 0.42));`);
  };
  m.customProgramCacheKey = () => 'mesa-v1';
  return m;
}

export function createPavilion({ at = PAVILION } = {}) {
  const root = new THREE.Group();
  root.name = 'pavilion';
  const P = { ...PAVILION, ...at };
  root.position.set(P.x, P.y, P.z);
  // its mouth faces the desert set, turned a touch toward the low sun in the west
  root.rotation.y = Math.atan2(0 - P.x, 4 - P.z) - 0.12;
  root.scale.setScalar(FAR_SCALE);

  // the stone itself arrives when its file does; nothing here waits for it
  loadFar('assets/data/pavilion-far.bin').then((geo) => {
    const rock = new THREE.Mesh(geo, sandstone());
    rock.receiveShadow = true;
    root.add(rock);
  }).catch((err) => console.warn('pavilion far view:', err));

  // the dark of the mouth, so the way in reads from far off
  const [dc, dctx] = makeCanvas(256, 256);
  const grad = dctx.createRadialGradient(128, 150, 10, 128, 140, 128);
  grad.addColorStop(0, 'rgba(26,16,10,1)'); grad.addColorStop(0.55, 'rgba(46,30,20,0.96)'); grad.addColorStop(1, 'rgba(90,62,42,0)');
  dctx.fillStyle = grad; dctx.fillRect(0, 0, 256, 256);
  const dark = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: canvasTexture(dctx.canvas), transparent: true, depthWrite: false, fog: false }));
  dark.scale.set(MOUTH.rx * 0.95, MOUTH.ry * 0.95, 1);
  dark.position.set(MOUTH.x, MOUTH.y + 0.4, MOUTH.z - MOUTH.rz * 0.85);
  root.add(dark);

  const hit = new THREE.Mesh(new THREE.BoxGeometry(SIZE.x, SIZE.y, SIZE.z), new THREE.MeshBasicMaterial({ visible: false }));
  hit.position.set(2, SIZE.y / 2, -2);
  root.add(hit);

  return {
    root, hit,
    update() {},
    doorView() {
      root.updateMatrixWorld();
      return {
        eye: root.localToWorld(new THREE.Vector3(MOUTH.x - 8, 4.5, MOUTH.z + 78)),
        look: root.localToWorld(new THREE.Vector3(MOUTH.x - 12, 9, 0)),
      };
    },
    anchor() { return root.localToWorld(new THREE.Vector3(CREST.x, CREST.y, CREST.z)); },
  };
}
