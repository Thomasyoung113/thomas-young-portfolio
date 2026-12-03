import * as THREE from 'three';

/**
 * Desert weathering, layered onto any MeshStandard/Physical material:
 *   dust   — sand settling on upward faces, patchy down to grain level
 *   bleach — sun-faded colour
 *   grime  — darker, sandier band where the object meets the ground
 *   wear   — lighter scuffs on exposed areas
 * Chains any onBeforeCompile the material already has.
 */
export function weather(mat, { dust = 0.3, bleach = 0, grime = 0.3, wear = 0.15, ground = 0, scale = 1 } = {}) {
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey && mat.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey
    ? mat.customProgramCacheKey.bind(mat) : null;
  const u = {
    uWDust: { value: dust }, uWBleach: { value: bleach }, uWGrime: { value: grime },
    uWWear: { value: wear }, uWGround: { value: ground }, uWScale: { value: scale },
  };
  mat.userData.weather = u;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev(sh, r);
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWthW;\nvarying vec3 vWthN;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvWthN = normalize(mat3(modelMatrix) * objectNormal);')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWthW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWthW;
        varying vec3 vWthN;
        uniform float uWDust, uWBleach, uWGrime, uWWear, uWGround, uWScale;
        float wthR = 0.0;
        float wh(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float wn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
          return mix(mix(mix(wh(i), wh(i+vec3(1,0,0)), f.x), mix(wh(i+vec3(0,1,0)), wh(i+vec3(1,1,0)), f.x), f.y),
                     mix(mix(wh(i+vec3(0,0,1)), wh(i+vec3(1,0,1)), f.x), mix(wh(i+vec3(0,1,1)), wh(i+vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 P = vWthW * uWScale;
          vec3 N = normalize(vWthN);
          float up = smoothstep(0.25, 0.92, N.y);
          float patches = wn(P * 6.0) * 0.6 + wn(P * 21.0) * 0.4;
          float grains = wn(P * 260.0);
          float dust = uWDust * up * smoothstep(0.38, 0.8, patches) * (0.55 + 0.45 * grains);
          dust += uWDust * 0.12 * up * step(0.82, grains);
          float g = uWGrime * (1.0 - smoothstep(0.0, 0.2, vWthW.y - uWGround + (wn(P * 9.0) - 0.5) * 0.08));
          float sc = uWWear * smoothstep(0.62, 0.9, wn(P * vec3(90.0, 7.0, 90.0))) * (1.0 - up * 0.5);
          vec3 c = diffuseColor.rgb;
          float l = dot(c, vec3(0.3, 0.59, 0.11));
          c = mix(c, vec3(l) * vec3(1.05, 1.0, 0.92) + 0.03, uWBleach);
          c = mix(c, c + vec3(0.12, 0.1, 0.07), sc);
          c = mix(c, c * vec3(0.9, 0.84, 0.74) + vec3(0.05, 0.04, 0.02), clamp(g, 0.0, 1.0));
          c = mix(c, vec3(0.8, 0.71, 0.55), clamp(dust, 0.0, 1.0) * 0.9);
          diffuseColor.rgb = c;
          wthR = clamp(dust + g * 0.5, 0.0, 1.0);
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.95, wthR);');
  };
  mat.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|wth1';
  mat.needsUpdate = true;
  return mat;
}
