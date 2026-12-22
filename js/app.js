// app.js — Bildschirme, Eingabe und Spielschleife.
import { DT, V_MAX, R_DISC } from './physics.js';
import { RULES, ruleById, TURN_SECONDS, LEVELS, FORMATIONS, TEAMS, formationById, kitsFor } from './config.js';
import { createMatch, flick, tick, kickoffBodies } from './match.js';
import { think } from './bot.js';
import { Renderer, MAX_PULL } from './render.js';
import { capSVG } from './art.js';
import { play, playHits, unlockAudio, setSound } from './audio.js';
import { loadSettings, saveSettings } from './storage.js';
import { TEXT, t, setLang, getLang } from './i18n.js';

const app = document.getElementById('app');
const settings = loadSettings();
setLang(settings.lang);
setSound(settings.sound);

const PULL_MIN = 16;        // weniger Zug = abgebrochen
const GRAB = 64;            // so nah muss der Finger am Korken sein (Feldeinheiten)
const KICKOFF_WAIT = 0.9;

let screen = 'home', mode = 'bot', renderer = null, g = null, raf = 0, previewRO = null;

const $ = (sel) => app.querySelector(sel);
const save = () => saveSettings(settings);
const buzz = (p) => { if (settings.haptics && navigator.vibrate) try { navigator.vibrate(p); } catch { /* egal */ } };
const kits = () => kitsFor(settings.teams[0], settings.teams[1]);
const icon = {
  back: '<path d="M15 5l-7 7 7 7"/>', next: '<path d="M9 5l7 7-7 7"/>', pause: '<path d="M8 5v14M16 5v14"/>',
};
const ic = (n) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${icon[n]}</svg>`;

// ---------- Startseite ----------
function home() {
  screen = 'home'; stop();
  const [kit] = kits();
  app.innerHTML = `<section class="home">
    <svg class="field" viewBox="0 0 390 844" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="390" height="844" fill="#1B8157"/>
      ${[0, 2, 4, 6].map((i) => `<rect y="${i * 106}" width="390" height="106" fill="#1F8C60"/>`).join('')}
      <g fill="none" stroke="#FFF8E7" stroke-opacity=".6" stroke-width="3"><path d="M0 402H390"/><circle cx="195" cy="402" r="178"/></g>
    </svg>
    <h1>Capkick</h1>
    <button class="bigcap" data-do="spin" aria-label="${t(kit.id)}">${capSVG(kit)}</button>
    <nav>
      <button class="btn main" data-do="setup" data-v="bot"><b>${t('bot')}</b><span>${t('botSub')}</span></button>
      <button class="btn second" data-do="setup" data-v="duo"><b>${t('duo')}</b><span>${t('duoSub')}</span></button>
      <div class="links"><button data-do="howto">${t('howto')}</button><button data-do="settings">${t('settings')}</button></div>
    </nav></section>`;
}
let spinTurns = 0;
function spin() {
  spinTurns += 1 + Math.random();
  $('.bigcap .turn').style.transform = `rotate(${Math.round(spinTurns * 360)}deg)`;
  play('clash', 1100); buzz(12);
}

// ---------- Aufstellung ----------
const seg = (name, opts, cur) => `<div class="seg" role="radiogroup" aria-label="${t(name)}"><h2>${t(name)}</h2><div>${opts
  .map(([v, label]) => `<button role="radio" aria-checked="${String(v) === String(cur)}" data-do="set" data-k="${name}" data-v="${v}">${label}</button>`).join('')}</div></div>`;

function sideCard(side) {
  const kit = kits()[side];
  const who = mode === 'bot' ? t(side ? 'opponent' : 'you') : t(side ? 'above' : 'below');
  const stepper = (what, label) => `<div class="step"><button data-do="step" data-k="${what}" data-s="${side}" data-v="-1" aria-label="${t('prev')}: ${t(what)}">${ic('back')}</button>
    <span>${label}</span><button data-do="step" data-k="${what}" data-s="${side}" data-v="1" aria-label="${t('next')}: ${t(what)}">${ic('next')}</button></div>`;
  return `<div class="side"><h2>${who}</h2>${capSVG(kit)}${stepper('team', t(settings.teams[side]))}${stepper('formation', formationById(settings.forms[side]).name)}</div>`;
}

function setup(m = mode) {
  screen = 'setup'; mode = m; stop();
  app.innerHTML = `<section class="setup">
    <header><button class="round" data-do="home" aria-label="${t('back')}">${ic('back')}</button><h1>${t(mode)}</h1></header>
    <div class="line"><canvas aria-hidden="true"></canvas><div class="sides">${sideCard(1)}${sideCard(0)}</div></div>
    ${mode === 'bot' ? seg('level', LEVELS.map((l) => [l, t(l)]), settings.level) : ''}
    ${seg('rule', RULES.map((r) => [r.id, t(r.id)]), settings.rule)}
    ${seg('turnTime', TURN_SECONDS.map((s) => [s, s ? `${s} s` : t('noLimit')]), settings.turn)}
    <button class="btn main start" data-do="start">${t('start')}</button></section>`;
  const canvas = $('canvas');
  renderer = new Renderer(canvas);
  const paint = () => { renderer.resize({ top: 2, bottom: 2, side: 2 }); renderer.setKits(kits()); renderer.draw({ bodies: kickoffBodies(settings.forms) }); };
  previewRO = new ResizeObserver(paint); previewRO.observe(canvas);
}

function set(k, v) {
  if (k === 'level') settings.level = v;
  if (k === 'rule') settings.rule = v;
  if (k === 'turnTime') settings.turn = Number(v);
  save(); keepFocus(() => setup());
}
function stepSide(k, side, dir) {
  const list = k === 'team' ? TEAMS : FORMATIONS, arr = k === 'team' ? settings.teams : settings.forms;
  const i = list.findIndex((o) => o.id === arr[side]);
  arr[side] = list[(i + dir + list.length) % list.length].id;
  save(); keepFocus(() => setup());
}
// Nach dem Neuzeichnen denselben Knopf wieder fokussieren (Tastatur).
function keepFocus(fn) {
  const d = document.activeElement?.dataset, top = $('.setup')?.scrollTop || 0;
  fn();
  if ($('.setup')) $('.setup').scrollTop = top;
  if (d?.do) [...app.querySelectorAll(`[data-do="${d.do}"]`)].find((b) => b.dataset.k === d.k && b.dataset.v === d.v && b.dataset.s === d.s)?.focus({ preventScroll: true });
}

// ---------- Partie ----------
const isBot = (side) => mode === 'bot' && side === 1;

function panel(side) {
  const kit = kits()[side];
  return `<div class="panel ${side ? 'top' : 'bottom'} ${side && mode === 'duo' ? 'flip' : ''}" data-side="${side}">
    ${capSVG(kit)}<div class="who"><b>${t(settings.teams[side])}</b><span class="status"></span></div>
    <span class="clock" hidden></span><output class="score">0</output>
    ${side ? '' : `<button class="round pause" data-do="pause" aria-label="${t('pause')}">${ic('pause')}</button>`}
    <i class="bar"><i></i></i></div>`;
}

function start() {
  screen = 'match'; stop();
  app.innerHTML = `<section class="match"><canvas role="img" aria-label="Capkick"></canvas>${panel(1)}${panel(0)}<div class="banner" aria-live="polite"></div></section>`;
  renderer = new Renderer($('canvas'));
  renderer.setKits(kits());
  g = {
    m: createMatch({ rule: ruleById(settings.rule), turnSeconds: settings.turn, formations: [...settings.forms], kickoff: mode === 'bot' ? 0 : Math.random() < 0.5 ? 0 : 1 }),
    prev: null, acc: 0, last: 0, paused: false, wait: KICKOFF_WAIT, drag: null, bot: null, sec: -1, overAt: 0,
    ui: [0, 1].map((s) => { const p = $(`[data-side="${s}"]`); return { p, status: p.querySelector('.status'), score: p.querySelector('.score'), bar: p.querySelector('.bar > i'), clock: p.querySelector('.clock') }; }),
  };
  snapshot(); layout(); hud(true); play('whistle');
  previewRO = new ResizeObserver(layout); previewRO.observe($('canvas'));
  const c = $('.match');
  c.addEventListener('pointerdown', down); c.addEventListener('pointermove', move);
  c.addEventListener('pointerup', up); c.addEventListener('pointercancel', cancel);
  c.addEventListener('touchstart', (e) => { if (!e.target.closest('button')) e.preventDefault(); }, { passive: false });
  raf = requestAnimationFrame(frame);
}

function stop() {
  cancelAnimationFrame(raf); raf = 0; g = null;
  previewRO?.disconnect(); previewRO = null;
}
function layout() {
  if (!g) return;
  const top = g.ui[1].p.getBoundingClientRect(), bottom = g.ui[0].p.getBoundingClientRect(), all = $('.match').getBoundingClientRect();
  renderer.resize({ top: top.bottom - all.top + 4, bottom: all.bottom - bottom.top + 4, side: 8 });
}
const snapshot = () => { g.prev = g.m.world.bodies.map((b) => ({ x: b.x, y: b.y, a: b.a })); };

function frame(now) {
  raf = requestAnimationFrame(frame);
  const dt = Math.min(0.1, g.last ? (now - g.last) / 1000 : 0);
  g.last = now;
  const m = g.m, events = [];
  if (!g.paused) {
    if (g.wait > 0) g.wait -= dt;
    else {
      g.acc += dt;
      while (g.acc >= DT) { g.acc -= DT; snapshot(); tick(m, events); }
      if (m.phase === 'aim' && isBot(m.turn)) botTurn(dt);
    }
    if (events.length) handle(events);
    if (!g) return;
    hud();
  }
  const aiming = m.phase === 'aim' && g.wait <= 0 && !g.paused;
  renderer.draw({
    bodies: m.world.bodies, prev: g.prev, k: g.acc / DT, dt: g.paused ? 0 : dt,
    glow: aiming && !isBot(m.turn) && !g.drag ? m.turn : -1, aim: g.drag ? aimOf(g.drag) : g.bot?.aim || null,
  });
  if (m.phase === 'over' && !g.overAt) { g.overAt = 1; const run = g; setTimeout(() => { if (g === run) result(); }, 500); }
}

function handle(events) {
  playHits(events); renderer.effects(events);
  for (const e of events) {
    if (e.type === 'kick' && e.v > 900) buzz(10);
    if (e.type === 'goal') {
      const own = g.shooter !== e.side;
      banner(t(own ? 'ownGoal' : 'goal'), true, e.side);
      play(isBot(e.side) ? 'sad' : 'goal'); buzz([30, 40, 60]);
    }
    if (e.type === 'reset') { snapshot(); renderer.clearFx(); play('whistle'); g.wait = 0.35; }
    if (e.type === 'timeout') { banner(t('timeout')); g.drag = null; play('tick'); }
    if (e.type === 'lastShot') banner(t('lastShot'));
    if (e.type === 'golden') banner(t('golden'));
    if (e.type === 'turn') { g.bot = null; g.sec = -1; }
    if (e.type === 'over') play('final');
  }
}

let bannerTimer = 0;
function banner(text, big = false, side = -1) {
  const el = $('.banner'); if (!el) return;
  el.textContent = text; el.className = `banner show${big ? ' big' : ''}${side === 1 && mode === 'duo' ? ' flip' : ''}`;
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { el.className = 'banner'; }, big ? 1700 : 1300);
}

function setText(el, v) { if (el.textContent !== v) el.textContent = v; }
function hud(first = false) {
  const m = g.m;
  for (const s of [0, 1]) {
    const u = g.ui[s], on = m.turn === s && (m.phase === 'aim' || m.phase === 'roll');
    u.p.classList.toggle('on', on);
    setText(u.score, String(m.score[s]));
    const secs = Math.ceil(m.turnLeft * DT);
    const label = !on || m.phase !== 'aim' ? '' : isBot(s) ? t('botTurn') : t(mode === 'bot' ? 'yourTurn' : 'theirTurn');
    setText(u.status, label && m.turnTicks && !isBot(s) ? `${label} · ${secs}` : label);
    u.p.classList.toggle('late', on && m.phase === 'aim' && m.turnTicks > 0 && secs <= 5);
    u.bar.style.transform = `scaleX(${on && m.turnTicks ? (m.phase === 'aim' ? m.turnLeft / m.turnTicks : 0) : 0})`;
    if (on && m.phase === 'aim' && m.turnTicks && secs !== g.sec) { if (secs <= 5 && secs > 0 && !isBot(s) && !first) play('tick'); g.sec = secs; }
    if (m.rule.type === 'time') {
      const c = Math.ceil(m.clockLeft * DT);
      u.clock.hidden = s === 1 && mode === 'bot';
      setText(u.clock, m.golden ? '+' : `${Math.floor(c / 60)}:${String(c % 60).padStart(2, '0')}`);
    }
  }
}

// Bot: denkt in kleinen Häppchen, zieht dann sichtbar auf und schießt.
function botTurn(dt) {
  const b = (g.bot ||= { it: think(g.m.world, 1, settings.level), t: 0, shot: null, aim: null });
  b.t += dt;
  if (!b.shot) {
    const end = performance.now() + 7;
    while (performance.now() < end) { const r = b.it.next(); if (r.done) { b.shot = r.value; b.from = Math.max(b.t, 0.55); break; } }
    return;
  }
  const v = Math.sqrt(b.shot.vx ** 2 + b.shot.vy ** 2), full = v / V_MAX, k = Math.max(0, (b.t - b.from) / 0.7);
  const ease = 1 - (1 - Math.min(1, k)) ** 3;
  b.aim = { id: b.shot.id, ux: b.shot.vx / v, uy: b.shot.vy / v, p: full * ease };
  if (k >= 1.25) { const s = b.shot; g.bot = null; shoot(s.id, s.vx, s.vy, full); }
}

function shoot(id, vx, vy, power) {
  g.shooter = g.m.turn;
  if (flick(g.m, id, vx, vy)) { play('shot', power); buzz(8 + Math.round(power * 14)); }
}

// ---------- Eingabe ----------
function down(e) {
  if (e.target.closest('button') || !g) return;
  unlockAudio();
  if (g.drag) { g.drag = null; return; }                         // zweiter Finger bricht ab
  const m = g.m;
  if (g.paused || g.wait > 0 || m.phase !== 'aim' || isBot(m.turn)) return;
  const p = renderer.toField(e.clientX, e.clientY);
  let best = null, bd = GRAB;
  for (const b of m.world.bodies) {
    if (b.side !== m.turn) continue;
    const d = Math.sqrt((b.x - p.x) ** 2 + (b.y - p.y) ** 2);
    if (d < bd) { bd = d; best = b; }
  }
  if (!best) return;
  g.drag = { id: best.id, pid: e.pointerId, x0: p.x, y0: p.y, x: p.x, y: p.y };
  try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* nicht überall */ }
  play('tap');
}
function move(e) {
  if (!g?.drag || e.pointerId !== g.drag.pid) return;
  const p = renderer.toField(e.clientX, e.clientY);
  g.drag.x = p.x; g.drag.y = p.y;
}
function aimOf(d) {
  const dx = d.x0 - d.x, dy = d.y0 - d.y, l = Math.sqrt(dx * dx + dy * dy);
  if (l < PULL_MIN) return { id: d.id, ux: 0, uy: 0, p: 0 };
  return { id: d.id, ux: dx / l, uy: dy / l, p: Math.min(1, l / MAX_PULL) };
}
function up(e) {
  if (!g?.drag || e.pointerId !== g.drag.pid) return;
  move(e);
  const a = aimOf(g.drag); g.drag = null;
  if (a.p > 0) shoot(a.id, a.ux * a.p * V_MAX, a.uy * a.p * V_MAX, a.p);
}
function cancel(e) { if (g?.drag && e.pointerId === g.drag.pid) g.drag = null; }

// ---------- Dialoge ----------
function sheet(html, cls = '') {
  app.querySelector('.sheet')?.remove();
  const el = document.createElement('div');
  el.className = `sheet ${cls}`; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
  el.innerHTML = `<div class="card">${html}</div>`;
  app.firstElementChild.append(el);
  el.querySelector('button')?.focus({ preventScroll: true });
}
const closeSheet = () => app.querySelector('.sheet')?.remove();

function pause() {
  if (!g || g.paused || g.m.phase === 'over') return;
  g.paused = true; g.drag = null;
  sheet(`<h2>${t('pause')}</h2><button class="btn main" data-do="resume">${t('resume')}</button>
    <button class="btn second" data-do="start">${t('restart')}</button><button class="btn plain" data-do="home">${t('quit')}</button>`);
}
function resume() { closeSheet(); if (g) { g.paused = false; g.last = 0; } }

function result() {
  const { m } = g, w = m.winner, kit = kits()[w];
  const title = mode === 'bot' ? t(w ? 'lost' : 'won') : t('wins', { team: t(settings.teams[w]) });
  sheet(`${capSVG(kit, 'win')}<h2>${title}</h2><p class="final">${m.score[0]}<i>:</i>${m.score[1]}</p>
    <p class="stat">${t('shots')} ${m.shots[0]} · ${m.shots[1]}</p>
    <button class="btn main" data-do="start">${t('again')}</button><button class="btn plain" data-do="setup" data-v="${mode}">${t('formation')}</button><button class="btn plain" data-do="home">${t('quit')}</button>`, 'result');
}
function howto() { sheet(`<h2>${t('howto')}</h2><ul>${[1, 2, 3, 4, 5].map((i) => `<li>${t(`how${i}`)}</li>`).join('')}</ul><button class="btn main" data-do="close">${t('close')}</button>`); }
function options() {
  const row = (k, opts, cur) => `<div class="seg"><h2>${t(k)}</h2><div role="radiogroup" aria-label="${t(k)}">${opts.map(([v, l]) => `<button role="radio" aria-checked="${v === cur}" data-do="opt" data-k="${k}" data-v="${v}">${l}</button>`).join('')}</div></div>`;
  const onOff = [['on', t('on')], ['off', t('off')]];
  sheet(`<h2>${t('settings')}</h2>${row('sound', onOff, settings.sound ? 'on' : 'off')}${navigator.vibrate ? row('haptics', onOff, settings.haptics ? 'on' : 'off') : ''}
    ${row('language', Object.keys(TEXT).map((l) => [l, l === 'de' ? 'Deutsch' : 'English']), getLang())}<button class="btn main" data-do="close">${t('close')}</button>`);
}
function setOption(k, v) {
  if (k === 'language') { settings.lang = setLang(v); document.documentElement.lang = v; $rotate(); home(); }
  else { settings[k] = v === 'on'; setSound(settings.sound); }
  save(); options();
}
const $rotate = () => { document.querySelector('#rotate p').textContent = t('rotate'); };

// ---------- Verdrahtung ----------
app.addEventListener('click', (e) => {
  const b = e.target.closest('[data-do]'); if (!b) return;
  unlockAudio();
  const { do: act, v, k, s } = b.dataset;
  if (act !== 'spin' && act !== 'start') play('tap');
  const acts = { home, spin, setup: () => setup(v || mode), start, pause, resume, howto, settings: options, close: closeSheet, set: () => set(k, v), step: () => stepSide(k, Number(s), Number(v)), opt: () => setOption(k, v) };
  acts[act]?.();
});
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (g) { if (g.paused) resume(); else pause(); } else if ($('.sheet')) closeSheet(); else if (screen === 'setup') home();
});
for (const n of ['gesturestart', 'dblclick']) document.addEventListener(n, (e) => e.preventDefault(), { passive: false });

document.documentElement.lang = getLang();
$rotate();
home();

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
if (['localhost', '127.0.0.1'].includes(location.hostname)) {
  window.__ck = { get g() { return g; }, get renderer() { return renderer; }, get screen() { return screen; }, settings, R_DISC };
}
