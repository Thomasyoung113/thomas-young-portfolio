import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { DIM } from './layout.js';
import { makeCanvas, canvasTexture, Spring } from './util.js';

const GITHUB_MARK =
  'M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z';

const X_MARK =
  'M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z';

const TELEGRAM_MARK =
  'M21.9 3.6c.3-.9-.5-1.7-1.4-1.3L2.2 9.4c-1 .4-.9 1.8.1 2.1l4.6 1.4 1.7 5.4c.3.9 1.4 1.1 2 .4l2.5-2.6 4.7 3.5c.8.6 2 .2 2.2-.8L21.9 3.6zm-4.1 3.7-7.7 6.8-.5 3.2-1.2-3.8 9.4-6.2z';

function legendTexture(kind, w, d, ink) {
  const S = 512;
  const W = Math.round(S * (w / d)), H = S;
  const [c, ctx] = makeCanvas(W, H);
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = ink;
  ctx.strokeStyle = ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const cx = W / 2, cy = H / 2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (kind === 'github') {
    const s = 15;
    ctx.save();
    ctx.translate(cx - 8 * s, cy - 8 * s);
    ctx.scale(s, s);
    ctx.fill(new Path2D(GITHUB_MARK));
    ctx.restore();
  } else if (kind === 'x') {
    const s = 9.8;
    ctx.save();
    ctx.translate(cx - 12 * s, cy - 12 * s);
    ctx.scale(s, s);
    ctx.fill(new Path2D(X_MARK));
    ctx.restore();
  } else if (kind === 'telegram') {
    const s = 10.5;
    ctx.save();
    ctx.translate(cx - 12 * s, cy - 11 * s);
    ctx.scale(s, s);
    ctx.fill(new Path2D(TELEGRAM_MARK));
    ctx.restore();
  }
  return canvasTexture(c);
}

export function createKeys({ arrange }) {
  const K = DIM.key;
  const root = new THREE.Group();
  root.name = 'keys';
  const kinds = ['github', 'x', 'telegram'];
  const alu = new THREE.MeshPhysicalMaterial({
    color: '#dcdbd7',
    metalness: 0.85,
    roughness: 0.36,
    clearcoat: 0.25,
    clearcoatRoughness: 0.3,
  });
  const geo = new RoundedBoxGeometry(K.u, K.u, K.h, 4, 0.016);
  geo.translate(0, K.u / 2, 0);
  const keys = [];
  kinds.forEach((kind, i) => {
    const tile = new THREE.Mesh(geo, alu);
    tile.castShadow = true;
    tile.receiveShadow = true;
    const mark = new THREE.Mesh(
      new THREE.PlaneGeometry(K.u * 0.8, K.u * 0.8),
      new THREE.MeshStandardMaterial({
        map: legendTexture(kind, 1, 1, '#2a2a2a'),
        transparent: true,
        roughness: 0.55,
        metalness: 0.2,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      })
    );
    mark.position.set(0, K.u / 2, K.h / 2 + 0.0008);
    const press = new THREE.Group();
    press.add(tile, mark);
    const g = new THREE.Group();
    g.rotation.order = 'YXZ';
    g.add(press);
    const hit = new THREE.Mesh(
      new THREE.BoxGeometry(K.u + 0.02, K.u + 0.02, K.h + 0.06),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hit.position.y = K.u / 2;
    g.add(hit);
    arrange(g, i, kind, K.u);
    root.add(g);
    const spring = new Spring(0, 520, 26);
    keys.push({ kind, group: g, press, hit, spring, h: K.u });
  });
  return {
    root,
    keys,
    update(dt, hoveredKind, pressedKind) {
      for (const k of keys) {
        k.spring.target = k.kind === pressedKind ? 1 : k.kind === hoveredKind ? 0.45 : 0;
        k.press.rotation.x = -k.spring.step(dt) * 0.22;
      }
    },
    anchor(kind) {
      const k = keys.find((x) => x.kind === kind);
      return k.group.localToWorld(new THREE.Vector3(0, k.h + 0.05, 0));
    },
  };
}
