// league.js — Ligen, Einsätze, Aufstieg und Kontostand (reine Logik, kein DOM).
// Kronkorken sind BigInt: die Einsätze wachsen ohne Ende, gewöhnliche Zahlen würden ab Liga 45 ungenau.
import { FORMATIONS, TEAMS } from './config.js';

export const STREAK = 3, WINS = 6, LAST = 10;             // Aufstieg: 3 Siege in Folge oder 6 aus 10
export const FORM_FROM = 3;                               // ab dieser Liga zählt auch die Form, davor nur die Kronkorken

// Einsatz: 0, 5, 10, 25, 50, 100, 250, 500, 1.000 … ohne Ende, immer das 2- bis 2,5-Fache.
export const stakeOf = (n) => (n <= 1 ? 0n : [5n, 10n, 25n][(n - 2) % 3] * 10n ** BigInt(Math.floor((n - 2) / 3)));
// So viel braucht man für den Aufstieg: den doppelten Einsatz. Eine Niederlage in der neuen Liga wirft einen
// damit nie auf null zurück. Nur in Liga 2 genügt der einfache, sonst dauert der Anfang zu lange.
export const reserveOf = (n) => (n <= 2 ? stakeOf(n) : 2n * stakeOf(n));
export const prizeOf = (n) => stakeOf(n) || 1n;           // Reingewinn bei Sieg; Liga 1 kostet nichts und bringt 1

// Können des Bots 0..1: gleichmäßig bis Liga 50, danach nähert es sich langsam dem Maximum.
export const skillOf = (n) => (n <= 50 ? ((n - 1) / 49) * 0.92 : 1 - 0.08 * Math.exp(-(n - 50) / 25));

export const PLACES = ['kitchen', 'yard', 'pub', 'village', 'club', 'town', 'arena', 'stadium', 'world', 'summit', 'space'];
export const placeOf = (n) => PLACES[Math.min(PLACES.length - 1, Math.floor((n - 1) / 5))];

// Gegner dieser Partie: Team, Formation und Tagesform wechseln jedes Mal.
export function drawOpponent(n, myTeam, rng = Math.random) {
  const teams = TEAMS.filter((t) => t.id !== myTeam);
  return {
    team: teams[Math.floor(rng() * teams.length)].id,
    form: FORMATIONS[Math.floor(rng() * FORMATIONS.length)].id,
    skill: Math.max(0, Math.min(1, skillOf(n) + (rng() - 0.5) * 0.07)),
  };
}

// caps = Kronkorken, max = höchste freie Liga, form = letzte Partien in Liga `max` (W/L),
// ready = Form für den Aufstieg ist geschafft (verfällt nicht), open = laufende Partie mit schon bezahltem Einsatz.
export const newCareer = () => ({ caps: 0n, max: 1, form: '', ready: false, games: 0, wins: 0, open: null });

export function parseCareer(raw) {
  const c = newCareer();
  let o; try { o = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { return c; }
  if (!o || typeof o !== 'object') return c;
  const int = (v, min) => (Number.isInteger(v) && v >= min ? v : min);
  if (/^\d+$/.test(String(o.caps))) c.caps = BigInt(o.caps);
  c.max = int(o.max, 1);
  c.form = /^[WL]*$/.test(o.form) ? o.form.slice(-LAST) : '';
  c.ready = o.ready === true; c.games = int(o.games, 0); c.wins = int(o.wins, 0);
  if (o.open && Number.isInteger(o.open.n)) {
    if (o.open.m?.world?.bodies?.length === 11 && o.open.brain && o.open.teams?.length === 2) c.open = o.open;
    else c.caps += stakeOf(o.open.n);                     // unbrauchbarer Stand: Einsatz zurück
  }
  return c;
}
export const dumpCareer = (c) => JSON.stringify({ ...c, caps: String(c.caps) });

export const canPlay = (c, n) => n >= 1 && n <= c.max && c.caps >= stakeOf(n);
// Vorschlag: höchste freie Liga, in der auch nach einer Niederlage noch etwas übrig ist.
export function suggest(c) { let n = c.max; while (n > 1 && c.caps < reserveOf(n)) n--; return n; }

// Einsatz zahlen. Er ist ab dem Anstoß weg — Abbrechen oder Schließen rettet ihn nicht.
export function enter(c, n, game) {
  if (c.open || !canPlay(c, n)) return false;
  c.caps -= stakeOf(n); c.open = { n, ...game };
  return true;
}

export function settle(c, won) {
  if (!c.open) return null;
  const { n } = c.open, before = c.max;
  c.open = null; c.games++;
  if (won) { c.caps += stakeOf(n) + prizeOf(n); c.wins++; }
  if (n === c.max) {
    c.form = (c.form + (won ? 'W' : 'L')).slice(-LAST);
    if (streak(c) >= STREAK || winsIn(c) >= WINS) c.ready = true;
  }
  promote(c);
  return { n, won, delta: won ? prizeOf(n) : -stakeOf(n), up: c.max > before ? c.max : 0 };
}

export const streak = (c) => c.form.match(/W*$/)[0].length;
export const winsIn = (c) => c.form.split('W').length - 1;
export const formNeeded = (c) => c.max >= FORM_FROM;
function promote(c) {
  if (c.caps < reserveOf(c.max + 1) || (formNeeded(c) && !c.ready)) return;
  c.max++; c.form = ''; c.ready = false;
}

const UNITS = {
  de: ['', 'Tsd.', 'Mio.', 'Mrd.', 'Bio.', 'Brd.', 'Trill.', 'Trd.', 'Quadr.', 'Qrd.', 'Quint.', 'Qtd.'],
  en: ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'],
};
// 25000 → 25.000 · 2500000 → 2,5 Mio. · immer abgerundet, damit nie mehr dasteht, als da ist.
export function formatCaps(v, lang = 'de') {
  const s = String(v < 0n ? -v : v), sign = v < 0n ? '−' : '', dot = lang === 'de' ? ',' : '.';
  if (s.length <= 5) return sign + s.replace(/\B(?=(\d{3})+$)/g, lang === 'de' ? '.' : ',');
  const cut = (head) => { const tail = s.slice(head, 3).replace(/0+$/, ''); return s.slice(0, head) + (tail ? dot + tail : ''); };
  const i = Math.floor((s.length - 1) / 3), u = (UNITS[lang] || UNITS.en)[i];
  return u ? `${sign}${cut(s.length - i * 3)}${lang === 'de' ? '\u00a0' : ''}${u}` : `${sign}${cut(1)}e${s.length - 1}`;
}
