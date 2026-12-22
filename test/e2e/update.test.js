import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { boot } from './helpers.js';
import { VERSION } from '../../js/config.js';

// Der Server gibt sich auf Wunsch als neuere Version aus.
let app, live = VERSION;
before(async () => { app = await boot(8136, (path, text) => (/^\/?(sw|js\/config)\.js$/.test(path) ? text.replaceAll(VERSION, live) : text)); });
after(() => app.close());

test('Nach einem Update erscheint „Was ist neu“ genau einmal, bei Neuen gar nicht', async () => {
  const p = await app.open({ seen: '0.3.0', settings: { sound: false } });
  assert.deepEqual(await p.$$eval('.news h3', (e) => e.map((x) => x.textContent)).then((v) => [v[0], v.at(-1)]), [VERSION, '0.4.0']);
  await p.click('.news [data-do=close]'); await p.reload(); assert.equal(await p.$('.news'), null);
  const old = await app.open({ seen: null, career: { caps: '5', max: 1 } }); assert.equal((await old.$$('.news h3')).length, 1, 'kennt noch keine Versionsnummer');
  const fresh = await app.open({ seen: null }); assert.equal(await fresh.$('.news'), null); assert.equal(await fresh.evaluate(() => localStorage.ck_seen), VERSION);
});

test('Einstellungen: Version sichtbar, ganzer Verlauf', async () => {
  const p = await app.open({ width: 320, height: 568 }); await p.click('[data-do=settings]'); assert.ok((await p.textContent('.version')).includes(VERSION));
  await p.click('[data-do=news]'); assert.ok((await p.$$('.news h3')).length >= 5); assert.deepEqual(p.errors, []);
});

test('Knopf „Nach Update suchen“ übernimmt eine neue Version sofort', async () => {
  const p = await app.open(), worker = () => p.evaluate(async () => { await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready; });
  await worker(); await p.reload(); await p.waitForFunction(() => navigator.serviceWorker.controller);
  await p.click('[data-do=settings]'); await p.click('[data-do=update]'); await p.waitForFunction(() => /neueste Version/.test(document.querySelector('.version')?.textContent));
  live = '9.9.9';
  try {
    await Promise.all([p.waitForNavigation(), p.click('[data-do=update]')]);
    await p.evaluate(() => document.querySelector('.sheet [data-do=close]')?.click());
    await p.click('[data-do=settings]'); assert.match(await p.textContent('.version'), /9\.9\.9/);
  } finally { live = VERSION; }
});
