// bot.js — Computergegner. Er probiert Schüsse in derselben Physik aus, die auch das Spiel benutzt,
// bewertet das Ergebnis und verzieht je nach Stufe mehr oder weniger.
import { W, H, GX0, GX1, R_BALL, R_DISC, V_MAX, cloneWorld, step, atRest, ballOf } from './physics.js';

export const BOT = {
  easy: { shots: 26, aim: 0.075, power: 0.16, defend: 0, reply: 0, pick: 4 },
  medium: { shots: 110, aim: 0.026, power: 0.07, defend: 0.6, reply: 0, pick: 1 },
  hard: { shots: 300, aim: 0.007, power: 0.025, defend: 1, reply: 6, pick: 1 },
};

export function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const goalY = (side) => (side === 0 ? 0 : H);          // Tor, auf das `side` spielt
const gauss = (rng) => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(6.283185 * rng());

function clear(world, x0, y0, x1, y1, radius, skip) {
  const dx = x1 - x0, dy = y1 - y0, l2 = dx * dx + dy * dy || 1;
  for (const b of world.bodies) {
    if (skip.includes(b.id)) continue;
    const t = Math.max(0, Math.min(1, ((b.x - x0) * dx + (b.y - y0) * dy) / l2));
    const ex = b.x - x0 - dx * t, ey = b.y - y0 - dy * t, rr = b.r + radius;
    if (ex * ex + ey * ey < rr * rr) return false;
  }
  return true;
}

// Direkte Schüsse: Scheibe → Ball → Ziel. `value` 0..1 = wie aussichtsreich.
function directShots(world, side) {
  const ball = ballOf(world), gy = goalY(side), out = [];
  const xs = [GX0 + 34, (GX0 + GX1) / 2, GX1 - 34];
  const targets = [...xs.map((x) => [x, gy, 1]), ...xs.flatMap((x) => [[-x, gy, 0.6], [2 * W - x, gy, 0.6]])];
  for (const d of world.bodies) {
    if (d.side !== side) continue;
    for (const [tx, ty, w] of targets) {
      let ux = tx - ball.x, uy = ty - ball.y;
      const ul = Math.sqrt(ux * ux + uy * uy) || 1; ux /= ul; uy /= ul;
      const cx = ball.x - ux * (R_BALL + R_DISC), cy = ball.y - uy * (R_BALL + R_DISC);
      const dx = cx - d.x, dy = cy - d.y, dl = Math.sqrt(dx * dx + dy * dy) || 1;
      const cos = (dx * ux + dy * uy) / dl;
      if (cos < 0.3 || !clear(world, d.x, d.y, cx, cy, R_DISC, [d.id, 0])) continue;
      const free = w < 1 || clear(world, ball.x, ball.y, tx, ty, R_BALL, [0]);
      out.push({ id: d.id, ang: Math.atan2(dy, dx), value: (free ? 1 : 0.25) * w * cos * (1 - (dl + ul) / 3200) });
    }
  }
  return out;
}

const threat = (world, side) => directShots(world, side).reduce((m, s) => Math.max(m, s.value), 0);

export function simulate(world, shot) {
  const w = cloneWorld(world), b = w.bodies.find((o) => o.id === shot.id), ev = [];
  b.vx = Math.round(Math.cos(shot.ang) * shot.p * V_MAX);
  b.vy = Math.round(Math.sin(shot.ang) * shot.p * V_MAX);
  for (let i = 0; i < 1700 && !atRest(w); i++) { step(w, ev); if (w.goal >= 0) break; }
  return w;
}

function rate(w, side, defend) {
  if (w.goal >= 0) return w.goal === side ? 1000 - w.steps * 0.02 : -1000;
  const ball = ballOf(w), gx = W / 2;
  const far = (y) => Math.sqrt((ball.x - gx) ** 2 + (ball.y - y) ** 2);
  let s = (far(goalY(1 - side)) - far(goalY(side))) * 0.12;
  s += threat(w, side) * 45;
  if (defend) {
    s -= threat(w, 1 - side) * 190 * defend;
    const own = goalY(1 - side);
    const behind = w.bodies.filter((b) => b.side === side && Math.abs(b.y - own) < Math.abs(ball.y - own)).length;
    s += Math.min(behind, 3) * 12 * defend;
  }
  return s;
}

// Generator: liefert nach jedem Häppchen die Kontrolle zurück, damit die Anzeige flüssig bleibt.
export function* think(world, side, level, rng = Math.random) {
  const cfg = BOT[level] || BOT.medium;
  const own = world.bodies.filter((b) => b.side === side), ball = ballOf(world);
  const cands = [];
  for (const s of directShots(world, side).sort((a, b) => b.value - a.value)) {
    for (const p of [1, 0.72, 0.5]) cands.push({ id: s.id, ang: s.ang, p });
  }
  const direct = cands.slice(0, Math.round(cfg.shots * 0.6));
  while (direct.length < cfg.shots) {                     // dazu gestreute Schüsse Richtung Ball
    const d = own[Math.floor(rng() * own.length)];
    const dist = Math.sqrt((ball.x - d.x) ** 2 + (ball.y - d.y) ** 2) || 1;
    const wide = rng() < 0.15 ? 3.1 : Math.min(1, 60 / dist);
    direct.push({ id: d.id, ang: Math.atan2(ball.y - d.y, ball.x - d.x) + (rng() * 2 - 1) * wide, p: 0.3 + rng() * 0.7 });
  }
  const rated = [];
  for (let i = 0; i < direct.length; i++) {
    const w = simulate(world, direct[i]);
    rated.push({ shot: direct[i], score: rate(w, side, cfg.defend), w });
    if (i % 4 === 3) yield null;
  }
  rated.sort((a, b) => b.score - a.score);
  if (cfg.reply && rated[0].score < 900) {                // Antwort des Gegners mitdenken
    for (const r of rated.slice(0, cfg.reply)) {
      const replies = directShots(r.w, 1 - side).sort((a, b) => b.value - a.value).slice(0, 5);
      for (const a of replies) {
        const w = simulate(r.w, { ...a, p: 0.95 });
        if (w.goal === 1 - side) { r.score -= 260; break; }
        yield null;
      }
    }
    rated.sort((a, b) => b.score - a.score);
  }
  const best = rated[Math.floor(rng() * Math.min(cfg.pick, rated.length))].shot;
  const ang = best.ang + gauss(rng) * cfg.aim;
  const p = Math.max(0.12, Math.min(1, best.p * (1 + gauss(rng) * cfg.power)));
  return { id: best.id, vx: Math.round(Math.cos(ang) * p * V_MAX), vy: Math.round(Math.sin(ang) * p * V_MAX) };
}

export function chooseShot(world, side, level, rng) {
  const it = think(world, side, level, rng);
  for (;;) { const r = it.next(); if (r.done) return r.value; }
}
