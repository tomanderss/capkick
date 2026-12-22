// netgame.js — hält eine laufende Partie mit dem Protokoll im Raum im Gleichschritt. Kein DOM.
// Eigene Züge laufen sofort los und werden gleichzeitig verschickt. Lehnt der Server einen ab oder passt etwas
// nicht zusammen, wird der Stand aus dem Protokoll neu nachgespielt (`resync`).
import * as net from './net.js';
import { DT } from './physics.js';
import { limit } from './match.js';
import { GRACE_MS, applyEntry, entryKey, packPlan, stamp } from './online.js';

const GRACE = Math.round(GRACE_MS / 1000 / DT);

export class NetGame {
  constructor(room) { this.room = room; this.k = room.k; this.load(); }
  load() {
    this.log = this.room.log; this.m = this.room.board();
    this.n = this.log.length; this.keys = this.log.map(entryKey);
    this.dirty = this.bad = false; this.next = null; this.asked = -1; this.nudged = -1; this.turn = -1; this.t0 = performance.now();
  }
  // Verbrauchte Zeit dieses Zuges in Ticks. Die Uhr läuft hier nach echter Zeit, erst der Zug schreibt sie fest.
  ticks() { return this.turn === this.m.turns ? Math.min(1e6, Math.floor((performance.now() - this.t0) / 1000 / DT)) : 0; }
  resync() { this.load(); return true; }

  // Einmal pro Bild, solange auf dem Feld nichts rollt. true = der Stand wurde ersetzt.
  step(events) {
    const { m, room } = this, me = room.seat;
    if (this.turn !== m.turns) { this.turn = m.turns; this.t0 = performance.now(); }
    if (this.bad) return this.resync();
    if (this.dirty) {
      this.dirty = false; this.log = room.log;
      if (this.log.some((e, i) => i < this.n && entryKey(e) !== this.keys[i])) return this.resync();
    }
    if (this.log.length > this.n + 1) return this.resync();
    if (this.log.length > this.n) return this.apply(this.log[this.n], events) ? false : this.resync();
    if (this.next) { const e = this.next; this.next = null; if (e.n === m.turns) this.play(e, events); return false; }
    if (room.game?.end) return false;
    if (m.phase === 'plan') this.planning(me);
    else if (m.phase === 'aim' && m.turnTicks) {
      const over = this.ticks() - m.turnTicks;                          // der Mitspieler darf nur beenden, wer da ist und trotzdem nicht reagiert
      if (over >= (m.turn === me ? 0 : GRACE) && (m.turn === me || room.foeOn)) this.play({ n: m.turns, s: m.turn, k: m.turnTicks, id: 0, x: 0, y: 0, h: stamp(m) }, events);
    }
    return false;
  }
  apply(e, events) {
    if (!applyEntry(this.m, e, events)) return false;
    this.keys[this.n++] = entryKey(e);
    return true;
  }
  play(e, events) {
    if (!this.apply(e, events)) { this.bad = true; return false; }
    this.room.send(e).then((ok) => { this.dirty = true; if (!ok) this.bad = true; });
    return true;
  }

  shoot(id, vx, vy, events) {
    const { m } = this, v = limit(vx, vy);
    if (m.phase !== 'aim' || m.turn !== this.room.seat || !v || this.room.game?.end) return false;
    return this.play({ n: m.turns, s: m.turn, k: m.turnTicks ? Math.min(this.ticks(), m.turnTicks - 1) : this.ticks(), id, x: v[0], y: v[1], h: stamp(m) }, events);
  }

  // ---------- Mindbreaker ----------
  planning(me) {
    const { m, room } = this, n = m.turns, over = m.turnTicks ? this.ticks() - m.turnTicks : -1;
    for (const s of [0, 1]) if (room.doneOf(n, s) !== undefined) m.done[s] = true;
    if (!m.done[me] && over >= 0) this.commit();
    if (!m.done[1 - me] && over >= GRACE && room.foeOn && this.nudged !== n) { this.nudged = n; net.writePlan(room.code, this.k, n, 1 - me, '', m.turnTicks); }
    if (room.doneOf(n, 0) !== undefined && room.doneOf(n, 1) !== undefined && this.asked !== n) this.open(n);
  }
  commit() {
    const { m, room } = this, me = room.seat;
    if (m.phase !== 'plan' || m.done[me]) return false;
    m.done[me] = true;
    net.writePlan(room.code, this.k, m.turns, me, packPlan(m.plans[me]), this.ticks());
    return true;
  }
  // Beide fertig: Pläne lesen und als gemeinsamen Eintrag ausführen. Beide Geräte schreiben denselben, der erste gilt.
  async open(n) {
    const { m, room } = this, T = m.turnTicks;
    this.asked = n;
    try {
      const [a, b] = await net.readPlans(room.code, this.k, n), k = Math.max(room.doneOf(n, 0), room.doneOf(n, 1));
      if (this.m === m && m.turns === n) this.next = { n, s: 2, k: T ? Math.min(k, T - 1) : k, a, b, h: stamp(m) };
    } catch { setTimeout(() => { if (this.asked === n) this.asked = -1; }, 1000); }
  }

  quit() { this.room.end(this.room.seat, 'quit'); }
  // Ergebnis erst, wenn der Server alle eigenen Züge bestätigt hat.
  over() {
    if (this.room.pending || this.bad || !this.room.game || !(this.room.game.end || this.m.phase === 'over')) return null;
    return this.room.outcome();
  }
}
