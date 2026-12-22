// art.js — Kronkorken und Wappen als Pfade. Dieselben Pfade zeichnen Canvas (Spielfeld) und SVG (Menüs).

const TAU = Math.PI * 2;
const f = (n) => n.toFixed(3);
const at = (r, a) => `${f(r * Math.cos(a))},${f(r * Math.sin(a))}`;

// Ein echter Kronkorken hat 21 Zacken.
export const TEETH = (() => {
  const n = 21, out = 1, dip = 0.9;
  let d = '';
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, h = TAU / n;
    if (!i) d += `M${at(dip, a)}`;
    d += `C${at(out * 1.03, a + h * 0.12)} ${at(out * 1.03, a + h * 0.88)} ${at(dip, a + h)}`;
  }
  return d + 'Z';
})();

const star = (cx, cy, r, inner = 0.42, n = 5) => {
  let d = '';
  for (let i = 0; i < n * 2; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / n, q = i % 2 ? r * inner : r;
    d += `${i ? 'L' : 'M'}${f(cx + q * Math.cos(a))},${f(cy + q * Math.sin(a))}`;
  }
  return d + 'Z';
};

const lemon = (() => {
  let d = '';
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + 0.12, b = ((i + 1) / 8) * TAU - 0.12;
    d += `M${at(2, (a + b) / 2)}L${at(8, a)}A8,8 0 0 1 ${at(8, b)}Z`;
  }
  return d;
})();

// Koordinaten -12..12. `s` = Strichstärke, sonst gefüllt.
export const CRESTS = {
  crown: [{ d: 'M-8.6,5L-10,-5.4L-4.6,-0.6L0,-8.6L4.6,-0.6L10,-5.4L8.6,5Z' }, { d: 'M-8.6,6.6H8.6V9.2H-8.6Z' }],
  lemon: [{ d: lemon }, { d: 'M10,0A10,10 0 1 1 -10,0A10,10 0 1 1 10,0', s: 1.5 }],
  bolt: [{ d: 'M3,-11L-7.4,1.8H-1.4L-3.4,11L7.4,-2.6H1.2Z' }],
  anchor: [{ d: 'M0,-5.6V9M-4.6,-2.4H4.6M-8.6,2.6C-8,6.8 -4.4,9.2 0,9.2C4.4,9.2 8,6.8 8.6,2.6', s: 2.3 }, { d: 'M2.3,-8A2.3,2.3 0 1 1 -2.3,-8A2.3,2.3 0 1 1 2.3,-8', s: 1.9 }],
  comet: [{ d: star(3, -3, 7.6) }, { d: 'M-3.6,1.4L-9.4,7.2M-0.2,4.6L-5,9.4M-5.2,-2.2L-9.6,2.2', s: 1.9 }],
  pine: [{ d: 'M0,-10.6L5,-4H2.8L7,1.6H4.2L9,7.4H1.5V10.4H-1.5V7.4H-9L-4.2,1.6H-7L-2.8,-4H-5Z' }],
  rocket: [{ d: 'M0,-11C5,-7 5.4,0.4 3.6,5.4H-3.6C-5.4,0.4 -5,-7 0,-11ZM2.1,-3.6A2.1,2.1 0 1 0 -2.1,-3.6A2.1,2.1 0 1 0 2.1,-3.6Z' }, { d: 'M-5,-0.6L-9,6.4L-4.4,5.2ZM5,-0.6L9,6.4L4.4,5.2ZM-2.2,6.8H2.2L0,11.4Z' }],
  moon: [{ d: 'M2.6,-9.8A10,10 0 1 0 9.6,3.8A8.2,8.2 0 0 1 2.6,-9.8Z' }, { d: star(5.8, -4.6, 3.6) }],
};

const cache = new Map();
const path = (d) => { let p = cache.get(d); if (!p) cache.set(d, (p = new Path2D(d))); return p; };

export function drawCap(ctx, kit, r) {
  ctx.save();
  ctx.scale(r, r);
  ctx.fillStyle = kit.rim; ctx.fill(path(TEETH));
  ctx.fillStyle = kit.base; ctx.beginPath(); ctx.arc(0, 0, 0.8, 0, TAU); ctx.fill();
  ctx.strokeStyle = kit.ink; ctx.lineWidth = 0.045; ctx.beginPath(); ctx.arc(0, 0, 0.69, 0, TAU); ctx.stroke();
  ctx.scale(0.047, 0.047);
  ctx.fillStyle = ctx.strokeStyle = kit.ink; ctx.lineCap = ctx.lineJoin = 'round';
  for (const c of CRESTS[kit.id]) {
    if (c.s) { ctx.lineWidth = c.s; ctx.stroke(path(c.d)); } else ctx.fill(path(c.d), 'evenodd');
  }
  ctx.restore();
}

export function capSVG(kit, cls = '') {
  const crest = CRESTS[kit.id].map((c) => (c.s
    ? `<path d="${c.d}" fill="none" stroke="${kit.ink}" stroke-width="${c.s}" stroke-linecap="round" stroke-linejoin="round"/>`
    : `<path d="${c.d}" fill="${kit.ink}" fill-rule="evenodd"/>`)).join('');
  return `<svg class="cap ${cls}" viewBox="-1.04 -1.04 2.08 2.08" aria-hidden="true"><g class="turn"><path d="${TEETH}" fill="${kit.rim}"/>`
    + `<circle r=".8" fill="${kit.base}"/><circle r=".69" fill="none" stroke="${kit.ink}" stroke-width=".045"/><g transform="scale(.047)">${crest}</g></g>`
    + '<path d="M-.79,-.3A.845,.845 0 0 1 -.3,-.79" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width=".07" stroke-linecap="round"/></svg>';
}

// Währung: ein blanker Kronkorken.
export const coinSVG = () => `<svg class="coin" viewBox="-1.04 -1.04 2.08 2.08" aria-hidden="true"><path d="${TEETH}" fill="#D79A00"/><circle r=".78" fill="#FFD83D"/><circle r=".5" fill="none" stroke="#D79A00" stroke-width=".13"/></svg>`;
