// physics.js — deterministische 2D-Physik für Kronkorken und Ball.
//
// WICHTIG: Jedes Gerät muss aus demselben Schuss bitgenau dasselbe Ergebnis rechnen (Online-Modus:
// verschickt wird nur der Schuss). Deshalb hier nur + - * / und Math.sqrt — keine Winkelfunktionen,
// kein Math.hypot/pow (dort dürfen Browser voneinander abweichen), keine Zeitmessung, kein Zufall.
//
// Kollisionen werden innerhalb eines Schritts zum exakten Berührzeitpunkt gelöst. So stimmt der
// Stoßwinkel auch bei vollem Tempo, und nichts kann durch eine Bande tunneln.

export const W = 700;            // Spielfeldbreite
export const H = 1100;           // Spielfeldlänge
export const DEPTH = 62;         // Tiefe des Tors
export const GX0 = 227;          // linker Pfosten
export const GX1 = 473;          // rechter Pfosten
export const POST = 9;           // Rundung der Torecken
export const R_DISC = 36;
export const R_BALL = 18;
export const DT = 1 / 120;       // fester Zeitschritt
export const V_MAX = 1780;       // Tempo bei voller Kraft

const DISC = { m: 1, slide: 1050, drag: 0.22, spin: 9 };      // schwer, rutscht auf Reibung aus
const BALL = { m: 0.34, slide: 330, drag: 0.62, spin: 6 };    // leicht, rollt lange
const E = { disc: 0.88, ball: 0.86, wallDisc: 0.62, wallBall: 0.76, net: 0.12 };
const MU = { disc: 0.1, ball: 0.06, wall: 0.1 };
const SOFT = 26;                 // darunter kein Abprall mehr (sonst Zittern)
const MAX_HITS = 48;             // Obergrenze Stöße je Schritt (Haufen)
const EPS = 1e-7;

export function makeBody(id, side, x, y) {
  const ball = side < 0;
  return { id, side, x, y, vx: 0, vy: 0, a: 0, w: 0, r: ball ? R_BALL : R_DISC, m: ball ? BALL.m : DISC.m };
}

export function makeWorld(bodies) {
  return { bodies, goal: -1, steps: 0 };
}

export function cloneWorld(world) {
  return { goal: world.goal, steps: world.steps, bodies: world.bodies.map((b) => ({ ...b })) };
}

export const ballOf = (world) => world.bodies[0];

export function atRest(world) {
  for (const b of world.bodies) if (b.vx !== 0 || b.vy !== 0) return false;
  return true;
}

// Prüfwert über den kompletten Zustand: damit vergleichen zwei Geräte, ob sie dasselbe sehen.
export function worldHash(world) {
  const view = new DataView(new ArrayBuffer(8));
  let h = 2166136261;
  for (const b of world.bodies) {
    for (const v of [b.x, b.y, b.vx, b.vy]) {
      view.setFloat64(0, v === 0 ? 0 : v);
      for (let i = 0; i < 8; i++) { h ^= view.getUint8(i); h = Math.imul(h, 16777619); }
    }
  }
  return (h >>> 0).toString(16);
}

function friction(world) {
  for (const b of world.bodies) {
    const p = b.side < 0 ? BALL : DISC;
    const v2 = b.vx * b.vx + b.vy * b.vy;
    if (v2 > 0) {
      const v = Math.sqrt(v2);
      const net = b.side < 0 && world.goal >= 0 ? 7 : 0;      // das Netz bremst den Ball
      const next = v - (p.slide + (p.drag + net) * v) * DT;
      if (next <= 0) { b.vx = 0; b.vy = 0; } else { const k = next / v; b.vx *= k; b.vy *= k; }
    }
    if (b.w !== 0) {
      const d = p.spin * DT;
      b.w = b.w > d ? b.w - d : b.w < -d ? b.w + d : 0;
    }
  }
}

// Zeit bis zur Berührung zweier Kreise, Infinity wenn sie sich nicht treffen.
function timeToCircle(px, py, vx, vy, rr) {
  const b = px * vx + py * vy;
  if (b >= -EPS) return Infinity;
  const c = px * px + py * py - rr * rr;
  if (c <= 0) return 0;
  const a = vx * vx + vy * vy;
  const d = b * b - a * c;
  if (d < 0) return Infinity;
  return c / (-b + Math.sqrt(d));
}

// Banden: gerade Stücke mit Normale + abgerundete Torecken als Kreise.
const CORNERS = [
  [GX0 - POST, -POST], [GX1 + POST, -POST], [GX0 - POST, H + POST], [GX1 + POST, H + POST],
];

function firstWallHit(b, tMax, out) {
  let best = tMax;
  const r = b.r;
  const inGoal = b.y < 0 ? -1 : b.y > H ? 1 : 0;
  const line = (t, nx, ny, net) => {
    if (t < 0) t = 0;
    if (t < best) { best = t; out.t = t; out.nx = nx; out.ny = ny; out.net = net; out.hit = true; }
  };
  if (b.vx < -EPS) line((r - b.x) / b.vx, 1, 0, false);
  if (b.vx > EPS) line((W - r - b.x) / b.vx, -1, 0, false);
  if (b.vy < -EPS) {
    if (b.y >= r - 0.5) {
      const t = Math.max(0, (r - b.y) / b.vy), x = b.x + b.vx * t;
      if (x <= GX0 - POST || x >= GX1 + POST) line(t, 0, 1, false);
    }
    if (inGoal <= 0) line((r - DEPTH - b.y) / b.vy, 0, 1, true);
  }
  if (b.vy > EPS) {
    if (b.y <= H - r + 0.5) {
      const t = Math.max(0, (H - r - b.y) / b.vy), x = b.x + b.vx * t;
      if (x <= GX0 - POST || x >= GX1 + POST) line(t, 0, -1, false);
    }
    if (inGoal >= 0) line((H + DEPTH - r - b.y) / b.vy, 0, -1, true);
  }
  // Seitenwände im Tor: nur, wenn der Körper beim Kontakt hinter der Rundung liegt.
  const side = (t, nx) => {
    if (t < 0) t = 0;
    if (t >= best) return;
    const y = b.y + b.vy * t;
    if (y <= -POST || y >= H + POST) line(t, nx, 0, true);
  };
  if (b.x > GX0 && b.x < GX1) {
    if (b.vx < -EPS) side((GX0 + r - b.x) / b.vx, 1);
    if (b.vx > EPS) side((GX1 - r - b.x) / b.vx, -1);
  }
  for (const c of CORNERS) {
    const t = timeToCircle(b.x - c[0], b.y - c[1], b.vx, b.vy, r + POST);
    if (t < best) {
      const nx = b.x + b.vx * t - c[0], ny = b.y + b.vy * t - c[1];
      const l = Math.sqrt(nx * nx + ny * ny) || 1;
      line(t, nx / l, ny / l, false);
      out.post = true;
    }
  }
}

function hitWall(b, w, events) {
  const vn = b.vx * w.nx + b.vy * w.ny;
  if (vn >= 0) return;
  const speed = -vn;
  const e = speed < SOFT ? 0 : w.net ? E.net : b.side < 0 ? E.wallBall : E.wallDisc;
  const jn = b.m * (1 + e) * speed;
  b.vx += (jn / b.m) * w.nx; b.vy += (jn / b.m) * w.ny;
  const tx = -w.ny, ty = w.nx;
  const vt = b.vx * tx + b.vy * ty - b.w * b.r;               // Schlupf am Berührpunkt
  let jt = (-vt * b.m) / 3;
  const lim = MU.wall * jn;
  if (jt > lim) jt = lim; else if (jt < -lim) jt = -lim;
  b.vx += (jt / b.m) * tx; b.vy += (jt / b.m) * ty;
  b.w -= (2 * jt) / (b.m * b.r);
  if (speed > SOFT) events.push({ type: w.net ? 'net' : 'wall', ball: b.side < 0, v: speed, x: b.x - w.nx * b.r, y: b.y - w.ny * b.r });
}

function hitPair(a, b, events) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const l = Math.sqrt(dx * dx + dy * dy) || 1;
  const nx = dx / l, ny = dy / l;
  const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (vn >= 0) return;
  const speed = -vn;
  const ball = a.side < 0 || b.side < 0;
  const e = speed < SOFT ? 0 : ball ? E.ball : E.disc;
  const ia = 1 / a.m, ib = 1 / b.m;
  const jn = ((1 + e) * speed) / (ia + ib);
  a.vx -= jn * ia * nx; a.vy -= jn * ia * ny;
  b.vx += jn * ib * nx; b.vy += jn * ib * ny;
  const tx = -ny, ty = nx;
  const vt = (b.vx - a.vx) * tx + (b.vy - a.vy) * ty - a.w * a.r - b.w * b.r;
  let jt = -vt / (3 * (ia + ib));
  const lim = (ball ? MU.ball : MU.disc) * jn;
  if (jt > lim) jt = lim; else if (jt < -lim) jt = -lim;
  a.vx -= jt * ia * tx; a.vy -= jt * ia * ty;
  b.vx += jt * ib * tx; b.vy += jt * ib * ty;
  a.w -= (2 * jt * ia) / a.r;
  b.w -= (2 * jt * ib) / b.r;
  if (speed > SOFT) events.push({ type: ball ? 'kick' : 'clash', v: speed, a: a.id, b: b.id, x: a.x + nx * a.r, y: a.y + ny * a.r });
}

function advance(bodies, t) {
  for (const b of bodies) { b.x += b.vx * t; b.y += b.vy * t; b.a += b.w * t; }
}

// Rundungsreste und erzwungene Überlappungen auseinanderschieben.
function separate(bodies) {
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i], b = bodies[j];
      const dx = b.x - a.x, dy = b.y - a.y, rr = a.r + b.r;
      const d2 = dx * dx + dy * dy;
      if (d2 >= rr * rr) continue;
      const d = Math.sqrt(d2);
      const nx = d > 0 ? dx / d : 0, ny = d > 0 ? dy / d : 1;
      const push = (rr - d) / (a.m + b.m);
      a.x -= nx * push * b.m; a.y -= ny * push * b.m;
      b.x += nx * push * a.m; b.y += ny * push * a.m;
    }
  }
  for (const b of bodies) {
    if (b.x < b.r) b.x = b.r; else if (b.x > W - b.r) b.x = W - b.r;
    if (b.y < b.r - DEPTH) b.y = b.r - DEPTH; else if (b.y > H + DEPTH - b.r) b.y = H + DEPTH - b.r;
    const mouth = b.x > GX0 - POST && b.x < GX1 + POST;
    if (!mouth) { if (b.y < b.r) b.y = b.r; else if (b.y > H - b.r) b.y = H - b.r; continue; }
    if (b.y <= -POST || b.y >= H + POST) {
      if (b.x < GX0 + b.r) b.x = GX0 + b.r; else if (b.x > GX1 - b.r) b.x = GX1 - b.r;
    }
    for (const c of CORNERS) {
      const dx = b.x - c[0], dy = b.y - c[1], rr = b.r + POST;
      const d2 = dx * dx + dy * dy;
      if (d2 < rr * rr && d2 > 0) { const k = rr / Math.sqrt(d2); b.x = c[0] + dx * k; b.y = c[1] + dy * k; }
    }
  }
}

// Liegt ein Korken auf oder hinter der Torlinie, kommt er zurück aufs Feld, damit er das Tor nicht zustellt:
// auf die dritte Rasenbahn vor diesem Tor, seitlich dort, wo er im Tor lag (links bleibt links, etwas gespreizt).
export const BACK_Y = H * 0.25, BACK_SPREAD = 2.2;
export function clearGoals(world, events = []) {
  for (const b of world.bodies) {
    if (b.side < 0 || (b.y >= b.r - 1 && b.y <= H - b.r + 1)) continue;
    const x0 = b.x, y0 = b.y, tx = W / 2 + (b.x - W / 2) * BACK_SPREAD, ty = b.y < H / 2 ? BACK_Y : H - BACK_Y;
    let best = Infinity;
    for (let i = -14; i <= 14; i++) for (let j = -8; j <= 8; j++) {       // nächster freier Platz
      const x = tx + i * 22, y = ty + j * 22, d = (x - tx) * (x - tx) + (y - ty) * (y - ty);
      if (d >= best || x < b.r || x > W - b.r) continue;
      if (world.bodies.some((o) => o !== b && (o.x - x) * (o.x - x) + (o.y - y) * (o.y - y) < (o.r + b.r + 3) * (o.r + b.r + 3))) continue;
      best = d; b.x = x; b.y = y;
    }
    b.vx = 0; b.vy = 0; b.w = 0;
    events.push({ type: 'back', id: b.id, side: b.side, x0, y0, x: b.x, y: b.y });
  }
  return events;
}

const wallHit = { hit: false, t: 0, nx: 0, ny: 0, net: false, post: false };

// Ein Zeitschritt. `events` sammelt Stöße (für Ton, Funken, Statistik).
export function step(world, events = []) {
  const bodies = world.bodies, n = bodies.length;
  friction(world);
  let left = DT;
  for (let k = 0; k < MAX_HITS && left > 0; k++) {
    let t = left, kind = 0, bi = -1, bj = -1, wall = null;
    for (let i = 0; i < n; i++) {
      const a = bodies[i], moving = a.vx !== 0 || a.vy !== 0;
      if (moving) {
        wallHit.hit = false; wallHit.post = false;
        firstWallHit(a, t, wallHit);
        if (wallHit.hit && wallHit.t < t) { t = wallHit.t; kind = 1; bi = i; wall = { ...wallHit }; }
      }
      for (let j = i + 1; j < n; j++) {
        const b = bodies[j];
        if (!moving && b.vx === 0 && b.vy === 0) continue;
        const px = b.x - a.x, py = b.y - a.y, reach = a.r + b.r + 40;
        if (px > reach || px < -reach || py > reach || py < -reach) continue;
        const tt = timeToCircle(px, py, b.vx - a.vx, b.vy - a.vy, a.r + b.r);
        if (tt < t) { t = tt; kind = 2; bi = i; bj = j; }
      }
    }
    advance(bodies, t);
    left -= t;
    if (kind === 0) break;
    if (kind === 1) hitWall(bodies[bi], wall, events); else hitPair(bodies[bi], bodies[bj], events);
  }
  separate(bodies);
  world.steps++;
  const ball = bodies[0];
  if (world.goal < 0) {
    if (ball.y < -R_BALL) world.goal = 0;                     // oben im Tor: Punkt für Seite 0 (unten)
    else if (ball.y > H + R_BALL) world.goal = 1;
    if (world.goal >= 0) events.push({ type: 'goal', side: world.goal, x: ball.x, y: ball.y });
  }
  return events;
}
