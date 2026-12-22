// bot.js — Computergegner. Er probiert Schüsse in derselben Physik aus, die auch das Spiel benutzt,
// bewertet das Ergebnis und verzieht je nach Stufe mehr oder weniger.
import { W, H, GX0, GX1, R_BALL, R_DISC, V_MAX, cloneWorld, step, atRest, clearGoals, ballOf } from './physics.js';

const mix = (a, b, s) => a * (b / a) ** s;                 // gleichmäßige Steigerung (jede Liga um denselben Faktor)
const over = (s, from) => Math.max(0, (s - from) / (1 - from));

// Können 0..1 → wie der Bot denkt und zielt. Alles steigt stufenlos, nichts springt.
// `rng` würfelt den Charakter dieser Partie: mal offensiv, mal vorsichtig, mal mit mehr oder weniger Wucht.
export function brainFor(skill, rng = Math.random) {
  const s = Math.max(0, Math.min(1, skill));
  return {
    shots: Math.round(mix(4, 260, s)),                     // so viele Schüsse probiert er im Kopf
    discs: Math.min(5, 2 + Math.floor(s * 6)),             // so viele seiner Korken überblickt er
    aim: mix(0.17, 0.006, s ** 1.5), power: mix(0.2, 0.02, s),   // Streuung bei Richtung und Kraft
    temp: mix(300, 5, s),                                  // wie oft er eine schlechtere Idee nimmt (nie 0)
    plan: Math.min(0.6, 0.1 + s * 1.6),                    // Anteil durchdachter Schüsse Richtung Tor, der Rest geht nur auf den Ball
    keen: Math.min(1, 0.04 + s * 3),                       // ganz unten übersieht er seine Torchancen
    defend: Math.min(1, s * 1.7),
    sure: Math.round(5 * over(s, 0.3)),                    // spielt sichere statt glücklicher Schüsse
    reply: Math.round(8 * over(s, 0.4)),                   // denkt an die Antwort des Gegners
    refine: Math.round(70 * over(s, 0.55)),                // feilt an seinen besten Ideen
    risk: 0.7 + rng() * 0.6, hit: 0.9 + rng() * 0.2, push: Math.min(1, 0.2 + s * 1.8), busy: Math.min(1, 0.15 + s * 1.7),   // ganz unten stupst er den Ball nur an
  };
}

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

const speedOf = (s) => (s.vx === undefined ? [Math.round(Math.cos(s.ang) * s.p * V_MAX), Math.round(Math.sin(s.ang) * s.p * V_MAX)] : [s.vx, s.vy]);

// Schuss ausprobieren; `extra` = weitere Schüsse, die gleichzeitig losgehen (Mindbreaker).
export function simulate(world, shot, extra = []) {
  const w = cloneWorld(world), ev = [];
  for (const s of shot ? [...extra, shot] : extra) { const b = w.bodies.find((o) => o.id === s.id); [b.vx, b.vy] = speedOf(s); }
  for (let i = 0; i < 1700 && !atRest(w); i++) { step(w, ev); if (w.goal >= 0) return w; }
  clearGoals(w);
  return w;
}

function rate(w, side, { defend, risk, keen }) {
  if (w.goal >= 0) return w.goal === side ? 1000 * keen - w.steps * 0.02 : -1000;
  const ball = ballOf(w), gx = W / 2;
  const far = (y) => Math.sqrt((ball.x - gx) ** 2 + (ball.y - y) ** 2);
  let s = (far(goalY(1 - side)) - far(goalY(side))) * 0.12;
  s += threat(w, side) * 45 * risk;
  if (defend) {
    s -= threat(w, 1 - side) * 190 * defend / risk;
    const own = goalY(1 - side);
    const behind = w.bodies.filter((b) => b.side === side && Math.abs(b.y - own) < Math.abs(ball.y - own)).length;
    s += Math.min(behind, 3) * 12 * defend;
  }
  return s;
}

// Zufällig nach Güte: gleich gute Ideen wechseln sich ab, klar schlechtere kommen nur bei hoher `temp` dran.
function pick(rated, temp, rng) {
  const top = rated[0].score, w = rated.map((r) => Math.exp((r.score - top) / temp));
  let x = rng() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < rated.length; i++) if ((x -= w[i]) <= 0) return rated[i].shot;
  return rated[0].shot;
}

function aimed(shot, brain, rng) {
  const ang = shot.ang + gauss(rng) * brain.aim;
  const p = Math.max(0.12, Math.min(1 - rng() * 0.03, shot.p * brain.hit * (1 + gauss(rng) * brain.power)));   // auch volle Kraft ist nie exakt gleich
  return { id: shot.id, vx: Math.round(Math.cos(ang) * p * V_MAX), vy: Math.round(Math.sin(ang) * p * V_MAX) };
}

// Generator: gibt nach jedem Häppchen die Kontrolle zurück (Anzeige bleibt flüssig) und liefert dabei
// den bisher besten Schuss — so kann man auf langsamen Geräten jederzeit abbrechen.
export function* think(world, side, brain, rng = Math.random) {
  const ball = ballOf(world), byScore = (a, b) => b.score - a.score;
  const own = world.bodies.filter((b) => b.side === side)
    .map((b) => ({ b, d: Math.sqrt((ball.x - b.x) ** 2 + (ball.y - b.y) ** 2) * (0.6 + rng()) }))
    .sort((a, b) => a.d - b.d).slice(0, brain.discs).map((o) => o.b);
  const shots = [];
  for (const s of directShots(world, side).filter((s) => own.some((b) => b.id === s.id)).sort((a, b) => b.value - a.value)) {
    for (const p of [1, 0.72, 0.5]) shots.push({ id: s.id, ang: s.ang + (rng() - 0.5) * 0.012, p: p - rng() * 0.1 - 0.35 * (1 - brain.push) * p });
  }
  shots.length = Math.min(shots.length, Math.round(brain.shots * brain.plan));
  while (shots.length < brain.shots) {                    // dazu gestreute Schüsse Richtung Ball
    const d = own[Math.floor(rng() * own.length)];
    const dist = Math.sqrt((ball.x - d.x) ** 2 + (ball.y - d.y) ** 2) || 1;
    const reach = Math.min(0.9, Math.sqrt(dist / 1000) + 0.08 * (1 - brain.push));      // so viel Kraft braucht es bis zum Ball
    const wide = rng() < 0.15 * Math.min(1, brain.defend) ? 3.1 : Math.min(1, 60 / dist);
    shots.push({ id: d.id, ang: Math.atan2(ball.y - d.y, ball.x - d.x) + (rng() * 2 - 1) * wide, p: reach + rng() * (1 - reach) * brain.push });
  }
  const rated = [];
  let best = null, n = 0;
  const test = (shot) => {
    const w = simulate(world, shot, brain.extra), r = { shot, w, score: rate(w, side, brain) };
    rated.push(r); if (!best || r.score > best.score) best = r;
    return r;
  };
  for (const s of shots) { test(s); if (++n % 4 === 0) yield aimed(best.shot, brain, rng); }
  rated.sort(byScore);
  if (brain.refine) {                                     // rund um die besten Ideen nachbessern
    const base = rated.slice(0, 5);
    for (let i = 0; i < brain.refine; i++) {
      const { shot } = base[i % base.length], k = 1 - i / brain.refine;
      test({ id: shot.id, ang: shot.ang + gauss(rng) * 0.05 * k, p: Math.max(0.2, Math.min(1, shot.p + gauss(rng) * 0.12 * k)) });
      if (++n % 4 === 0) yield aimed(best.shot, brain, rng);
    }
    rated.sort(byScore);
  }
  const top = rated.slice(0, Math.max(6, brain.reply));
  if (brain.sure) {                                       // klappt der Schuss auch, wenn er etwas verzieht?
    for (const r of top) {
      let sum = r.score;
      for (let i = 0; i < brain.sure; i++) {
        const { vx, vy } = aimed(r.shot, brain, rng), v = Math.sqrt(vx * vx + vy * vy);
        sum += rate(simulate(world, { id: r.shot.id, ang: Math.atan2(vy, vx), p: v / V_MAX }, brain.extra), side, brain);
      }
      r.score = sum / (brain.sure + 1);
      yield aimed(top[0].shot, brain, rng);
    }
    top.sort(byScore);
  }
  for (const r of top.slice(0, brain.reply)) {            // Antwort des Gegners mitdenken
    if (r.w.goal >= 0) continue;
    for (const a of directShots(r.w, 1 - side).sort((a, b) => b.value - a.value).slice(0, 5)) {
      if (simulate(r.w, { ...a, p: 0.95 }).goal === 1 - side) { r.score -= 260; break; }
      yield aimed(top[0].shot, brain, rng);
    }
  }
  const list = brain.sure || brain.reply ? top.sort(byScore) : rated;
  return aimed(pick(list, brain.temp, rng), brain, rng);
}

export function chooseShot(world, side, brain, rng) {
  const it = think(world, side, brain, rng);
  for (;;) { const r = it.next(); if (r.done) return r.value; }
}

// Mindbreaker: ein Plan für eine Runde, in der beide gleichzeitig schießen. Gute Bots rechnen dabei oft
// (nicht immer) mit dem naheliegenden Schuss des Gegners. Liefert Listen von Schüssen, höchstens `moves`.
export function* thinkPlan(world, side, brain, moves, rng = Math.random) {
  const likely = brain.reply && rng() < 0.25 + brain.reply * 0.06 ? directShots(world, 1 - side).sort((a, b) => b.value - a.value)[0] : null;
  const extra = likely ? [{ id: likely.id, ang: likely.ang, p: 0.9 }] : [];
  const it = think(world, side, { ...brain, extra }, rng), out = [];
  for (;;) { const r = it.next(); if (r.done) { out.push(r.value); break; } yield [r.value]; }
  if (moves < 2) return out;
  const ball = ballOf(world), own = goalY(1 - side), tries = Math.max(3, Math.round(brain.shots / 9));
  for (const d of world.bodies.filter((b) => b.side === side && b.id !== out[0].id).sort(() => rng() - 0.5)) {
    if (rng() > brain.busy) continue;                     // schwache Bots vergessen die meisten Korken
    const ideas = [null];                                 // stehen bleiben ist auch eine Idee
    for (let i = 0; i < tries; i++) {
      const back = rng() < 0.35, tx = back ? GX0 + rng() * (GX1 - GX0) : ball.x + (rng() - 0.5) * 160, ty = back ? own + (own ? -1 : 1) * 110 : ball.y + (rng() - 0.5) * 160;
      const dist = Math.sqrt((tx - d.x) ** 2 + (ty - d.y) ** 2);
      ideas.push({ id: d.id, ang: Math.atan2(ty - d.y, tx - d.x), p: Math.min(1, Math.sqrt(dist / 1000) * (0.8 + rng() * 0.4 * (back ? 0.5 : 1 + brain.push))) });
    }
    const rated = [];
    for (const shot of ideas) { rated.push({ shot, score: rate(simulate(world, shot, [...extra, ...out]), side, brain) }); if (rated.length % 4 === 0) yield out; }
    const shot = pick(rated.sort((a, b) => b.score - a.score), brain.temp, rng);
    if (shot) out.push(aimed(shot, brain, rng));
  }
  return out;
}
export function choosePlan(world, side, brain, moves, rng) {
  const it = thinkPlan(world, side, brain, moves, rng);
  for (;;) { const r = it.next(); if (r.done) return r.value; }
}
