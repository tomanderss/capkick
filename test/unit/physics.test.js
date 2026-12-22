import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { W, H, DEPTH, GX0, GX1, R_BALL, R_DISC, V_MAX, DT, makeBody, makeWorld, cloneWorld, step, atRest, worldHash } from '../../js/physics.js';
import { kickoffBodies } from '../../js/match.js';
import { FORMATIONS } from '../../js/config.js';
import { mulberry32 } from '../../js/bot.js';

const energy = (w) => w.bodies.reduce((s, b) => s + 0.5 * b.m * (b.vx ** 2 + b.vy ** 2) + 0.25 * b.m * b.r ** 2 * b.w ** 2, 0);
const settle = (w, each) => { let n = 0; while (!atRest(w) && n++ < 2400) { step(w); each?.(w); } return n; };
const scramble = (seed) => {
  const rng = mulberry32(seed), w = makeWorld(kickoffBodies([FORMATIONS[seed % 6].id, FORMATIONS[(seed >> 3) % 6].id]));
  const b = w.bodies[1 + Math.floor(rng() * 10)];
  const tx = w.bodies[0].x - b.x + (rng() - 0.5) * 120, ty = w.bodies[0].y - b.y, l = Math.sqrt(tx * tx + ty * ty);
  const v = V_MAX * (0.4 + 0.6 * rng());
  b.vx = Math.round((tx / l) * v); b.vy = Math.round((ty / l) * v);
  return w;
};

test('nur Rechenarten, die jeder Browser gleich rundet', () => {
  const src = readFileSync(new URL('../../js/physics.js', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '');
  const used = new Set([...src.matchAll(/Math\.(\w+)/g)].map((m) => m[1]));
  assert.deepEqual([...used].filter((f) => !['sqrt', 'max', 'imul'].includes(f)), []);
  assert.ok(!/Date|performance|\*\*/.test(src));
});

test('derselbe Schuss ergibt bitgenau dasselbe Brett', () => {
  for (let s = 0; s < 40; s++) {
    const a = scramble(s), b = cloneWorld(a);
    settle(a); settle(b);
    assert.equal(worldHash(a), worldHash(b));
  }
});

test('Energie wächst nie, alles bleibt auf dem Feld, nichts überlappt, alles kommt zur Ruhe', () => {
  for (let s = 0; s < 260; s++) {
    const w = scramble(s);
    let last = energy(w);
    const n = settle(w, () => {
      const e = energy(w);
      assert.ok(e <= last * 1.000001 + 1e-6, `Seed ${s}: ${last} -> ${e}`);
      last = e;
      for (const b of w.bodies) {
        assert.ok(b.x >= b.r - 0.01 && b.x <= W - b.r + 0.01 && b.y >= b.r - DEPTH - 0.01 && b.y <= H + DEPTH - b.r + 0.01, `Seed ${s}: raus`);
        if (b.y < b.r - 0.6 || b.y > H - b.r + 0.6) assert.ok(b.x > GX0 - 1 && b.x < GX1 + 1, `Seed ${s}: hinter der Bande`);
      }
    });
    assert.ok(n * DT < 12, `Seed ${s}: ${n * DT}s`);
    for (let i = 0; i < 11; i++) for (let j = i + 1; j < 11; j++) {
      const a = w.bodies[i], b = w.bodies[j];
      assert.ok(Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2) > a.r + b.r - 0.6, `Seed ${s}: ${i}/${j} überlappen`);
    }
  }
});

test('gerader Stoß schickt den Ball gerade weg und schneller als den Korken', () => {
  const w = makeWorld([makeBody(0, -1, 350, 700), makeBody(1, 0, 350, 900)]);
  w.bodies[1].vy = -900;
  while (w.bodies[0].vy === 0) step(w);
  const [ball, disc] = w.bodies;
  assert.ok(Math.abs(ball.x - 350) < 1e-9 && ball.vy < disc.vy && disc.vy < 0);
});

test('voller Schuss reicht etwa eine Feldlänge, halber etwa ein Drittel', () => {
  const run = (p) => { const w = makeWorld([makeBody(0, -1, 60, 60), makeBody(1, 0, 600, 20000)]); let d = 0; w.bodies[1].y = 1050; w.bodies[1].vy = -V_MAX * p; let y = 1050; while (!atRest(w)) { step(w); d += Math.abs(w.bodies[1].y - y); y = w.bodies[1].y; } return d; };
  assert.ok(run(0.5) > 260 && run(0.5) < 420, String(run(0.5)));
  assert.ok(run(1) > 1000, String(run(1)));
});

test('Tor zählt erst, wenn der ganze Ball hinter der Linie ist', () => {
  const at = (y) => { const w = makeWorld([makeBody(0, -1, 350, y)]); step(w); return w.goal; };
  assert.equal(at(0), -1); assert.equal(at(-R_BALL + 0.1), -1); assert.equal(at(-R_BALL - 0.1), 0);
  assert.equal(at(H + R_BALL - 0.1), -1); assert.equal(at(H + R_BALL + 0.1), 1);
});

test('Ball neben dem Tor prallt ab, Ball ins Tor bleibt drin', () => {
  const shot = (x) => { const w = makeWorld([makeBody(0, -1, x, 200)]); w.bodies[0].vy = -1500; settle(w); return w; };
  assert.equal(shot(120).goal, -1); assert.ok(shot(120).bodies[0].y > R_BALL);
  assert.equal(shot(350).goal, 0); assert.ok(shot(350).bodies[0].y < 0);
  assert.equal(R_DISC, 2 * R_BALL);
});
