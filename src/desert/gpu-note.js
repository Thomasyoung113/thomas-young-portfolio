/*
  Before the Pavilion: a small card in the middle of the screen saying the 3D space is heavy for an
  ordinary graphics card, and which chips it runs well on. "Enter anyway" goes on; the ✕ (or Escape,
  or a tap outside) stays. Once someone has chosen to go on, it is not asked again in that visit.
*/
const SEEN = 'pav:gpu-note';
const CSS = `
.gpu-note { position: fixed; inset: 0; z-index: 75; display: grid; place-items: center; padding: 20px;
  background: rgba(40, 36, 30, 0.28); -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px);
  opacity: 0; transition: opacity 0.3s cubic-bezier(0.22, 1, 0.36, 1); }
.gpu-note.on { opacity: 1; }
.gpu-note[hidden] { display: none; }
.gpu-card { position: relative; width: min(380px, 100%); padding: 26px 24px 22px; border-radius: 22px;
  background: #f6f2ea; color: #191816; font-family: Geist, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  box-shadow: 0 30px 80px rgba(40, 30, 15, 0.28); transform: translateY(10px) scale(0.98);
  transition: transform 0.4s cubic-bezier(0.22, 1, 0.36, 1); }
.gpu-note.on .gpu-card { transform: none; }
.gpu-k { margin: 0 0 10px; font: 500 10.5px "Geist Mono", ui-monospace, Menlo, monospace; letter-spacing: 0.16em; text-transform: uppercase; color: #b5552f; }
.gpu-card h2 { margin: 0 32px 10px 0; font-weight: 650; font-size: 24px; line-height: 1.1; letter-spacing: -0.03em; }
.gpu-card p { margin: 0; font-size: 14px; line-height: 1.55; color: #4a4640; }
.gpu-chips { display: flex; flex-wrap: wrap; gap: 6px; margin: 14px 0 0; padding: 0; list-style: none; }
.gpu-chips li { padding: 5px 11px; border-radius: 999px; border: 1px solid rgba(25, 24, 22, 0.14); font-size: 12.5px; font-weight: 500; color: #191816; }
.gpu-go { display: block; width: 100%; margin-top: 20px; padding: 13px 18px; border: 0; border-radius: 999px; cursor: pointer;
  background: #191816; color: #fbf8f2; font: 500 14.5px Geist, -apple-system, sans-serif; }
.gpu-go:hover { background: #000; }
.gpu-x { position: absolute; top: 14px; right: 14px; width: 34px; height: 34px; display: grid; place-items: center; padding: 0;
  border: 1px solid rgba(25, 24, 22, 0.12); border-radius: 50%; background: rgba(255, 255, 255, 0.6); cursor: pointer; color: #191816; font-size: 14px; }
.gpu-x:hover { background: #fff; }
.gpu-note :focus-visible { outline: 2px solid #b5552f; outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) { .gpu-note, .gpu-card { transition: none; } }
`;

let el = null, pending = null;
function build() {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  el = document.createElement('div');
  el.className = 'gpu-note';
  el.hidden = true;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-labelledby', 'gpu-note-title');
  el.setAttribute('data-lve-skip', '');
  el.innerHTML = `
    <div class="gpu-card">
      <button type="button" class="gpu-x" data-gpu="stay" aria-label="Close, stay here">✕</button>
      <p class="gpu-k">Before you go in</p>
      <h2 id="gpu-note-title">The exhibition is a heavy 3D space.</h2>
      <p>It isn’t yet well optimised for ordinary graphics cards. It runs best on these chips or better; on others it may stutter.</p>
      <ul class="gpu-chips"><li>Apple M1 Pro</li><li>NVIDIA RTX 3060</li><li>AMD Radeon RX 6600</li></ul>
      <button type="button" class="gpu-go" data-gpu="go">Enter anyway →</button>
    </div>`;
  document.body.appendChild(el);
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-gpu]');
    if (b) finish(b.dataset.gpu === 'go');
    else if (e.target === el) finish(false);
  });
}
function onKey(e) { if (e.key === 'Escape') { e.stopPropagation(); finish(false); } }
function finish(go) {
  if (!pending) return;
  const resolve = pending;
  pending = null;
  document.removeEventListener('keydown', onKey, true);
  el.classList.remove('on');
  setTimeout(() => { if (!pending) el.hidden = true; }, 300);
  if (go) { try { sessionStorage.setItem(SEEN, '1'); } catch (err) { /* private mode */ } }
  resolve(go);
}

/** resolves true to go on to the Pavilion, false to stay */
export function askGpu() {
  try { if (sessionStorage.getItem(SEEN) === '1') return Promise.resolve(true); } catch (err) { /* ignore */ }
  if (pending) return Promise.resolve(false);
  if (!el) build();
  el.hidden = false;
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('on')));
  document.addEventListener('keydown', onKey, true);
  setTimeout(() => el.querySelector('.gpu-go').focus({ preventScroll: true }), 60);
  return new Promise((r) => { pending = r; });
}
