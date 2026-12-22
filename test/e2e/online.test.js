// Online-Bildschirme ohne Server: Aufbau, Einladungslink, verständliche Fehler. Zwei Geräte: test/online/.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { boot } from './helpers.js';
let app; before(async () => { app = await boot(8135); }); after(() => app.close());
const cut = (p) => p.evaluate(() => [...document.querySelectorAll('h1, button, .tag, .wallet, .stakes b, .card h2')].filter((e) => e.getClientRects().length).filter((e) => { const r = e.getBoundingClientRect(); return r.left < -0.5 || r.right > innerWidth + 0.5 || r.top < -0.5 || r.bottom > innerHeight + 0.5 || e.scrollWidth > e.clientWidth + 1; }).map((e) => e.textContent.trim() || e.ariaLabel));

for (const [w, h] of [[320, 568], [360, 640], [390, 844], [768, 1024]]) test(`${w}×${h}: Online-Bildschirme passen`, async () => {
  for (const locale of ['de-DE', 'en-US']) {
    const p = await app.open({ width: w, height: h, locale, settings: { variant: 'mind', table: 40 }, career: { caps: '9'.repeat(30), max: 30 } });
    await p.click('[data-do=online]'); assert.deepEqual(await cut(p), [], `Online ${locale}`);
    await p.click('[data-do=codeSheet]'); assert.deepEqual(await cut(p), [], `Code ${locale}`); await p.click('[data-do=close]');
    await p.click('[data-do=table]'); assert.deepEqual(await cut(p), [], `Tisch ${locale}`);
    assert.deepEqual(p.errors, []); await p.context().close();
  }
});

test('Name bleibt gespeichert, Einsatz nur so hoch wie der Vorrat', async () => {
  const p = await app.open({ career: { caps: '30', max: 2 } });
  await p.click('[data-do=online]'); await p.fill('#name', 'Tom & <b>'); await p.reload(); await p.click('[data-do=online]'); assert.equal(await p.inputValue('#name'), 'Tom & <b>');
  await p.click('[data-do=table]'); for (let i = 0; i < 9 && !(await p.isDisabled('[data-do=tableStep][data-v="1"]')); i++) await p.click('[data-do=tableStep][data-v="1"]');
  assert.match(await p.textContent('.stakes b'), /25/); assert.ok(!(await p.isDisabled('[data-do=tableStep][data-v="-1"]')));
});

test('Ohne Verbindung: klare Meldung, kein Kronkorken weg', async () => {
  const p = await app.open({ career: { caps: '30', max: 2 }, settings: { table: 3 } }); await p.route(/127\.0\.0\.1:9/, (r) => r.abort());
  await p.click('[data-do=online]'); await p.click('[data-do=table]'); await p.click('[data-do=openRoom]');
  await p.waitForFunction(() => /Keine Verbindung/.test(document.querySelector('.card')?.textContent), null, { timeout: 20000 });
  assert.equal(await p.evaluate(() => String(window.__ck.career.caps)), '30'); await p.click('.card [data-do=close]'); assert.ok(await p.isVisible('.start'));
});

test('Einladungslink: Raum steht bereit, unsinnige Codes werden ignoriert', async () => {
  const p = await app.open(); await p.goto('http://localhost:8135/?raum=123456'); assert.match(await p.textContent('.start'), /123456/);
  await p.goto('http://localhost:8135/?raum=<b>1'); assert.ok(await p.isVisible('.home'));
});

test('Alle Dateien der App liegen im Offline-Speicher', () => {
  const sw = readFileSync(new URL('../../sw.js', import.meta.url), 'utf8');
  for (const d of ['js', 'vendor/firebase']) for (const f of readdirSync(new URL(`../../${d}/`, import.meta.url)).filter((x) => x.endsWith('.js'))) assert.ok(sw.includes(`'${d}/${f}'`), `${d}/${f}`);
});
