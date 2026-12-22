import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, plan, commit, tick, mayPlan, flick } from '../../js/match.js';
import { brainFor, choosePlan, mulberry32 } from '../../js/bot.js';
import { ruleById } from '../../js/config.js';
import { worldHash, DT } from '../../js/physics.js';
const mind = (n = 1, o = {}) => createMatch({ rule: ruleById('g2'), turnSeconds: 30, mind: n, ...o });
const until = (m, fn, ev = []) => { for (let i = 0; i < 8000 && !fn(m); i++) tick(m, ev); assert.ok(fn(m), 'nie erreicht'); return ev; };

test('beide planen gleichzeitig, geschossen wird erst, wenn beide fertig sind', () => {
  const m = mind(); assert.equal(m.phase, 'plan'); assert.ok(mayPlan(m, 0) && mayPlan(m, 1)); assert.equal(flick(m, 1, 0, -500), false);
  const h = worldHash(m.world);
  assert.ok(plan(m, 0, 5, 0, -900)); assert.ok(plan(m, 1, 10, 0, 900)); assert.ok(commit(m, 0));
  assert.equal(worldHash(m.world), h, 'vor dem Aufdecken bewegt sich nichts');
  assert.equal(plan(m, 0, 5, 0, -100), false, 'fertig ist fertig'); assert.equal(commit(m, 0), false);
  const ev = []; assert.ok(commit(m, 1, ev)); assert.equal(ev[0].type, 'reveal');
  assert.deepEqual([m.world.bodies[5].vy, m.world.bodies[10].vy], [-900, 900]); assert.deepEqual(m.shots, [1, 1]);
  until(m, (x) => x.phase === 'plan'); assert.equal(m.turns, 1); assert.deepEqual([m.plans, m.done], [[[], []], [false, false]]);
});

test('ein Korken: neuer Plan ersetzt den alten; alle Korken: jeder einzeln, löschbar; fremde nie', () => {
  const a = mind(1); plan(a, 0, 5, 0, -900); plan(a, 0, 2, 100, 0); assert.deepEqual(a.plans[0], [{ id: 2, x: 100, y: 0 }]);
  const b = mind(5); for (const id of [1, 2, 3, 4, 5]) plan(b, 0, id, id, -900); plan(b, 0, 3, 50, 50);
  assert.equal(b.plans[0].length, 5); plan(b, 0, 4, 0, 0); assert.deepEqual(b.plans[0].map((p) => p.id).sort(), [1, 2, 3, 5]);
  assert.equal(plan(b, 0, 6, 0, 100), false); assert.equal(plan(b, 0, 0, 0, 100), false);
  plan(b, 0, 1, 9e9, -9e9); const p = b.plans[0].find((x) => x.id === 1); assert.ok(Math.hypot(p.x, p.y) <= 1780);
});

test('Zeit abgelaufen: aufgedeckt wird, was geplant ist, auch nichts', () => {
  const m = mind(5); plan(m, 1, 10, 0, 700);
  const ev = until(m, (x) => x.phase === 'roll'); assert.deepEqual(ev.map((e) => e.type), ['reveal']); assert.deepEqual(m.shots, [0, 1]);
  until(m, (x) => x.phase === 'plan'); until(m, (x) => x.phase === 'roll'); until(m, (x) => x.phase === 'plan'); assert.equal(m.turns, 2);
});

test('an einem Gerät: erst unten, dann oben, jeder mit voller Zeit', () => {
  const m = mind(1, { seq: true }); assert.equal(m.turn, 0); assert.equal(plan(m, 1, 6, 0, 500), false);
  for (let i = 0; i < 1000; i++) tick(m);
  plan(m, 0, 5, 0, -500); const ev = []; commit(m, 0, ev); assert.deepEqual(ev, [{ type: 'next', side: 1 }]); assert.equal(m.turnLeft, 30 / DT);
  plan(m, 1, 10, 0, 500); commit(m, 1); assert.equal(m.phase, 'roll');
});

test('Tor beendet die Runde, alle stehen wieder auf Anfang, Sieg wie immer', () => {
  const m = mind();
  for (let k = 1; k <= 2; k++) {
    const b = m.world.bodies; b.forEach((o, i) => { if (i) { o.x = 40; o.y = 100 + i * 85; } }); b[0].x = 350; b[0].y = 100; b[1].x = 350; b[1].y = 220;
    plan(m, 0, 1, 0, -900); commit(m, 0); commit(m, 1);
    until(m, (x) => x.phase === (k < 2 ? 'plan' : 'over')); assert.equal(m.score[0], k);
    if (k < 2) assert.equal(m.world.bodies[0].y, 550);
  }
  assert.equal(m.winner, 0);
});

test('Bot plant gültig, einer oder mehrere, stärker gewinnt', () => {
  let won = 0, many = 0;
  for (let s = 0; s < 12; s++) {
    const rng = mulberry32(s), n = s % 2 ? 5 : 1, m = mind(n), hi = s % 4 < 2 ? 0 : 1, brains = [0, 1].map((x) => brainFor(x === hi ? 0.6 : 0.05, rng));
    while (m.phase !== 'over' && m.turns < 80) {
      if (m.phase === 'plan') for (const x of [0, 1]) {
        const list = choosePlan(m.world, x, brains[x], n, rng); assert.ok(list.length >= 1 && list.length <= n); many = Math.max(many, list.length);
        for (const p of list) assert.ok(plan(m, x, p.id, p.vx, p.vy));
        commit(m, x);
      }
      tick(m);
    }
    if (m.winner === hi) won++;
  }
  assert.ok(won >= 9, `${won}/12`); assert.ok(many >= 3);
});
