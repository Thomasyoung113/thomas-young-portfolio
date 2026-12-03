// Thomas·Vision: interactive 3-channel retro CRT broadcast modal when clicking the desert TV.
// Pure canvas + clean accessible controls, zero broken video streams.

const CHANNELS = [
  {
    id: 'ch01',
    code: 'CH 01',
    title: 'Why Hire Thomas?',
    accent: '#ff7a3d',
    lines: [
      '01. Ships end-to-end production systems fast.',
      '02. Builds 24/7 prediction-market & DeFi bots.',
      '03. Comfortable from Rust/Solidity to React/UI.',
      '04. Grounded in real hardware, Linux & ops.',
    ],
    footer: 'UBONG "THOMAS" YOUNG · UYO, NIGERIA · OPEN TO ROLES',
  },
  {
    id: 'ch02',
    code: 'CH 02',
    title: 'Quant & Prediction Markets',
    accent: '#38bdf8',
    lines: [
      'PolyGun Momentum Terminal: live telemetry UI.',
      'PMGuard: 24/7 Cloudflare Durable Objects bot.',
      'Convallax AMM: EIP-712 RFQ options market maker.',
      'Court Line & Pitch Read: self-grading sports Elo.',
    ],
    footer: 'LOW-LATENCY EXECUTION · BACKTESTED & LIVE',
  },
  {
    id: 'ch03',
    code: 'CH 03',
    title: 'Web3 & Full-Stack Products',
    accent: '#22c55e',
    lines: [
      'Reelmark: pairwise Elo film discovery & circles.',
      'Solana Pattern & Gem Alert: DexScreener + RugCheck.',
      'MultiDeploy & Arch Oracle: EVM + Bitcoin Ordinals.',
      'QUIZORA, Technocore Dashboard & Goal Alerts.',
    ],
    footer: 'GITHUB.COM/THOMASYOUNG113 · @THOMAS_YOUNG113',
  },
];

let raf = 0;
let activeIdx = 0;
let playing = true;
let onCloseCb = null;
let ac = null;

export function primeFilm() {
  // No external video preload needed; procedural broadcast starts instantly.
}

export function openBroadcast(el, opts = {}) {
  if (!el) return null;
  if (ac) { ac.abort(); ac = null; }
  ac = new AbortController();
  const sig = ac.signal;
  onCloseCb = opts.onClose || null;
  const ui = opts.ui || null;
  activeIdx = 0;
  playing = true;

  el.innerHTML = `
    <div class="tv-stage" role="document">
      <div class="tv-bar">
        <span class="tv-brand"><b>Thomas·Vision</b> <small id="tv-ch-label">CH 01 · LIVE</small></span>
        <div class="tv-controls">
          <button type="button" class="tv-btn" data-tv-ch="0">CH 01</button>
          <button type="button" class="tv-btn" data-tv-ch="1">CH 02</button>
          <button type="button" class="tv-btn" data-tv-ch="2">CH 03</button>
          <button type="button" class="tv-btn" data-tv-toggle>Pause</button>
          <button type="button" class="tv-btn tv-close" data-tv-close aria-label="Close broadcast">✕</button>
        </div>
      </div>
      <div class="tv-bezel">
        <canvas id="tv-canvas" width="960" height="540"></canvas>
      </div>
      <div class="tv-foot">
        <a href="mailto:ubongthomas113@gmail.com" class="tv-cta">Email ubongthomas113@gmail.com</a>
        <a href="https://github.com/Thomasyoung113" target="_blank" rel="noopener" class="tv-link">GitHub ↗</a>
        <a href="https://x.com/thomas_young113" target="_blank" rel="noopener" class="tv-link">X ↗</a>
        <a href="https://t.me/thomas_young" target="_blank" rel="noopener" class="tv-link">Telegram ↗</a>
      </div>
    </div>
  `;

  el.hidden = false;
  requestAnimationFrame(() => el.classList.add('open'));

  const canvas = el.querySelector('#tv-canvas');
  const ctx = canvas.getContext('2d');
  const chLabel = el.querySelector('#tv-ch-label');
  const toggleBtn = el.querySelector('[data-tv-toggle]');
  const chBtns = [...el.querySelectorAll('[data-tv-ch]')];

  const onChannelSwitch = opts.onChannelSwitch || null;
  function syncButtons() {
    chBtns.forEach((b, i) => b.classList.toggle('is-active', i === activeIdx));
    if (chLabel) chLabel.textContent = `${CHANNELS[activeIdx].code} · ${playing ? 'LIVE' : 'PAUSED'}`;
    if (toggleBtn) toggleBtn.textContent = playing ? 'Pause' : 'Play';
  }
  syncButtons();

  let t = 0;
  let last = performance.now();

  function drawFrame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (playing) t += dt;

    const ch = CHANNELS[activeIdx];
    const W = canvas.width, H = canvas.height;

    // Dark phosphor screen
    ctx.fillStyle = '#0c0f15';
    ctx.fillRect(0, 0, W, H);

    // Subtle radial CRT glow
    const g = ctx.createRadialGradient(W * 0.5, H * 0.45, 20, W * 0.5, H * 0.45, W * 0.65);
    g.addColorStop(0, ch.accent + '28');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Top bar
    ctx.fillStyle = '#f4efe6';
    ctx.font = '600 18px "Geist Mono", monospace';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillText(ch.code + '  //  THOMAS·VISION', 48, 36);

    const blink = Math.floor(t * 2) % 2 === 0;
    ctx.fillStyle = blink && playing ? '#ff4b3a' : 'rgba(255,75,58,0.28)';
    ctx.beginPath();
    ctx.arc(W - 118, 45, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f4efe6';
    ctx.textAlign = 'right';
    ctx.fillText(playing ? 'LIVE' : 'HOLD', W - 48, 36);
    ctx.textAlign = 'left';

    // Headline
    ctx.fillStyle = ch.accent;
    ctx.font = '700 54px Geist, sans-serif';
    ctx.fillText(ch.title, 48, 92);

    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(48, 164, W - 96, 2);

    // Animated telemetry waveform on right
    ctx.save();
    ctx.strokeStyle = ch.accent;
    ctx.globalAlpha = 0.25;
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 48; x <= W - 48; x += 8) {
      const y = 435 + Math.sin(x * 0.025 + t * 3.2) * 14 + Math.cos(x * 0.06 - t * 2.1) * 7;
      if (x === 48) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();

    // Bullet lines
    ctx.font = '500 26px Geist, sans-serif';
    ch.lines.forEach((line, idx) => {
      const y = 198 + idx * 54;
      ctx.fillStyle = '#f4efe6';
      ctx.fillText(line, 48, y);
    });

    // Footer ticker
    ctx.fillStyle = 'rgba(244,239,230,0.6)';
    ctx.font = '500 16px "Geist Mono", monospace';
    ctx.fillText(ch.footer, 48, H - 52);

    // Scanlines
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1);

    raf = requestAnimationFrame(drawFrame);
  }

  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(drawFrame);

  let closed = false;
  function cleanup(fromUi = false) {
    if (closed) return;
    closed = true;
    cancelAnimationFrame(raf);
    if (ac) { ac.abort(); ac = null; }
    if (!fromUi && ui && ui.current === 'hire') {
      ui.close();
    } else {
      el.classList.remove('open');
      setTimeout(() => {
        if (closed) {
          el.hidden = true;
          el.innerHTML = '';
        }
      }, 240);
    }
    if (onCloseCb) {
      const cb = onCloseCb;
      onCloseCb = null;
      cb();
    }
  }

  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); cleanup(false); }
    else if (e.key === 'ArrowRight') {
      activeIdx = (activeIdx + 1) % CHANNELS.length;
      syncButtons();
      if (onChannelSwitch) onChannelSwitch();
    } else if (e.key === 'ArrowLeft') {
      activeIdx = (activeIdx + CHANNELS.length - 1) % CHANNELS.length;
      syncButtons();
      if (onChannelSwitch) onChannelSwitch();
    }
  }

  document.addEventListener('keydown', onKey, { signal: sig });
  el.addEventListener('click', (e) => {
    if (e.target === el || e.target.closest('[data-tv-close]')) {
      cleanup(false);
      return;
    }
    const chBtn = e.target.closest('[data-tv-ch]');
    if (chBtn) {
      activeIdx = Number(chBtn.dataset.tvCh) || 0;
      syncButtons();
      if (onChannelSwitch) onChannelSwitch();
      return;
    }
    if (e.target.closest('[data-tv-toggle]')) {
      playing = !playing;
      syncButtons();
    }
  }, { signal: sig });

  return {
    covering: true,
    close: () => cleanup(true),
  };
}
