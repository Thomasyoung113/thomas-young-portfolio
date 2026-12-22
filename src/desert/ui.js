import { PROJECTS, GROUPS, GROUP_KEYS as DATA_KEYS, SKILLS, byGroup, byWeight } from './data.js';
// the list runs as the crates stand in the desert, left to right
const DESERT_KEYS = ['products', 'web3', 'quant'].filter((k) => DATA_KEYS.includes(k));
import { CARD_TEXT_TOP } from './crates.js';
import { clamp } from './util.js';

const $ = (s, r = document) => r.querySelector(s);

export function createUI({ onOverlayChange, order } = {}) {
  const body = document.body;
  // the phone may run the crates in an order of its own
  const GROUP_KEYS = order || DESERT_KEYS;

  /* ── caption under the chosen album ──────────────────────────────── */
  const cap = $('#caption');
  let capSlug = '';
  const caption = {
    show(rect, p) {
      if (capSlug !== p.slug) {
        capSlug = p.slug;
        const idx = byGroup(p.group).indexOf(p) + 1;
        cap.href = p.href;
        cap.innerHTML = `
          <span class="meta">${String(idx).padStart(2, '0')}/${String(byGroup(p.group).length).padStart(2, '0')} · ${p.date}</span>
          <span class="title">${p.title}</span>
          <span class="blurb">${p.desc || p.blurb}</span>
          <span class="tags">${(p.tags || []).slice(0, 4).map((t) => `<i>${t}</i>`).join('')}</span>
          <span class="go">Open case study <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 8h10M9 4l4 4-4 4"/></svg></span>`;
      }
      const vw = innerWidth, vh = innerHeight;
      const w = Math.min(Math.max(rect.w, 320), vw - 24);
      cap.style.width = w + 'px';
      const left = clamp(rect.x + rect.w / 2 - w / 2, 12, vw - w - 12);
      const ch = cap.offsetHeight || 110;
      let top = rect.y + rect.h + 14;
      if (top + ch > vh - 12) top = Math.max(12, rect.y - ch - 14);
      cap.style.left = left + 'px';
      cap.style.top = top + 'px';
      cap.classList.add('on');
      cap.removeAttribute('aria-hidden');
      cap.tabIndex = 0;
    },
    hide() { cap.classList.remove('on'); cap.setAttribute('aria-hidden', 'true'); cap.tabIndex = -1; },
    el: cap,
  };

  /* ── the words on the open crate's cards: HTML over the 3D cards, so they stay sharp ── */
  const cardRoot = $('#cardui');
  const cardEls = new Map();
  const cards = {
    /** list: [{ p, rect: { x, y, w, h }, vis, hover }] — the cards on screen this frame */
    update(list) {
      const seen = new Set();
      for (const c of list) {
        let el = cardEls.get(c.p.slug);
        if (!el) {
          el = document.createElement('div');
          el.className = 'card-ui';
          el.innerHTML = `
            <span class="year">${c.p.year}</span>
            <div class="body" style="top:${(CARD_TEXT_TOP * 100 + 2.6).toFixed(2)}%">
              <span class="title">${c.p.title}</span>
              <span class="blurb">${c.p.desc || c.p.blurb}</span>
              <div class="row"><span class="tags">${(c.p.tags || []).slice(0, 3).map((t) => `<i>${t}</i>`).join('')}</span></div>
            </div>`;
          cardRoot.appendChild(el);
          cardEls.set(c.p.slug, el);
        }
        seen.add(c.p.slug);
        // laid out in whole pixels, no transforms: the browser draws the type itself, sharp at any size
        const r = c.rect, s = 1 + (c.hover || 0) * 0.04;
        const w = r.w * s, h = r.h * s, x = r.x - (w - r.w) / 2, y = r.y - (h - r.h) / 2;
        el.style.left = Math.round(x) + 'px'; el.style.top = Math.round(y) + 'px';
        el.style.width = Math.round(w) + 'px'; el.style.height = Math.round(h) + 'px';
        el.style.setProperty('--k', (w / 420).toFixed(3));
        el.style.opacity = c.vis.toFixed(3);
        el.classList.toggle('hot', (c.hover || 0) > 0.5);
      }
      for (const [slug, el] of cardEls) if (!seen.has(slug)) el.style.opacity = '0';
    },
  };

  /* ── overlays ────────────────────────────────────────────────────── */
  let current = null, lastFocus = null;
  // an overlay opened here gets its own history entry, so the phone's back gesture closes it
  // instead of leaving the site; `pushed` says the entry under us is ours to pop
  let pushed = false;
  const others = () => [$('#gl'), $('#hud'), $('.tools'), $('#caption'), $('#fan-close')];
  function open(id) {
    const el = document.getElementById(id);
    if (!el || current === el) return;
    const switching = !!current;
    if (current) close(true, true);
    lastFocus = document.activeElement;
    el.hidden = false;
    current = el;
    body.classList.add('overlay-open');
    others().forEach((o) => o && o.setAttribute('inert', ''));
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('open')));
    const focusable = el.querySelector('.sheet-panel, .modal-card') || el;
    setTimeout(() => focusable.focus({ preventScroll: true }), 60);
    onOverlayChange && onOverlayChange(id);
    if (location.hash !== '#' + id && id !== 'hire') {
      if (switching && pushed) history.replaceState({ overlay: id }, '', '#' + id);
      else { history.pushState({ overlay: id }, '', '#' + id); pushed = true; }
    }
  }
  /** keepHistory: the caller sees to the address (switching overlays, or the back gesture already did) */
  function close(instant = false, keepHistory = false) {
    if (!current) return;
    const el = current;
    const mc = $('#me-contact');
    if (mc) mc.hidden = true;
    current = null;
    el.classList.remove('open');
    body.classList.remove('overlay-open');
    others().forEach((o) => o && o.removeAttribute('inert'));
    setTimeout(() => { if (current !== el) el.hidden = true; }, instant ? 0 : 560);
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
    onOverlayChange && onOverlayChange(null);
    if (keepHistory) return;
    if (pushed) { pushed = false; history.back(); }
    else if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  }
  // back gesture / back button while an overlay is up: close it
  window.addEventListener('popstate', () => {
    if (current && location.hash !== '#' + current.id) { pushed = false; close(false, true); }
  });
  document.addEventListener('click', (e) => {
    const c = e.target.closest('[data-close]');
    if (c && current && current.contains(c)) close();
    // Get in Touch: the contact card over the dashboard
    if (e.target.closest('[data-contact]')) { const m = $('#me-contact'); if (m) m.hidden = false; }
    if (e.target.closest('[data-contact-close]') || e.target.id === 'me-contact') { const m = $('#me-contact'); if (m) m.hidden = true; }
    const cp = e.target.closest('[data-copy]');
    if (cp) {
      navigator.clipboard?.writeText(cp.dataset.copy).then(() => toast('Email copied'), () => toast(cp.dataset.copy));
    }
  });

  /* ── the index: every project, searchable, filtered by crate, skill and year ── */
  const list = $('#work-list'), facetsEl = $('#work-filter'), qEl = $('#work-q');
  const statusEl = $('#work-status'), emptyEl = $('#work-empty'), sortEl = $('#work-sort');
  const pad = (n) => String(n).padStart(2, '0');
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const featured = GROUP_KEYS.flatMap((g) => byWeight(g));
  const years = [...new Set(PROJECTS.map((p) => p.year))].sort((a, b) => b - a);
  const skillsUsed = SKILLS.filter((k) => PROJECTS.some((p) => (p.skills || []).includes(k)));
  $('#work-count').textContent = pad(PROJECTS.length);
  // within a facet, any of the picked values; across facets, all of them
  const sel = { crate: new Set(), skill: new Set(), year: new Set(), tag: new Set() };
  let q = '', sortBy = 'featured';
  const hay = (p) => [p.title, p.short, p.kicker, p.desc, p.blurb, GROUPS[p.group].title, p.year, ...(p.tags || []), ...(p.skills || [])].join(' ').toLowerCase();
  const values = {
    crate: (p) => [p.group], skill: (p) => p.skills || [], year: (p) => [String(p.year)], tag: (p) => p.tags || [],
  };
  const passes = (p, skip) => {
    if (q && !q.split(/\s+/).every((w) => hay(p).includes(w))) return false;
    for (const f of Object.keys(sel)) {
      if (f === skip || !sel[f].size) continue;
      if (!values[f](p).some((v) => sel[f].has(v))) return false;
    }
    return true;
  };
  const FACETS = [
    ['crate', 'Category', GROUP_KEYS.map((g) => [g, GROUPS[g].title])],
    ['skill', 'What I did', skillsUsed.map((k) => [k, k])],
    ['year', 'Year', years.map((y) => [String(y), String(y)])],
  ];
  facetsEl.innerHTML = FACETS.map(([f, label, opts]) => `
    <div class="wk-facet" role="group" aria-label="${label}">
      <span class="wk-facet-k">${label}</span>
      <div class="wk-facet-v">${opts.map(([v, t]) => `<button type="button" class="wk-chip" data-f="${f}" data-v="${esc(v)}" aria-pressed="false">${esc(t)}<i></i></button>`).join('')}</div>
    </div>`).join('') + '<div class="wk-active" id="work-active" hidden></div>';
  const activeEl = $('#work-active');

  list.innerHTML = featured.map((p) => `
    <li class="wk-row" data-slug="${p.slug}">
      <img class="wk-thumb" data-thumb="${p.slug}" alt="" width="480" height="300" loading="lazy">
      <div class="wk-main">
        <a class="work-item" href="${p.href}" data-slug="${p.slug}"><span class="wk-title">${esc(p.title)}</span></a>
        <span class="wk-kicker">${esc(p.kicker || '')}</span>
        <p class="wk-desc">${esc(p.desc || p.blurb || '')}</p>
        <div class="wk-tags">${(p.tags || []).map((t) => `<button type="button" class="wk-tag" data-tag="${esc(t)}">${esc(t)}</button>`).join('')}</div>
      </div>
      <div class="wk-side">
        <span class="wk-crate" data-g="${p.group}">${GROUPS[p.group].title}</span>
        <span class="wk-year">${p.year}</span>
        <span class="wk-skills">${(p.skills || []).map(esc).join(' · ')}</span>
      </div>
    </li>`).join('');
  const rows = new Map([...list.children].map((li) => [li.dataset.slug, li]));

  function render(animate = false) {
    const shown = PROJECTS.filter((p) => passes(p));
    const order = sortBy === 'new' ? [...featured].sort((a, b) => b.when.localeCompare(a.when) || featured.indexOf(a) - featured.indexOf(b))
      : sortBy === 'az' ? [...featured].sort((a, b) => a.title.localeCompare(b.title)) : featured;
    let i = 0;
    for (const p of order) {
      const li = rows.get(p.slug);
      list.appendChild(li);
      li.hidden = !shown.includes(p);
      li.classList.remove('wk-in');
      if (!li.hidden && animate) { void li.offsetWidth; li.style.setProperty('--i', i++); li.classList.add('wk-in'); }
      for (const b of li.querySelectorAll('.wk-tag')) b.setAttribute('aria-pressed', String(sel.tag.has(b.dataset.tag)));
    }
    // each chip says how many it would leave, given everything else picked
    for (const b of facetsEl.querySelectorAll('.wk-chip[data-f]')) {
      const { f, v } = b.dataset, on = sel[f].has(v);
      const n = PROJECTS.filter((p) => passes(p, f) && values[f](p).includes(v)).length;
      b.setAttribute('aria-pressed', String(on));
      b.querySelector('i').textContent = pad(n);
      b.disabled = !on && n === 0;
    }
    activeEl.hidden = !sel.tag.size;
    activeEl.innerHTML = sel.tag.size ? '<span class="wk-facet-k">Tag</span>' + [...sel.tag].map((t) => `<button type="button" class="wk-chip on" data-untag="${esc(t)}" aria-label="Remove tag ${esc(t)}">${esc(t)} <b aria-hidden="true">×</b></button>`).join('') : '';
    const filtered = q || Object.values(sel).some((x) => x.size);
    statusEl.innerHTML = filtered
      ? `<b>${shown.length}</b> of ${PROJECTS.length} projects <button type="button" class="wk-clear" data-wk-clear>Clear</button>`
      : `<b>${PROJECTS.length}</b> projects`;
    emptyEl.hidden = shown.length > 0;
  }
  function clearAll() { q = ''; qEl.value = ''; for (const f of Object.keys(sel)) sel[f].clear(); render(true); }

  facetsEl.addEventListener('click', (e) => {
    const un = e.target.closest('[data-untag]');
    if (un) { sel.tag.delete(un.dataset.untag); render(true); return; }
    const b = e.target.closest('.wk-chip[data-f]');
    if (!b || b.disabled) return;
    const s = sel[b.dataset.f];
    if (s.has(b.dataset.v)) s.delete(b.dataset.v); else s.add(b.dataset.v);
    render(true);
  });
  list.addEventListener('click', (e) => {
    const t = e.target.closest('.wk-tag');
    if (!t) return;
    if (sel.tag.has(t.dataset.tag)) sel.tag.delete(t.dataset.tag); else sel.tag.add(t.dataset.tag);
    render(true);
  });
  $('#work').addEventListener('click', (e) => { if (e.target.closest('[data-wk-clear]')) clearAll(); });
  sortEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-sort]');
    if (!b) return;
    sortBy = b.dataset.sort;
    sortEl.querySelectorAll('[data-sort]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    render(true);
  });
  let qT = 0;
  qEl.addEventListener('input', () => { clearTimeout(qT); qT = setTimeout(() => { q = qEl.value.trim().toLowerCase(); render(false); }, 80); });
  qEl.addEventListener('keydown', (e) => { if (e.key === 'Escape' && qEl.value) { e.stopPropagation(); qEl.value = ''; q = ''; render(false); } });
  // "/" jumps to the search while the index is open
  document.addEventListener('keydown', (e) => {
    if (e.key !== '/' || $('#work').hidden || document.activeElement === qEl) return;
    e.preventDefault(); qEl.focus();
  });
  render(false);

  /* ── loader / intro / wipe / toast ───────────────────────────────── */
  const fill = $('#loader-fill'), msg = $('#loader-msg');
  const loader = {
    progress(p, m) { fill.style.width = Math.round(p * 100) + '%'; if (m) msg.textContent = m; },
    done() { $('#loader').classList.add('done'); body.classList.remove('is-loading'); setTimeout(() => $('#loader')?.remove(), 1200); },
  };
  const introTitle = $('#intro-title');
  let toastT = 0;
  function toast(text) {
    const t = $('#toast');
    t.textContent = text;
    t.classList.add('on');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('on'), 2200);
  }
  function wipe() {
    const w = $('#wipe');
    w.classList.add('on');
    return new Promise((r) => setTimeout(r, 420));
  }
  function unwipe() { $('#wipe').classList.remove('on'); }

  let thumbMap = {};
  function setThumbs(map) {
    thumbMap = map || {};
    for (const img of list.querySelectorAll('img[data-thumb]')) {
      const url = thumbMap[img.dataset.thumb];
      if (url) img.src = url;
    }
  }
  function openProject(p) {
    if (!p) return;
    const modal = $('#project-modal');
    if (!modal) return;
    const cover = modal.querySelector('#pm-cover');
    if (cover && thumbMap[p.slug]) { cover.src = thumbMap[p.slug]; cover.alt = p.title; }
    modal.querySelector('#pm-kicker').textContent = `${GROUPS[p.group]?.title || p.group} · ${p.date}`;
    modal.querySelector('#pm-title').textContent = p.title;
    modal.querySelector('#pm-desc').textContent = p.desc || p.blurb || '';
    modal.querySelector('#pm-tags').innerHTML = (p.tags || []).map((t) => `<span>${esc(t)}</span>`).join('');
    const actions = [];
    if (p.liveUrl) actions.push(`<a class="b-solid" href="${esc(p.liveUrl)}" target="_blank" rel="noopener">Open Live App ↗</a>`);
    if (p.repoUrl) actions.push(`<a class="b-ghost" href="${esc(p.repoUrl)}" target="_blank" rel="noopener">View on GitHub ↗</a>`);
    modal.querySelector('#pm-actions').innerHTML = actions.join('');
    open('project-modal');
  }
  list.addEventListener('click', (e) => {
    const a = e.target.closest('a.work-item');
    if (!a) return;
    const p = PROJECTS.find((x) => x.slug === a.dataset.slug);
    if (p) { e.preventDefault(); openProject(p); }
  });
  // Letter form: open pre-filled mailto & confirm
  const letterForm = $('#letter-form');
  if (letterForm) {
    letterForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const msgText = (letterForm.elements.message?.value || '').trim();
      const fromText = (letterForm.elements.from?.value || '').trim();
      const status = letterForm.querySelector('.letter-status');
      if (!msgText) {
        if (status) status.textContent = 'Please write a short message first.';
        return;
      }
      const subject = encodeURIComponent('Portfolio inquiry for Thomas Young');
      const bodyStr = encodeURIComponent(msgText + (fromText ? `\n\nReply to: ${fromText}` : ''));
      window.location.href = `mailto:ubongthomas113@gmail.com?subject=${subject}&body=${bodyStr}`;
      if (status) status.textContent = 'Opening your email client...';
      toast('Opening mail client');
    });
  }

  return {
    caption, cards, loader, toast, wipe, unwipe, setThumbs, openProject,
    /** a photograph, up close */
    lightbox(src, text = '') {
      const lb = $('#lightbox');
      lb.querySelector('img').src = src;
      lb.querySelector('img').alt = text;
      lb.querySelector('figcaption').textContent = text;
      open('lightbox');
    },
    open, close,
    get current() { return current ? current.id : null; },
    intro: { show() { introTitle.classList.add('on'); }, hide() { introTitle.classList.remove('on'); } },
  };
}

export { PROJECTS };
