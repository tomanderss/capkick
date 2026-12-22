// app.js — Bildschirme, Eingabe und Spielschleife.
import { DT, V_MAX, R_DISC } from './physics.js';
import { VERSION, RULES, ruleById, TURN_SECONDS, PLAN_SECONDS, FORMATIONS, TEAMS, formationById, kitsFor } from './config.js';
import { createMatch, flick, tick, kickoffBodies, plan, commit, mayPlan } from './match.js';
import { think, thinkPlan, brainFor } from './bot.js';
import { NetGame } from './netgame.js';
import { Room } from './room.js';
import { PROTO } from './online.js';
import * as net from './net.js';
import { sit, topTable, stakeOf, prizeOf, placeOf, reserveOf, canPlay, suggest, enter, settle, streak, winsIn, formNeeded, formatCaps, drawOpponent, drawForm, ruleOf, LAST } from './league.js';
import { Renderer, MAX_PULL } from './render.js';
import { capSVG, coinSVG } from './art.js';
import { play, playHits, unlockAudio, setSound } from './audio.js';
import { loadSettings, saveSettings, loadCareer, saveCareer, loadSeen, saveSeen } from './storage.js';
import { CHANGES, since } from './changes.js';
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

let room = null, ng = null, wake = null;                      // Online: Raum und laufende Partie
let stale = false, forced = false;                            // neue Version wartet, Update per Knopf
let screen = 'home', mode = 'bot', renderer = null, g = null, raf = 0, previewRO = null, cfg = settings;   // cfg = Teams und Regeln der laufenden Partie

const $ = (sel) => app.querySelector(sel);
const save = () => saveSettings(settings);
const buzz = (p) => { if (settings.haptics && navigator.vibrate) try { navigator.vibrate(p); } catch { /* egal */ } };
const track = () => (settings.variant === 'mind' ? career.mind : career);      // Leiter der gewählten Spielart
const mindOf = () => (settings.variant === 'mind' ? settings.moves : 0);
// Seite, die an diesem Gerät unten spielt. Nur der Gast online ist Seite 1.
const near = () => (mode === 'net' && room ? room.seat : 0);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const kits = () => kitsFor(cfg.teams[0], cfg.teams[1]);
const caps = (v) => formatCaps(v, getLang());
const money = (v) => `<span class="money">${coinSVG()}${caps(v)}</span>`;
const icon = {
  back: '<path d="M15 5l-7 7 7 7"/>', lock: '<path d="M7 11V8a5 5 0 0 1 10 0v3M6 11h12v9H6z"/>', check: '<path d="M5 13l5 5 9-11"/>', next: '<path d="M9 5l7 7-7 7"/>', pause: '<path d="M8 5v14M16 5v14"/>',
};
const ic = (n) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${icon[n]}</svg>`;

// ---------- Startseite ----------
function home() {
  if (stale) { location.reload(); return; }              // neue Version kam während einer Partie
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
      <button class="btn main" data-do="ladder"><b>${t('bot')}</b><span>${track().open ? t('running') : money(career.caps)}</span></button>
      <div class="pair"><button class="btn second" data-do="online"><b>${t('net')}</b><span>${t(career.net ? 'running' : 'netSub')}</span></button>
      <button class="btn second" data-do="setup" data-v="duo"><b>${t('duo')}</b><span>${t('duoSub')}</span></button></div>
      <div class="links"><button data-do="howto">${t('howto')}</button><button data-do="settings">${t('settings')}</button></div>
    </nav></section>`;
}
function variant(v) { settings.variant = v; picked = 0; save(); home(); $(`[data-do=variant][data-v=${v}]`).focus({ preventScroll: true }); }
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
  const who = mode !== 'duo' ? t('you') : t(side ? 'above' : 'below');
  const stepper = (what, label) => `<div class="step"><button data-do="step" data-k="${what}" data-s="${side}" data-v="-1" aria-label="${t('prev')}: ${t(what)}">${ic('back')}</button>
    <span>${label}</span><button data-do="step" data-k="${what}" data-s="${side}" data-v="1" aria-label="${t('next')}: ${t(what)}">${ic('next')}</button></div>`;
  return `<div class="side"><h2>${who}</h2>${capSVG(kit)}${stepper('team', t(settings.teams[side]))}${stepper('formation', formationById(settings.forms[side]).name)}</div>`;
}

const times = (list) => list.map((s) => [s, s ? `${s} s` : t('noLimit')]);
function setup(m = mode) {
  screen = 'setup'; mode = m; stop(); cfg = settings;
  const solo = mode === 'bot', on = mode === 'net';
  app.innerHTML = `<section class="setup${mindOf() ? ' mind' : ''}">
    <header><button class="round" data-do="${solo ? 'ladder' : 'home'}" aria-label="${t('back')}">${ic('back')}</button><h1>${t(solo ? 'lineup' : mode)}</h1>${mindOf() && !on ? `<span class="tag">${t('mind')}</span>` : ''}</header>
    <div class="line"><canvas aria-hidden="true"></canvas><div class="sides">${solo || on ? '' : sideCard(1)}${sideCard(0)}</div></div>
    ${on ? netForm() : `${solo ? '' : seg('rule', RULES.filter((r) => !r.liga).map((r) => [r.id, t(r.id)]), settings.rule)}
    ${mindOf() ? seg('moves', [[1, t('one')], [5, t('all')]], settings.moves) : ''}
    ${mindOf() ? seg('planTime', times(PLAN_SECONDS), settings.plan) : seg('turnTime', times(TURN_SECONDS), settings.turn)}
    <button class="btn main start" data-do="${solo ? 'ladder' : 'start'}">${t(solo ? 'done' : 'start')}</button>`}</section>`;
  const canvas = $('canvas');
  renderer = new Renderer(canvas);
  const paint = () => { renderer.resize({ top: 2, bottom: 2, side: 2 }); renderer.setKits(kits()); renderer.draw({ bodies: kickoffBodies(settings.forms).filter((b) => mode === 'duo' || b.side !== 1) }); };
  previewRO = new ResizeObserver(paint); previewRO.observe(canvas);
}

function set(k, v) {
  if (k === 'rule') settings.rule = v;
  if (k === 'variant') settings.variant = v;
  if (k === 'turnTime') settings.turn = Number(v);
  if (k === 'planTime') settings.plan = Number(v);
  if (k === 'moves') settings.moves = Number(v);
  save(); keepFocus(screen === 'table' ? table : () => setup());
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
let lastForm = '', league = 1, picked = 0;                             // angezeigte Liga, selbst gewählte Liga (0 = Vorschlag)
function rowHTML(n) {
  const career = track();
  const open = n <= career.max, here = career.open?.n === n;
  return `<button class="rung${open ? '' : ' shut'}${n === career.max + 1 ? ' next' : ''}" role="radio" aria-checked="${n === league}" data-do="pickLeague" data-v="${n}"${open && !career.open ? '' : ' disabled'}>
    <i>${open ? n : ic('lock')}</i><span><b>${t('league', { n })}</b><small>${here ? t('running') : `${t(placeOf(n))} · ${t(ruleOf(n))}`}</small></span>
    ${stakeOf(n) ? money(stakeOf(n)) : `<span class="money">${t('free')}</span>`}</button>`;
}
function promoHTML() {
  const career = track();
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
  const career = track();
  screen = 'ladder'; mode = 'bot'; stop(); cfg = settings;
  if (!canPlay(career, picked)) picked = 0;
  league = career.open?.n || picked || suggest(career);
  const rows = [];
  for (let n = career.max + 6; n >= 1; n--) rows.push(rowHTML(n));
  const stake = stakeOf(league), go = career.open ? t('goOn') : t('start');
  app.innerHTML = `<section class="ladder">
    <header><button class="round" data-do="home" aria-label="${t('back')}">${ic('back')}</button><h1>${t('leagues')}${mindOf() ? `<small>${t('mind')}</small>` : ''}</h1><span class="wallet" aria-label="${t('balance', { n: caps(career.caps) })}">${money(career.caps)}</span></header>
    <div class="rungs" role="radiogroup" aria-label="${t('leagues')}">${rows.join('')}</div>
    ${promoHTML()}
    <div class="go"><button class="btn second" data-do="setup" data-v="bot"${career.open ? ' disabled' : ''}>${t('lineup')}</button>
    <button class="btn main start" data-do="start"><b>${go}</b><span>${career.open ? t('league', { n: league }) : stake ? `${t('stake')} ${caps(stake)}` : t('prize', { n: caps(prizeOf(league)) })}</span></button></div></section>`;
  const cur = $('.rung[aria-checked=true]'), box = $('.rungs');
  box.scrollTop = cur.offsetTop - box.offsetTop - (box.clientHeight - cur.offsetHeight) / 2;
}
function pickLeague(n) {
  const career = track();
  if (!canPlay(career, n)) { play('sad'); const el = [...app.querySelectorAll('.rung')].find((b) => b.dataset.v === String(n)); el.classList.add('poor'); el.querySelector('small').textContent = t('tooFew'); return; }
  const top = $('.rungs').scrollTop;
  picked = n; ladder(); $('.rungs').scrollTop = top;
  $('.rung[aria-checked=true]').focus({ preventScroll: true });
}

// ---------- Partie ----------
const isBot = (side) => mode === 'bot' && side === 1, isFoe = (side) => mode !== 'duo' && side !== near();
const nameOf = (side) => cfg.names?.[side] || t(cfg.teams[side]);

function panel(side) {
  const kit = kits()[side], far = side !== near();
  return `<div class="panel ${far ? 'top' : 'bottom'} ${side && mode === 'duo' ? 'flip' : ''}" data-side="${side}">
    ${capSVG(kit)}<div class="who"><b>${esc(nameOf(side))}</b><span class="status"></span></div>
    <span class="clock" hidden></span><output class="score">0</output>
    ${far ? '' : `<button class="round pause" data-do="pause" aria-label="${t('pause')}">${ic('pause')}</button>`}
    <i class="bar"><i></i></i></div>`;
}

const pace = () => ({ mind: mindOf(), turn: mindOf() ? settings.plan : settings.turn });
// Bot-Partie: entweder die gespeicherte fortsetzen oder Einsatz zahlen und einen neuen Gegner ziehen.
function botGame() {
  const career = track();
  if (career.open) return career.open;
  if (!canPlay(career, league)) return null;
  const foe = drawOpponent(league, settings.teams[0], Math.random, lastForm); lastForm = foe.form;
  const ok = enter(career, league, {
    teams: [settings.teams[0], foe.team], forms: [settings.forms[0], foe.form], rule: ruleOf(league), ...pace(),
    brain: brainFor(foe.skill), m: null,
  });
  return ok ? career.open : null;
}
const keep = () => { if (mode === 'bot') saveCareer(career); };

const planBar = (side) => `<div class="planbar ${side !== near() ? 'top flip' : 'bottom'}"><button class="btn main" data-do="commit" data-s="${side}" disabled>${t('done')}</button></div>`;

function start() {
  stop();
  const game = mode === 'net' ? room.cfg : mode === 'bot' ? botGame() : { ...settings, ...pace() };
  if (!game) return ladder();
  cfg = game; screen = 'match';
  app.innerHTML = `<section class="match${cfg.mind ? ' mind' : ''}${mode === 'duo' ? ' duo' : ''}"><canvas role="img" aria-label="Capkick"></canvas>${panel(1 - near())}${panel(near())}${cfg.mind ? `${mode === 'duo' ? planBar(1) : ''}${planBar(near())}` : ''}<div class="banner" aria-live="polite"></div></section>`;
  renderer = new Renderer($('canvas'));
  renderer.setKits(kits()); renderer.flip = near() === 1;
  if (mode === 'net') ng = new NetGame(room);
  const m = ng?.m || game.m || createMatch({ rule: ruleById(cfg.rule), turnSeconds: cfg.turn, formations: [...cfg.forms], kickoff: Math.random() < 0.5 ? 0 : 1, mind: cfg.mind || 0, seq: mode === 'duo' });
  if (mode === 'bot') { game.m = m; keep(); }
  g = {
    m,
    prev: null, acc: 0, last: 0, paused: false, wait: KICKOFF_WAIT, drag: null, bot: null, shown: null, foe: null, net: null, sec: -1, overAt: 0,
    bars: [0, 1].map((s) => $(`[data-do=commit][data-s="${s}"]`)),
    ui: [0, 1].map((s) => { const p = $(`[data-side="${s}"]`); return { p, status: p.querySelector('.status'), score: p.querySelector('.score'), bar: p.querySelector('.bar > i'), clock: p.querySelector('.clock') }; }),
  };
  snapshot(); layout(); hud(true); play('whistle'); if (mode === 'bot' && !m.turns && !m.shots[0]) banner(`${t('league', { n: game.n })} · ${t(cfg.rule)}`);
  if (ng && !m.turns) banner(m.mind ? t(cfg.rule) : t(m.turn === near() ? 'youStart' : 'foeStarts', { name: nameOf(1 - near()) }));
  previewRO = new ResizeObserver(layout); previewRO.observe($('canvas'));
  const c = $('.match');
  c.addEventListener('pointerdown', down); c.addEventListener('pointermove', move);
  c.addEventListener('pointerup', up); c.addEventListener('pointercancel', cancel);
  c.addEventListener('touchstart', (e) => { if (!e.target.closest('button')) e.preventDefault(); }, { passive: false });
  raf = requestAnimationFrame(frame);
}

function stop() {
  cancelAnimationFrame(raf); raf = 0; g = null; ng = null;
  previewRO?.disconnect(); previewRO = null;
}
function layout() {
  if (!g) return;
  const lo = near(), hi = 1 - lo, top = (g.bars[hi]?.parentNode || g.ui[hi].p).getBoundingClientRect(), bottom = (g.bars[lo]?.parentNode || g.ui[lo].p).getBoundingClientRect(), all = $('.match').getBoundingClientRect();
  renderer.resize({ top: top.bottom - all.top + 4, bottom: all.bottom - bottom.top + 4, side: 8 });
}
const snapshot = () => { g.prev = g.m.world.bodies.map((b) => ({ x: b.x, y: b.y, a: b.a })); };

function frame(now) {
  raf = requestAnimationFrame(frame);
  const dt = Math.min(0.1, g.last ? (now - g.last) / 1000 : 0);
  g.last = now;
  let m = g.m; const events = [];
  if (!g.paused) {
    if (g.wait > 0) { g.wait -= dt; if (g.wait <= 0 && g.shown) { g.shown = null; play('shot', 1); buzz(20); } }
    else if (ng) { netFrame(dt, events); m = g.m; }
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
    glow: g.drag || g.wait > 0 || g.paused ? -1 : me >= 0 ? (m.mind === 1 && m.plans[me].length ? -1 : me) : aiming && !isFoe(m.turn) ? m.turn : -1,
    aim: g.drag ? aimOf(g.drag) : g.bot?.aim || (ng && aiming && isFoe(m.turn) ? g.foe : null),
    plans: g.shown || (me >= 0 ? m.plans[me].filter((p) => p.id !== g.drag?.id && !(g.drag && m.mind === 1)).map(arrow) : []),
  });
  if (ng) netOver();
  else if (m.phase === 'over' && !g.overAt) { g.overAt = 1; const run = g; setTimeout(() => { if (g === run) result(); }, 500); }
}

// Wer an diesem Gerät gerade planen darf (Mindbreaker), sonst -1.
function planner() { const { m } = g; return mode !== 'duo' ? (mayPlan(m, near()) ? near() : -1) : m.phase === 'plan' ? m.turn : -1; }
const arrow = (p) => { const v = Math.sqrt(p.x * p.x + p.y * p.y); return { id: p.id, ux: p.x / v, uy: p.y / v, p: v / V_MAX }; };

function handle(events) {
  playHits(events); renderer.effects(events);
  for (const e of events) {
    if (e.type === 'kick' && e.v > 900) buzz(10);
    if (e.type === 'goal') {
      const own = !g.m.mind && g.m.turn !== e.side;
      banner(t(own ? 'ownGoal' : 'goal'), true, e.side);
      play(isFoe(e.side) ? 'sad' : 'goal'); buzz([30, 40, 60]);
      if (mode === 'bot') g.m.formations[1] = lastForm = drawForm(Math.random, g.m.formations[1]);   // nach jedem Tor eine andere Formation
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
  el.innerHTML = '<span></span>'; el.firstChild.textContent = text; el.style.fontSize = '';
  el.className = `banner show${big ? ' big' : ''}${side === 1 && mode === 'duo' ? ' flip' : ''}`;
  if (big) {                                                            // lange Wörter („Eigentor!“) so weit verkleinern, dass sie ganz draufpassen
    const fit = (el.clientWidth - 48) / el.firstChild.offsetWidth;
    if (fit < 1) el.style.fontSize = `${Math.floor(parseFloat(getComputedStyle(el).fontSize) * fit)}px`;
  }
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { el.className = 'banner'; }, big ? 1700 : 1300);
}

function setText(el, v) { if (el.textContent !== v) el.textContent = v; }
function hud(first = false) {
  const m = g.m;
  const gone = ng ? ng.ticks() : 0, left = m.turnLeft - gone;             // online läuft die Uhr nach echter Zeit
  for (const s of [0, 1]) {
    const planning = m.phase === 'plan', busy = mayPlan(m, s), u = g.ui[s], on = m.mind ? busy : m.turn === s && (m.phase === 'aim' || m.phase === 'roll');
    u.p.classList.toggle('on', on);
    setText(u.score, String(m.score[s]));
    const secs = Math.max(0, Math.ceil(left * DT));
    const label = planning ? t(busy ? (isBot(s) ? 'botPlans' : isFoe(s) ? 'foePlans' : 'yourPlan') : m.done[s] ? 'ready' : 'lookOff') : !on || m.phase !== 'aim' ? '' : isBot(s) ? t('botTurn') : t(mode === 'duo' || isFoe(s) ? 'theirTurn' : 'yourTurn');
    if (g.bars[s]) g.bars[s].disabled = !busy || g.wait > 0 || !m.plans[s].length;
    const trouble = ng && !g.overAt ? netTrouble(s) : '';
    u.p.classList.toggle('gone', !!trouble);
    setText(u.status, trouble || (label && m.turnTicks && !isFoe(s) && (busy || !planning) ? `${label} · ${secs}` : label));
    u.p.classList.toggle('late', on && (m.phase === 'aim' || planning) && m.turnTicks > 0 && secs <= 5);
    u.bar.style.transform = `scaleX(${on && m.turnTicks ? (m.phase === 'aim' || planning ? Math.max(0, left / m.turnTicks) : 0) : 0})`;
    if (on && (m.phase === 'aim' || planning) && !(planning && isFoe(s)) && m.turnTicks && secs !== g.sec) { if (secs <= 5 && secs > 0 && !isFoe(s) && !first) play('tick'); g.sec = secs; }
    if (m.rule.type === 'time') {
      const c = Math.max(0, Math.ceil((m.clockLeft - (m.phase === 'aim' || planning ? gone : 0)) * DT));
      u.clock.hidden = isFoe(s);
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
  if (ng) { if (ng.commit()) { g.drag = null; play('tap'); hud(); } return; }
  const ev = [];
  if (commit(g.m, side, ev)) { g.drag = null; keep(); handle(ev); hud(); }
}

function shoot(id, vx, vy, power) {
  const ev = [];
  if (ng ? ng.shoot(id, vx, vy, ev) : flick(g.m, id, vx, vy)) { play('shot', power); buzz(8 + Math.round(power * 14)); keep(); handle(ev); }
}

// ---------- Eingabe ----------
function down(e) {
  if (e.target.closest('button') || !g) return;
  unlockAudio();
  if (g.drag) { g.drag = null; return; }                         // zweiter Finger bricht ab
  const m = g.m;
  const me = m.mind ? planner() : m.phase === 'aim' && !isFoe(m.turn) ? m.turn : -1;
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
  if (ng && !g.m.mind) { const a = aimOf(g.drag); net.sendAim(room.code, room.seat, [a.id, a.ux.toFixed(3), a.uy.toFixed(3), a.p.toFixed(3)].join()); }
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
  if (ng && !g.m.mind) net.sendAim(room.code, room.seat, null);
  if (g.m.mind) { plan(g.m, planner(), a.id, a.ux * a.p * V_MAX, a.uy * a.p * V_MAX); play('tap'); keep(); hud(); return; }      // kein Zug = Pfeil löschen
  if (a.p > 0) shoot(a.id, a.ux * a.p * V_MAX, a.uy * a.p * V_MAX, a.p);
}
function cancel(e) { if (g?.drag && e.pointerId === g.drag.pid) g.drag = null; }

// ---------- Online ----------
let invited = '', offer = null;                          // Code aus einem Einladungslink, gefundener Raum vor dem Hinsetzen
const facts = (o) => `<ul class="facts"><li>${stakeOf(o.league) ? `${t('stake')} ${money(stakeOf(o.league))}` : t('free')}</li><li>${t(o.rule)}</li><li>${o.mind ? `${t('mind')} · ${t(o.mind === 1 ? 'oneCap' : 'allCaps')}` : t('classic')}</li><li>${o.turn ? t(o.mind ? 'secsPlan' : 'secsTurn', { n: o.turn }) : t('noTime')}</li></ul>`;
const mySeat = () => ({ name: settings.name.trim().slice(0, 16), team: settings.teams[0], form: settings.forms[0] });

function invite() {
  const code = new URLSearchParams(location.search).get('raum');
  if (!code) return;
  history.replaceState(null, '', location.pathname);
  if (!/^\d{6}$/.test(code)) return;
  if (career.net) return online();                       // erst die offene Partie
  invited = code; setup('net');
}
function online() { if (career.net) reopen(); else setup('net'); }
function netForm() {
  return `<label class="field"><span>${t('name')}</span><input id="name" maxlength="16" autocomplete="nickname" enterkeyhint="done" value="${esc(settings.name)}" placeholder="${t(settings.teams[0])}"></label>
    ${invited ? `<button class="btn main start" data-do="join">${t('joinCode', { code: invited })}</button><button class="btn plain" data-do="table">${t('openRoom')}</button>`
    : `<button class="btn main start" data-do="table">${t('openRoom')}</button><button class="btn second" data-do="codeSheet">${t('enterCode')}</button>`}`;
}
app.addEventListener('input', (e) => {
  if (e.target.id === 'name') { settings.name = e.target.value; save(); }
  if (e.target.id === 'code') { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 6); $('[data-do=join]').disabled = e.target.value.length < 6; }
});
app.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'code') join(e.target.value); if (e.key === 'Enter' && e.target.id === 'name') e.target.blur(); });

// Tisch: Einsatz und Regeln, die der Gastgeber für den Raum festlegt.
function table() {
  stop(); screen = 'table'; mode = 'net'; cfg = settings;
  settings.table = Math.min(Math.max(1, settings.table), topTable(career));
  const n = settings.table, stake = stakeOf(n);
  app.innerHTML = `<section class="setup table"><header><button class="round" data-do="setup" data-v="net" aria-label="${t('back')}">${ic('back')}</button><h1>${t('table')}</h1><span class="wallet">${money(career.caps)}</span></header>
    <div class="stakes"><button class="round" data-do="tableStep" data-v="-1" aria-label="${t('less')}"${n > 1 ? '' : ' disabled'}>${ic('back')}</button><p><span>${t('stake')}</span><b>${stake ? money(stake) : t('free')}</b><small>${t('prize', { n: caps(prizeOf(n)) })}</small></p>
    <button class="round" data-do="tableStep" data-v="1" aria-label="${t('more')}"${n < topTable(career) ? '' : ' disabled'}>${ic('next')}</button></div>
    ${seg('variant', [['classic', t('classic')], ['mind', t('mind')]], settings.variant)}
    ${seg('rule', RULES.filter((r) => !r.liga).map((r) => [r.id, t(r.id)]), settings.rule)}
    ${mindOf() ? seg('moves', [[1, t('one')], [5, t('all')]], settings.moves) : ''}
    ${mindOf() ? seg('planTime', times(PLAN_SECONDS), settings.plan) : seg('turnTime', times(TURN_SECONDS), settings.turn)}
    <button class="btn main start" data-do="openRoom">${t('openRoom')}</button></section>`;
}
function tableStep(d) { settings.table = Math.max(1, settings.table + d); save(); keepFocus(table); }

let job = 0;                                             // jede neue Aktion macht ältere Antworten ungültig
const busySheet = () => sheet(`<p class="busy" role="status">${t('connecting')}</p><button class="btn plain" data-do="closeNote">${t('cancel')}</button>`);
const note = (key) => { sheet(`<p class="busy">${t(key)}</p><button class="btn main" data-do="close">${t('ok')}</button>`); };
const failed = (e) => { if (!e?.kind) console.warn(e); note(e?.kind === 'rules' ? 'errRules' : 'errNet'); };

async function openRoom() {
  if (stakeOf(settings.table) > career.caps || career.net) return;
  const my = ++job, tbl = { league: settings.table, rule: settings.rule, ...pace() };
  busySheet();
  try {
    await net.connect(); if (my !== job) return;
    const code = await net.openRoom(tbl, mySeat());
    if (my !== job) return void net.dropRoom(code);
    sit(career, { code, seat: 0, n: tbl.league, k: 1 }); saveCareer(career);
    const old = settings.rooms; settings.rooms = [code]; save();
    Promise.all(old.slice(-9).map(async (c) => ((await net.dropRoom(c)) ? null : c))).then((r) => { settings.rooms = [...r.filter(Boolean), ...settings.rooms]; save(); });
    enterRoom(code, 0);
  } catch (e) { if (my === job) failed(e); }
}
function codeSheet() {
  sheet(`<h2>${t('enterCode')}</h2><input id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="000000" aria-label="${t('code')}"><button class="btn main" data-do="join" disabled>${t('join')}</button><button class="btn plain" data-do="close">${t('cancel')}</button>`);
  $('#code').focus();
}
async function join(typed) {
  const code = typed || invited;
  if (!/^\d{6}$/.test(code)) return;
  const my = ++job; busySheet();
  try {
    const me = await net.connect(), r = my === job && (await net.readRoom(code));
    if (my !== job) return;
    if (!r?.meta || !r.seats?.[0] || r.seats[0].ready < 0) { invited = ''; setup('net'); return note('errGone'); }
    if (r.meta.v !== PROTO) return note('errVersion');
    if (r.seats[1] || r.seats[0].uid === me.uid) { invited = ''; setup('net'); return note(r.seats[0].uid === me.uid ? 'errOwn' : 'errFull'); }
    offer = { code, ...r.meta };
    const poor = stakeOf(offer.league) > career.caps;
    sheet(`<h2>${esc(r.seats[0].name || t(r.seats[0].team))}</h2>${facts(offer)}${poor ? `<p class="busy">${t('tooFew')} (${caps(career.caps)})</p>` : `<button class="btn main" data-do="sit">${t('sit')}</button>`}<button class="btn plain" data-do="closeNote">${t('cancel')}</button>`);
  } catch (e) { if (my === job) failed(e); }
}
async function takeSeat() {
  const o = offer, my = ++job; busySheet();
  if (!o || !sit(career, { code: o.code, seat: 1, n: o.league, k: 1 })) return setup('net');
  saveCareer(career);
  try { await net.takeSeat(o.code, mySeat()); invited = ''; enterRoom(o.code, 1); } catch (e) {
    if (e.kind === 'rules') { career.net = null; career.caps += stakeOf(o.league); saveCareer(career); if (my === job) { setup('net'); note('errFull'); } } else enterRoom(o.code, 1);   // Antwort fehlt: im Raum klärt es sich
  }
}
// Zurück in einen Raum, in dem noch ein Einsatz liegt.
async function reopen() {
  const my = ++job; busySheet();
  try {
    const me = await net.connect(), { code, seat } = career.net, r = await net.readRoom(code);
    if (my !== job) return;
    if (r?.seats?.[seat]?.uid !== me.uid) { cashBack(); setup('net'); return note('errBack'); }
    enterRoom(code, seat);
  } catch (e) { if (my === job) failed(e); }
}
function cashBack() { if (career.net) { career.caps += stakeOf(career.net.n); career.net = null; saveCareer(career); } }

function enterRoom(code, seat) {
  room?.close(); mode = 'net'; stop();
  room = new Room(code, seat, career, { keep: () => saveCareer(career), change: onRoom, aim: foeAim });
  lobby(); room.open(); stayAwake();
}
function onRoom() {
  if (!room || room.leaving) return;
  if (!room.r?.meta) { cashBack(); room.close(); room = null; setup('net'); return note('errBack'); }
  if (ng && ng.k === room.k) { ng.dirty = true; if (g.net) netResult(); return; }
  if (room.game && career.net) return start();
  if (g?.net) netResult(); else lobby();
}
function lobby() {
  screen = 'lobby'; stop();
  const { r, seat, code } = room, foe = room.foeSeat, kit = (s) => capSVG(kitsFor(s.team, s.team)[0]);
  const chair = (s, me) => `<div class="chair${s ? '' : ' empty'}">${s ? kit(s) : '<i></i>'}<b>${s ? esc(s.name || t(s.team)) : t('waiting')}</b><small>${me ? t('you') : s ? t(room.foeOn ? 'here' : 'away') : ''}</small></div>`;
  app.innerHTML = `<section class="lobby"><header><button class="round" data-do="leaveRoom" aria-label="${t('leave')}">${ic('back')}</button><h1>${t('room')}</h1></header>
    <div class="ticket"><span>${t('code')}</span><output>${code.slice(0, 3)} ${code.slice(3)}</output>${seat ? '' : `<button class="btn main" data-do="share">${t('share')}</button>`}</div>
    <div class="chairs">${chair(r?.seats?.[seat] || { ...mySeat(), team: settings.teams[0] }, true)}<em>vs</em>${chair(foe, false)}</div>
    ${r?.meta ? facts(r.meta) : `<p class="busy" role="status">${t('connecting')}</p>`}</section>`;
}
async function share() {
  const url = `${location.origin}${location.pathname}?raum=${room.code}`, text = t('shareText', { code: room.code });
  try {
    if (navigator.share) return await navigator.share({ title: 'Capkick', text, url });
    await navigator.clipboard.writeText(url);
    const b = $('[data-do=share]'); b.textContent = t('copied'); setTimeout(() => { if (b.isConnected) b.textContent = t('share'); }, 1600);
  } catch { /* abgebrochen */ }
}
async function leaveRoom() {
  const r = room; if (!r || r.leaving) return;
  r.leaving = true;
  const gone = await r.leave();
  r.leaving = false;
  if (!gone) return onRoom();                            // Anstoß war schneller
  if (room === r) { room = null; home(); }
}
function stayAwake() { if (room && !document.hidden) navigator.wakeLock?.request('screen').then((w) => { wake?.release().catch(() => {}); wake = w; }, () => {}); }

function netFrame(dt, events) {
  const { m } = g;
  if (m.phase === 'roll' || m.phase === 'goal') {
    g.acc += dt;
    while (g.acc >= DT && (m.phase === 'roll' || m.phase === 'goal')) { g.acc -= DT; snapshot(); tick(m, events); }
    return;
  }
  g.acc = 0;
  if (ng.step(events)) { g.m = ng.m; g.drag = null; g.shown = null; g.sec = -1; snapshot(); renderer.clearFx(); }
  if (!g.overAt && room.awayLeft() === 0) room.claim();
}
function foeAim(text) {
  if (!g) return;
  const [id, ux, uy, p] = String(text || '').split(',').map(Number), ok = [ux, uy, p].every((v) => v >= -1 && v <= 1) && g.m.world.bodies.some((b) => b.id === id && b.side === 1 - near());
  g.foe = ok ? { id, ux, uy, p } : null;
}
function netTrouble(side) {
  if (!net.isUp()) return side === near() ? t('offline') : '';
  const s = side === near() ? -1 : room.awayLeft();
  return s < 0 ? '' : t('goneFor', { n: s });
}
let overTry = 0;
function netOver() {
  if (g.overAt || performance.now() - overTry < 250) return;
  overTry = performance.now();
  const out = ng.over(); if (!out) return;
  g.overAt = 1; g.drag = null; g.net = { ...out, pay: room.cash(out.res) };
  const run = g; setTimeout(() => { if (g === run) { play(out.res === 'won' ? 'coins' : 'sad'); netResult(true); } }, out.why ? 0 : 500);
}
function netResult(first = false) {
  const { res, why, m, pay: p } = g.net, me = near(), foe = esc(nameOf(1 - me)), n = cfg.n, stake = stakeOf(n);
  if (!first && !$('.sheet.result')) return;
  const waiting = career.net?.k === room.k && ng.k !== room.k, left = room.foeLeft, can = career.caps >= stake && !left;
  const sub = why ? t(res === 'void' ? 'whyVoid' : res === 'lost' ? (why === 'quit' ? 'whyQuitMe' : 'whyLeftMe') : why === 'quit' ? 'whyQuit' : 'whyLeft', { name: foe }) : '';
  sheet(`${capSVG(kits()[res === 'lost' ? 1 - me : me], 'win')}<h2>${t(res)}</h2><p class="final">${m.score[me]}<i>:</i>${m.score[1 - me]}</p>
    ${sub ? `<p class="stat">${sub}</p>` : ''}${p?.delta ? `<p class="gain ${p.won ? 'up' : 'down'}">${coinSVG()}${p.won ? '+' : ''}${caps(p.delta)}</p>` : ''}
    <p class="stat">${t('balance', { n: caps(career.caps) })}</p>${p?.up ? `<p class="freed">${t('freed', { n: p.up })}</p>` : ''}
    ${left ? `<p class="stat">${t('foeLeft', { name: foe })}</p>` : waiting ? `<p class="busy" role="status">${t('waitFor', { name: foe })}</p>` : `<button class="btn main" data-do="again"${can ? '' : ' disabled'}>${t('rematch')}${stake ? `<small>${t(can ? 'stake' : 'tooFew')}${can ? ` ${caps(stake)}` : ''}</small>` : ''}</button>`}
    <button class="btn plain" data-do="leaveRoom">${t('leave')}</button>`, 'result');
}
function againNet() { if (room?.again()) { room.kickoff(); if (g?.net) netResult(); } }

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
  if (!g || g.paused || g.m.phase === 'over' || g.overAt) return;
  if (ng) {                                                             // online hält nichts an, das Menü liegt nur darüber
    const st = stakeOf(cfg.n);
    return sheet(`<h2>Capkick</h2><button class="btn main" data-do="close">${t('resume')}</button><button class="btn plain" data-do="giveUp">${t('giveUp')}${st ? ` (${caps(-st)})` : ''}</button>`);
  }
  g.paused = true; g.drag = null; keep();
  const bot = mode === 'bot', stake = bot ? stakeOf(cfg.n) : 0n;
  sheet(`<h2>${t('pause')}</h2><button class="btn main" data-do="resume">${t('resume')}</button>
    <button class="btn second" data-do="${bot ? 'ladder' : 'start'}">${t(bot ? 'leagues' : 'restart')}${bot ? `<small>${t('saved')}</small>` : ''}</button>
    <button class="btn plain" data-do="${bot ? 'giveUp' : 'home'}">${t(bot ? 'giveUp' : 'quit')}${stake ? ` (${caps(-stake)})` : ''}</button>`);
}
function resume() { closeSheet(); if (g) { g.paused = false; g.last = 0; } }
function giveUp() { if (!g) return; if (ng) { closeSheet(); ng.quit(); return; } g.m.phase = 'over'; g.m.winner = 1; g.overAt = 1; pay(false); result(); }

// Abrechnen, sobald die Partie entschieden ist — nicht erst, wenn der Dialog erscheint.
function pay(won) { const career = track(); if (mode !== 'bot' || !career.open) return; g.pay = settle(career, won); keep(); }

function result() {
  const { m, pay: p } = g, w = m.winner, kit = kits()[w], n = cfg.n;
  const title = p ? t(w ? 'lost' : 'won') : t('wins', { team: nameOf(w) });
  const score = `<p class="final">${m.score[0]}<i>:</i>${m.score[1]}</p>`;
  if (!p) return sheet(`${capSVG(kit, 'win')}<h2>${title}</h2>${score}<p class="stat">${t('shots')} ${m.shots[0]} · ${m.shots[1]}</p>
    <button class="btn main" data-do="start">${t('again')}</button><button class="btn plain" data-do="setup" data-v="duo">${t('lineup')}</button><button class="btn plain" data-do="home">${t('quit')}</button>`, 'result');
  const again = canPlay(track(), n), stake = stakeOf(n);
  sheet(`${capSVG(kit, 'win')}<h2>${title}</h2>${score}
    ${p.delta ? `<p class="gain ${p.won ? 'up' : 'down'}">${coinSVG()}${p.won ? '+' : ''}${caps(p.delta)}</p>` : ''}
    <p class="stat">${t('balance', { n: caps(career.caps) })}</p>
    ${p.up ? `<p class="freed">${t('freed', { n: p.up })}</p>` : promoHTML()}
    <button class="btn main" data-do="${again && !p.up ? 'start' : 'ladder'}">${again && !p.up ? `${t('again')}${stake ? `<small>${t('stake')} ${caps(stake)}</small>` : ''}` : t('leagues')}</button>
    <button class="btn plain" data-do="${again && !p.up ? 'ladder' : 'home'}">${t(again && !p.up ? 'leagues' : 'quit')}</button>`, 'result');
  if (p.up || (!p.won && career.caps < reserveOf(n))) picked = 0;      // neue Liga bzw. eine leichtere vorschlagen
  if (p.up) play('rise'); else if (p.won) play('coins');
}
function howto() { sheet(`<h2>${t('howto')}</h2><ul>${(mindOf() ? ['mind1', 'mind2', 'mind3', 4, 8, 6, 'mind4', 9] : [1, 2, 3, 4, 8, 5, 6, 7, 9]).map((i) => `<li>${t(`how${i}`)}</li>`).join('')}</ul><button class="btn main" data-do="close">${t('close')}</button>`); }
function options() {
  const row = (k, opts, cur) => `<div class="seg"><h2>${t(k)}</h2><div role="radiogroup" aria-label="${t(k)}">${opts.map(([v, l]) => `<button role="radio" aria-checked="${v === cur}" data-do="opt" data-k="${k}" data-v="${v}">${l}</button>`).join('')}</div></div>`;
  const onOff = [['on', t('on')], ['off', t('off')]];
  sheet(`<h2>${t('settings')}</h2>${row('sound', onOff, settings.sound ? 'on' : 'off')}${navigator.vibrate ? row('haptics', onOff, settings.haptics ? 'on' : 'off') : ''}
    ${row('language', Object.keys(TEXT).map((l) => [l, l === 'de' ? 'Deutsch' : 'English']), getLang())}
    <button class="btn second" data-do="update">${t('checkUpdate')}<small class="version" aria-live="polite">${t('version', { n: VERSION })}</small></button><button class="btn plain" data-do="news">${t('news')}</button><button class="btn main" data-do="close">${t('close')}</button>`);
}
function news(list = CHANGES) {
  sheet(`<h2>${t('news')}</h2>${list.map((c) => `<h3>${c.v}</h3><ul>${(c[getLang()] || c.de).map((x) => `<li>${x}</li>`).join('')}</ul>`).join('')}<button class="btn main" data-do="close">${t('close')}</button>`, 'news');
}
function setOption(k, v) {
  if (k === 'language') { settings.lang = setLang(v); document.documentElement.lang = v; $rotate(); home(); }
  else { settings[k] = v === 'on'; setSound(settings.sound); }
  save(); options();
}
// Knopf in den Einstellungen: nach einer neuen Version suchen und sie sofort übernehmen.
async function forceUpdate() {
  const say = (key) => { const el = $('.version'); if (el) el.textContent = t(key); };
  say('updating');
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (!reg) return location.reload();
    forced = true;                                       // sobald die neue Version bereit ist, lädt die Seite neu
    await reg.update();
    if (reg.installing || reg.waiting) return;
    if (!(await caches.has(`capkick-${VERSION}`))) return location.reload();       // schon geladen, aber hier läuft noch die alte
    forced = false; say('newest');
  } catch { forced = false; say('noUpdate'); }
}
const $rotate = () => { document.querySelector('#rotate p').textContent = t('rotate'); };

// ---------- Verdrahtung ----------
app.addEventListener('click', (e) => {
  const b = e.target.closest('[data-do]'); if (!b) return;
  unlockAudio();
  const { do: act, v, k, s } = b.dataset;
  if (act !== 'spin' && act !== 'start' && act !== 'commit') play('tap');
  const acts = { online, table, openRoom, codeSheet, join: () => join($('#code')?.value), sit: takeSeat, leaveRoom, share, again: againNet, tableStep: () => tableStep(Number(v)), home, spin, variant: () => variant(v), commit: () => planDone(Number(s)), ladder, giveUp, pickLeague: () => pickLeague(Number(v)), setup: () => setup(v || mode), start, pause, resume, howto, news: () => news(), update: forceUpdate, closeNote: () => setup('net'), settings: options, close: closeSheet, set: () => set(k, v), step: () => stepSide(k, Number(s), Number(v)), opt: () => setOption(k, v) };
  acts[act]?.();
});
let hiddenAt = 0, lookedAt = Date.now();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); if (g && !ng) { pause(); keep(); } return; }
  if (Date.now() - lookedAt > 600000) { lookedAt = Date.now(); navigator.serviceWorker?.getRegistration().then((r) => r?.update()).catch(() => {}); }   // offene App: ab und zu selbst nachsehen
  if (!room) return;
  if (Date.now() - hiddenAt > 20000) net.redial();
  room.kickoff(); stayAwake();
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (g) { if (g.overAt) return; if (g.paused) resume(); else if ($('.sheet')) closeSheet(); else pause(); } else if ($('.sheet')) closeSheet(); else if (screen === 'setup' && mode === 'bot') ladder(); else if (screen === 'lobby') leaveRoom(); else if (screen === 'table') setup('net'); else if (screen !== 'home') home();
});
for (const n of ['gesturestart', 'dblclick']) document.addEventListener(n, (e) => e.preventDefault(), { passive: false });

document.documentElement.lang = getLang();
$rotate();
const seen = loadSeen();
home();
if (seen !== VERSION) { saveSeen(VERSION); if (seen !== null && since(seen).length) news(since(seen)); }
invite();

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
// Neue Version übernommen: sofort zeigen, aber nie eine Partie oder Auswahl unterbrechen (dann beim nächsten Mal Startseite).
const hadWorker = !!navigator.serviceWorker?.controller;
navigator.serviceWorker?.addEventListener('controllerchange', () => {
  if (!hadWorker && !forced) return;
  if (forced || (screen === 'home' && !$('.sheet'))) location.reload(); else stale = true;
});
if (['localhost', '127.0.0.1'].includes(location.hostname)) {
  window.__ck = { get g() { return g; }, get renderer() { return renderer; }, get screen() { return screen; }, get room() { return room; }, get ng() { return ng; }, settings, career, save: () => saveCareer(career), ladder, R_DISC };
}
