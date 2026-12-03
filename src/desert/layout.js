// Where everything sits. Two compositions: 'wide' (landscape screens) and
// 'tall' (portrait phones). The sand reads the same numbers to raise mounds,
// darken contact areas and keep ripples away from buried edges.

export const DIM = {
  crate: { w: 0.6, d: 0.64, h: 0.44, slat: 0.024, sink: 0.07, scale: 1.36 },
  sleeve: 0.5,
  tv: { w: 0.88, h: 0.66, d: 0.6, scale: 0.92 },
  key: { u: 0.22, h: 0.042 },
  // a slab of granite on two blocks
  table: { len: 3.15, depth: 0.98, top: 0.86, slab: 0.14, legW: 0.4, legD: 0.64, legX: 1.0 },
};

// on the horizon, a little right of centre: the Pavilion, a mesa of sandstone
export const PAVILION = { x: 40, z: -215, y: 0 };

const WIDE = {
  name: 'wide',
  table: { x: 0.35, z: -1.2, rot: 0.0 },
  // the three crates in a loose arc at the front: AI & Products (left), Web3 & DeFi (middle), Quant & Trading (right)
  crates: {
    quant: { x: 0.42, z: 0.3, rot: -0.03, tiltX: 0.05, tiltZ: 0.03 },
    web3: { x: -0.54, z: 0.26, rot: 0.08, tiltX: 0.04, tiltZ: -0.04 },
    products: { x: -1.48, z: 0.12, rot: 0.2, tiltX: 0.04, tiltZ: 0.04 },
  },
  flag: { x: -2.6, z: -2.0 },
  tv: { x: 1.76, z: 0.32, rot: -0.5 },
  // low, so the horizon and the Pavilion sit in the top of the frame
  // zoom: a little closer than the closest fit of the whole set
  camera: { target: [-0.15, 0.5, -0.4], elevation: 25, pitch: 19, azimuth: 0, fov: 40, margin: [0.86, 0.6, 0.78], zoom: 0.9 },
  // footprints: from the viewer, between the crates and the TV, on toward the Pavilion
  steps: [[0.95, 4.2], [1.02, 3.2], [1.08, 2.2], [1.12, 1.3], [1.2, 0.5], [2.35, -0.6], [2.7, -1.9], [3.2, -3.4], [3.8, -5.2]],
};

const TALL = {
  name: 'tall',
  // the table just behind the crates, as close as on a wide screen, so the set reads as one group
  table: { x: 0.0, z: -1.95, rot: 0.0 },
  crates: {
    quant: { x: 1.02, z: -0.58, rot: -0.12, tiltX: 0.05, tiltZ: 0.03 },
    web3: { x: 0.0, z: -0.46, rot: 0.02, tiltX: 0.05, tiltZ: -0.04 },
    products: { x: -1.02, z: -0.58, rot: 0.14, tiltX: 0.05, tiltZ: 0.04 },
  },
  // behind the table's right end, where the footprints pass it on their way to the Pavilion
  flag: { x: 1.95, z: -2.7 },
  // the TV at the front right, turned in; the front left stays sand for the Project list button
  tv: { x: 0.76, z: 1.08, rot: -0.3 },
  // and the Pavilion sits nearer the middle of the narrow frame
  pavilion: { x: 14, z: -215 },
  // wider margins than the set strictly needs: the camera stands back and lets the sand breathe
  camera: { target: [0.0, 0.5, -0.6], elevation: 35, pitch: 25, azimuth: 0, fov: 56, margin: [0.84, 0.3, 0.7], zoom: 0.92 },
  // footprints: up left of the TV, through the gap right of the middle crate, round the table's end and past the flag
  steps: [[0.0, 4.8], [0.05, 3.8], [0.08, 2.8], [0.06, 1.9], [0.12, 1.0], [0.32, 0.1], [0.51, -0.45], [0.56, -1.15], [1.25, -1.3], [1.75, -1.75], [2.4, -2.5], [2.55, -3.6], [2.65, -4.8], [2.75, -6.1]],
};

export function pickLayout(aspect) {
  return aspect < 0.82 ? TALL : WIDE;
}

const rot2 = (x, z, a) => [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)];

/** footprint list for the sand: rotated rectangles with mound / AO / ripple settings.
    kind: 'leg' | 'canopy' stay put; 'crate' | 'tv' | 'flag' can be dragged about */
export function obstacles(L) {
  const o = [];
  const T = DIM.table, t = L.table;
  // the table: two stone blocks, and the shade under the slab
  for (const side of [-1, 1]) {
    const [dx, dz] = rot2(side * T.legX, 0, t.rot);
    o.push({ kind: 'leg', x: t.x + dx, z: t.z + dz, rot: t.rot, hx: T.legW / 2, hz: T.legD / 2,
      mound: 0.08, moundW: 0.16, ao: 0.45, aoW: 0.12, clear: 0.22, tail: 0.05 });
  }
  o.push({ kind: 'canopy', x: t.x, z: t.z, rot: t.rot, hx: T.len / 2 - 0.1, hz: T.depth / 2 - 0.05, canopy: 0.3, canopyW: 0.26 });
  const C = DIM.crate, cs = C.scale || 1;
  for (const k of Object.keys(L.crates)) {
    const c = L.crates[k];
    o.push({ kind: 'crate', key: k, x: c.x, z: c.z, rot: c.rot, hx: C.w / 2 * cs, hz: C.d / 2 * cs,
      mound: 0.07, moundW: 0.17, ao: 0.5, aoW: 0.13, clear: 0.24, tail: 0.05,
      hole: [(C.w / 2 - C.slat * 1.4) * cs, (C.d / 2 - C.slat * 1.4) * cs] });
  }
  o.push({ kind: 'tv', x: L.tv.x, z: L.tv.z, rot: L.tv.rot, hx: DIM.tv.w * DIM.tv.scale / 2 - 0.04, hz: 0.3,
    mound: 0.1, moundW: 0.2, ao: 0.48, aoW: 0.14, clear: 0.24, tail: 0.05 });
  o.push({ kind: 'flag', x: L.flag.x, z: L.flag.z, rot: 0, hx: 0.03, hz: 0.03, mound: 0.05, moundW: 0.1, ao: 0.3, aoW: 0.06, clear: 0.12, tail: 0.02 });
  return o;
}
