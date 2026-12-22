import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { boot, begin, match, pull, openGoal } from './helpers.js';
let app; before(async () => { app = await boot(8133); }); after(() => app.close());
const career = (p) => p.evaluate(() => ({ ...window.__ck.career, caps: String(window.__ck.career.caps), open: window.__ck.career.open?.n ?? 0 }));
const stored = (p) => p.evaluate(() => JSON.parse(localStorage.ck_career).caps);
const winNow = async (p) => { await p.evaluate(() => { window.__ck.g.m.score[0] = 1; }); await openGoal(p, 0); await pull(p, 1, 0, 150); await p.waitForSelector('.result'); };

test('Neuling: nur Liga 1 offen, fünfter Sieg macht Liga 2 frei', async () => {
  const p = await app.open({ career: { caps: '4', max: 1 } });
  await p.click('[data-do=ladder]');
  assert.equal(await p.locator('.rung:not(.shut)').count(), 1);
  assert.match(await p.textContent('.start'), /Anstoß.*Sieg \+1/s);
  await p.click('[data-do=home]'); await begin(p); await winNow(p);
  assert.match(await p.textContent('.result'), /Liga 2 ist frei!/);
  await p.click('.result [data-do=ladder]');
  assert.equal(await p.getAttribute('.rung[aria-checked=true]', 'data-v'), '2');
  assert.match(await p.textContent('.start'), /Einsatz 5/);
  assert.deepEqual(p.errors, []);
});

test('Einsatz ist beim Anstoß weg, Neuladen setzt dieselbe Partie fort, Sieg zahlt aus', async () => {
  const p = await app.open({ career: { caps: '120', max: 5 } }); await begin(p);
  assert.deepEqual([(await career(p)).caps, await stored(p)], ['70', '70']);
  await match(p, (m) => { m.score = [1, 1]; });
  await pull(p, 5, 30, 90);
  const foe = await p.textContent('.panel.top b');
  await p.reload();
  assert.match(await p.textContent('.home'), /Partie läuft/);
  await p.click('[data-do=ladder]'); assert.match(await p.textContent('.start'), /Weiterspielen/);
  assert.ok(await p.isDisabled('.go [data-do=setup]'));
  await p.click('.start'); await p.waitForFunction(() => window.__ck.g?.wait <= 0);
  assert.deepEqual(await match(p, (m) => [m.score, m.shots[0]]), [[1, 1], 1]); assert.equal(await p.textContent('.panel.top b'), foe);
  assert.equal((await career(p)).caps, '70', 'kein zweiter Einsatz');
  await winNow(p);
  assert.match(await p.textContent('.result'), /\+50.*170 Kronkorken/s); assert.equal(await stored(p), '170');
  assert.equal((await career(p)).open, 0);
});

test('Aufgeben kostet den Einsatz, danach reicht es nur noch für eine tiefere Liga', async () => {
  const p = await app.open({ career: { caps: '60', max: 5 } });
  await p.click('[data-do=ladder]'); assert.equal(await p.getAttribute('.rung[aria-checked=true]', 'data-v'), '4', 'Vorschlag lässt Reserve');
  await p.click('.rung[data-v="5"]'); await p.click('.start'); await p.waitForFunction(() => window.__ck.g?.wait <= 0);
  await p.click('.pause'); assert.match(await p.textContent('[data-do=giveUp]'), /−50/);
  await p.click('[data-do=giveUp]');
  assert.match(await p.textContent('.result'), /Verloren.*−50.*10 Kronkorken/s);
  await p.click('.result [data-do=ladder]');
  assert.equal(await p.getAttribute('.rung[aria-checked=true]', 'data-v'), '2');
  await p.click('.rung[data-v="5"]'); assert.match(await p.textContent('.rung[data-v="5"]'), /Zu wenig/);
  assert.equal(await p.getAttribute('.rung[aria-checked=true]', 'data-v'), '2');
  await p.click('.rung[data-v="1"]'); assert.equal(await p.getAttribute('.rung[aria-checked=true]', 'data-v'), '1');
});

test('zu zweit kostet nichts und lässt die Ligen in Ruhe', async () => {
  const p = await app.open({ career: { caps: '60', max: 5 } }); await begin(p, 'duo');
  await match(p, (m) => { m.score[0] = 1; }); await openGoal(p, 0); await pull(p, 1, 0, 150); await p.waitForSelector('.result');
  const c = await career(p); assert.deepEqual([c.caps, c.games], ['60', 0]);
});

test('höhere Liga: 3 Tore, der Bot steht nach jedem Tor anders', async () => {
  const p = await app.open({ career: { caps: '99999', max: 12 } });
  await p.click('[data-do=ladder]'); assert.match(await p.textContent('.rung[data-v="12"]'), /Eckkneipe · 3 Tore/); assert.match(await p.textContent('.rung[data-v="10"]'), /2 Tore/);
  await p.click('.rung[data-v="12"]'); await p.click('.start'); await p.waitForFunction(() => window.__ck.g?.wait <= 0);
  const spots = () => match(p, (m) => m.world.bodies.slice(6).map((b) => [b.x, b.y]).join());
  const a = await spots(); await openGoal(p, 0); await pull(p, 1, 0, 150);
  await p.waitForFunction(() => window.__ck.g.m.score[0] === 1 && window.__ck.g.m.phase === 'aim' && window.__ck.g.wait <= 0);
  assert.notEqual(await spots(), a); assert.deepEqual(p.errors, []);
});

test('Korken im Tor kommt sofort zurück aufs Feld', async () => {
  const p = await app.open({ career: { caps: '0', max: 1 } }); await begin(p);
  await match(p, (m) => { const d = m.world.bodies[1]; m.world.bodies.slice(6).forEach((b, i) => { b.x = 40; b.y = 200 + i * 80; }); d.x = 280; d.y = 70; });
  await pull(p, 1, 0, 60);
  await p.waitForFunction(() => window.__ck.g.m.turn === 1);
  const d = await match(p, (m) => m.world.bodies[1]); assert.ok(d.y > 200 && d.x < 240, `${d.x}/${d.y}`);
  assert.deepEqual(p.errors, []);
});

test('Mindbreaker hat eigene Ligen: eigener Stand, eigene laufende Partie, gleiche Kronkorken', async () => {
  const p = await app.open({ career: { caps: '1000', max: 7 } }); await p.click('[data-do=variant][data-v=mind]'); await p.click('[data-do=ladder]');
  assert.match(await p.textContent('.ladder h1'), /Mindbreaker/); assert.equal(await p.locator('.rung:not(.shut)').count(), 1); assert.match(await p.textContent('.wallet'), /1\.000/); assert.match(await p.textContent('.promo'), /3 Siege in Folge/);
  await p.click('.start'); await p.waitForFunction(() => window.__ck.g?.wait <= 0); await p.click('.pause'); await p.click('.sheet [data-do=ladder]'); await p.click('[data-do=home]');
  assert.match(await p.textContent('.home [data-do=ladder]'), /Partie läuft/); await p.click('[data-do=variant][data-v=classic]'); assert.match(await p.textContent('.home [data-do=ladder]'), /1\.000/);
  await p.click('[data-do=ladder]'); assert.equal(await p.locator('.rung:not(.shut)').count(), 7); await p.reload();
  assert.deepEqual(await p.evaluate(() => [window.__ck.career.open, window.__ck.career.mind.open.n, window.__ck.career.mind.open.mind]), [null, 1, 1]); assert.deepEqual(p.errors, []);
});
