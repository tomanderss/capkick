// app.js — Bildschirme, Eingabe und Spielschleife.
import { DT, V_MAX, R_DISC } from './physics.js';
import { RULES, ruleById, TURN_SECONDS, PLAN_SECONDS, FORMATIONS, TEAMS, formationById, kitsFor } from './config.js';
import { createMatch, flick, tick, kickoffBodies, plan, commit, mayPlan } from './match.js';
import { think, thinkPlan, brainFor } from './bot.js';
import { stakeOf, prizeOf, placeOf, reserveOf, canPlay, suggest, enter, settle, streak, winsIn, formNeeded, formatCaps, drawOpponent, drawForm, ruleOf, LAST } from './league.js';
import { Renderer, MAX_PULL } from './render.js';
import { capSVG, coinSVG } from './art.js';
import { play, playHits, unlockAudio, setSound } from './audio.js';
import { loadSettings, saveSettings, loadCareer, saveCareer } from './storage.js';
import { TEXT, t, setLang, getLang } from './i18n.js';

const app = document.getElementById('app');
const settings = loadSettings(), career = loadCareer();
setLang(settings.lang);
setSound(settings.sound);

const PULL_MIN = 16;        // weniger Zug = abgebrochen
const GRAB = 64;            // so nah muss der Finger am Korken sein (Feldeinheiten)
const KICKOFF_WAIT = 0.9;
const REVEAL = 1.1;         // so lange liegen im Mindbreaker beide Pläne offen
const THINK_MAX = 4;        // so lange darf der Bot auf langsamen Geräten höchstens grübeln

let screen = 'home', mode = 'bot', renderer = null, g = null, raf = 0, previewRO = null, cfg = settings;   // cfg = Teams und Regeln der laufenden Partie

const $ = (sel) => app.querySelector(sel);
const save = () => saveSettings(settings);
const buzz = (p) => { if (settings.haptics && navigator.vibrate) try { navigator.vibrate(p); } catch { /* egal */ } };
const mindOf = () => (settings.variant === 'mind' ? settings.moves : 0);
const kits = () => kitsFor(cfg.teams[0], cfg.teams[1]);
const caps = (v) => formatCaps(v, getLang());
const money = (v) => `<span class="money">${coinSVG()}${caps(v)}</span>`;
const icon = {
  back: '<path d="M15 5l-7 7 7 7"/>', lock: '<path d="M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z"/>', check: '<path d="M5 13l5 5 9-11"/>', next: '<path d="M9 5l7 7-7 7"/>', pause: '<path d="M8 5v14M16 5v14"/>',
};
const ic = (n) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${icon[n]}</svg>`;

// ---------- Startseite ----------
function home() {
  screen = 'home'; stop(); cfg = settings;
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
      <div class="seg variant" role="radiogroup" aria-label="${t('variant')}"><div>${['classic', 'mind'].map((v) => `<button role="radio" aria-checked="${settings.variant === v}" data-do="variant" data-v="${v}">${t(v)}</button>`).join('')}</div></div>
      <button class="btn main" data-do="ladder"><b>${t('bot')}</b><span>${career.open ? t('running') : money(career.caps)}</span></button>
      <button class="btn second" data-do="setup" data-v="duo"><b>${t('duo')}</b><span>${t('duoSub')}</span></button>
      <div class="links"><button data-do="howto">${t('howto')}</button><button data-do="settings">${t('settings')}</button></div>
    </nav></section>`;
}
function variant(v) { settings.variant = v; save(); home(); $(`[data-do=variant][data-v=${v}]`).focus({ preventScroll: true }); }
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
  const who = mode === 'bot' ? t('you') : t(side ? 'above' : 'below');
  const stepper = (what, label) => `<div class="step"><button data-do="step" data-k="${what}" data-s="${side}" data-v="-1" aria-label="${t('prev')}: ${t(what)}">${ic('back')}</button>
    <span>${label}</span><button data-do="step" data-k="${what}" data-s="${side}" data-v="1" aria-label="${t('next')}: ${t(what)}">${ic('next')}</button></div>`;
  return `<div class="side"><h2>${who}</h2>${capSVG(kit)}${stepper('team', t(settings.teams[side]))}${stepper('formation', formationById(settings.forms[side]).name)}</div>`;
}

const times = (list) => list.map((s) => [s, s ? `${s} s` : t('noLimit')]);
function setup(m = mode) {
  screen = 'setup'; mode = m; stop(); cfg = settings;
  const solo = mode === 'bot';
  app.innerHTML = `<section class="setup${mindOf() ? ' mind' : ''}">
    <header><button class="round" data-do="${solo ? 'ladder' : 'home'}" aria-label="${t('back')}">${ic('back')}</button><h1>${t(solo ? 'lineup' : mode)}</h1>${mindOf() ? `<span class="tag">${t('mind')}</span>` : ''}</header>
    <div class="line"><canvas aria-hidden="true"></canvas><div class="sides">${solo ? '' : sideCard(1)}${sideCard(0)}</div></div>
    ${solo ? '' : seg('rule', RULES.filter((r) => !r.liga).map((r) => [r.id, t(r.id)]), settings.rule)}
    ${mindOf() ? seg('moves', [[1, t('one')], [5, t('all')]], settings.moves) : ''}
    ${mindOf() ? seg('planTime', times(PLAN_SECONDS), settings.plan) : seg('turnTime', times(TURN_SECONDS), settings.turn)}
    <button class="btn main start" data-do="${solo ? 'ladder' : 'start'}">${t(solo ? 'done' : 'start')}</button></section>`;
  const canvas = $('canvas');
  renderer = new Renderer(canvas);
  const paint = () => { renderer.resize({ top: 2, bottom: 2, side: 2 }); renderer.setKits(kits()); renderer.draw({ bodies: kickoffBodies(settings.forms).filter((b) => !solo || b.side !== 1) }); };
  previewRO = new ResizeObserver(paint); previewRO.observe(canvas);
}

function set(k, v) {
  if (k === 'rule') settings.rule = v;
  if (k === 'turnTime') settings.turn = Number(v);
  if (k === 'planTime') settings.plan = Number(v);
  if (k === 'moves') settings.moves = Number(v);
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

// ---------- Ligen ----------
let league = 1, picked = 0;                             // angezeigte Liga, selbst gewählte Liga (0 = Vorschlag)
function rowHTML(n) {
  const open = n <= career.max, here = career.open?.n === n;
  return `<button class="rung${open ? '' : ' shut'}${n === career.max + 1 ? ' next' : ''}" role="radio" aria-checked="${n === league}" data-do="pickLeague" data-v="${n}"${open && !career.open ? '' : ' disabled'}>
    <i>${open ? n : ic('lock')}</i><span><b>${t('league', { n })}</b><small>${here ? t('running') : `${t(placeOf(n))} · ${t(ruleOf(n))}`}</small></span>
    ${stakeOf(n) ? money(stakeOf(n)) : `<span class="money">${t('free')}</span>`}</button>`;
}
function promoHTML() {
  const need = reserveOf(career.max + 1), have = career.caps < need ? career.caps : need, form = formNeeded(career);
  const run = career.form.padEnd(LAST, '.');
  return `<div class="promo"><h2>${t('riseTo', { n: career.max + 1 })}</h2>
    <p><span>${t(need > stakeOf(career.max + 1) ? 'capsGoal' : 'capsName')}</span><b>${caps(career.caps)} / ${caps(need)}</b></p>
    <i class="meter${have === need ? ' full' : ''}"><i style="transform:scaleX(${Number((have * 1000n) / need) / 1000})"></i></i>
    ${form ? `<p><span>${t('formGoal')}</span>${career.ready ? ic('check') : ''}</p>
    <div class="form${career.ready ? ' full' : ''}" role="img" aria-label="${streak(career)}/3 · ${winsIn(career)}/6">${[...run].map((x) => `<i class="${x === 'W' ? 'w' : x === 'L' ? 'l' : ''}"></i>`).join('')}</div>` : ''}
    ${form && league !== career.max && !career.ready ? `<small>${t('formIn', { n: career.max })}</small>` : ''}</div>`;
}
function ladder() {
  screen = 'ladder'; mode = 'bot'; stop(); cfg = settings;
  if (!canPlay(career, picked)) picked = 0;
  league = career.open?.n || picked || suggest(career);
  const rows = [];
  for (let n = career.max + 6; n >= 1; n--) rows.push(rowHTML(n));
  const stake = stakeOf(league), go = career.open ? t('goOn') : t('start');
  app.innerHTML = `<section class="ladder">
    <header><button class="round" data-do="home" aria-label="${t('back')}">${ic('back')}</button><h1>${t('leagues')}</h1><span class="wallet" aria-label="${t('balance', { n: caps(career.caps) })}">${money(career.caps)}</span></header>
    <div class="rungs" role="radiogroup" aria-label="${t('leagues')}">${rows.join('')}</div>
    ${promoHTML()}
    <div class="go"><button class="btn second" data-do="setup" data-v="bot"${career.open ? ' disabled' : ''}>${t('lineup')}</button>
    <button class="btn main start" data-do="start"><b>${go}</b><span>${career.open ? t('league', { n: league }) : stake ? `${t('stake')} ${caps(stake)}` : t('prize', { n: caps(prizeOf(league)) })}</span></button></div></section>`;
  const cur = $('.rung[aria-checked=true]'), box = $('.rungs');
  box.scrollTop = cur.offsetTop - box.offsetTop - (box.clientHeight - cur.offsetHeight) / 2;
}
function pickLeague(n) {
  if (!canPlay(career, n)) { play('sad'); const el = [...app.querySelectorAll('.rung')].find((b) => b.dataset.v === String(n)); el.classList.add('poor'); el.querySelector('small').textContent = t('tooFew'); return; }
  const top = $('.rungs').scrollTop;
  picked = n; ladder(); $('.rungs').scrollTop = top;
  $('.rung[aria-checked=true]').focus({ preventScroll: true });
}

// ---------- Partie ----------
const isBot = (side) => mode === 'bot' && side === 1, isFoe = isBot;

function panel(side) {
  const kit = kits()[side];
  return `<div class="panel ${side ? 'top' : 'bottom'} ${side && mode === 'duo' ? 'flip' : ''}" data-side="${side}">
    ${capSVG(kit)}<div class="who"><b>${t(cfg.teams[side])}</b><span class="status"></span></div>
    <span class="clock" hidden></span><output class="score">0</output>
    ${side ? '' : `<button class="round pause" data-do="pause" aria-label="${t('pause')}">${ic('pause')}</button>`}
    <i class="bar"><i></i></i></div>`;
}

const pace = () => ({ mind: mindOf(), turn: mindOf() ? settings.plan : settings.turn });
// Bot-Partie: entweder die gespeicherte fortsetzen oder Einsatz zahlen und einen neuen Gegner ziehen.
function botGame() {
  if (career.open) return career.open;
  if (!canPlay(career, league)) return null;
  const foe = drawOpponent(league, settings.teams[0]);
  const ok = enter(career, league, {
    teams: [settings.teams[0], foe.team], forms: [settings.forms[0], foe.form], rule: ruleOf(league), ...pace(),
    brain: brainFor(foe.skill), m: null,
  });
  return ok ? career.open : null;
}
const keep = () => { if (mode === 'bot') saveCareer(career); };

const planBar = (side) => `<div class="planbar ${side ? 'top flip' : 'bottom'}"><button class="btn main" data-do="commit" data-s="${side}" disabled>${t('done')}</button></div>`;

function start() {
  stop();
  const game = mode === 'bot' ? botGame() : { ...settings, ...pace() };
  if (!game) return ladder();
  cfg = game; screen = 'match';
  app.innerHTML = `<section class="match${cfg.mind ? ' mind' : ''}${mode === 'duo' ? ' duo' : ''}"><canvas role="img" aria-label="Capkick"></canvas>${panel(1)}${panel(0)}${cfg.mind ? `${mode === 'duo' ? planBar(1) : ''}${planBar(0)}` : ''}<div class="banner" aria-live="polite"></div></section>`;
  renderer = new Renderer($('canvas'));
  renderer.setKits(kits());
  const m = game.m || createMatch({ rule: ruleById(cfg.rule), turnSeconds: cfg.turn, formations: [...cfg.forms], kickoff: Math.random() < 0.5 ? 0 : 1, mind: cfg.mind || 0, seq: mode === 'duo' });
  if (mode === 'bot') { game.m = m; keep(); }
  g = {
    m,
    prev: null, acc: 0, last: 0, paused: false, wait: KICKOFF_WAIT, drag: null, bot: null, shown: null, sec: -1, overAt: 0,
    bars: [0, 1].map((s) => $(`[data-do=commit][data-s="${s}"]`)),
    ui: [0, 1].map((s) => { const p = $(`[data-side="${s}"]`); return { p, status: p.querySelector('.status'), score: p.querySelector('.score'), bar: p.querySelector('.bar > i'), clock: p.querySelector('.clock') }; }),
  };
  snapshot(); layout(); hud(true); play('whistle'); if (mode === 'bot' && !m.turns && !m.shots[0]) banner(`${t('league', { n: game.n })} · ${t(cfg.rule)}`);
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
  const top = (g.bars[1]?.parentNode || g.ui[1].p).getBoundingClientRect(), bottom = (g.bars[0]?.parentNode || g.ui[0].p).getBoundingClientRect(), all = $('.match').getBoundingClientRect();
  renderer.resize({ top: top.bottom - all.top + 4, bottom: all.bottom - bottom.top + 4, side: 8 });
}
const snapshot = () => { g.prev = g.m.world.bodies.map((b) => ({ x: b.x, y: b.y, a: b.a })); };

function frame(now) {
  raf = requestAnimationFrame(frame);
  const dt = Math.min(0.1, g.last ? (now - g.last) / 1000 : 0);
  g.last = now;
  const m = g.m, events = [];
  if (!g.paused) {
    if (g.wait > 0) { g.wait -= dt; if (g.wait <= 0 && g.shown) { g.shown = null; play('shot', 1); buzz(20); } }
    else {
      g.acc += dt;
      while (g.acc >= DT) { g.acc -= DT; snapshot(); tick(m, events); }
      if (m.phase === 'aim' && isBot(m.turn)) botTurn(dt);
      if (mode === 'bot' && mayPlan(m, 1)) botPlan(dt, events);
    }
    if (events.length) handle(events);
    if (!g) return;
    hud();
  }
  const aiming = m.phase === 'aim' && g.wait <= 0 && !g.paused, me = planner();
  renderer.draw({
    bodies: m.world.bodies, prev: g.prev, k: g.acc / DT, dt: g.paused ? 0 : dt,
    glow: g.drag || g.wait > 0 || g.paused ? -1 : me >= 0 ? (m.mind === 1 && m.plans[me].length ? -1 : me) : aiming && !isBot(m.turn) ? m.turn : -1,
    aim: g.drag ? aimOf(g.drag) : g.bot?.aim || null,
    plans: g.shown || (me >= 0 ? m.plans[me].filter((p) => p.id !== g.drag?.id && !(g.drag && m.mind === 1)).map(arrow) : []),
  });
  if (m.phase === 'over' && !g.overAt) { g.overAt = 1; const run = g; setTimeout(() => { if (g === run) result(); }, 500); }
}

// Wer an diesem Gerät gerade planen darf (Mindbreaker), sonst -1.
function planner() { const { m } = g; return mode === 'bot' ? (mayPlan(m, 0) ? 0 : -1) : m.phase === 'plan' ? m.turn : -1; }
const arrow = (p) => { const v = Math.sqrt(p.x * p.x + p.y * p.y); return { id: p.id, ux: p.x / v, uy: p.y / v, p: v / V_MAX }; };

function handle(events) {
  playHits(events); renderer.effects(events);
  for (const e of events) {
    if (e.type === 'kick' && e.v > 900) buzz(10);
    if (e.type === 'goal') {
      const own = !g.m.mind && g.m.turn !== e.side;
      banner(t(own ? 'ownGoal' : 'goal'), true, e.side);
      play(isBot(e.side) ? 'sad' : 'goal'); buzz([30, 40, 60]);
      if (mode === 'bot') g.m.formations[1] = drawForm();          // der Bot stellt sich nach jedem Tor anders auf
    }
    if (e.type === 'reset') { snapshot(); renderer.clearFx(); play('whistle'); g.wait = 0.35; }
    if (e.type === 'back') { snapshot(); play('back'); g.wait = 0.45; }
    if (e.type === 'timeout') { banner(t('timeout')); g.drag = null; play('tick'); }
    if (e.type === 'lastShot') banner(t(g.m.mind ? 'lastRound' : 'lastShot'));
    if (e.type === 'next') { g.drag = null; g.sec = -1; banner(t('lookAway')); }
    if (e.type === 'reveal') {                                          // kurz stehen lassen, damit man beide Pläne sieht
      g.drag = null; g.bot = null; g.shown = g.m.plans.flat().map(arrow);
      if (g.shown.length) { g.wait = REVEAL; play('reveal'); buzz([15, 60, 15]); } else g.shown = null;
      keep();
    }
    if (e.type === 'golden') banner(t('golden'));
    if (e.type === 'turn') { g.bot = null; g.sec = -1; keep(); }
    if (e.type === 'over') { play('final'); pay(e.side === 0); }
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
    const planning = m.phase === 'plan', busy = mayPlan(m, s), u = g.ui[s], on = m.mind ? busy : m.turn === s && (m.phase === 'aim' || m.phase === 'roll');
    u.p.classList.toggle('on', on);
    setText(u.score, String(m.score[s]));
    const secs = Math.ceil(m.turnLeft * DT);
    const label = planning ? t(busy ? (isFoe(s) ? 'botPlans' : 'yourPlan') : m.done[s] ? 'ready' : 'lookOff') : !on || m.phase !== 'aim' ? '' : isBot(s) ? t('botTurn') : t(mode === 'bot' ? 'yourTurn' : 'theirTurn');
    if (g.bars[s]) g.bars[s].disabled = !busy || g.wait > 0 || !m.plans[s].length;
    setText(u.status, label && m.turnTicks && !isFoe(s) && (busy || !planning) ? `${label} · ${secs}` : label);
    u.p.classList.toggle('late', on && (m.phase === 'aim' || planning) && m.turnTicks > 0 && secs <= 5);
    u.bar.style.transform = `scaleX(${on && m.turnTicks ? (m.phase === 'aim' || planning ? m.turnLeft / m.turnTicks : 0) : 0})`;
    if (on && (m.phase === 'aim' || planning) && !(planning && isFoe(s)) && m.turnTicks && secs !== g.sec) { if (secs <= 5 && secs > 0 && !isFoe(s) && !first) play('tick'); g.sec = secs; }
    if (m.rule.type === 'time') {
      const c = Math.ceil(m.clockLeft * DT);
      u.clock.hidden = s === 1 && mode === 'bot';
      setText(u.clock, m.golden ? '+' : `${Math.floor(c / 60)}:${String(c % 60).padStart(2, '0')}`);
    }
  }
}

// Bot: denkt in kleinen Häppchen, zieht dann sichtbar auf und schießt.
function botTurn(dt) {
  const b = (g.bot ||= { it: think(g.m.world, 1, cfg.brain), t: 0, shot: null, idea: null, aim: null });
  b.t += dt;
  if (!b.shot) {
    const end = performance.now() + 7;
    while (performance.now() < end) {
      const r = b.it.next(); b.idea = r.value;
      if (r.done || b.t > THINK_MAX) { b.shot = b.idea; b.from = Math.max(b.t, 0.55); break; }
    }
    return;
  }
  const v = Math.sqrt(b.shot.vx ** 2 + b.shot.vy ** 2), full = v / V_MAX, k = Math.max(0, (b.t - b.from) / 0.7);
  const ease = 1 - (1 - Math.min(1, k)) ** 3;
  b.aim = { id: b.shot.id, ux: b.shot.vx / v, uy: b.shot.vy / v, p: full * ease };
  if (k >= 1.25) { const s = b.shot; g.bot = null; shoot(s.id, s.vx, s.vy, full); }
}

// Mindbreaker: der Bot überlegt im Hintergrund und meldet sich nach einer Weile fertig.
function botPlan(dt, events) {
  const b = (g.bot ||= { it: thinkPlan(g.m.world, 1, cfg.brain, g.m.mind), t: 0, at: 1.2 + Math.random() * 2.6, idea: null, list: null });
  b.t += dt;
  if (!b.list) {
    const end = performance.now() + 7;
    while (performance.now() < end) { const r = b.it.next(); b.idea = r.value; if (r.done || b.t > THINK_MAX) { b.list = [...b.idea]; break; } }
  }
  if (!b.list || b.t < b.at) return;
  g.bot = null;
  for (const s of b.list) plan(g.m, 1, s.id, s.vx, s.vy);
  commit(g.m, 1, events);
}
function planDone(side) {
  if (!g || g.paused || g.wait > 0 || !g.m.plans[side].length) return;
  const ev = [];
  if (commit(g.m, side, ev)) { g.drag = null; keep(); handle(ev); hud(); }
}

function shoot(id, vx, vy, power) {
  if (flick(g.m, id, vx, vy)) { play('shot', power); buzz(8 + Math.round(power * 14)); keep(); }
}

// ---------- Eingabe ----------
function down(e) {
  if (e.target.closest('button') || !g) return;
  unlockAudio();
  if (g.drag) { g.drag = null; return; }                         // zweiter Finger bricht ab
  const m = g.m;
  const me = m.mind ? planner() : m.phase === 'aim' && !isBot(m.turn) ? m.turn : -1;
  if (g.paused || g.wait > 0 || me < 0) return;
  const p = renderer.toField(e.clientX, e.clientY);
  let best = null, bd = GRAB;
  for (const b of m.world.bodies) {
    if (b.side !== me) continue;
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
  if (g.m.mind) { plan(g.m, planner(), a.id, a.ux * a.p * V_MAX, a.uy * a.p * V_MAX); play('tap'); keep(); hud(); return; }      // kein Zug = Pfeil löschen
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
  g.paused = true; g.drag = null; keep();
  const bot = mode === 'bot', stake = bot ? stakeOf(cfg.n) : 0n;
  sheet(`<h2>${t('pause')}</h2><button class="btn main" data-do="resume">${t('resume')}</button>
    <button class="btn second" data-do="${bot ? 'ladder' : 'start'}">${t(bot ? 'leagues' : 'restart')}${bot ? `<small>${t('saved')}</small>` : ''}</button>
    <button class="btn plain" data-do="${bot ? 'giveUp' : 'home'}">${t(bot ? 'giveUp' : 'quit')}${stake ? ` (${caps(-stake)})` : ''}</button>`);
}
function resume() { closeSheet(); if (g) { g.paused = false; g.last = 0; } }
function giveUp() { if (!g) return; g.m.phase = 'over'; g.m.winner = 1; g.overAt = 1; pay(false); result(); }

// Abrechnen, sobald die Partie entschieden ist — nicht erst, wenn der Dialog erscheint.
function pay(won) { if (mode !== 'bot' || !career.open) return; g.pay = settle(career, won); keep(); }

function result() {
  const { m, pay: p } = g, w = m.winner, kit = kits()[w], n = cfg.n;
  const title = p ? t(w ? 'lost' : 'won') : t('wins', { team: t(cfg.teams[w]) });
  const score = `<p class="final">${m.score[0]}<i>:</i>${m.score[1]}</p>`;
  if (!p) return sheet(`${capSVG(kit, 'win')}<h2>${title}</h2>${score}<p class="stat">${t('shots')} ${m.shots[0]} · ${m.shots[1]}</p>
    <button class="btn main" data-do="start">${t('again')}</button><button class="btn plain" data-do="setup" data-v="duo">${t('lineup')}</button><button class="btn plain" data-do="home">${t('quit')}</button>`, 'result');
  const again = canPlay(career, n), stake = stakeOf(n);
  sheet(`${capSVG(kit, 'win')}<h2>${title}</h2>${score}
    ${p.delta ? `<p class="gain ${p.won ? 'up' : 'down'}">${coinSVG()}${p.won ? '+' : ''}${caps(p.delta)}</p>` : ''}
    <p class="stat">${t('balance', { n: caps(career.caps) })}</p>
    ${p.up ? `<p class="freed">${t('freed', { n: p.up })}</p>` : promoHTML()}
    <button class="btn main" data-do="${again && !p.up ? 'start' : 'ladder'}">${again && !p.up ? `${t('again')}${stake ? `<small>${t('stake')} ${caps(stake)}</small>` : ''}` : t('leagues')}</button>
    <button class="btn plain" data-do="${again && !p.up ? 'ladder' : 'home'}">${t(again && !p.up ? 'leagues' : 'quit')}</button>`, 'result');
  if (p.up || (!p.won && career.caps < reserveOf(n))) picked = 0;      // neue Liga bzw. eine leichtere vorschlagen
  if (p.up) play('rise'); else if (p.won) play('coins');
}
function howto() { sheet(`<h2>${t('howto')}</h2><ul>${(mindOf() ? ['mind1', 'mind2', 'mind3', 4, 8, 6, 7] : [1, 2, 3, 4, 8, 5, 6, 7]).map((i) => `<li>${t(`how${i}`)}</li>`).join('')}</ul><button class="btn main" data-do="close">${t('close')}</button>`); }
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
  if (act !== 'spin' && act !== 'start' && act !== 'commit') play('tap');
  const acts = { home, spin, variant: () => variant(v), commit: () => planDone(Number(s)), ladder, giveUp, pickLeague: () => pickLeague(Number(v)), setup: () => setup(v || mode), start, pause, resume, howto, settings: options, close: closeSheet, set: () => set(k, v), step: () => stepSide(k, Number(s), Number(v)), opt: () => setOption(k, v) };
  acts[act]?.();
});
document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); if (g) keep(); } });
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (g) { if (g.paused) resume(); else pause(); } else if ($('.sheet')) closeSheet(); else if (screen === 'setup' && mode === 'bot') ladder(); else if (screen !== 'home') home();
});
for (const n of ['gesturestart', 'dblclick']) document.addEventListener(n, (e) => e.preventDefault(), { passive: false });

document.documentElement.lang = getLang();
$rotate();
home();

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
// Neue Version übernommen: sofort zeigen, aber nie eine Partie oder Auswahl unterbrechen.
if (navigator.serviceWorker?.controller) navigator.serviceWorker.addEventListener('controllerchange', () => { if (screen === 'home' && !$('.sheet')) location.reload(); }, { once: true });
if (['localhost', '127.0.0.1'].includes(location.hostname)) {
  window.__ck = { get g() { return g; }, get renderer() { return renderer; }, get screen() { return screen; }, settings, career, save: () => saveCareer(career), ladder, R_DISC };
}
