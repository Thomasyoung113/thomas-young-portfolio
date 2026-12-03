/*
  The Pavilion is a wide place, made for a landscape screen. On a touch screen held upright,
  going there first asks the visitor to turn it sideways: turning it goes straight on, or they
  can go on as they are, or stay in the desert.
*/
export function createTurnPrompt() {
  const small = Math.min(screen.width, screen.height) < 600;
  const thing = small ? 'phone' : 'tablet';
  const el = document.createElement('div');
  el.className = 'turn';
  el.hidden = true;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-labelledby', 'turn-title');
  el.setAttribute('data-lve-skip', '');
  el.tabIndex = -1;
  el.innerHTML = `
    <div class="turn-in">
      <div class="turn-device" aria-hidden="true"><i></i></div>
      <p class="turn-kicker">The Pavilion</p>
      <h2 id="turn-title">Turn your ${thing} sideways</h2>
      <p class="turn-text">It’s a wide place, built for a landscape screen. Turn your ${thing} and we’ll go in.</p>
      <div class="turn-actions">
        <button type="button" class="turn-go" data-turn="go">Continue upright</button>
        <button type="button" class="turn-stay" data-turn="stay">Not now</button>
      </div>
    </div>`;
  document.body.appendChild(el);

  const landscape = matchMedia('(orientation: landscape)');
  const touch = () => matchMedia('(hover: none), (pointer: coarse)').matches;
  let pending = null;

  function finish(go) {
    if (!pending) return;
    const resolve = pending;
    pending = null;
    landscape.removeEventListener('change', onTurn);
    document.removeEventListener('keydown', onKey);
    el.classList.remove('on');
    setTimeout(() => { if (!pending) el.hidden = true; }, 450);
    resolve(go);
  }
  // turned: give the page a moment to settle into its wide layout before setting off
  function onTurn() { if (landscape.matches) setTimeout(() => finish(true), 650); }
  function onKey(e) { if (e.key === 'Escape') finish(false); }
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-turn]');
    if (b) finish(b.dataset.turn === 'go');
  });

  return {
    /** upright on a touch screen */
    needed: () => touch() && !landscape.matches,
    /** resolves true to go on to the Pavilion, false to stay */
    ask() {
      if (pending) return Promise.resolve(false);
      el.hidden = false;
      requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('on')));
      landscape.addEventListener('change', onTurn);
      document.addEventListener('keydown', onKey);
      setTimeout(() => el.focus({ preventScroll: true }), 80);
      return new Promise((r) => { pending = r; });
    },
  };
}
