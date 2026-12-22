import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { boot, begin } from './helpers.js';
let app; before(async () => { app = await boot(8132); }); after(() => app.close());

const inside = (p, sel) => p.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length).map((e) => { const r = e.getBoundingClientRect(); return { n: e.textContent.trim().slice(0, 20) || s, ok: r.left >= -0.5 && r.right <= innerWidth + 0.5 && r.top >= -0.5 && r.bottom <= innerHeight + 0.5, cut: e.scrollWidth > e.clientWidth + 1 }; }).filter((x) => !x.ok || x.cut), sel);

for (const [w, h] of [[320, 568], [360, 640], [375, 667], [390, 844], [430, 932], [768, 1024], [1280, 800]]) {
  test(`${w}×${h}: alles sichtbar, nichts abgeschnitten, Feld überdeckt keine Anzeige`, async () => {
    for (const locale of ['de-DE', 'en-US']) {
      const p = await app.open({ width: w, height: h, locale });
      assert.deepEqual(await inside(p, 'h1, button'), [], `Start ${locale}`);
      for (const mode of ['bot', 'duo']) {
        await p.click(`[data-do=setup][data-v=${mode}]`);
        assert.deepEqual(await inside(p, 'h1, button, .step span'), [], `Aufstellung ${mode} ${locale}`);
        const over = await p.evaluate(() => { const l = document.querySelector('.line').getBoundingClientRect(); return [...document.querySelectorAll('.line *')].filter((e) => e.getBoundingClientRect().bottom > l.bottom + 1 && e.getClientRects().length).length; });
        assert.equal(over, 0, `Aufstellung ragt in die Auswahl ${mode} ${locale}`);
        await p.click('[data-do=home]');
      }
      await begin(p);
      const f = await p.evaluate(() => { const v = window.__ck.renderer.view, t = document.querySelector('.panel.top').getBoundingClientRect(), b = document.querySelector('.panel.bottom').getBoundingClientRect(); return { top: v.oy - 62 * v.s - t.bottom, bottom: b.top - (v.oy + 1162 * v.s), side: v.ox }; });
      assert.ok(f.top >= 0 && f.bottom >= 0 && f.side >= 0, JSON.stringify(f));
      assert.deepEqual(p.errors, []);
      await p.context().close();
    }
  });
}

test('Auswahl bleibt nach dem Neuladen, Sprache lässt sich umstellen', async () => {
  const p = await app.open();
  await p.click('[data-do=setup][data-v=bot]');
  await p.click('[data-k=level][data-v=hard]'); await p.click('[data-k=turnTime][data-v="30"]');
  await p.click('[data-k=team][data-s="0"][data-v="1"]');
  await p.reload(); await p.click('[data-do=setup][data-v=bot]');
  assert.deepEqual(await p.$$eval('.seg [aria-checked=true]', (e) => e.map((x) => x.dataset.v)), ['hard', 'g2', '30']);
  assert.equal(await p.evaluate(() => window.__ck.settings.teams[0]), 'lemon');
  await p.click('[data-do=home]'); await p.click('[data-do=settings]'); await p.click('[data-k=language][data-v=en]');
  assert.match(await p.textContent('.home'), /Play the bot/);
});

test('läuft offline', async () => {
  const p = await app.open();
  await p.evaluate(async () => { await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready; });
  await p.waitForFunction(() => navigator.serviceWorker.controller);
  await p.context().setOffline(true);
  await p.reload(); await begin(p);
  assert.equal(await p.evaluate(() => window.__ck.screen), 'match');
});
