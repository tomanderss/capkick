// Zwei echte Browser gegen den Firebase-Emulator: npm run test:online
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { boot, match, pull } from '../e2e/helpers.js';
const PORT = 8141 + (process.pid % 500);      // mehrere Läufe nebeneinander möglich
let app; before(async () => { app = await boot(PORT); }); after(() => app.close());

const caps = (p) => p.evaluate(() => String(window.__ck.career.caps));
const seated = (p) => p.evaluate(() => window.__ck.career.net);
const quiet = (p) => assert.deepEqual(p.errors.filter((e) => !/permission_denied|PERMISSION/i.test(e)), []);
const host = async (o = {}) => {
  const p = await app.open({ career: { caps: '100', max: 3 }, ...o, settings: { name: 'Anna', table: 5, ...o.settings } });
  await p.click('[data-do=online]'); await p.click('[data-do=table]'); await p.click('[data-do=openRoom]');
  await p.waitForSelector('.ticket output'); return [p, (await p.textContent('.ticket output')).replace(/\D/g, '')];
};
const guest = async (code, o = {}) => {
  const p = await app.open({ career: { caps: '100', max: 3 }, ...o, settings: { name: 'Ben', teams: ['pine', 'bolt'], ...o.settings } });
  await p.click('[data-do=online]'); await p.click('[data-do=codeSheet]'); await p.fill('#code', code); await p.click('[data-do=join]'); return p;
};
const live = (p) => p.waitForFunction(() => window.__ck.ng && window.__ck.g?.wait <= 0);
const pair = async (o = {}) => { const [a, code] = await host(o); const b = await guest(code, { settings: o.guest }); await b.click('[data-do=sit]'); await Promise.all([live(a), live(b)]); return [a, b, code]; };
const stamp = (p) => p.evaluate(() => { const { m, n } = window.__ck.ng; return JSON.stringify([n, m.turns, m.turn, m.score, m.phase, m.world.bodies.map((b) => [b.x, b.y])]); });
const settled = (p, n) => p.waitForFunction((k) => { const x = window.__ck.ng; return x && x.n >= k && x.m.turns >= k && ['aim', 'plan'].includes(x.m.phase); }, n, { timeout: 25000 });
const turnOf = async (a, b) => ((await match(a, (m) => m.turn)) === 0 ? [a, b, 0] : [b, a, 1]);
// Aus Sicht des Spielers immer nach oben schießen: beim Gast ist das Feld gedreht.
const shot = async (p, side, dx = 0, dy = 120, i = 5) => { const id = side * 5 + i; await (side ? pull1(p, id, dx, dy) : pull(p, id, dx, dy)); };
async function pull1(page, id, dx, dy) {
  const q = await page.evaluate((i) => { const { renderer: r, g } = window.__ck, b = g.m.world.bodies.find((o) => o.id === i), c = r.canvas.getBoundingClientRect(); return { x: c.left + r.view.ox + (720 - b.x) * r.view.s, y: c.top + r.view.oy + (1100 - b.y) * r.view.s, s: r.view.s }; }, id);
  await page.mouse.move(q.x, q.y); await page.mouse.down(); await page.mouse.move(q.x + dx * q.s, q.y + dy * q.s, { steps: 4 }); await page.mouse.up();
}

test('Raum, Code, Einsatz auf dem Tisch, vier Züge: beide Geräte haben bitgenau denselben Stand', async () => {
  const [a, b] = await pair();
  assert.deepEqual([await caps(a), await caps(b)], ['50', '50']);
  assert.match(await a.textContent('.panel.top .who b'), /Ben/); assert.match(await b.textContent('.panel.top .who b'), /Anna/);
  assert.equal(await b.evaluate(() => document.querySelector('.panel.bottom').dataset.side), '1', 'der Gast spielt bei sich unten');
  for (let n = 0; n < 4; n++) {
    const [x, y, s] = await turnOf(a, b); await shot(y, 1 - s); assert.equal(await match(y, (m) => m.phase), 'aim', 'nicht dran');
    await shot(x, s, 20 - n * 12, 90 + n * 20); await Promise.all([settled(a, n + 1), settled(b, n + 1)]);
    assert.equal(await stamp(a), await stamp(b), `Zug ${n + 1}`);
  }
  quiet(a); quiet(b);
});

test('Neuladen mitten in der Partie: zurück im gleichen Stand, danach geht es weiter', async () => {
  const [a, b] = await pair(); const [x, y, s] = await turnOf(a, b); await shot(x, s); await Promise.all([settled(a, 1), settled(b, 1)]);
  await y.reload(); assert.match(await y.textContent('[data-do=online]'), /Partie läuft/); await y.click('[data-do=online]'); await live(y); await settled(y, 1);
  assert.equal(await stamp(a), await stamp(b)); assert.equal(await caps(y), '50', 'kein zweiter Einsatz');
  await shot(y, 1 - s); await Promise.all([settled(a, 2), settled(b, 2)]); assert.equal(await stamp(a), await stamp(b)); quiet(a); quiet(b);
});

test('Aufgeben: Einsatz wechselt, Revanche zahlt neu, der andere stößt an, Verlassen gibt den Einsatz zurück', async () => {
  const [a, b] = await pair(); const ko = await match(a, (m) => m.turn);
  await a.click('.pause'); await a.click('[data-do=giveUp]'); await Promise.all([a, b].map((p) => p.waitForSelector('.sheet.result')));
  assert.deepEqual([await caps(a), await caps(b)], ['50', '150']); assert.match(await b.textContent('.result'), /Gewonnen!.*Anna hat aufgegeben/s);
  assert.equal(await seated(a), null);
  await a.click('[data-do=again]'); assert.match(await a.textContent('.result'), /Warte auf Ben/); await b.click('[data-do=again]'); await Promise.all([a, b].map((p) => p.waitForFunction(() => window.__ck.ng?.k === 2 && window.__ck.g.wait <= 0)));
  assert.equal(await match(a, (m) => m.turn), 1 - ko); assert.deepEqual([await caps(a), await caps(b)], ['0', '100']);
  await b.click('.pause'); await b.click('[data-do=giveUp]'); await Promise.all([a, b].map((p) => p.waitForSelector('.sheet.result'))); assert.deepEqual([await caps(a), await caps(b)], ['100', '100']);
  await a.click('[data-do=again]'); await b.click('[data-do=leaveRoom]'); await a.waitForFunction(() => /gegangen/.test(document.querySelector('.result')?.textContent));
  await a.click('[data-do=leaveRoom]'); await a.waitForSelector('.home'); assert.equal(await caps(a), '100'); assert.equal(await seated(a), null); quiet(a); quiet(b);
});

test('Zeit abgelaufen: der andere ist dran, auf beiden Geräten gleich', async () => {
  const [a, b] = await pair({ settings: { turn: 10 } }); await Promise.all([settled(a, 1), settled(b, 1)]);
  assert.equal(await stamp(a), await stamp(b)); assert.deepEqual(await match(a, (m) => m.shots), [0, 0]); quiet(a); quiet(b);
});

test('Mindbreaker: Pläne bleiben verdeckt, bis beide fertig sind, dann gleiche Runde', async () => {
  const [a, b, code] = await pair({ settings: { variant: 'mind', moves: 5, plan: 30 } });
  await shot(a, 0); await shot(a, 0, 40, 80, 3); await a.click('[data-do=commit]'); await b.waitForFunction(() => /Fertig/.test(document.querySelector('.panel.top .status').textContent));
  const spy = await b.evaluate(async (c) => { const net = await import('./js/net.js'); try { return await net.readPlans(c, 1, 0); } catch (e) { return e.kind; } }, code); assert.equal(spy, 'rules', 'der Server verrät den Plan nicht');
  assert.deepEqual(await match(b, (m) => m.plans[0]), []);
  await shot(b, 1); await b.click('[data-do=commit]'); await Promise.all([a, b].map((p) => p.waitForFunction(() => window.__ck.g.m.shots[0] === 2, null, { timeout: 8000 })));
  await Promise.all([settled(a, 1), settled(b, 1)]); assert.equal(await stamp(a), await stamp(b)); quiet(a); quiet(b);
});

test('Verbindung weg: Countdown beim anderen, nach 60 Sekunden gewonnen', async () => {
  const [a, b] = await pair(); await b.context().close();
  await a.waitForFunction(() => /Weg · \d+ s/.test(document.querySelector('.panel.top .status').textContent), null, { timeout: 8000 });
  await a.waitForSelector('.sheet.result', { timeout: 75000 }); assert.match(await a.textContent('.result'), /Gewonnen!.*60 Sekunden weg/s); assert.equal(await caps(a), '150');
});

test('Lobby: Verlassen gibt den Einsatz zurück, voller, fehlender und zu teurer Raum werden erklärt', async () => {
  const [a, code] = await host(); assert.equal(await caps(a), '50');
  const poor = await guest(code, { career: { caps: '3', max: 1 } }); await poor.waitForSelector('.facts'); assert.match(await poor.textContent('.card'), /Zu wenig Kronkorken/); assert.equal(await poor.$('[data-do=sit]'), null);
  await a.click('.lobby header button'); await a.waitForSelector('.home'); assert.equal(await caps(a), '100');
  const late = await guest(code); await late.waitForFunction(() => /nicht mehr/.test(document.querySelector('.card')?.textContent)); assert.equal(await caps(late), '100');
  const [c, , code2] = await pair(); const third = await guest(code2); await third.waitForFunction(() => /schon voll/.test(document.querySelector('.card')?.textContent)); quiet(c);
});

test('Einladungslink führt direkt in den Raum', async () => {
  const [a, code] = await host({ settings: { table: 1 } }); const p = await app.open({ settings: { name: 'Cleo' } });
  await p.goto(`http://localhost:${PORT}/?raum=${code}`); assert.match(await p.textContent('.start'), new RegExp(code)); assert.equal(new URL(p.url()).search, '');
  await p.click('.start'); await p.click('[data-do=sit]'); await Promise.all([live(a), live(p)]); quiet(a); quiet(p);
});

test('Abgelehnte Meldung „Gegner ist weg“ bringt keinen Gewinn', async () => {
  const [a, b] = await pair();
  assert.equal(await a.evaluate(() => window.__ck.room.end(1, 'left')), false); await a.waitForTimeout(700);
  assert.equal(await caps(a), '50'); assert.equal(await a.$('.result'), null);
  const [x, , s] = await turnOf(a, b); await shot(x, s); await Promise.all([settled(a, 1), settled(b, 1)]); assert.equal(await stamp(a), await stamp(b));
});
