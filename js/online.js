// online.js — Regeln für das Spiel über zwei Geräte (reine Logik, kein Netz, kein DOM).
//
// Verschickt werden nur Züge. Jeder Zug `n` steht genau einmal im Protokoll des Raums:
//   { n, s: Seite, k: verbrauchte Ticks beim Zielen, id: Korken (0 = Zeit abgelaufen), x, y: Tempo, h: Prüfwert davor }
// Mindbreaker: { n, s: 2, k, a: Plan von Seite 0, b: Plan von Seite 1, h }. Bis beide fertig sind, liegen die Pläne
// verdeckt neben dem Raum (`capkick/plans`), lesbar erst, wenn beide da sind.
// Aus Aufstellung + Protokoll rechnet jedes Gerät bitgenau dieselbe Partie. Nach Neuladen oder Abbruch
// wird sie einfach nachgespielt (`replay`).
import { V_MAX, worldHash } from './physics.js';
import { ruleById } from './config.js';
import { createMatch, flick, tick, plan, commit } from './match.js';

// Erhöhen, sobald sich Physik, Regeln, Formationen oder das Zugformat ändern (ein Test passt auf).
export const PROTO = 1;
export const AWAY_MS = 60000;              // so lange wird auf einen verschwundenen Mitspieler gewartet
export const GRACE_MS = 6000;              // so lange nach Ablauf der Zugzeit darf der andere den Zug beenden

export const newMatch = (c) => createMatch({ rule: ruleById(c.rule), turnSeconds: c.turn, formations: [...c.forms], kickoff: c.kickoff, mind: c.mind || 0 });
export const entryKey = (e) => (e.s === 2 ? `${e.k}|${e.a || ''}|${e.b || ''}` : `${e.k},${e.id},${e.x || 0},${e.y || 0}`);
export const packPlan = (list) => list.map((p) => `${p.id},${p.x},${p.y}`).join(';');
export const stamp = (m) => `${m.turns}.${m.score[0]}.${m.score[1]}.${worldHash(m.world)}`;

// Firebase liefert lückenlose Nummern als Liste, sonst als Objekt. Alles nach einer Lücke zählt nicht.
export function logOf(game) {
  const raw = game?.log || {}, out = [];
  while (raw[out.length]) out.push(raw[out.length]);
  return out;
}

const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

function readPlan(m, side, text) {
  const list = text ? String(text).split(';').map((p) => p.split(',').map(Number)) : [];
  if (list.length > m.mind || new Set(list.map((p) => p[0])).size !== list.length) return null;
  for (const [id, x, y] of list) if (!int(x, -V_MAX, V_MAX) || !int(y, -V_MAX, V_MAX) || !m.world.bodies.some((b) => b.id === id && b.side === side)) return null;
  return list;
}
function applyRound(m, e, events) {
  const lists = [readPlan(m, 0, e.a), readPlan(m, 1, e.b)];
  if (e.s !== 2 || m.phase !== 'plan' || !lists[0] || !lists[1]) return false;
  m.plans = [[], []]; m.done = [false, false];
  for (let i = m.turnTicks ? Math.min(e.k, m.turnTicks - 1) : e.k; i > 0; i--) tick(m, events);
  for (const s of [0, 1]) for (const [id, x, y] of lists[s]) plan(m, s, id, x, y);
  commit(m, 0, events); commit(m, 1, events);
  return true;
}

// Einen Zug ausführen. false = passt nicht zu unserem Stand (dann stimmt etwas Grundsätzliches nicht).
export function applyEntry(m, e, events = []) {
  if (!e || e.n !== m.turns || e.h !== stamp(m) || !int(e.k, 0, m.turnTicks || 1e6)) return false;
  if (m.mind) return applyRound(m, e, events);
  if (m.phase !== 'aim' || e.s !== m.turn) return false;
  if (!e.id) {
    if (!m.turnTicks || e.k !== m.turnTicks) return false;
    for (let i = 0; i < e.k; i++) tick(m, events);
    return m.turns === e.n + 1;
  }
  if (m.turnTicks && e.k >= m.turnTicks) return false;
  if (!int(e.x, -V_MAX, V_MAX) || !int(e.y, -V_MAX, V_MAX)) return false;
  for (let i = 0; i < e.k; i++) tick(m, events);
  return flick(m, e.id, e.x, e.y);
}

export function settleBoard(m) { while (m.phase === 'roll' || m.phase === 'goal') tick(m); return m; }

export function replay(cfg, log) {
  const m = newMatch(cfg);
  for (const e of log) {
    settleBoard(m);
    if (m.phase === 'over') break;
    if (!applyEntry(m, e)) return { m, ok: false };
  }
  return { m, ok: true };
}
