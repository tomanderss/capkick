// render.js — zeichnet Spielfeld, Korken, Ball, Zielpfeil und Effekte auf ein Canvas.
import { W, H, DEPTH, GX0, GX1, POST, R_DISC, R_BALL } from './physics.js';
import { drawCap } from './art.js';

const TAU = Math.PI * 2;
const C = { a: '#1F8C60', b: '#1B8157', rail: '#0A2E26', line: '#FFF8E7', shadow: 'rgba(4,28,22,.34)', lemon: '#FFD83D' };
export const MAX_PULL = 190;
export const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function paintPitch(ctx) {
  const rail = 14;
  ctx.fillStyle = C.rail;
  const box = (x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); };
  box(-rail, -rail, W + 2 * rail, H + 2 * rail, 26);
  box(GX0 - rail, -DEPTH - rail, GX1 - GX0 + 2 * rail, H + 2 * DEPTH + 2 * rail, 18);
  // Rasen mit Bahnen
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
  const n = 10;
  for (let i = 0; i < n; i++) { ctx.fillStyle = i % 2 ? C.a : C.b; ctx.fillRect(0, (i * H) / n - 0.5, W, H / n + 1); }
  ctx.restore();
  // Tore
  for (const top of [true, false]) {
    ctx.save();
    if (!top) { ctx.translate(0, H); ctx.scale(1, -1); }
    ctx.fillStyle = '#145C44';
    ctx.beginPath();
    ctx.moveTo(GX0 - POST, 0.5); ctx.arc(GX0 - POST, -POST, POST, Math.PI / 2, 0, true);
    ctx.lineTo(GX0, -DEPTH); ctx.lineTo(GX1, -DEPTH); ctx.lineTo(GX1, -POST);
    ctx.arc(GX1 + POST, -POST, POST, Math.PI, Math.PI / 2, true); ctx.closePath(); ctx.fill();
    ctx.save(); ctx.clip();
    ctx.strokeStyle = 'rgba(255,248,231,.3)'; ctx.lineWidth = 1.6; ctx.beginPath();
    for (let x = GX0 - DEPTH; x < GX1 + DEPTH; x += 17) { ctx.moveTo(x, 0); ctx.lineTo(x + DEPTH, -DEPTH); ctx.moveTo(x, -DEPTH); ctx.lineTo(x + DEPTH, 0); }
    ctx.stroke(); ctx.restore();
    ctx.strokeStyle = C.line; ctx.lineWidth = 8; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(GX0 - 4, -POST - 2); ctx.lineTo(GX0 - 4, -DEPTH - 4); ctx.lineTo(GX1 + 4, -DEPTH - 4); ctx.lineTo(GX1 + 4, -POST - 2); ctx.stroke();
    ctx.restore();
  }
  // Linien
  ctx.strokeStyle = ctx.fillStyle = C.line; ctx.globalAlpha = 0.78; ctx.lineWidth = 4; ctx.lineCap = 'butt';
  ctx.beginPath(); ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(W / 2, H / 2, 112, 0, TAU); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, 2); ctx.lineTo(W, 2); ctx.moveTo(0, H - 2); ctx.lineTo(W, H - 2); ctx.stroke();
  for (const top of [true, false]) {
    ctx.save();
    if (!top) { ctx.translate(0, H); ctx.scale(1, -1); }
    ctx.beginPath(); ctx.moveTo(170, 2); ctx.lineTo(170, 150); ctx.lineTo(W - 170, 150); ctx.lineTo(W - 170, 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(W / 2, 106, 78, Math.asin(44 / 78), Math.PI - Math.asin(44 / 78)); ctx.stroke();
    ctx.restore();
  }
  ctx.beginPath(); ctx.arc(W / 2, H / 2, 7, 0, TAU); ctx.fill();
  ctx.globalAlpha = 1;
}

// Zwölf Flecken an den Ecken eines Ikosaeders, damit der Ball sichtbar rollt.
const SPOTS = (() => {
  const g = (1 + Math.sqrt(5)) / 2, l = Math.sqrt(1 + g * g), out = [];
  for (const a of [-1, 1]) for (const b of [-g, g]) out.push([0, a / l, b / l], [a / l, b / l, 0], [b / l, 0, a / l]);
  return out;
})();

function rollSpots(spots, dx, dy, r) {
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d < 0.01) return;
  const ax = -dy / d, ay = dx / d, an = d / r, c = Math.cos(an), s = Math.sin(an);
  for (const p of spots) {                                  // Drehung um die Achse (ax, ay, 0)
    const dot = (ax * p[0] + ay * p[1]) * (1 - c);
    const x = p[0] * c + ay * p[2] * s + ax * dot;
    const y = p[1] * c - ax * p[2] * s + ay * dot;
    const z = p[2] * c + (ax * p[1] - ay * p[0]) * s;
    p[0] = x; p[1] = y; p[2] = z;
  }
}

const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
export function powerColor(p) {
  const c = p < 0.5 ? mix([255, 248, 231], [255, 216, 61], p * 2) : mix([255, 216, 61], [255, 84, 46], p * 2 - 1);
  return `rgb(${c})`;
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d');
    this.flip = false;                                       // true: Seite 1 spielt unten (Gast im Online-Spiel)
    this.kits = []; this.parts = []; this.trail = []; this.back = new Map(); this.shake = 0; this.time = 0;
    this.spots = SPOTS.map((p) => [...p]); this.last = null;
    this.view = { s: 1, ox: 0, oy: 0, dpr: 1 };
  }

  // Feld samt Toren in den freien Bereich einpassen (insets = Platz für die Anzeigen oben/unten).
  resize(insets = { top: 0, bottom: 0, side: 12 }) {
    const r = this.canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(r.width * dpr); this.canvas.height = Math.round(r.height * dpr);
    const fw = W + 28, fh = H + 2 * DEPTH + 28;
    const s = Math.min((r.width - 2 * insets.side) / fw, (r.height - insets.top - insets.bottom) / fh);
    this.view = { s, dpr, ox: (r.width - W * s) / 2, oy: insets.top + (r.height - insets.top - insets.bottom - H * s) / 2 };
    this.pitch = document.createElement('canvas');
    this.pitch.width = this.canvas.width; this.pitch.height = this.canvas.height;
    const p = this.pitch.getContext('2d');
    p.setTransform(s * dpr, 0, 0, s * dpr, this.view.ox * dpr, this.view.oy * dpr);
    paintPitch(p);
    this.sprites = null;
  }

  setKits(kits) { this.kits = kits; this.sprites = null; }

  toField(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect(), v = this.view;
    return this.turned({ x: (clientX - r.left - v.ox) / v.s, y: (clientY - r.top - v.oy) / v.s });
  }
  turned(p) { return this.flip ? { ...p, x: W - p.x, y: H - p.y } : p; }

  buildSprites() {
    const px = Math.ceil(R_DISC * 2.1 * this.view.s * this.view.dpr);
    this.sprites = this.kits.map((kit) => {
      const c = document.createElement('canvas'); c.width = c.height = px;
      const x = c.getContext('2d'); x.translate(px / 2, px / 2); drawCap(x, kit, px / 2.1);
      return c;
    });
  }

  burst(x, y, colors, n, speed) {
    if (reduced()) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = speed * (0.35 + Math.random() * 0.65);
      this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 5 + Math.random() * 7, a: Math.random() * TAU, w: (Math.random() - 0.5) * 14, life: 1, fade: 0.55 + Math.random() * 0.5, c: colors[i % colors.length] });
    }
  }

  effects(events) {
    for (let e of events) {
      if (this.flip && e.x !== undefined) e = { ...this.turned(e), x0: W - e.x0, y0: H - e.y0 };
      if ((e.type === 'kick' || e.type === 'clash') && e.v > 500) {
        this.burst(e.x, e.y, [C.line], Math.min(7, Math.round(e.v / 240)), e.v * 0.28);
        this.shake = Math.max(this.shake, Math.min(5, e.v / 420));
      }
      if (e.type === 'back') { this.back.set(e.id, { x: e.x0, y: e.y0, t: 0 }); this.burst(e.x0, e.y0, [this.kits[e.side].base, C.line], 10, 420); }
      if (e.type === 'goal') {
        const k = this.kits[e.side];
        this.burst(e.x, e.y, [k.base, k.ink, k.rim, C.lemon], 90, 1150);
        this.shake = 12;
      }
    }
  }

  // bodies: aktuelle Lage, prev: Lage davor, k: Anteil dazwischen (flüssig bei jeder Bildrate).
  draw({ bodies, prev, k = 1, dt = 0, glow = -1, aim = null, plans = [] }) {
    const { ctx, view } = this;
    if (!this.pitch) return;
    if (!this.sprites) this.buildSprites();
    this.time += dt;
    const px = view.s * view.dpr;
    let sx = 0, sy = 0;
    if (this.shake > 0.2 && !reduced()) { sx = Math.sin(this.time * 71) * this.shake; sy = Math.cos(this.time * 83) * this.shake; }
    this.shake *= Math.pow(0.0015, dt);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.drawImage(this.pitch, sx * px, sy * px);
    ctx.setTransform(px, 0, 0, px, (view.ox + sx * view.s) * view.dpr, (view.oy + sy * view.s) * view.dpr);

    const pos = bodies.map((b, i) => {
      const o = prev && prev[i];
      return this.turned(o ? { b, x: o.x + (b.x - o.x) * k, y: o.y + (b.y - o.y) * k, a: o.a + (b.a - o.a) * k } : { b, x: b.x, y: b.y, a: b.a });
    });
    if (this.flip) { const f = (a) => ({ ...a, ux: -a.ux, uy: -a.uy }); aim = aim && f(aim); plans = plans.map(f); }
    const ball = pos[0];
    for (const p of pos) {                                    // aus dem Tor zurück aufs Feld: dort verschwinden, hier auftauchen
      const q = this.back.get(p.b.id); p.k = 1;
      if (!q) continue;
      q.t += dt;
      if (q.t >= 0.5 || reduced()) { this.back.delete(p.b.id); continue; }
      if (q.t < 0.16) { p.x = q.x; p.y = q.y; p.k = 1 - q.t / 0.16; } else { const u = (q.t - 0.16) / 0.34 - 1; p.k = Math.max(0, 1 + 2.4 * u * u * u + 1.4 * u * u); p.ring = 1 + u; }
    }

    // Schatten zuerst, damit keiner auf einem Korken liegt
    ctx.fillStyle = C.shadow;
    for (const p of pos) { ctx.beginPath(); ctx.arc(p.x + p.b.r * 0.1, p.y + p.b.r * 0.2, p.b.r * 0.99 * p.k, 0, TAU); ctx.fill(); }

    if (glow >= 0) {
      const t = reduced() ? 0.5 : 0.5 + 0.5 * Math.sin(this.time * 4.2);
      ctx.strokeStyle = C.lemon; ctx.lineWidth = 5; ctx.globalAlpha = 0.55 + 0.45 * t;
      for (const p of pos) if (p.b.side === glow) { ctx.beginPath(); ctx.arc(p.x, p.y, R_DISC + 7 + t * 2.5, 0, TAU); ctx.stroke(); }
      ctx.globalAlpha = 1;
    }

    // Schweif des Balls
    if (dt > 0) { this.trail.push({ x: ball.x, y: ball.y }); if (this.trail.length > 11) this.trail.shift(); }
    for (let i = 1; i < this.trail.length; i++) {
      const p = this.trail[i - 1], q = this.trail[i];
      if ((p.x - q.x) ** 2 + (p.y - q.y) ** 2 < 30) continue;
      ctx.strokeStyle = C.line; ctx.globalAlpha = (i / this.trail.length) * 0.32; ctx.lineCap = 'round';
      ctx.lineWidth = (R_BALL * 1.7 * i) / this.trail.length;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
    }
    ctx.globalAlpha = 1;

    if (aim) this.drawAim(pos.find((p) => p.b.id === aim.id), aim, 'under');
    const size = R_DISC * 2.1;
    for (const p of pos) {
      if (p.b.side < 0) continue;
      if (p.ring) { ctx.strokeStyle = C.line; ctx.lineWidth = 5; ctx.globalAlpha = 1 - p.ring; ctx.beginPath(); ctx.arc(p.x, p.y, R_DISC * (0.7 + p.ring), 0, TAU); ctx.stroke(); ctx.globalAlpha = 1; }
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.scale(p.k, p.k);
      ctx.drawImage(this.sprites[p.b.side], -size / 2, -size / 2, size, size);
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,255,255,.42)'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';   // Licht dreht nicht mit
      ctx.beginPath(); ctx.arc(p.x, p.y, R_DISC * 0.845 * p.k, Math.PI * 1.12, Math.PI * 1.38); ctx.stroke();
    }
    this.drawBall(ball);
    for (const a of plans) this.drawAim(pos.find((p) => p.b.id === a.id), a, 'over');
    if (aim) this.drawAim(pos.find((p) => p.b.id === aim.id), aim, 'over');

    for (const q of this.parts) {
      q.life -= dt / q.fade; q.x += q.vx * dt; q.y += q.vy * dt; q.a += q.w * dt;
      q.vx *= 1 - 2.6 * dt; q.vy *= 1 - 2.6 * dt;
      if (q.life <= 0) continue;
      ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.a); ctx.globalAlpha = Math.min(1, q.life * 2); ctx.fillStyle = q.c;
      ctx.fillRect(-q.r / 2, -q.r / 3, q.r, q.r * 0.66); ctx.restore();
    }
    this.parts = this.parts.filter((q) => q.life > 0);
    ctx.globalAlpha = 1;
  }

  drawBall(p) {
    const { ctx } = this, r = R_BALL;
    if (this.last) {
      const dx = p.x - this.last.x, dy = p.y - this.last.y;
      if (dx * dx + dy * dy < 40000) rollSpots(this.spots, dx, dy, r);
    }
    this.last = { x: p.x, y: p.y };
    ctx.save(); ctx.translate(p.x, p.y);
    ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
    ctx.save(); ctx.clip(); ctx.fillStyle = '#17211E';
    for (const q of this.spots) {
      if (q[2] <= 0.05) continue;
      ctx.save(); ctx.translate(q[0] * r, q[1] * r); ctx.rotate(Math.atan2(q[1], q[0])); ctx.scale(q[2], 1);
      ctx.beginPath(); ctx.arc(0, 0, r * 0.33, 0, TAU); ctx.fill(); ctx.restore();
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(10,46,38,.55)'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(0, 0, r - 0.5, 0, TAU); ctx.stroke();
    ctx.restore();
  }

  drawAim(p, aim, layer) {
    if (!p) return;
    const { ctx } = this, { ux, uy, p: power } = aim;
    if (layer === 'under') {
      ctx.fillStyle = 'rgba(255,248,231,.1)'; ctx.strokeStyle = 'rgba(255,248,231,.4)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p.x, p.y, MAX_PULL, 0, TAU); ctx.fill(); ctx.stroke();
      if (power <= 0) return;
      ctx.fillStyle = 'rgba(255,248,231,.85)';
      for (let d = R_DISC + 14; d < MAX_PULL * power; d += 17) { ctx.beginPath(); ctx.arc(p.x - ux * d, p.y - uy * d, 4, 0, TAU); ctx.fill(); }
      ctx.beginPath(); ctx.arc(p.x - ux * MAX_PULL * power, p.y - uy * MAX_PULL * power, 8, 0, TAU); ctx.fill();
      return;
    }
    if (power <= 0) return;
    const from = R_DISC + 7, len = 46 + power * 130, head = 30, w = 5 + power * 4;
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.atan2(uy, ux));
    ctx.beginPath();
    ctx.moveTo(from, -w * 0.45); ctx.lineTo(from + len - head, -w); ctx.lineTo(from + len - head, -w - 13);
    ctx.lineTo(from + len, 0); ctx.lineTo(from + len - head, w + 13); ctx.lineTo(from + len - head, w); ctx.lineTo(from, w * 0.45);
    ctx.closePath();
    ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(10,46,38,.9)'; ctx.lineWidth = 7; ctx.stroke();
    ctx.fillStyle = powerColor(power); ctx.fill();
    ctx.restore();
  }

  clearFx() { this.parts = []; this.trail = []; this.back.clear(); this.shake = 0; this.last = null; }
}
