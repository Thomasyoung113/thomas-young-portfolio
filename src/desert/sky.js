import * as THREE from 'three';

// Golden hour: the sun low in the west (left), a touch in front of the set,
// so the faces we read still catch light and the shadows run long to the right.
export const SUN_DIR = new THREE.Vector3(-0.84, 0.43, 0.24).normalize();

export const SKY = {
  zenith: new THREE.Color('#86a9cf'),
  mid: new THREE.Color('#c3cfd9'),
  horizon: new THREE.Color('#f2d9bf'),
  ground: new THREE.Color('#efe1cc'),
};

const skyVert = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww; // pin to the far plane
}`;

const skyFrag = /* glsl */`
uniform vec3 uSun, uZenith, uMid, uHorizon, uGround;
uniform float uSunDisk, uTime, uClouds;
varying vec3 vDir;

float h21(vec2 p){ p = fract(p * vec2(233.34, 851.73)); p += dot(p, p + 23.45); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(h21(i), h21(i+vec2(1,0)), u.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), u.x), u.y); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ s += a * vn(p); p = p * 2.02 + 17.1; a *= 0.5; } return s; }

void main() {
  vec3 d = normalize(vDir);
  float y = d.y;
  float t = max(y, 0.0);
  vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.16, t));
  col = mix(col, uZenith, smoothstep(0.10, 0.80, t));
  // warm haze hugging the horizon
  col += vec3(1.0, 0.97, 0.92) * pow(1.0 - abs(y), 14.0) * 0.07;
  // below the horizon: dissolve into sand-coloured haze
  col = mix(col, uGround, smoothstep(0.0, -0.06, y));

  // thin cirrus, only above the horizon
  if (uClouds > 0.0 && y > 0.0) {
    vec2 uv = d.xz / (y + 0.10);
    vec2 q = vec2(uv.x * 0.35 + uTime * 0.004, uv.y * 1.6);
    float c = fbm(q * 0.9 + fbm(q * 0.6) * 0.8);
    c = smoothstep(0.52, 0.86, c) * smoothstep(0.0, 0.25, y) * (1.0 - smoothstep(0.55, 0.95, y));
    col = mix(col, vec3(1.0), c * 0.42 * uClouds);
  }

  float s = max(dot(d, uSun), 0.0);
  col += vec3(1.0, 0.95, 0.86) * (pow(s, 40.0) * 0.18 + pow(s, 5.0) * 0.05);
  col += vec3(1.0, 0.96, 0.90) * pow(s, 1800.0) * 40.0 * uSunDisk;

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function skyMaterial({ sunDisk = 1, clouds = 1, desat = 0 } = {}) {
  const tint = (c) => (desat ? c.clone().lerp(new THREE.Color(1, 1, 1).multiplyScalar(c.r * 0.3 + c.g * 0.59 + c.b * 0.11), desat) : c);
  return new THREE.ShaderMaterial({
    vertexShader: skyVert,
    fragmentShader: skyFrag,
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSun: { value: SUN_DIR.clone() },
      uZenith: { value: tint(SKY.zenith) },
      uMid: { value: tint(SKY.mid) },
      uHorizon: { value: tint(SKY.horizon) },
      uGround: { value: SKY.ground },
      uSunDisk: { value: sunDisk },
      uClouds: { value: clouds },
      uTime: { value: 0 },
    },
  });
}

/** Sky dome that follows the camera. Call update(camera, t) each frame. */
export function createSky() {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 32), skyMaterial());
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return {
    mesh,
    update(camera, t) {
      mesh.position.copy(camera.position);
      mesh.material.uniforms.uTime.value = t;
    },
  };
}

/**
 * Prefiltered environment: the same sky above, sun-lit sand below.
 * The sun disk is left out on purpose — the directional light already draws it
 * as a specular highlight, and doubling it makes glossy objects look wet.
 */
export function createEnvironment(renderer) {
  const scene = new THREE.Scene();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 32), skyMaterial({ sunDisk: 0, clouds: 0.6, desat: 0.42 }));
  scene.add(sky);
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(49, 64).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#efe9df').multiplyScalar(1.12) })
  );
  ground.position.y = -0.6;
  scene.add(ground);
  // a soft, slightly darker band near the horizon reads as distant dunes in reflections
  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(48, 48, 1.4, 64, 1, true),
    new THREE.MeshBasicMaterial({ color: new THREE.Color('#d9d2c6'), side: THREE.BackSide })
  );
  band.position.y = 0.0;
  scene.add(band);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(scene, 0.0, 0.1, 200);
  pmrem.dispose();
  scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  return rt.texture;
}
