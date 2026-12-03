import { meshArch } from './arch-sdf.js';

self.onmessage = (e) => {
  const m = meshArch({ h: e.data.h });
  self.postMessage(m, [m.positions.buffer, m.normals.buffer, m.ao.buffer, m.cav.buffer, m.indices.buffer]);
};
