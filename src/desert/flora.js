import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng, smoothstep } from './util.js';
import { weather } from './weather.js';

/*
  Desert life, sparse on purpose: dry grass tufts that sway, a few grey-green
  shrubs, and stones. Everything is instanced and placed on the real terrain,
  thinning out with distance and kept clear of the set.
*/

function tuftGeometry(r, { n = 16, hMin = 0.16, hVar = 0.2, leanMin = 0.25, leanVar = 0.5, wMin = 0.006, wVar = 0.004, spread = 0.01 } = {}) {
  const blades = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + r() * 0.4;
    const h = hMin + r() * hVar, lean = leanMin + r() * leanVar, w = wMin + r() * wVar;
    const ox = (r() - 0.5) * spread, oz = (r() - 0.5) * spread;
    const segs = 4;
    const pos = [], idx = [];
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const x = ox + Math.sin(a) * lean * h * t * (0.4 + 0.6 * t) + Math.cos(a) * 0.01;
      const z = oz + Math.cos(a) * lean * h * t * (0.4 + 0.6 * t) - Math.sin(a) * 0.01;
      const y = h * t;
      const ww = w * (1 - t * 0.85);
      pos.push(x - Math.cos(a) * ww, y, z + Math.sin(a) * ww, x + Math.cos(a) * ww, y, z - Math.sin(a) * ww);
      if (s < segs) { const k = s * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    // blade height for sway + colour gradient
    g.setAttribute('aT', new THREE.Float32BufferAttribute(pos.map((_, k) => (k % 3 === 1 ? pos[k] / h : 0)).filter((_, k) => k % 3 === 1), 1));
    g.setIndex(idx);
    g.computeVertexNormals();
    blades.push(g);
  }
  return mergeGeometries(blades);
}

function shrubGeometry(r) {
  const parts = [];
  for (let i = 0; i < 7; i++) {
    const g = new THREE.IcosahedronGeometry(0.16 + r() * 0.12, 2);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const v = new THREE.Vector3().fromBufferAttribute(p, k);
      const n = 1 + (Math.sin(v.x * 21 + i) * Math.sin(v.y * 17) * Math.sin(v.z * 19)) * 0.28;
      v.multiplyScalar(n);
      p.setXYZ(k, v.x, v.y * 0.75, v.z);
    }
    g.translate((r() - 0.5) * 0.4, 0.12 + r() * 0.16, (r() - 0.5) * 0.4);
    g.computeVertexNormals();
    parts.push(g);
  }
  return mergeGeometries(parts);
}

function stoneGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const p = g.attributes.position;
  for (let k = 0; k < p.count; k++) {
    const v = new THREE.Vector3().fromBufferAttribute(p, k);
    v.multiplyScalar(1 + Math.sin(v.x * 3.1) * Math.sin(v.y * 2.3 + 1) * 0.18);
    p.setXYZ(k, v.x, v.y * 0.6, v.z);
  }
  g.computeVertexNormals();
  return g;
}

export function createFlora({ heightAt, keepOut, seed = 5, quality }) {
  const r = rng(seed);
  const group = new THREE.Group();
  group.name = 'flora';
  const free = (x, z) => {
    for (const k of keepOut) if (Math.hypot(x - k.x, z - k.z) < k.r) return false;
    return true;
  };
  const scatter = (count, rMin, rMax, bias) => {
    const out = [];
    let guard = 0;
    while (out.length < count && guard++ < count * 40) {
      const ang = -Math.PI / 2 + (r() - 0.5) * Math.PI * 1.6;  // mostly in front of the camera
      const d = rMin + Math.pow(r(), bias) * (rMax - rMin);
      const x = Math.cos(ang) * d * 1.15, z = Math.sin(ang) * d - 1;
      if (!free(x, z)) continue;
      // clumps: tufts like company
      const c = Math.sin(x * 0.7) * Math.sin(z * 0.9) + Math.sin(x * 0.23 + z * 0.31);
      if (c < -0.3 && r() > 0.3) continue;
      out.push([x, z]);
    }
    return out;
  };

  // grass
  const tufts = scatter(quality.flora ? 260 : 120, 3.2, 55, 1.8);
  const grassMat = new THREE.MeshStandardMaterial({ color: '#cdb98d', roughness: 0.9, side: THREE.DoubleSide });
  const gu = { uTime: { value: 0 } };
  grassMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = gu.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aT;\nuniform float uTime;\nvarying float vT;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vT = aT;
        vec3 ip = vec3(instanceMatrix[3][0], 0.0, instanceMatrix[3][2]);
        float sway = sin(uTime * 2.1 + ip.x * 0.8 + ip.z * 0.6) * 0.5 + sin(uTime * 3.7 + ip.x * 2.0) * 0.2;
        transformed.x += (0.035 + sway * 0.02) * aT * aT;
        transformed.z -= (0.022 + sway * 0.012) * aT * aT;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vT;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(vec3(0.62, 0.58, 0.48), vec3(1.08, 1.04, 0.95), vT);');
  };
  grassMat.customProgramCacheKey = () => 'grass-v1';
  const tg = tuftGeometry(r);
  const grass = new THREE.InstancedMesh(tg, grassMat, tufts.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  tufts.forEach(([x, z], i) => {
    const sc = 0.7 + r() * 0.9;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * Math.PI * 2);
    m.compose(p.set(x, heightAt(x, z) - 0.01, z), q, s.set(sc, sc * (0.8 + r() * 0.5), sc));
    grass.setMatrixAt(i, m);
  });
  grass.castShadow = true;
  grass.receiveShadow = true;
  group.add(grass);

  // shrubs: dense, wiry, grey-green over brown
  const bushes = scatter(quality.flora ? 34 : 16, 5.5, 60, 1.4);
  const shrubMat = new THREE.MeshStandardMaterial({ color: '#97957a', roughness: 0.95, side: THREE.DoubleSide });
  shrubMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = gu.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aT;\nuniform float uTime;\nvarying float vT;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vT = aT;
        vec3 ip = vec3(instanceMatrix[3][0], 0.0, instanceMatrix[3][2]);
        transformed.x += sin(uTime * 1.6 + ip.x + ip.z) * 0.012 * aT * aT;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vT;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(vec3(0.55, 0.47, 0.38), vec3(1.0, 1.02, 0.94), smoothstep(0.2, 0.9, vT));');
  };
  shrubMat.customProgramCacheKey = () => 'shrub-v1';
  const shrub = new THREE.InstancedMesh(tuftGeometry(r, { n: 90, hMin: 0.18, hVar: 0.3, leanMin: 0.7, leanVar: 0.9, wMin: 0.004, wVar: 0.004, spread: 0.12 }), shrubMat, bushes.length);
  bushes.forEach(([x, z], i) => {
    const sc = 0.8 + r() * 1.3;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * Math.PI * 2);
    m.compose(p.set(x, heightAt(x, z) - 0.02, z), q, s.set(sc, sc * (0.7 + r() * 0.4), sc));
    shrub.setMatrixAt(i, m);
  });
  shrub.castShadow = true;
  shrub.receiveShadow = true;
  group.add(shrub);

  // stones
  const pebbles = scatter(quality.flora ? 150 : 70, 2.6, 40, 1.6);
  const stoneMat = weather(new THREE.MeshStandardMaterial({ color: '#b5a68c', roughness: 0.9 }), { dust: 0.6, grime: 0, wear: 0.2 });
  const stones = new THREE.InstancedMesh(stoneGeometry(), stoneMat, pebbles.length);
  pebbles.forEach(([x, z], i) => {
    const sc = 0.025 + Math.pow(r(), 3) * 0.14;
    q.setFromEuler(new THREE.Euler(r() * 0.4, r() * Math.PI * 2, r() * 0.4));
    m.compose(p.set(x, heightAt(x, z) - sc * 0.3, z), q, s.set(sc * (0.8 + r() * 0.6), sc, sc * (0.8 + r() * 0.6)));
    stones.setMatrixAt(i, m);
  });
  stones.castShadow = true;
  stones.receiveShadow = true;
  group.add(stones);

  const all = [grass, shrub, stones];
  // buried instances, by who buried them ('stage' for the prints, 'drag' for things pushed over them)
  const snapshot = new Map(all.map((im) => [im, im.instanceMatrix.array.slice()]));
  const buried = new Map();
  const apply = () => {
    for (const im of all) {
      const a = im.instanceMatrix.array;
      a.set(snapshot.get(im));
      for (const set of buried.values()) for (const key of set) {
        if (key.im !== im) continue;
        for (const k of [0, 1, 2, 4, 5, 6, 8, 9, 10]) a[key.i * 16 + k] = 0;
      }
      im.instanceMatrix.needsUpdate = true;
    }
  };
  const keys = all.map((im) => Array.from({ length: im.count }, (_, i) => ({ im, i })));
  return {
    group,
    update(dt) { gu.uTime.value += dt; },
    /** cover with sand every tuft and stone where test(x, z) is true, until restore(tag) */
    bury(test, tag = 'stage') {
      const set = buried.get(tag) || new Set();
      let added = false;
      all.forEach((im, n) => {
        const a = snapshot.get(im);
        for (const key of keys[n]) {
          if (set.has(key) || !test(a[key.i * 16 + 12], a[key.i * 16 + 14])) continue;
          set.add(key); added = true;
        }
      });
      buried.set(tag, set);
      if (added) apply();
    },
    restore(tag = 'stage') {
      if (buried.delete(tag)) apply();
    },
  };
}
