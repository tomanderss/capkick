import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { boot, begin, match, pull, openGoal } from './helpers.js';
let app; before(async () => { app = await boot(8131); }); after(() => app.close());

test('ziehen und loslassen schießt, danach zielt der Bot von selbst', async () => {
  const p = await app.open(); await begin(p);
  await pull(p, 5, 10, 150);
  assert.equal(await match(p, (m) => m.shots[0]), 1);
  await p.waitForFunction(() => window.__ck.g.m.shots[1] === 1, null, { timeout: 15000 });
  await p.waitForFunction(() => window.__ck.g.m.phase === 'aim' && window.__ck.g.m.turn === 0, null, { timeout: 15000 });
  assert.match(await p.textContent('.panel.bottom .status'), /Du bist dran · \d+/);
  assert.deepEqual(p.errors, []);
});

test('Abbrechen: zurück auf den Korken, zweiter Griff neben eigene Korken tut nichts', async () => {
  const p = await app.open(); await begin(p);
  await pull(p, 5, 0, 140, { release: false });
  await pull(p, 5, 0, 5);
  await pull(p, 6, 0, -140);
  assert.deepEqual(await match(p, (m) => [m.shots[0], m.phase]), [0, 'aim']);
});

test('Tor zählt, Bot stößt an, zweites Tor gewinnt 1 Kronkorken, Nochmal startet neu', async () => {
  const p = await app.open(); await begin(p);
  await openGoal(p, 0); await pull(p, 1, 0, 150);
  await p.waitForSelector('.banner.big.show');
  assert.equal(await p.textContent('.banner'), 'Tor!');
  await p.waitForFunction(() => window.__ck.g.m.turn === 1 && window.__ck.g.m.phase === 'aim' && window.__ck.g.wait <= 0);
  assert.equal(await p.textContent('.panel.bottom .score'), '1');
  await openGoal(p, 0); await pull(p, 1, 0, 150);
  await p.waitForSelector('.result');
  assert.match(await p.textContent('.result'), /Gewonnen!.*2:0.*\+1.*1 Kronkorken/s);
  await p.click('.result [data-do=start]');
  await p.waitForFunction(() => window.__ck.g.m.score[0] === 0 && window.__ck.g.wait <= 0);
  assert.equal(await p.locator('.result').count(), 0);
  assert.deepEqual(p.errors, []);
});

test('zu zweit: beide Seiten spielen, nur wer dran ist', async () => {
  const p = await app.open(); await begin(p, 'duo');
  const first = await match(p, (m) => m.turn);
  await pull(p, first ? 5 : 10, 0, 120); assert.deepEqual(await match(p, (m) => m.shots), [0, 0]);
  await openGoal(p, 1); await pull(p, 6, 0, -150);
  await p.waitForFunction(() => window.__ck.g.m.score[1] === 1);
  assert.ok(await p.locator('.panel.top.flip').count());
});

test('Zeit abgelaufen gibt den Zug ab, Pause hält alles an', async () => {
  const p = await app.open({ settings: { turn: 10 } }); await begin(p, 'duo');
  const side = await match(p, (m) => m.turn);
  await p.click('.pause'); const a = await match(p, (m) => m.turnLeft);
  await p.waitForTimeout(400); assert.equal(await match(p, (m) => m.turnLeft), a);
  await p.click('[data-do=resume]');
  await match(p, (m) => { m.turnLeft = 20; });
  await p.waitForFunction((s) => window.__ck.g.m.turn !== s, side);
  assert.equal(await p.textContent('.banner'), 'Zeit abgelaufen');
});
