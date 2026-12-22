import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, flick, tick } from '../../js/match.js';
import { brainFor, chooseShot, mulberry32, simulate } from '../../js/bot.js';
import { FORMATIONS } from '../../js/config.js';
import { ballOf } from '../../js/physics.js';

function game(a, b, seed) {
  const rng = mulberry32(seed), n = FORMATIONS.length, brains = [brainFor(a, rng), brainFor(b, rng)];
  const m = createMatch({ rule: { type: 'goals', target: 2 }, formations: [FORMATIONS[seed % n].id, FORMATIONS[(seed + 3) % n].id], kickoff: seed % 2 });
  for (let i = 0; m.phase !== 'over' && m.turns < 160 && i < 200000; i++) {
    if (m.phase === 'aim') { const s = chooseShot(m.world, m.turn, brains[m.turn], rng); assert.ok(flick(m, s.id, s.vx, s.vy)); }
    tick(m);
  }
  return m;
}
const wins = (a, b, n) => { let w = 0; for (let i = 0; i < n; i++) { const swap = i % 4 > 1; const m = game(swap ? b : a, swap ? a : b, 700 + i); if (m.winner === (swap ? 1 : 0)) w++; } return w; };

// Können 0 = Liga 1, 0.3 ≈ Liga 17, 0.6 ≈ Liga 33, 0.92 = Liga 50.
for (const [hi, lo] of [[0.3, 0], [0.6, 0.3], [0.92, 0.6]]) {
  test(`Können ${hi} schlägt ${lo} deutlich`, () => { const w = wins(hi, lo, 16); assert.ok(w >= 11, `nur ${w}/16`); });
}

test('auch der schwächste Bot will zum Ball und spielt nicht sinnlos', () => {
  let near = 0;
  for (let s = 0; s < 60; s++) {
    const rng = mulberry32(s), m = createMatch({ rule: { type: 'goals', target: 1 }, formations: ['diamond', FORMATIONS[s % 6].id] });
    const c = chooseShot(m.world, 0, brainFor(0, rng), rng);
    const w = simulate(m.world, { id: c.id, ang: Math.atan2(c.vy, c.vx), p: Math.hypot(c.vx, c.vy) / 1780 });
    if (Math.hypot(ballOf(w).x - 350, ballOf(w).y - 550) > 5) near++;
  }
  assert.ok(near >= 36, `trifft den Ball nur ${near}/60`);
});

test('aus derselben Lage zieht der Bot jedes Mal anders, auch der stärkste', () => {
  for (const skill of [0, 0.5, 1]) {
    const m = createMatch({ rule: { type: 'goals', target: 1 } }), rng = mulberry32(5), shots = new Set(), used = {};
    for (let i = 0; i < 30; i++) { const c = chooseShot(m.world, 0, brainFor(skill, rng), rng); shots.add(`${c.id} ${c.vx} ${c.vy}`); used[c.id] = (used[c.id] || 0) + 1; }
    assert.ok(shots.size >= 29, `Können ${skill}: nur ${shots.size} verschiedene Schüsse`);
    assert.ok(Object.keys(used).length >= 2 && Math.max(...Object.values(used)) <= 26, `Können ${skill}: immer derselbe Korken ${JSON.stringify(used)}`);
  }
});

test('wer den Bot unterbricht, bekommt trotzdem einen brauchbaren Schuss', async () => {
  const { think } = await import('../../js/bot.js');
  const m = createMatch({ rule: { type: 'goals', target: 1 } }), idea = think(m.world, 0, brainFor(1)).next().value;
  assert.ok(flick(m, idea.id, idea.vx, idea.vy));
});

test('ein starker Bot verwandelt eine freie Chance', () => {
  let hit = 0;
  for (let s = 0; s < 10; s++) {
    const m = createMatch({ rule: { type: 'goals', target: 1 } }), b = m.world.bodies;
    b.forEach((o, i) => { if (i) { o.x = 40; o.y = 100 + i * 85; } });
    b[0].x = 420; b[0].y = 330; b[1].x = 460; b[1].y = 520;
    const c = chooseShot(m.world, 0, brainFor(0.92, mulberry32(s)), mulberry32(s));
    const v = Math.hypot(c.vx, c.vy);
    if (simulate(m.world, { id: c.id, ang: Math.atan2(c.vy, c.vx), p: v / 1780 }).goal === 0) hit++;
  }
  assert.ok(hit >= 9, `${hit}/10`);
});
