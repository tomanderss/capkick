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

// Können des Bots 0..1: sanfter Anfang, bis Liga 50 immer etwas mehr, danach nähert es sich langsam dem Maximum.
export const skillOf = (n) => (n <= 50 ? ((n - 1) / 49) ** 1.2 * 0.92 : 1 - 0.08 * Math.exp(-(n - 50) / 25));

// Nötige Tore: erst 2, dann 3, später 4.
export const goalsOf = (n) => (n <= 10 ? 2 : n <= 25 ? 3 : 4);
export const ruleOf = (n) => `g${goalsOf(n)}`;

export const PLACES = ['kitchen', 'yard', 'pub', 'village', 'club', 'town', 'arena', 'stadium', 'world', 'summit', 'space'];
export const placeOf = (n) => PLACES[Math.min(PLACES.length - 1, Math.floor((n - 1) / 5))];

// Formation des Bots: zufällig eine der vorhandenen, nie zweimal hintereinander dieselbe.
export function drawForm(rng = Math.random, last = '') {
  const list = FORMATIONS.filter((f) => f.id !== last);
  return list[Math.floor(rng() * list.length)].id;
}

// Gegner dieser Partie: Team, Formation und Tagesform wechseln jedes Mal.
export function drawOpponent(n, myTeam, rng = Math.random, last = '') {
  const teams = TEAMS.filter((t) => t.id !== myTeam);
  return {
    team: teams[Math.floor(rng() * teams.length)].id,
    form: drawForm(rng, last),
    skill: Math.max(0, Math.min(1, skillOf(n) + (rng() - 0.5) * Math.min(0.07, 0.01 * n))),
  };
}

// caps = Kronkorken, max = höchste freie Liga, form = letzte Partien in Liga `max` (W/L),
// ready = Form für den Aufstieg ist geschafft (verfällt nicht), open = laufende Partie mit schon bezahltem Einsatz.
// Mindbreaker hat eine eigene Leiter (`c.mind`) mit eigenem max, form, ready, games, wins und open. Der Vorrat ist
// derselbe: `caps` greift dort auf `c.caps` durch. Alle Funktionen unten nehmen wahlweise `c` oder `c.mind`.
const ladder = () => ({ max: 1, form: '', ready: false, games: 0, wins: 0, open: null });
const mindLadder = (c) => Object.defineProperty({ ...ladder(), mind: true }, 'caps', { get: () => c.caps, set: (v) => { c.caps = v; }, enumerable: false });
export function newCareer() { const c = { caps: 0n, ...ladder(), net: null, mind: null }; c.mind = mindLadder(c); return c; }

const int = (v, min) => (Number.isInteger(v) && v >= min ? v : min);
function fill(l, o) {
  l.max = int(o.max, 1);
  l.form = /^[WL]*$/.test(o.form) ? o.form.slice(-LAST) : '';
  l.ready = o.ready === true; l.games = int(o.games, 0); l.wins = int(o.wins, 0);
  if (!o.open || !Number.isInteger(o.open.n)) return;
  if (o.open.m?.world?.bodies?.length === 11 && o.open.brain && o.open.teams?.length === 2) l.open = o.open;
  else l.caps += stakeOf(o.open.n);                       // unbrauchbarer Stand: Einsatz zurück
}
export function parseCareer(raw) {
  const c = newCareer();
  let o; try { o = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { return c; }
  if (!o || typeof o !== 'object') return c;
  if (/^\d+$/.test(String(o.caps))) c.caps = BigInt(o.caps);
  fill(c, o);
  if (o.mind && typeof o.mind === 'object') fill(c.mind, o.mind);
  const s = o.net;                                        // Platz an einem Online-Tisch, Einsatz liegt schon dort
  if (s && /^\d{6}$/.test(s.code) && (s.seat === 0 || s.seat === 1) && int(s.n, 1) === s.n && int(s.k, 1) === s.k) c.net = { code: s.code, seat: s.seat, n: s.n, k: s.k };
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

// Online: Einsatz auf den Tisch legen und nach der Partie abrechnen ('won', 'lost' oder 'void' = Einsatz zurück).
export function sit(c, seat) {
  if (c.net || c.caps < stakeOf(seat.n)) return false;
  c.caps -= stakeOf(seat.n); c.net = seat;
  return true;
}
export function cashNet(c, res) {
  if (!c.net) return null;
  const { n } = c.net, before = c.max;
  c.net = null;
  if (res !== 'lost') c.caps += stakeOf(n);
  if (res === 'won') c.caps += prizeOf(n);
  promote(c);
  return { n, res, won: res === 'won', delta: res === 'won' ? prizeOf(n) : res === 'lost' ? -stakeOf(n) : 0n, up: c.max > before ? c.max : 0 };
}
// Höchster Tisch, den man sich online leisten kann. Dafür muss die Liga nicht frei sein.
export function topTable(c) { let n = 1; while (stakeOf(n + 1) <= c.caps) n++; return n; }

export const streak = (c) => c.form.match(/W*$/)[0].length;
export const winsIn = (c) => c.form.split('W').length - 1;
// In Mindbreaker zählt die Form von Anfang an. Sonst stiege man mit einem vollen Vorrat einfach durch.
export const formNeeded = (c) => c.mind === true || c.max >= FORM_FROM;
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
