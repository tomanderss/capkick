// match.js — Spielregeln als reine Zustandsmaschine (kein DOM, keine Uhr).
// Zeit läuft in Physik-Schritten (tick), damit alles reproduzierbar bleibt.
import { W, H, DT, V_MAX, makeBody, makeWorld, step, atRest, clearGoals } from './physics.js';
import { formationById } from './config.js';

const GOAL_PAUSE = Math.round(1.9 / DT);   // Jubel nach einem Tor
const ROLL_MAX = Math.round(14 / DT);      // Notbremse, falls etwas nie zur Ruhe kommt

export function kickoffBodies(formations) {
  const bodies = [makeBody(0, -1, W / 2, H / 2)];
  for (const side of [0, 1]) {
    const f = formations[side];                       // Name einer Formation oder eigene Punkte
    (Array.isArray(f) ? f : formationById(f).pos).forEach(([x, y], i) => {
      const px = side === 0 ? x * W : (1 - x) * W;
      const py = side === 0 ? H - (y * H) / 2 : (y * H) / 2;
      bodies.push(makeBody(1 + side * 5 + i, side, Math.round(px), Math.round(py)));
    });
  }
  return bodies;
}

// mind: 0 = klassisch abwechselnd. Sonst Mindbreaker: beide planen, dann schießen alle geplanten Korken gleichzeitig
// (1 = ein Korken pro Runde, 5 = alle). seq: nacheinander verdeckt planen (zu zweit an einem Gerät).
export function createMatch({ rule, turnSeconds = 15, formations = ['diamond', 'diamond'], kickoff = 0, mind = 0, seq = false }) {
  const m = {
    rule, formations,
    turnTicks: Math.round(turnSeconds / DT), turnLeft: 0,
    clockLeft: rule.type === 'time' ? Math.round(rule.ms / 1000 / DT) : 0,
    score: [0, 0], turn: kickoff, phase: 'aim', winner: -1,
    lastShot: false, golden: false, pause: 0, rollTicks: 0,
    shots: [0, 0], turns: 0, world: null,
    mind, seq, plans: [[], []], done: [false, false],
  };
  resetBoard(m);
  m.turnLeft = m.turnTicks;
  if (mind) startPlan(m);
  return m;
}

function resetBoard(m) { m.world = makeWorld(kickoffBodies(m.formations)); }

export const discsOf = (m, side) => m.world.bodies.filter((b) => b.side === side);

// Schuss ausführen. Tempo wird auf ganze Einheiten gerundet = genau das, was online verschickt wird.
export function flick(m, id, vx, vy) {
  if (m.phase !== 'aim') return false;
  const b = m.world.bodies.find((o) => o.id === id), v = limit(vx, vy);
  if (!b || b.side !== m.turn || !v) return false;
  b.vx = v[0]; b.vy = v[1];
  m.shots[m.turn]++;
  m.phase = 'roll'; m.rollTicks = 0;
  return true;
}
export function limit(vx, vy) {
  let x = Math.round(vx), y = Math.round(vy);
  const v = Math.sqrt(x * x + y * y);
  if (!(v >= 1)) return null;
  if (v > V_MAX) { x = Math.trunc((x * V_MAX) / v); y = Math.trunc((y * V_MAX) / v); }
  return [x, y];
}

// ---------- Mindbreaker ----------
function startPlan(m) { m.phase = 'plan'; m.plans = [[], []]; m.done = [false, false]; m.turn = m.seq ? 0 : -1; m.turnLeft = m.turnTicks; }
export const mayPlan = (m, side) => m.phase === 'plan' && !m.done[side] && (!m.seq || m.turn === side);

// Schuss vormerken. Ohne Tempo wird der vorgemerkte Schuss dieses Korkens gelöscht.
export function plan(m, side, id, vx, vy) {
  const b = m.world.bodies.find((o) => o.id === id), v = limit(vx, vy);
  if (!mayPlan(m, side) || !b || b.side !== side) return false;
  const rest = m.plans[side].filter((p) => p.id !== id);
  m.plans[side] = v ? [...(m.mind === 1 ? [] : rest), { id, x: v[0], y: v[1] }] : rest;
  return true;
}
// Plan steht. Sobald beide fertig sind, wird aufgedeckt.
export function commit(m, side, events = []) {
  if (!mayPlan(m, side)) return false;
  m.done[side] = true;
  if (m.done[0] && m.done[1]) reveal(m, events);
  else if (m.seq) { m.turn = 1 - side; m.turnLeft = m.turnTicks; events.push({ type: 'next', side: m.turn }); }
  return true;
}
function reveal(m, events) {
  m.done = [true, true]; m.phase = 'roll'; m.rollTicks = 0;
  for (const s of [0, 1]) for (const p of m.plans[s]) {
    const b = m.world.bodies.find((o) => o.id === p.id);
    b.vx = p.x; b.vy = p.y; m.shots[s]++;
  }
  events.push({ type: 'reveal' });
}

function endTurn(m, events, next) {
  if (m.rule.type === 'time' && m.lastShot && !m.golden) {
    if (m.score[0] !== m.score[1]) return finish(m, events);
    m.golden = true;                                  // Gleichstand: das nächste Tor entscheidet
    events.push({ type: 'golden' });
  }
  m.turns++;
  if (m.mind) startPlan(m); else { m.turn = next; m.phase = 'aim'; m.turnLeft = m.turnTicks; }
  events.push({ type: 'turn', side: m.turn });
}

function finish(m, events) {
  m.phase = 'over';
  m.winner = m.score[0] > m.score[1] ? 0 : 1;
  events.push({ type: 'over', side: m.winner });
}

export function tick(m, events = []) {
  if (m.phase === 'aim' || m.phase === 'plan') {
    if (m.rule.type === 'time' && !m.golden && !m.lastShot && --m.clockLeft <= 0) {
      m.clockLeft = 0; m.lastShot = true;             // dieser Zug darf noch zu Ende gespielt werden
      events.push({ type: 'lastShot' });
    }
    if (m.turnTicks && --m.turnLeft <= 0 && m.mind) {
      if (m.seq && m.turn === 0) commit(m, 0, events); else reveal(m, events);
    } else if (m.turnTicks && m.turnLeft <= 0) {
      events.push({ type: 'timeout', side: m.turn });
      endTurn(m, events, 1 - m.turn);
    }
  } else if (m.phase === 'roll') {
    step(m.world, events);
    m.rollTicks++;
    if (m.world.goal >= 0) {
      m.score[m.world.goal]++;
      m.phase = 'goal'; m.pause = GOAL_PAUSE;
    } else if (atRest(m.world) || m.rollTicks > ROLL_MAX) {
      for (const b of m.world.bodies) { b.vx = 0; b.vy = 0; b.w = 0; }
      clearGoals(m.world, events);
      endTurn(m, events, 1 - m.turn);
    }
  } else if (m.phase === 'goal') {
    step(m.world, events);
    if (--m.pause > 0) return events;
    const scorer = m.world.goal;
    if (m.golden || (m.rule.type === 'goals' && m.score[scorer] >= m.rule.target)) { finish(m, events); return events; }
    resetBoard(m);
    events.push({ type: 'reset' });
    endTurn(m, events, 1 - scorer);                   // wer das Tor kassiert, stößt an
  }
  return events;
}
