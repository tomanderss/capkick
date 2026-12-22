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

export function createMatch({ rule, turnSeconds = 15, formations = ['diamond', 'diamond'], kickoff = 0 }) {
  const m = {
    rule, formations,
    turnTicks: Math.round(turnSeconds / DT), turnLeft: 0,
    clockLeft: rule.type === 'time' ? Math.round(rule.ms / 1000 / DT) : 0,
    score: [0, 0], turn: kickoff, phase: 'aim', winner: -1,
    lastShot: false, golden: false, pause: 0, rollTicks: 0,
    shots: [0, 0], turns: 0, world: null,
  };
  resetBoard(m);
  m.turnLeft = m.turnTicks;
  return m;
}

function resetBoard(m) { m.world = makeWorld(kickoffBodies(m.formations)); }

export const discsOf = (m, side) => m.world.bodies.filter((b) => b.side === side);

// Schuss ausführen. Tempo wird auf ganze Einheiten gerundet = genau das, was online verschickt wird.
export function flick(m, id, vx, vy) {
  if (m.phase !== 'aim') return false;
  const b = m.world.bodies.find((o) => o.id === id);
  if (!b || b.side !== m.turn) return false;
  let x = Math.round(vx), y = Math.round(vy);
  const v = Math.sqrt(x * x + y * y);
  if (!(v >= 1)) return false;
  if (v > V_MAX) { x = Math.trunc((x * V_MAX) / v); y = Math.trunc((y * V_MAX) / v); }
  b.vx = x; b.vy = y;
  m.shots[m.turn]++;
  m.phase = 'roll'; m.rollTicks = 0;
  return true;
}

function endTurn(m, events, next) {
  if (m.rule.type === 'time' && m.lastShot && !m.golden) {
    if (m.score[0] !== m.score[1]) return finish(m, events);
    m.golden = true;                                  // Gleichstand: das nächste Tor entscheidet
    events.push({ type: 'golden' });
  }
  m.turn = next; m.turns++;
  m.phase = 'aim'; m.turnLeft = m.turnTicks;
  events.push({ type: 'turn', side: next });
}

function finish(m, events) {
  m.phase = 'over';
  m.winner = m.score[0] > m.score[1] ? 0 : 1;
  events.push({ type: 'over', side: m.winner });
}

export function tick(m, events = []) {
  if (m.phase === 'aim') {
    if (m.rule.type === 'time' && !m.golden && !m.lastShot && --m.clockLeft <= 0) {
      m.clockLeft = 0; m.lastShot = true;             // dieser Zug darf noch zu Ende gespielt werden
      events.push({ type: 'lastShot' });
    }
    if (m.turnTicks && --m.turnLeft <= 0) {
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
