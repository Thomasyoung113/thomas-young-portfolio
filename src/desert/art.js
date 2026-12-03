// Procedural artwork generator for Thomas Young's desert portfolio.
// Produces crisp, zero-404 cover images for crate sleeves, thumbnails, desk portrait, and album slides.

import { PROJECTS, GROUPS } from './data.js';

function canvasToImage(canvas) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(canvas);
    img.src = canvas.toDataURL('image/png');
  });
}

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
    // Precision signal wave + orderbook bars
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = 2;
    for (let y = 72; y < h - 72; y += 34) {
      ctx.beginPath();
      ctx.moveTo(40, y);
      ctx.lineTo(w - 40, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let i = 0; i <= 36; i++) {
      const x = 44 + (i / 36) * (w - 88);
      const t = i * 0.45 + (seed % 11);
      const y = h * 0.56 - Math.sin(t) * 52 - Math.cos(t * 0.53) * 32 - (i / 36) * 48;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.fillStyle = accent;
    for (let i = 0; i < 10; i++) {
      const bh = 18 + ((seed >> (i % 8)) & 31) * 2.4;
      ctx.globalAlpha = 0.25 + (i % 3) * 0.14;
      ctx.fillRect(48 + i * ((w - 96) / 10), h - 64 - bh, ((w - 96) / 10) - 8, bh);
    }
  } else if (group === 'web3') {
    // Interconnected node lattice
    const pts = [];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + (seed % 7) * 0.3;
      const r = Math.min(w, h) * (0.2 + ((i * 37 + seed) % 100) / 500);
      pts.push([w * 0.54 + Math.cos(a) * r, h * 0.52 + Math.sin(a) * r * 0.72]);
    }
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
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
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.24;
      ctx.beginPath();
      ctx.arc(x, y, 18, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Editorial geometric rings and index blocks
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      ctx.globalAlpha = 0.18 + i * 0.14;
      ctx.beginPath();
      ctx.arc(w * 0.68, h * 0.46, 56 + i * 38, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(w * 0.68, h * 0.46, 16, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export async function generateProjectCover(p, w = 640, h = 640) {
  const [c, ctx] = makeGraphic(w, h);
  const seed = hashStr(p.slug);
  const bg = p.disc || '#12151d';
  const accent = p.ink || '#ff7a3d';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle corner radial atmosphere
  const grad = ctx.createRadialGradient(w * 0.8, h * 0.2, 20, w * 0.8, h * 0.2, w * 0.9);
  grad.addColorStop(0, accent + '38');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  drawPattern(ctx, w, h, seed, accent, p.group);

  // Top metadata strip
  ctx.fillStyle = 'rgba(255,255,255,0.68)';
  ctx.font = `600 ${Math.round(w * 0.03)}px "Geist Mono", monospace`;
  ctx.textBaseline = 'top';
  ctx.fillText((GROUPS[p.group]?.title || p.group).toUpperCase(), 38, 36);
  ctx.textAlign = 'right';
  ctx.fillText(String(p.year), w - 38, 36);
  ctx.textAlign = 'left';

  // Kicker badge
  ctx.fillStyle = accent;
  ctx.font = `600 ${Math.round(w * 0.032)}px "Geist Mono", monospace`;
  ctx.fillText((p.kicker || '').toUpperCase(), 38, h * 0.67);

  // Title
  ctx.fillStyle = '#f7f5f0';
  ctx.font = `700 ${Math.round(w * 0.072)}px Geist, sans-serif`;
  const words = p.title.split(' ');
  let line = '';
  let y = h * 0.73;
  const maxW = w - 76;
  const lh = Math.round(w * 0.082);
  for (const word of words) {
    const test = line ? line + ' ' + word : word;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, 38, y);
      line = word;
      y += lh;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, 38, y);

  // Thin bottom accent bar
  ctx.fillStyle = accent;
  ctx.fillRect(38, h - 22, w * 0.28, 4);

  return canvasToImage(c);
}

export async function generatePortrait() {
  const [c, ctx] = makeGraphic(720, 900);
  // Warm slate-charcoal architectural portrait card with crisp TY monogram
  const g = ctx.createLinearGradient(0, 0, 720, 900);
  g.addColorStop(0, '#181c24');
  g.addColorStop(1, '#0e1116');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 720, 900);

  // Subtle architectural grid lines
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 1.5;
  for (let x = 90; x < 720; x += 90) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 900);
    ctx.stroke();
  }
  for (let y = 90; y < 900; y += 90) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(720, y);
    ctx.stroke();
  }

  // Warm bronze glow behind monogram
  const rg = ctx.createRadialGradient(360, 390, 20, 360, 390, 320);
  rg.addColorStop(0, 'rgba(243, 196, 108, 0.22)');
  rg.addColorStop(1, 'rgba(243, 196, 108, 0)');
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, 720, 900);

  // Outer hairline frame
  ctx.strokeStyle = 'rgba(243, 196, 108, 0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(42, 42, 636, 816);

  // Top label
  ctx.fillStyle = 'rgba(244, 239, 230, 0.65)';
  ctx.font = '500 22px "Geist Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('PORTFOLIO DOSSIER · 2026', 360, 108);

  // Large geometric TY monogram
  ctx.fillStyle = '#f4efe6';
  ctx.font = '700 230px Geist, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('TY', 360, 410);

  // Accent rule
  ctx.fillStyle = '#ff7a3d';
  ctx.fillRect(280, 545, 160, 4);

  // Name & role
  ctx.fillStyle = '#f4efe6';
  ctx.font = '600 42px Geist, sans-serif';
  ctx.fillText('Thomas Young', 360, 625);

  ctx.fillStyle = 'rgba(244, 239, 230, 0.72)';
  ctx.font = '500 24px "Geist Mono", monospace';
  ctx.fillText('WEB3 · QUANT · AI SYSTEMS', 360, 680);

  ctx.fillStyle = 'rgba(243, 196, 108, 0.85)';
  ctx.font = '500 21px "Geist Mono", monospace';
  ctx.fillText('UYO, NIGERIA · B.SC. UNIUYO', 360, 790);

  return canvasToImage(c);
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

export async function generateAlbumSlides() {
  const out = {};
  for (let i = 0; i < SLIDES.length; i++) {
    const s = SLIDES[i];
    const [c, ctx] = makeGraphic(960, 720);
    ctx.fillStyle = s.bg;
    ctx.fillRect(0, 0, 960, 720);

    const g = ctx.createRadialGradient(800, 120, 20, 800, 120, 620);
    g.addColorStop(0, s.accent + '35');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 960, 720);

    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    ctx.strokeRect(36, 36, 888, 648);

    ctx.fillStyle = s.accent;
    ctx.font = '600 24px "Geist Mono", monospace';
    ctx.textBaseline = 'top';
    ctx.fillText(s.kicker, 76, 92);

    ctx.fillStyle = '#f7f5f0';
    ctx.font = '700 62px Geist, sans-serif';
    ctx.fillText(s.title, 76, 152);

    ctx.fillStyle = s.accent;
    ctx.fillRect(76, 240, 120, 5);

    ctx.fillStyle = 'rgba(247, 245, 240, 0.84)';
    ctx.font = '400 32px Geist, sans-serif';
    const words = s.body.split(' ');
    let line = '';
    let y = 286;
    for (const w of words) {
      const test = line ? line + ' ' + w : w;
      if (ctx.measureText(test).width > 800 && line) {
        ctx.fillText(line, 76, y);
        line = w;
        y += 48;
      } else {
        line = test;
      }
    }
    if (line) ctx.fillText(line, 76, y);

    ctx.fillStyle = 'rgba(255,255,255,0.48)';
    ctx.font = '500 20px "Geist Mono", monospace';
    ctx.fillText('THOMAS YOUNG · UBONGTHOMAS113@GMAIL.COM', 76, 620);

    out[`__slide_${i}__`] = c.toDataURL('image/png');
  }
  return out;
}

export async function generateAllProjectArt() {
  const covers = {};
  const thumbs = {};
  const thumbUrls = {};
  for (const p of PROJECTS) {
    const img = await generateProjectCover(p, 640, 640);
    covers[p.slug] = img;
    thumbs[p.slug] = img;
    thumbUrls[p.slug] = img.src;
  }
  return { covers, thumbs, thumbUrls };
}
