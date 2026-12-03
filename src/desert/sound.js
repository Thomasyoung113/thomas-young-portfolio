// Procedural Web Audio API sound engine for the 3D White Desert.
// Zero external audio files, zero 404s, autoplay-safe, and visibility-aware.

const STORAGE_KEY = 'desert:sound';

function createNoiseBuffer(ctx, seconds = 4, pink = true) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  if (!pink) {
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }
  // Voss-McCartney / Paul Kellet pink noise approximation for warm desert wind
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
    b6 = white * 0.115926;
  }
  return buf;
}

export function createSound() {
  let ctx = null;
  let master = null;
  let windGain = null;
  let windFilter = null;
  let dragGain = null;
  let dragFilter = null;
  let whiteBuf = null;
  let enabled = false;
  let initialized = false;
  let lastSleeveAt = 0;
  const listeners = new Set();

  function notify() {
    for (const fn of listeners) {
      try { fn(enabled); } catch (e) { /* ignore */ }
    }
  }

  function ensureContext() {
    if (initialized) return !!ctx;
    initialized = true;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;
    try {
      ctx = new AudioCtx();
      master = ctx.createGain();
      master.gain.value = 0;
      master.connect(ctx.destination);

      const pinkBuf = createNoiseBuffer(ctx, 4, true);
      whiteBuf = createNoiseBuffer(ctx, 1.5, false);

      // Layer 1: Ambient desert wind
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = pinkBuf;
      windSrc.loop = true;

      windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 240;
      windFilter.Q.value = 1.6;

      windGain = ctx.createGain();
      windGain.gain.value = 0.22;

      windSrc.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(master);
      windSrc.start();

      // Layer 2: Continuous sand-drag layer (silent until dragging)
      const dragSrc = ctx.createBufferSource();
      dragSrc.buffer = pinkBuf;
      dragSrc.loop = true;

      dragFilter = ctx.createBiquadFilter();
      dragFilter.type = 'bandpass';
      dragFilter.frequency.value = 680;
      dragFilter.Q.value = 1.1;

      dragGain = ctx.createGain();
      dragGain.gain.value = 0;

      dragSrc.connect(dragFilter);
      dragFilter.connect(dragGain);
      dragGain.connect(master);
      dragSrc.start();

      return true;
    } catch (e) {
      ctx = null;
      return false;
    }
  }

  function applyMaster(target, tc = 0.14) {
    if (!ctx || !master) return;
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(target, now, tc);
  }

  async function setEnabled(next) {
    enabled = !!next;
    try { localStorage.setItem(STORAGE_KEY, enabled ? '1' : '0'); } catch (e) { /* private mode */ }
    if (enabled) {
      if (!ensureContext()) {
        enabled = false;
        notify();
        return false;
      }
      if (ctx.state === 'suspended') {
        try { await ctx.resume(); } catch (e) { /* will resume on next gesture */ }
      }
      applyMaster(document.hidden ? 0 : 0.72, 0.16);
    } else {
      applyMaster(0, 0.12);
    }
    notify();
    return enabled;
  }

  function toggle() {
    return setEnabled(!enabled);
  }

  // Pause cleanly when leaving tab, resume when returning
  document.addEventListener('visibilitychange', () => {
    if (!ctx || !master) return;
    if (document.hidden) applyMaster(0, 0.08);
    else if (enabled) applyMaster(0.72, 0.18);
  });

  function canPlaySfx() {
    return enabled && ctx && ctx.state === 'running' && master && !document.hidden;
  }

  function playCrate(opening = true) {
    if (!canPlaySfx()) return;
    const now = ctx.currentTime;
    // Hollow wooden knock
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(opening ? 145 : 118, now);
    osc.frequency.exponentialRampToValueAtTime(opening ? 72 : 58, now + 0.13);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.17);

    // Subtle wood/sand slide noise
    if (whiteBuf) {
      const n = ctx.createBufferSource();
      n.buffer = whiteBuf;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.setValueAtTime(opening ? 520 : 380, now);
      f.Q.value = 1.4;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.001, now);
      ng.gain.linearRampToValueAtTime(0.08, now + 0.03);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      n.connect(f);
      f.connect(ng);
      ng.connect(master);
      n.start(now);
      n.stop(now + 0.24);
    }
  }

  function playSleeve() {
    if (!canPlaySfx() || !whiteBuf) return;
    const tMs = performance.now();
    if (tMs - lastSleeveAt < 75) return;
    lastSleeveAt = tMs;
    const now = ctx.currentTime;
    const n = ctx.createBufferSource();
    n.buffer = whiteBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.setValueAtTime(1600, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.075, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    n.connect(f);
    f.connect(g);
    g.connect(master);
    n.start(now, Math.random() * 0.5, 0.07);
  }

  function playKey() {
    if (!canPlaySfx()) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.032);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  function playPaper() {
    if (!canPlaySfx() || !whiteBuf) return;
    const now = ctx.currentTime;
    const n = ctx.createBufferSource();
    n.buffer = whiteBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(2200, now);
    f.frequency.linearRampToValueAtTime(1100, now + 0.14);
    f.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.09, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    n.connect(f);
    f.connect(g);
    g.connect(master);
    n.start(now, Math.random() * 0.4, 0.16);
  }

  function playTvPower() {
    if (!canPlaySfx()) return;
    const now = ctx.currentTime;
    // Relay click + soft warm CRT hum sweep
    const click = ctx.createOscillator();
    const cg = ctx.createGain();
    click.type = 'square';
    click.frequency.setValueAtTime(640, now);
    click.frequency.exponentialRampToValueAtTime(140, now + 0.025);
    cg.gain.setValueAtTime(0.12, now);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    click.connect(cg);
    cg.connect(master);
    click.start(now);
    click.stop(now + 0.035);

    const hum = ctx.createOscillator();
    const hg = ctx.createGain();
    hum.type = 'sine';
    hum.frequency.setValueAtTime(110, now + 0.02);
    hum.frequency.exponentialRampToValueAtTime(185, now + 0.22);
    hg.gain.setValueAtTime(0.001, now + 0.02);
    hg.gain.linearRampToValueAtTime(0.09, now + 0.06);
    hg.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    hum.connect(hg);
    hg.connect(master);
    hum.start(now + 0.02);
    hum.stop(now + 0.3);
  }

  function playTvStatic() {
    if (!canPlaySfx() || !whiteBuf) return;
    const now = ctx.currentTime;
    const n = ctx.createBufferSource();
    n.buffer = whiteBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(2800, now);
    f.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.13, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    n.connect(f);
    f.connect(g);
    g.connect(master);
    n.start(now, Math.random() * 0.5, 0.1);
  }

  function setWind(gust = 0) {
    if (!ctx || !windFilter || !windGain || !enabled) return;
    const g = Math.max(0, Math.min(1, gust));
    const now = ctx.currentTime;
    windFilter.frequency.setTargetAtTime(195 + g * 210, now, 0.25);
    windGain.gain.setTargetAtTime(0.16 + g * 0.16, now, 0.25);
  }

  function setDrag(speed = 0) {
    if (!ctx || !dragGain || !dragFilter) return;
    const s = enabled ? Math.max(0, Math.min(1, speed)) : 0;
    const now = ctx.currentTime;
    dragGain.gain.setTargetAtTime(s * 0.18, now, 0.06);
    dragFilter.frequency.setTargetAtTime(520 + s * 620, now, 0.06);
  }

  return {
    toggle,
    setEnabled,
    isEnabled: () => enabled,
    onChange(fn) {
      listeners.add(fn);
      fn(enabled);
      return () => listeners.delete(fn);
    },
    playCrate,
    playSleeve,
    playKey,
    playPaper,
    playTvPower,
    playTvStatic,
    setWind,
    setDrag,
  };
}
