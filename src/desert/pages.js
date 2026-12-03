/*
  A project page opens over the desert, in a frame, instead of in its place: the desert is never left, so
  going back to it is only closing the frame (no reload, no intro, the crate as it was). The address bar
  follows the page in the frame, so a link or a reload is the page itself.

  History: opening pushes one entry; the page's own links inside the frame add theirs. The page knows how
  many steps back the desert is (rail.js, nav depth) and asks for exactly that; the back button or gesture
  gets there step by step, and the frame closes when the desert's own entry comes back.
*/
const CSS = `
.page-ov { position: fixed; inset: 0; z-index: 90; background: transparent; opacity: 0; visibility: hidden;
  transition: opacity 0.38s cubic-bezier(0.22, 1, 0.36, 1), visibility 0s linear 0.38s; }
.page-ov.on { opacity: 1; visibility: visible; transition: opacity 0.38s cubic-bezier(0.22, 1, 0.36, 1), visibility 0s; }
.page-ov iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; display: block; background: transparent; }
@media (prefers-reduced-motion: reduce) { .page-ov, .page-ov.on { transition: none; } }
`;

/**
  replace: Safari (every browser on an iPhone) keeps a new frame's blank first page as a step of its own,
  so one step back lands on that blank, not the desert, and the frame stays up over everything. With
  replace the page takes the blank's place instead, and a frame that still finds itself back on a blank
  steps once more.
*/
export function createPages({ onOpen, onClose, replace = false } = {}) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const el = document.createElement('div');
  el.className = 'page-ov';
  el.setAttribute('data-lve-skip', '');
  document.body.appendChild(el);

  const home = { url: location.href, title: document.title };
  let frame = null, isOpen = false, closing = false, opening = false;

  function show() {
    el.classList.add('on');
    isOpen = true;
  }
  function open(href) {
    if (isOpen || opening) return Promise.resolve();
    closing = false; opening = true;
    home.url = location.href; home.title = document.title;
    try { sessionStorage.setItem('nav:pending', '1'); } catch (err) { /* ignore */ }
    // a new frame each time: setting the address of an old one would leave an extra step in the history
    if (frame) frame.remove();
    const f = frame = document.createElement('iframe');
    frame.title = 'Project';
    frame.setAttribute('allow', 'autoplay; fullscreen');
    el.appendChild(frame);
    history.pushState({ page: href }, '', href);
    return new Promise((resolve) => {
      let shown = false, real = false;
      // gone back before it came up: it never opens (and nothing is paused underneath)
      const done = () => { if (shown) return; shown = true; if (!opening || f !== frame) { resolve(); return; } opening = false; show(); onOpen && onOpen(); resolve(); };
      frame.addEventListener('load', () => {
        // the address bar and the tab follow the page inside
        // (not while it closes: stepping back loads the earlier page in the frame, and the desert's own entry
        // must keep the desert's address)
        if (closing || f !== frame) return;
        try {
          const w = frame.contentWindow;
          if (w.location.href !== 'about:blank') {
            real = true;
            history.replaceState(history.state || { page: w.location.href }, '', w.location.href);
            document.title = w.document.title;
          } else if (replace && real) { history.back(); return; }   // stepped back onto the blank: on to the desert
          else if (replace) return;   // the blank itself, before the page: wait for the page
        } catch (err) { /* a page from elsewhere: leave the address as it is */ }
        done();
      });
      setTimeout(done, 2500);   // a slow page still opens; it fills in under the fade
      if (replace) frame.contentWindow.location.replace(new URL(href, location.href).href);
      else frame.src = href;
    });
  }
  function close() {
    if (!isOpen || closing) return;
    closing = true;
    if (location.href !== home.url && !(history.state && history.state.page)) history.replaceState(history.state, '', home.url);
    isOpen = false;
    el.classList.remove('on');
    document.title = home.title;
    onClose && onClose();
    const f = frame;
    setTimeout(() => { if (frame === f && !isOpen) { f.remove(); frame = null; } }, 420);
  }
  // back to the desert's own entry (the button, the gesture, or the page's "Desert"): close
  window.addEventListener('popstate', (e) => {
    if (opening && !(e.state && e.state.page)) { opening = false; if (frame) { frame.remove(); frame = null; } onClose && onClose(); return; }
    if (isOpen && !(e.state && e.state.page)) close();
  });
  // the page's own way home: step back exactly as far as the desert is
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || !e.data || e.data.type !== 'desert:back') return;
    if (!isOpen) return;
    const n = Math.max(1, e.data.depth | 0);
    history.go(-n);
  });

  return { open, close, get isOpen() { return isOpen || opening; } };
}
