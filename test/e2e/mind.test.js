import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { boot, match, pull } from './helpers.js';
let app; before(async () => { app = await boot(8134); }); after(() => app.close());
const ready = (p) => p.waitForFunction(() => window.__ck.g?.wait <= 0);
const go = async (o, mode = 'bot') => { const p = await app.open(o); await p.click(mode === 'bot' ? '[data-do=ladder]' : '[data-do=setup][data-v=duo]'); await p.click('.start'); await ready(p); return p; };
const mind = (moves = 1, o = {}) => ({ settings: { variant: 'mind', moves, plan: 30, ...o } });

test('Umschalter auf der Startseite: Mindbreaker bleibt gewählt, Einstellungen passen dazu', async () => {
  const p = await app.open(); await p.click('[data-do=variant][data-v=mind]');
  await p.click('[data-do=setup][data-v=duo]');
  assert.deepEqual(await p.$$eval('.seg [aria-checked=true]', (e) => e.map((x) => `${x.dataset.k} ${x.dataset.v}`)), ['rule g2', 'moves 1', 'planTime 30']);
  await p.click('[data-k=moves][data-v="5"]'); await p.reload();
  assert.deepEqual(await p.evaluate(() => [window.__ck.settings.variant, window.__ck.settings.moves]), ['mind', 5]);
  await p.click('[data-do=howto]'); assert.match(await p.textContent('.card'), /gleichzeitig/);
});

test('gegen den Bot: planen, ändern, löschen, fertig, beide schießen im selben Moment', async () => {
  const p = await go(mind(1)); const btn = '.planbar.bottom button';
  assert.ok(await p.isDisabled(btn));
  await pull(p, 5, 0, 120); assert.equal(await match(p, (m) => m.phase), 'plan'); assert.ok(await p.isEnabled(btn));
  await pull(p, 3, 60, 60); assert.deepEqual(await match(p, (m) => m.plans[0].map((x) => x.id)), [3], 'nur ein Korken');
  await pull(p, 3, 0, 3); assert.ok(await p.isDisabled(btn), 'Antippen löscht');
  await pull(p, 5, 0, 130); await p.click(btn);
  await p.waitForFunction(() => window.__ck.g.shown?.length === 2, null, { timeout: 12000 });
  assert.deepEqual(await match(p, (m) => m.shots), [1, 1]);
  await p.waitForFunction(() => window.__ck.g.m.phase === 'plan' && window.__ck.g.m.turns === 1, null, { timeout: 20000 });
  assert.deepEqual(p.errors, []);
});

test('alle Korken: fünf Pfeile, laufende Planung übersteht das Neuladen', async () => {
  const p = await go({ ...mind(5), career: { caps: '100', max: 1, mind: { max: 4 } } });
  for (const id of [1, 2, 3, 4, 5]) await pull(p, id, 0, 40 + id * 10);
  assert.equal(await match(p, (m) => m.plans[0].length), 5);
  await p.reload(); await p.click('[data-do=ladder]'); await p.click('.start'); await ready(p);
  assert.equal(await match(p, (m) => m.plans[0].length), 5); assert.equal(await p.evaluate(() => String(window.__ck.career.caps)), '75');
  await p.click('.planbar.bottom button'); await p.waitForFunction(() => window.__ck.g.m.shots[0] === 5, null, { timeout: 12000 });
  assert.deepEqual(p.errors, []);
});

test('zu zweit: nacheinander verdeckt, danach zusammen', async () => {
  const p = await go(mind(1), 'duo');
  await pull(p, 10, 0, -100); assert.deepEqual(await match(p, (m) => m.plans[1]), [], 'oben ist noch nicht dran');
  await pull(p, 5, 0, 100); await p.click('.planbar.bottom button');
  assert.match(await p.textContent('.banner'), /wegschauen/); assert.match(await p.textContent('.panel.top .status'), /Plane/);
  await pull(p, 10, 0, -100); await p.click('.planbar.top button');
  assert.deepEqual(await match(p, (m) => [m.phase, m.shots]), ['roll', [1, 1]]);
  assert.deepEqual(p.errors, []);
});

test('Zeit abgelaufen deckt von selbst auf', async () => {
  const p = await go(mind(1)); await pull(p, 5, 0, 100); await match(p, (m) => { m.turnLeft = 10; });
  await p.waitForFunction(() => window.__ck.g.m.shots[0] === 1); assert.deepEqual(p.errors, []);
});
