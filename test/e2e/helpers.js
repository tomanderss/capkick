import { createRequire } from 'node:module';
import { VERSION } from '../../js/config.js';
import { serve } from '../../scripts/serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

export async function boot(port, patch) {
  const server = await serve(port, patch), browser = await chromium.launch();
  const base = `http://localhost:${port}/`;
  const open = async ({ width = 390, height = 844, locale = 'de-DE', settings, career, seen = VERSION } = {}) => {
    const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, locale });
    if (seen !== null) await ctx.addInitScript((v) => { if (!localStorage.ck_seen) localStorage.ck_seen = v; }, seen);
    if (settings) await ctx.addInitScript((s) => { if (!localStorage.ck_settings) localStorage.ck_settings = JSON.stringify(s); }, settings);
    if (career) await ctx.addInitScript((c) => { if (!localStorage.ck_career) localStorage.ck_career = JSON.stringify(c); }, career);
    const page = await ctx.newPage();
    page.errors = [];
    page.on('pageerror', (e) => page.errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && page.errors.push(m.text()));
    await page.goto(base);
    return page;
  };
  return { open, close: async () => { await browser.close(); server.close(); } };
}
export const begin = async (page, mode = 'bot') => {
  await page.click(mode === 'bot' ? '[data-do=ladder]' : '[data-do=setup][data-v=duo]');
  await page.click('[data-do=start]');
  await page.waitForFunction(() => window.__ck.g?.wait <= 0);
  if (mode === 'bot') await match(page, (m) => { m.turn = 0; m.turnLeft = m.turnTicks; window.__ck.g.bot = null; });   // Anstoß wird gelost, Tests beginnen selbst
};
export const match = (page, fn, arg) => page.evaluate(`(${fn})(window.__ck.g.m, ${JSON.stringify(arg ?? null)})`);
export async function pull(page, id, dx, dy, { release = true } = {}) {
  const p = await page.evaluate((i) => { const { renderer: r, g } = window.__ck, b = g.m.world.bodies.find((o) => o.id === i), c = r.canvas.getBoundingClientRect(); return { x: c.left + r.view.ox + b.x * r.view.s, y: c.top + r.view.oy + b.y * r.view.s, s: r.view.s }; }, id);
  await page.mouse.move(p.x, p.y); await page.mouse.down();
  await page.mouse.move(p.x + dx * p.s, p.y + dy * p.s, { steps: 4 });
  if (release) await page.mouse.up();
}
// Freie Bahn für `side`, der Schütze steht direkt hinter dem Ball.
export const openGoal = (page, side) => match(page, (m, s) => {
  const b = m.world.bodies, up = s === 0;
  b.forEach((o, i) => { o.vx = o.vy = 0; if (i) { o.x = 40; o.y = 100 + i * 85; } });
  b[0].x = 350; b[0].y = up ? 100 : 1000;
  const d = b[1 + s * 5]; d.x = 350; d.y = up ? 220 : 880;
  m.turn = s; m.phase = 'aim'; m.turnLeft = m.turnTicks; window.__ck.g.bot = null;
}, side);
