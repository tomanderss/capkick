// storage.js — Einstellungen, letzte Auswahl und Ligen-Stand auf diesem Gerät (Schlüssel `ck_`).
import { parseCareer, dumpCareer } from './league.js';

const KEY = 'ck_settings';
export const DEFAULTS = {
  lang: '', sound: true, haptics: true,
  rule: 'g2', turn: 15,
  variant: 'classic', moves: 1, plan: 30,          // Mindbreaker: Korken pro Runde (1 oder 5 = alle), Planungszeit
  name: '', table: 1, rooms: [],                   // Online: Name, zuletzt gewählter Tisch, eigene alte Räume zum Aufräumen
  teams: ['crown', 'bolt'], forms: ['diamond', 'square'],
};

export function loadSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    const out = { ...DEFAULTS, ...(raw && typeof raw === 'object' ? raw : {}) };
    for (const k of ['teams', 'forms']) out[k] = Array.isArray(out[k]) && out[k].length === 2 ? [...out[k]] : [...DEFAULTS[k]];
    if (!Array.isArray(out.rooms)) out.rooms = [];
    return out;
  } catch { return { ...DEFAULTS, teams: [...DEFAULTS.teams], forms: [...DEFAULTS.forms] }; }
}
export function saveSettings(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* privater Modus */ } }

// Zuletzt gesehene Version. null = ganz neu hier (dann gibt es nichts nachzuholen), '' = schon länger da.
const SEEN = 'ck_seen';
export function loadSeen() { try { return localStorage.getItem(SEEN) ?? (localStorage.getItem(KEY) || localStorage.getItem('ck_career') ? '' : null); } catch { return null; } }
export function saveSeen(v) { try { localStorage.setItem(SEEN, v); } catch { /* privater Modus */ } }

const CAREER = 'ck_career';
export function loadCareer() { try { return parseCareer(localStorage.getItem(CAREER)); } catch { return parseCareer(null); } }
export function saveCareer(c) { try { localStorage.setItem(CAREER, dumpCareer(c)); } catch { /* privater Modus */ } }
