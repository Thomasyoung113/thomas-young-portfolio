import * as THREE from 'three';
import { meshArch } from './arch-sdf.js';

/** Mesh the sculpture off the main thread (falls back to inline). */
export function buildArchGeometry(h) {
  const toGeo = (m) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(m.positions, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(m.normals, 3));
    g.setAttribute('aAO', new THREE.BufferAttribute(m.ao, 1));
    g.setAttribute('aCav', new THREE.BufferAttribute(m.cav, 1));
    g.setIndex(new THREE.BufferAttribute(m.indices, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  };
  return new Promise((resolve) => {
    try {
      const w = new Worker(new URL('./arch-worker.js', import.meta.url), { type: 'module' });
      w.onmessage = (e) => { resolve(toGeo(e.data)); w.terminate(); };
      w.onerror = () => { w.terminate(); resolve(toGeo(meshArch({ h }))); };
      w.postMessage({ h });
    } catch (err) {
      resolve(toGeo(meshArch({ h })));
    }
  });
}

const ivoryPars = /* glsl */`
attribute float aAO;
attribute float aCav;
varying float vAO;
varying float vCav;
varying vec3 vIvW;
varying vec3 vIvL;
`;
const ivoryFragPars = /* glsl */`
varying float vAO;
varying float vCav;
varying vec3 vIvW;
varying vec3 vIvL;
float ih(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float ivn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(ih(i), ih(i+vec3(1,0,0)), f.x), mix(ih(i+vec3(0,1,0)), ih(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(ih(i+vec3(0,0,1)), ih(i+vec3(1,0,1)), f.x), mix(ih(i+vec3(0,1,1)), ih(i+vec3(1,1,1)), f.x), f.y), f.z); }
float ivRough = 0.0;
`;
const ivoryColor = /* glsl */`
  vec3 L = vIvL;
  vec3 ivory = diffuseColor.rgb;
  // lengthwise grain: fine lines plus wider dentine bands, gently warped
  float warp = ivn(L * vec3(2.0, 2.0, 6.0)) * 2.0 - 1.0;
  float fine = sin((L.z + warp * 0.012) * 330.0) * 0.5 + 0.5;
  float band = sin((L.z + warp * 0.03) * 52.0 + L.y * 4.0) * 0.5 + 0.5;
  ivory *= 0.985 + 0.012 * fine + 0.022 * band;
  // Schreger lines: ivory's crosshatched moiré, visible where the top was worn flat
  float topMask = smoothstep(0.895, 0.925, L.y);
  float s1 = sin((L.x * 0.84 + L.z * 0.54) * 92.0 + sin(L.x * 3.1) * 2.2);
  float s2 = sin((L.x * 0.84 - L.z * 0.54) * 92.0 + sin(L.x * 2.7 + 1.0) * 2.2);
  ivory *= 1.0 + (s1 * s2) * 0.022 * topMask;
  // tusk tips turn amber; hollows and the low parts yellow with age
  float tip = 1.0 - smoothstep(-0.05, 0.6, L.y);
  ivory = mix(ivory, ivory * vec3(0.93, 0.8, 0.6), tip * 0.55);
  float age = clamp(vCav * 0.9 + (1.0 - vAO) * 0.4, 0.0, 1.0);
  ivory = mix(ivory, ivory * vec3(0.95, 0.87, 0.72), age * 0.5);
  // a few hairline cracks running with the grain, on the tusks only
  float cr = abs(ivn(L * vec3(4.0, 16.0, 70.0)) - 0.5);
  float crack = (1.0 - smoothstep(0.0, 0.01, cr)) * smoothstep(0.8, 0.35, L.y) * step(0.62, ivn(L * 3.0 + 7.0));
  ivory *= 1.0 - crack * 0.28;
  // sand caught at the feet and in the hollows
  float sandLine = 1.0 - smoothstep(0.0, 0.13, L.y + ivn(L * 14.0) * 0.05);
  float grit = clamp(sandLine * 0.9 + vCav * 0.35 * smoothstep(0.3, 0.75, ivn(L * 22.0)), 0.0, 1.0) * (1.0 - smoothstep(0.8, 0.95, L.y));
  ivory = mix(ivory, vec3(0.84, 0.76, 0.61), grit * 0.65);
  diffuseColor.rgb = ivory;
  ivRough = 0.26 + 0.12 * smoothstep(0.9, 0.4, L.y) + grit * 0.45 + crack * 0.25;
`;

export function ivoryMaterial() {
  const m = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#f3ead9'),
    roughness: 0.32,
    clearcoat: 0.38, clearcoatRoughness: 0.26,
    sheen: 0.3, sheenRoughness: 0.45, sheenColor: new THREE.Color('#fff6ea'),
    specularIntensity: 0.75,
  });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + ivoryPars)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAO = aAO; vCav = aCav; vIvL = position;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvIvW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    const RE = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + ivoryFragPars)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + ivoryColor)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = ivRough;')
      // light bleeding past the terminator, warmed — ivory and bone are translucent
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.split(RE).join(RE + `
        {
          float ndl = dot(geometryNormal, directLight.direction);
          float wrap = max(0.0, (ndl + 0.3) / 1.3) - max(0.0, ndl);
          reflectedLight.directDiffuse += directLight.color * BRDF_Lambert(material.diffuseColor) * wrap * vec3(1.0, 0.78, 0.58) * 0.55;
        }`))
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        reflectedLight.indirectDiffuse *= vAO;
        reflectedLight.indirectSpecular *= mix(0.4, 1.0, vAO);
        reflectedLight.directDiffuse *= mix(0.75, 1.0, vAO);`);
  };
  m.customProgramCacheKey = () => 'ivory-v4';
  return m;
}

/*
  Stone, like a block of light granite: a warm grey with dark and pale
  flecks, soft mottling, small pits that catch the light, and a little sand
  at the feet. Matte, with the faintest polish on the top.
*/
const stoneColor = /* glsl */`
  vec3 L = vIvL;
  vec3 st = diffuseColor.rgb;
  float mott = ivn(L * 3.1) * 0.6 + ivn(L * 7.3 + 4.0) * 0.4;
  st *= 0.94 + 0.1 * mott;
  // fine flecks: dark mica, pale quartz, a grey in between — small and quiet
  float fd = ivn(L * 230.0 + 1.7), fl = ivn(L * 190.0 + 9.3), fm = ivn(L * 120.0 + 3.1);
  st = mix(st, vec3(0.3, 0.29, 0.28), smoothstep(0.84, 0.9, fd) * 0.55);
  st = mix(st, vec3(0.9, 0.89, 0.86), smoothstep(0.86, 0.92, fl) * 0.35);
  st = mix(st, st * 0.88, smoothstep(0.74, 0.82, fm) * 0.4);
  // pits
  float pit = smoothstep(0.88, 0.94, ivn(L * 70.0 + 6.0));
  st *= 1.0 - pit * 0.25;
  // shade in the hollows, sand at the feet
  st *= mix(0.86, 1.0, vAO);
  float sandLine = 1.0 - smoothstep(0.0, 0.13, L.y + ivn(L * 14.0) * 0.05);
  st = mix(st, vec3(0.86, 0.8, 0.68), sandLine * 0.55);
  diffuseColor.rgb = st;
  ivRough = 0.8 + pit * 0.15 - 0.12 * smoothstep(0.93, 0.99, L.y);
  stPit = pit;
`;

export function stoneMaterial() {
  const m = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#bdb7ae'),
    roughness: 0.82,
    specularIntensity: 0.5,
  });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + ivoryPars)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAO = aAO; vCav = aCav; vIvL = position;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvIvW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + ivoryFragPars + '\nfloat stPit = 0.0;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + stoneColor)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = ivRough;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          // grain and pits as a fine relief (three's bump maths, height in metres)
          float hgt = ivn(vIvL * 140.0) * 0.0006 + ivn(vIvL * 38.0) * 0.0008 - stPit * 0.0012;
          vec3 p = -vViewPosition;
          vec3 dpx = dFdx(p), dpy = dFdy(p);
          float dhx = dFdx(hgt), dhy = dFdy(hgt);
          vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
          float det = dot(dpx, r1);
          normal = normalize(abs(det) * normal - sign(det) * (dhx * r1 + dhy * r2));
        }`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        reflectedLight.indirectDiffuse *= vAO;
        reflectedLight.indirectSpecular *= mix(0.4, 1.0, vAO);
        reflectedLight.directDiffuse *= mix(0.8, 1.0, vAO);`);
  };
  m.customProgramCacheKey = () => 'stone-v2';
  return m;
}
