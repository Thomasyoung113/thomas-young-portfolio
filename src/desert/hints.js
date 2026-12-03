import * as THREE from 'three';

/*
  Touch has no hover, so nothing says what answers a tap. A small twinkling white dot sits
  on each thing that does: no words, the dot alone says "tap here". They appear once the
  intro is over, fade after the visitor has tapped two things, and come back for a few
  seconds whenever the bare sand is tapped. With a mouse they never show: hover already
  does this job.
*/
export function createHints({ el, world, camera, view }) {
  const marks = [];
  const v = new THREE.Vector3();
  const add = (at) => {
    const node = document.createElement('span');
    node.className = 'hint';
    node.innerHTML = '<i></i>';
    // each dot keeps its own time, so they twinkle rather than blink together
    node.style.setProperty('--d', `${(-0.53 * marks.length).toFixed(2)}s`);
    el.appendChild(node);
    marks.push({ node, at, shown: false });
  };
  const fromTable = (id) => {
    const h = world.table.hits.find((x) => x.id === id);
    if (h && h.obj && h.anchor) add(() => h.obj.localToWorld(v.copy(h.anchor)));
  };

  // the crates: on the front of each, a little below the rim
  for (const c of Object.values(world.crates.crates)) {
    add(() => {
      const p = c.hit.geometry.parameters;
      return v.set(0, -p.height / 2 + (p.height - 0.28) * 0.92, p.depth / 2).applyMatrix4(c.hit.matrixWorld);
    });
  }
  fromTable('album');
  fromTable('intro'); // on top of the sheet, clear of its words
  // the three keys: one mark for all of them
  if (world.keys.keys.length) {
    const mid = world.keys.keys[Math.floor(world.keys.keys.length / 2)];
    add(() => mid.group.localToWorld(v.set(0, mid.h + 0.05, 0)));
  }
  // the TV and the flag last: theirs are the marks that give way when it's crowded
  add(() => v.set(0, 0.26, 0).applyMatrix4(world.tv.hit.matrixWorld));
  add(() => v.set(0, 0.3, 0).applyMatrix4(world.flag.hit.matrixWorld));

  let touch = matchMedia('(hover: none)').matches, taps = 0, peekUntil = 0, on = false;
  const proj = new THREE.Vector3();
  return {
    /** a finger has been seen: from now on, hint */
    touch() { touch = true; },
    /** something was tapped and did something */
    used() { taps++; },
    /** the bare sand was tapped: show the marks again for a moment */
    peek() { if (touch) peekUntil = performance.now() + 4200; },
    update(allowed) {
      const show = touch && allowed && (taps < 2 || performance.now() < peekUntil);
      if (show !== on) { on = show; el.classList.toggle('on', show); }
      if (!show) return;
      // marks earlier in the list win: a later one too close to a shown one stays hidden
      const taken = [];
      const room = view.w < 600 ? 24 : 20;
      for (const m of marks) {
        proj.copy(m.at()).project(camera);
        const x = (proj.x * 0.5 + 0.5) * view.w, y = (-proj.y * 0.5 + 0.5) * view.h;
        let vis = proj.z < 1 && x > 8 && x < view.w - 8 && y > 60 && y < view.h - 12;
        if (vis && taken.some(([tx, ty]) => Math.hypot(tx - x, ty - y) < room)) vis = false;
        if (vis) taken.push([x, y]);
        if (vis !== m.shown) { m.shown = vis; m.node.classList.toggle('v', vis); }
        if (vis) m.node.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      }
    },
  };
}
