import test from 'node:test';
import assert from 'node:assert/strict';
import { PROTO, newMatch, applyEntry, replay, stamp, logOf, entryKey, settleBoard, packPlan } from '../../js/online.js';
import { tick } from '../../js/match.js';
import { mulberry32 } from '../../js/bot.js';
import { FORMATIONS } from '../../js/config.js';
import { V_MAX } from '../../js/physics.js';

const cfg = (o = {}) => ({ rule: 'g2', turn: 15, forms: ['diamond', 'square'], kickoff: 0, ...o });
// Zwei Spieler schießen wild, manchmal läuft die Zeit ab. Liefert Endstand und Protokoll.
function wild(c, seed, max = 40) {
  const rng = mulberry32(seed), m = newMatch(c), log = [];
  for (let i = 0; i < max && m.phase !== 'over'; i++) {
    const pass = m.turnTicks && rng() < 0.12, a = rng() * 6.283, v = 400 + rng() * (V_MAX - 401);
    const e = { n: m.turns, s: m.turn, k: pass ? m.turnTicks : Math.floor(rng() * (m.turnTicks || 2400)), h: stamp(m), id: pass ? 0 : 1 + m.turn * 5 + Math.floor(rng() * 5), x: 0, y: 0 };
    if (!pass) { e.x = Math.trunc(Math.cos(a) * v); e.y = Math.trunc(Math.sin(a) * v); }
    assert.ok(applyEntry(m, e), `Zug ${i}`); log.push(e); settleBoard(m);
  }
  return { m, log };
}

test('Nachspielen ergibt bitgenau denselben Stand, in jeder Regel und Zugzeit', () => {
  for (let s = 0; s < 24; s++) {
    const c = cfg({ rule: ['g1', 'g2', 'g3', 't3'][s % 4], turn: [10, 15, 0][s % 3], forms: [FORMATIONS[s % 6].id, FORMATIONS[(s * 5 + 1) % 6].id], kickoff: s % 2 });
    const { m, log } = wild(c, s), r = replay(c, JSON.parse(JSON.stringify(log)));
    assert.ok(r.ok); settleBoard(r.m);
    assert.deepEqual(r.m, m, `Partie ${s}`);
  }
});

test('live gespielt = nachgespielt: Zielen in Echtzeit zählt dieselben Ticks', () => {
  const c = cfg({ rule: 't3' }), a = newMatch(c);
  const h = stamp(a); for (let i = 0; i < 700; i++) tick(a);
  const e = { n: 0, s: 0, k: 700, id: 5, x: 30, y: -1500, h }, b = newMatch(c);
  assert.ok(applyEntry(b, e)); a.world.bodies.find((o) => o.id === 5).vx = 30; a.world.bodies.find((o) => o.id === 5).vy = -1500; a.phase = 'roll'; a.shots[0]++;
  settleBoard(a); settleBoard(b); assert.equal(stamp(a), stamp(b)); assert.equal(a.clockLeft, b.clockLeft);
});

test('unpassende Züge werden abgewiesen', () => {
  const m = newMatch(cfg()), ok = { n: 0, s: 0, k: 10, id: 5, x: 0, y: -900, h: stamp(m) };
  for (const bad of [{ n: 1 }, { s: 1 }, { k: -1 }, { k: 1800 }, { k: 1.5 }, { id: 6 }, { id: 99 }, { x: 1e9 }, { y: 'a' }, { h: 'x' }, { id: 0 }, { x: 0, y: 0 }]) {
    assert.equal(applyEntry(newMatch(cfg()), { ...ok, ...bad }), false, JSON.stringify(bad));
  }
  assert.equal(applyEntry(m, null), false); assert.ok(applyEntry(m, ok));
  assert.equal(replay(cfg(), [ok, { ...ok, n: 1, s: 1 }]).ok, false);
});

test('Protokoll aus Firebase: Liste oder Objekt, nach einer Lücke ist Schluss', () => {
  assert.deepEqual(logOf(null), []); assert.deepEqual(logOf({ log: [1, 2] }), [1, 2]); assert.deepEqual(logOf({ log: { 0: 1, 2: 3 } }), [1]);
  assert.equal(entryKey({ k: 3, id: 0 }), entryKey({ k: 3, id: 0, x: 0, y: 0 }));
});

// Mindbreaker: beide Pläne stehen zusammen in einem Eintrag.
function rounds(c, seed, max = 14) {
  const rng = mulberry32(seed), m = newMatch(c), log = [];
  const some = (s) => [1, 2, 3, 4, 5].filter(() => rng() < 0.6).slice(0, c.mind).map((i) => { const a = rng() * 6.283, v = 300 + rng() * (V_MAX - 301); return { id: s * 5 + i, x: Math.trunc(Math.cos(a) * v), y: Math.trunc(Math.sin(a) * v) }; });
  for (let i = 0; i < max && m.phase !== 'over'; i++) { const e = { n: m.turns, s: 2, k: Math.floor(rng() * (c.turn || 30) * 110), a: packPlan(some(0)), b: packPlan(some(1)), h: stamp(m) }; assert.ok(applyEntry(m, e), `Runde ${i}`); log.push(e); settleBoard(m); }
  return { m, log };
}
test('Mindbreaker: Nachspielen ergibt bitgenau denselben Stand', () => {
  for (let s = 0; s < 12; s++) {
    const c = cfg({ mind: s % 2 ? 5 : 1, turn: s % 3 ? 30 : 0, rule: s % 4 ? 'g3' : 't3' }), { m, log } = rounds(c, s), r = replay(c, JSON.parse(JSON.stringify(log)));
    assert.ok(r.ok); settleBoard(r.m); assert.deepEqual(r.m, m, `Partie ${s}`);
  }
});
test('Mindbreaker: unpassende Pläne werden abgewiesen, leere sind erlaubt', () => {
  const c = cfg({ mind: 1, turn: 30 }), h = stamp(newMatch(c)), ok = { n: 0, s: 2, k: 100, a: '5,0,-900', b: '', h };
  assert.ok(applyEntry(newMatch(c), ok));
  for (const bad of [{ a: '6,0,-900' }, { a: '5,0,-900;4,0,-900' }, { a: '5,0,1e9' }, { a: '5,0' }, { b: 'x' }, { s: 0 }, { k: 9999 }, { h: '' }]) assert.equal(applyEntry(newMatch(c), { ...ok, ...bad }), false, JSON.stringify(bad));
  assert.equal(applyEntry(newMatch({ ...c, mind: 5 }), { ...ok, a: '5,0,-900;5,0,900' }), false, 'derselbe Korken doppelt');
});

// Schlägt dieser Test fehl, rechnen alte und neue App-Versionen verschieden: PROTO erhöhen, dann den Prüfwert anpassen.
test('Physik und Regeln unverändert, sonst PROTO erhöhen', () => {
  const all = Array.from({ length: 6 }, (_, s) => stamp((s < 4 ? wild : rounds)(cfg({ forms: [FORMATIONS[s].id, FORMATIONS[5 - s].id], rule: s % 2 ? 't3' : 'g3', mind: s < 4 ? 0 : s === 4 ? 1 : 5 }), 90 + s).m)).join(' ');
  assert.equal(`${PROTO}: ${all}`, '1: 40.0.0.51e1043 40.0.0.3fc28ed1 40.0.0.15c9c0c5 40.0.0.80f7524b 14.0.0.a249dfc6 14.1.0.9dffd1bd');
});
