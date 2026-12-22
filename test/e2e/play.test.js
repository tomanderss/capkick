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

test('„Eigentor!“ und „Tor!“ stehen auf jedem Bildschirm ganz und mittig', async () => {
  const words = [];
  for (const locale of ['de-DE', 'en-US']) for (const [width, height] of [[320, 568], [390, 844], [430, 932], [820, 1180]]) for (const own of [true, false]) {
    const p = await app.open({ width, height, locale }); await begin(p, 'duo');
    await match(p, (m, o) => { const b = m.world.bodies; b.forEach((d, i) => { if (i) { d.x = 40; d.y = 100 + i * 85; } }); b[0].x = b[1].x = 350; b[0].y = o ? 1000 : 100; b[1].y = o ? 880 : 220; m.turn = 0; }, own);
    await pull(p, 1, 0, own ? -100 : 100); await p.waitForSelector('.banner.big'); await p.waitForTimeout(400);
    const r = await p.evaluate(() => { const el = document.querySelector('.banner'), q = document.createRange(); q.selectNodeContents(el); const b = q.getBoundingClientRect(), s = parseFloat(getComputedStyle(el).webkitTextStrokeWidth) / 2; return { text: el.textContent, left: b.left - s, right: innerWidth - b.right - s, size: parseFloat(getComputedStyle(el).fontSize), high: b.height }; });
    const at = `${r.text} ${width}: ${JSON.stringify(r)}`; words.push(r.text);
    assert.ok(r.left >= 4 && r.right >= 4, at); assert.ok(Math.abs(r.left - r.right) <= 2, at); assert.ok(r.high < r.size * 1.6, `eine Zeile: ${at}`); assert.ok(r.size >= 38, at);
    await p.context().close();
  }
  assert.deepEqual([...new Set(words)], ['Eigentor!', 'Tor!', 'Own goal!', 'Goal!']);
});
