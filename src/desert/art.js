// Fast procedural artwork generator for Thomas Young's desert portfolio.
// Returns HTMLCanvasElement directly for Three.js textures (instant, zero PNG decode stall),
// and compact JPEG data URLs for DOM <img> thumbnails and album slides.

import { PROJECTS, GROUPS } from './data.js';

function makeGraphic(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function hashStr(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function drawPattern(ctx, w, h, seed, accent, group) {
  ctx.save();
  if (group === 'quant') {
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = 2;
    for (let y = 56; y < h - 56; y += 28) {
      ctx.beginPath();
      ctx.moveTo(28, y);
      ctx.lineTo(w - 28, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    for (let i = 0; i <= 32; i++) {
      const x = 32 + (i / 32) * (w - 64);
      const t = i * 0.45 + (seed % 11);
      const y = h * 0.56 - Math.sin(t) * 38 - Math.cos(t * 0.53) * 24 - (i / 32) * 36;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.fillStyle = accent;
    for (let i = 0; i < 10; i++) {
      const bh = 14 + ((seed >> (i % 8)) & 31) * 1.8;
      ctx.globalAlpha = 0.25 + (i % 3) * 0.14;
      ctx.fillRect(34 + i * ((w - 68) / 10), h - 48 - bh, ((w - 68) / 10) - 6, bh);
    }
  } else if (group === 'web3') {
    const pts = [];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + (seed % 7) * 0.3;
      const r = Math.min(w, h) * (0.2 + ((i * 37 + seed) % 100) / 500);
      pts.push([w * 0.54 + Math.cos(a) * r, h * 0.52 + Math.sin(a) * r * 0.72]);
    }
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1.8;
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        if ((i + j + seed) % 3 === 0) {
          ctx.globalAlpha = 0.26;
          ctx.beginPath();
          ctx.moveTo(pts[i][0], pts[i][1]);
          ctx.lineTo(pts[j][0], pts[j][1]);
          ctx.stroke();
        }
      }
    }
    ctx.fillStyle = accent;
    for (const [x, y] of pts) {
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.arc(x, y, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.24;
      ctx.beginPath();
      ctx.arc(x, y, 14, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 4; i++) {
      ctx.globalAlpha = 0.18 + i * 0.14;
      ctx.beginPath();
      ctx.arc(w * 0.68, h * 0.46, 40 + i * 28, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(w * 0.68, h * 0.46, 12, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function generateProjectCover(p, w = 480, h = 480) {
  const [c, ctx] = makeGraphic(w, h);
  const seed = hashStr(p.slug);
  const bg = p.disc || '#12151d';
  const accent = p.ink || '#ff7a3d';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const grad = ctx.createRadialGradient(w * 0.8, h * 0.2, 16, w * 0.8, h * 0.2, w * 0.9);
  grad.addColorStop(0, accent + '38');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  drawPattern(ctx, w, h, seed, accent, p.group);

  ctx.fillStyle = 'rgba(255,255,255,0.68)';
  ctx.font = `600 ${Math.round(w * 0.032)}px "Geist Mono", monospace`;
  ctx.textBaseline = 'top';
  ctx.fillText((GROUPS[p.group]?.title || p.group).toUpperCase(), 28, 28);
  ctx.textAlign = 'right';
  ctx.fillText(String(p.year), w - 28, 28);
  ctx.textAlign = 'left';

  ctx.fillStyle = accent;
  ctx.font = `600 ${Math.round(w * 0.034)}px "Geist Mono", monospace`;
  ctx.fillText((p.kicker || '').toUpperCase(), 28, h * 0.66);

  ctx.fillStyle = '#f7f5f0';
  ctx.font = `700 ${Math.round(w * 0.074)}px Geist, sans-serif`;
  const words = p.title.split(' ');
  let line = '';
  let y = h * 0.72;
  const maxW = w - 56;
  const lh = Math.round(w * 0.084);
  for (const word of words) {
    const test = line ? line + ' ' + word : word;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, 28, y);
      line = word;
      y += lh;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, 28, y);

  ctx.fillStyle = accent;
  ctx.fillRect(28, h - 18, w * 0.28, 3.5);

  return c;
}

export function generatePortrait() {
  const [c, ctx] = makeGraphic(540, 675);
  const g = ctx.createLinearGradient(0, 0, 540, 675);
  g.addColorStop(0, '#181c24');
  g.addColorStop(1, '#0e1116');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 540, 675);

  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 1.2;
  for (let x = 68; x < 540; x += 68) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 675); ctx.stroke();
  }
  for (let y = 68; y < 675; y += 68) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(540, y); ctx.stroke();
  }

  const rg = ctx.createRadialGradient(270, 290, 16, 270, 290, 240);
  rg.addColorStop(0, 'rgba(243, 196, 108, 0.22)');
  rg.addColorStop(1, 'rgba(243, 196, 108, 0)');
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, 540, 675);

  ctx.strokeStyle = 'rgba(243, 196, 108, 0.35)';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(32, 32, 476, 611);

  ctx.fillStyle = 'rgba(244, 239, 230, 0.65)';
  ctx.font = '500 17px "Geist Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('PORTFOLIO DOSSIER · 2026', 270, 82);

  ctx.fillStyle = '#f4efe6';
  ctx.font = '700 174px Geist, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('TY', 270, 308);

  ctx.fillStyle = '#ff7a3d';
  ctx.fillRect(210, 410, 120, 3.5);

  ctx.fillStyle = '#f4efe6';
  ctx.font = '600 32px Geist, sans-serif';
  ctx.fillText('Thomas Young', 270, 468);

  ctx.fillStyle = 'rgba(244, 239, 230, 0.72)';
  ctx.font = '500 18px "Geist Mono", monospace';
  ctx.fillText('WEB3 · QUANT · AI SYSTEMS', 270, 510);

  ctx.fillStyle = 'rgba(243, 196, 108, 0.85)';
  ctx.font = '500 16px "Geist Mono", monospace';
  ctx.fillText('UYO, NIGERIA · B.SC. UNIUYO', 270, 592);

  c.src = c.toDataURL('image/jpeg', 0.85);
  return c;
}

const SLIDES = [
  {
    kicker: '01 / QUANT & PREDICTION MARKETS',
    title: 'Autonomous Execution',
    body: '24/7 Cloudflare Durable Object trading bots, Polymarket momentum terminals, Convallax EIP-712 RFQ market making, and self-grading Elo models.',
    accent: '#ff7a3d',
    bg: '#11151d',
  },
  {
    kicker: '02 / WEB3 & DEFI PROTOCOLS',
    title: 'Multi-Chain Shipping',
    body: 'Solana memecoin pattern scanners, RugCheck alert bots, EVM batch contract deployers across Base, Arc, and Tempo, and Bitcoin Ordinals oracles.',
    accent: '#3b82f6',
    bg: '#0f1624',
  },
  {
    kicker: '03 / AI & FULL-STACK APPS',
    title: 'Products People Use',
    body: 'Reelmark pairwise Elo film discovery, QUIZORA, Technocore analytics dashboard, Football Goal Alerts, and autonomous Telegram and X agents.',
    accent: '#e11d48',
    bg: '#171015',
  },
  {
    kicker: '04 / EDUCATION & OPERATIONS',
    title: 'Grounded in Hardware & Systems',
    body: 'B.Sc. graduate from the University of Uyo. Experienced across Linux administration, local networking, workstation labs, and live production ops.',
    accent: '#10b981',
    bg: '#0e1915',
  },
  {
    kicker: '05 / AVAILABILITY',
    title: 'Ready to Ship',
    body: 'Available for Web3, quantitative systems, and full-stack AI engineering roles or contract builds. Reach out via email, GitHub, X, or Telegram.',
    accent: '#f59e0b',
    bg: '#19140d',
  },
];

export function generateAlbumSlides() {
  const out = {};
  for (let i = 0; i < SLIDES.length; i++) {
    const s = SLIDES[i];
    const [c, ctx] = makeGraphic(640, 480);
    ctx.fillStyle = s.bg;
    ctx.fillRect(0, 0, 640, 480);

    const g = ctx.createRadialGradient(540, 80, 16, 540, 80, 420);
    g.addColorStop(0, s.accent + '35');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 640, 480);

    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(24, 24, 592, 432);

    ctx.fillStyle = s.accent;
    ctx.font = '600 16px "Geist Mono", monospace';
    ctx.textBaseline = 'top';
    ctx.fillText(s.kicker, 52, 62);

    ctx.fillStyle = '#f7f5f0';
    ctx.font = '700 40px Geist, sans-serif';
    ctx.fillText(s.title, 52, 102);

    ctx.fillStyle = s.accent;
    ctx.fillRect(52, 162, 84, 3.5);

    ctx.fillStyle = 'rgba(247, 245, 240, 0.84)';
    ctx.font = '400 22px Geist, sans-serif';
    const words = s.body.split(' ');
    let line = '';
    let y = 194;
    for (const w of words) {
      const test = line ? line + ' ' + w : w;
      if (ctx.measureText(test).width > 536 && line) {
        ctx.fillText(line, 52, y);
        line = w;
        y += 32;
      } else {
        line = test;
      }
    }
    if (line) ctx.fillText(line, 52, y);

    ctx.fillStyle = 'rgba(255,255,255,0.48)';
    ctx.font = '500 14px "Geist Mono", monospace';
    ctx.fillText('THOMAS YOUNG · UBONGTHOMAS113@GMAIL.COM', 52, 412);

    out[`__slide_${i}__`] = c.toDataURL('image/jpeg', 0.84);
  }
  return out;
}

export function generateAllProjectArt() {
  const covers = {};
  const thumbs = {};
  const thumbUrls = {};
  for (const p of PROJECTS) {
    const c = generateProjectCover(p, 480, 480);
    covers[p.slug] = c;
    thumbs[p.slug] = c;
    thumbUrls[p.slug] = c.toDataURL('image/jpeg', 0.82);
  }
  return { covers, thumbs, thumbUrls };
}
