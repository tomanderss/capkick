import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, flick, tick, kickoffBodies } from '../../js/match.js';
import { W, H, DT, R_DISC, R_BALL, V_MAX, BACK_Y, clearGoals, atRest } from '../../js/physics.js';
import { FORMATIONS, TEAMS, RULES, kitsFor, colorDistance, ruleById } from '../../js/config.js';

const run = (m, n, ev = []) => { for (let i = 0; i < n; i++) tick(m, ev); return ev; };
const until = (m, fn, max = 6000) => { const ev = []; while (!fn(m) && max-- > 0) tick(m, ev); assert.ok(max > 0, 'nie erreicht'); return ev; };
// Freie Bahn: Ball vor dem Tor, der Schütze direkt dahinter.
function openGoal(m, side) {
  const b = m.world.bodies, up = side === 0;
  b.forEach((o, i) => { if (i) { o.x = 40; o.y = 100 + i * 85; } });
  b[0].x = W / 2; b[0].y = up ? 100 : H - 100;
  const d = b[1 + side * 5]; d.x = W / 2; d.y = up ? 220 : H - 220;
  m.turn = side; m.phase = 'aim';
  return () => flick(m, d.id, 0, up ? -900 : 900);
}

test('Formationen: 5 Korken, eigene Hälfte, frei vom Mittelkreis, ohne Überlappung', () => {
  for (const f of FORMATIONS) {
    const b = kickoffBodies([f.id, f.id]);
    assert.equal(b.length, 11);
    for (const o of b.slice(1)) {
      assert.ok(o.side === 0 ? o.y > H / 2 : o.y < H / 2);
      assert.ok(Math.hypot(o.x - W / 2, o.y - H / 2) >= 112 + R_DISC - 2, `${f.id} steht im Kreis`);
      assert.ok(o.x >= R_DISC && o.x <= W - R_DISC);
    }
    for (let i = 0; i < 11; i++) for (let j = i + 1; j < 11; j++) assert.ok(Math.hypot(b[i].x - b[j].x, b[i].y - b[j].y) > b[i].r + b[j].r);
  }
});

test('Teams sind auf dem Feld immer zu unterscheiden, auch gegen sich selbst', () => {
  for (const a of TEAMS) for (const b of TEAMS) { const [x, y] = kitsFor(a.id, b.id); assert.ok(colorDistance(x.base, y.base) >= 190, `${a.id}/${b.id}`); }
});

test('nur der eigene Korken, nur wenn man dran ist, nie schneller als erlaubt', () => {
  const m = createMatch({ rule: ruleById('g2') });
  assert.equal(flick(m, 6, 0, 500), false);
  assert.equal(flick(m, 0, 0, 500), false);
  assert.equal(flick(m, 1, 0, 0), false);
  assert.equal(flick(m, 1, NaN, 5), false);
  assert.equal(flick(m, 1, 9000, -9000), true);
  const b = m.world.bodies[1];
  assert.ok(Math.hypot(b.vx, b.vy) <= V_MAX && Number.isInteger(b.vx));
  assert.equal(flick(m, 2, 0, -500), false);
});

test('Zug wechselt nach dem Ausrollen und nach Ablauf der Zeit', () => {
  const m = createMatch({ rule: ruleById('g2'), turnSeconds: 15 });
  run(m, Math.round(14.9 / DT)); assert.equal(m.turn, 0);
  const ev = run(m, Math.round(0.2 / DT));
  assert.deepEqual(ev.map((e) => e.type), ['timeout', 'turn']); assert.equal(m.turn, 1);
  flick(m, 6, 300, 0); until(m, (x) => x.phase === 'aim'); assert.equal(m.turn, 0);
  const free = createMatch({ rule: ruleById('g2'), turnSeconds: 0 });
  run(free, Math.round(100 / DT)); assert.equal(free.turn, 0);
});

test('Tor zählt, wer es kassiert stößt an, beim Ziel ist Schluss', () => {
  for (const side of [0, 1]) {
    const m = createMatch({ rule: ruleById('g2'), kickoff: side });
    openGoal(m, side)();
    until(m, (x) => x.phase === 'aim');
    assert.equal(m.score[side], 1); assert.equal(m.turn, 1 - side);
    assert.equal(m.world.bodies[0].y, H / 2);
    openGoal(m, side)();
    const ev = until(m, (x) => x.phase === 'over');
    assert.equal(m.winner, side); assert.equal(ev.filter((e) => e.type === 'over').length, 1);
    run(m, 500); assert.equal(m.score[side], 2);
  }
});

test('Eigentor zählt für den Gegner', () => {
  const m = createMatch({ rule: ruleById('g1') });
  openGoal(m, 1); m.turn = 0;
  const d = m.world.bodies[1]; m.world.bodies[6].x = 660; d.x = W / 2; d.y = H - 220;
  flick(m, 1, 0, 900); until(m, (x) => x.phase === 'over'); assert.equal(m.winner, 1);
});

test('3 Minuten: Uhr läuft nur beim Zielen, letzter Schuss, bei Gleichstand nächstes Tor', () => {
  const m = createMatch({ rule: ruleById('t3'), turnSeconds: 0 });
  const full = m.clockLeft;
  flick(m, 1, 200, 0); run(m, 10); assert.equal(m.clockLeft, full);
  until(m, (x) => x.phase === 'aim');
  const ev = run(m, full + 5);
  assert.ok(ev.some((e) => e.type === 'lastShot')); assert.equal(m.phase, 'aim');
  flick(m, 6, 200, 0);
  assert.ok(until(m, (x) => x.phase === 'aim').some((e) => e.type === 'golden'));
  openGoal(m, 1)(); until(m, (x) => x.phase === 'over'); assert.equal(m.winner, 1);
});

test('3 Minuten: Führung nach dem letzten Schuss gewinnt', () => {
  const m = createMatch({ rule: ruleById('t3'), turnSeconds: 15 });
  m.score = [1, 0]; m.clockLeft = 3; run(m, 5); assert.equal(m.lastShot, true);
  until(m, (x) => x.phase === 'over'); assert.equal(m.winner, 0);
  assert.equal(RULES.filter((r) => !r.liga).length, 4); assert.ok(R_BALL < R_DISC);
});

test('Korken im Tor kommen nach dem Zug auf die dritte Rasenbahn davor, seitlich wie sie lagen', () => {
  for (const [side, id] of [[0, 1], [1, 6]]) for (const top of [true, false]) {
    const spot = {};
    for (const x of [263, 350, 437]) {
      const m = createMatch({ rule: ruleById('g2'), kickoff: side }), b = m.world.bodies;
      b.forEach((o, i) => { if (i) { o.x = 40; o.y = 100 + i * 85; } else { o.x = 640; o.y = 550; } });
      const d = b[id]; d.x = x; d.y = top ? 60 : H - 60;
      flick(m, id, 0, top ? -500 : 500);
      const ev = until(m, (o) => o.phase === 'aim'), e = ev.find((o) => o.type === 'back');
      assert.ok(e && e.id === id, 'kommt zurück'); assert.ok(ev.indexOf(e) < ev.findIndex((o) => o.type === 'turn'), 'noch vor dem nächsten Zug');
      assert.ok(Math.abs((top ? d.y : H - d.y) - BACK_Y) < H / 20, `Höhe ${d.y}`); spot[x] = d.x;
    }
    assert.ok(spot[263] < 227 && spot[437] > 473 && Math.abs(spot[350] - 350) < 5, JSON.stringify(spot));
  }
});

test('zurückgesetzt wird nur auf freie Plätze, auch bei vollem Tor; wer vor der Linie liegt, bleibt', () => {
  const m = createMatch({ rule: ruleById('g2') }), b = m.world.bodies;
  b[0].x = 350; b[0].y = 275;
  [[263, -20], [337, -22], [411, -21], [300, 30], [380, 32]].forEach(([x, y], i) => { b[1 + i].x = x; b[1 + i].y = y; });
  [[160, 275], [240, 275], [420, 275], [500, 275], [350, R_DISC]].forEach(([x, y], i) => { b[6 + i].x = x; b[6 + i].y = y; });
  const ev = clearGoals(m.world);
  assert.deepEqual(ev.map((e) => e.id), [1, 2, 3, 4, 5]); assert.deepEqual([b[10].x, b[10].y], [350, R_DISC]);
  for (const o of b) assert.ok(o.y >= o.r && o.x >= o.r && o.x <= W - o.r);
  for (let i = 0; i < 11; i++) for (let j = i + 1; j < 11; j++) assert.ok(Math.hypot(b[i].x - b[j].x, b[i].y - b[j].y) >= b[i].r + b[j].r, `${i}/${j}`);
  assert.ok(atRest(m.world)); assert.equal(clearGoals(m.world).length, 0);
});
