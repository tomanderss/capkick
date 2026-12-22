// storage.js — Einstellungen und letzte Auswahl auf diesem Gerät (Schlüssel `ck_`).
const KEY = 'ck_settings';
export const DEFAULTS = {
  lang: '', sound: true, haptics: true,
  rule: 'g2', turn: 15, level: 'medium',
  teams: ['crown', 'bolt'], forms: ['diamond', 'square'],
};

export function loadSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    const out = { ...DEFAULTS, ...(raw && typeof raw === 'object' ? raw : {}) };
    for (const k of ['teams', 'forms']) out[k] = Array.isArray(out[k]) && out[k].length === 2 ? [...out[k]] : [...DEFAULTS[k]];
    return out;
  } catch { return { ...DEFAULTS, teams: [...DEFAULTS.teams], forms: [...DEFAULTS.forms] }; }
}
export function saveSettings(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* privater Modus */ } }
