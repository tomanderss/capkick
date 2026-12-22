import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, flick, tick } from '../../js/match.js';
import { chooseShot, mulberry32, simulate } from '../../js/bot.js';
import { FORMATIONS } from '../../js/config.js';

function game(a, b, seed) {
  const rng = mulberry32(seed), n = FORMATIONS.length;
  const m = createMatch({ rule: { type: 'goals', target: 2 }, formations: [FORMATIONS[seed % n].id, FORMATIONS[(seed + 3) % n].id], kickoff: seed % 2 });
  for (let i = 0; m.phase !== 'over' && m.turns < 160 && i < 200000; i++) {
    if (m.phase === 'aim') { const s = chooseShot(m.world, m.turn, m.turn ? b : a, rng); assert.ok(flick(m, s.id, s.vx, s.vy)); }
    tick(m);
  }
  return m;
}
const wins = (a, b, n) => { let w = 0; for (let i = 0; i < n; i++) { const swap = i % 4 > 1; const m = game(swap ? b : a, swap ? a : b, 700 + i); if (m.winner === (swap ? 1 : 0)) w++; } return w; };

test('Schwer schlägt Mittel, Mittel schlägt Leicht', () => {
  const hm = wins('hard', 'medium', 16), me = wins('medium', 'easy', 16);
  assert.ok(hm >= 10, `Schwer gewinnt nur ${hm}/16`); assert.ok(me >= 11, `Mittel gewinnt nur ${me}/16`);
});

test('Schwer verwandelt eine freie Chance', () => {
  let hit = 0;
  for (let s = 0; s < 10; s++) {
    const m = createMatch({ rule: { type: 'goals', target: 1 } }), b = m.world.bodies;
    b.forEach((o, i) => { if (i) { o.x = 40; o.y = 100 + i * 85; } });
    b[0].x = 420; b[0].y = 330; b[1].x = 460; b[1].y = 520;
    const c = chooseShot(m.world, 0, 'hard', mulberry32(s));
    const v = Math.hypot(c.vx, c.vy);
    if (simulate(m.world, { id: c.id, ang: Math.atan2(c.vy, c.vx), p: v / 1780 }).goal === 0) hit++;
  }
  assert.ok(hit >= 9, `${hit}/10`);
});
