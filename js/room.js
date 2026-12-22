// room.js — ein Online-Raum aus Sicht eines Geräts: Platz nehmen, Einsatz, Anstoß, Rückspiel, Ergebnis. Kein DOM.
//
// `career.net` = { code, seat, n: Tisch, k: Partie } gibt es genau so lange, wie ein Einsatz auf dem Tisch liegt.
import * as net from './net.js';
import { AWAY_MS, logOf, newMatch, replay, settleBoard } from './online.js';
import { sit, cashNet } from './league.js';

export class Room {
  constructor(code, seat, career, { keep, change, aim }) {
    Object.assign(this, { code, seat, career, keep, change, aim, r: null, k: career.net?.k || 1, since: 0, offs: [], asked: 0, pending: 0 });
  }
  open() {
    this.since = net.serverNow();
    this.offs = [net.watch(this.code, this.seat, (r) => this.see(r)), net.watchAim(this.code, 1 - this.seat, (a) => this.aim(a))];
  }
  close() { this.offs.forEach((f) => f()); this.offs = []; }

  get foeSeat() { return this.r?.seats?.[1 - this.seat] || null; }
  get foeOn() { return this.r?.on?.[1 - this.seat] === true; }
  get foeLeft() { return !this.foeSeat || this.foeSeat.ready < 0; }
  get game() { const g = this.r?.games?.[this.k]; return g?.cfg ? g : null; }
  get log() { return logOf(this.game); }
  get cfg() {
    const { cfg: c } = this.game, { meta, seats } = this.r;
    return { n: meta.league, rule: meta.rule, turn: meta.turn, mind: meta.mind, teams: [c.t0, c.t1], forms: [c.f0, c.f1], kickoff: c.ko, names: [0, 1].map((s) => seats[s]?.name || '') };
  }

  see(r) {
    this.r = r;
    if (r?.meta && net.isUp() && r.on?.[this.seat] !== true && this.offs.length) net.write(this.code, `on/${this.seat}`, true);   // eine alte Verbindung hat uns abgemeldet
    this.kickoff();
    this.change();
  }
  // Der Gastgeber stößt an, sobald beide bereit und wirklich da sind.
  kickoff() {
    if (this.seat || !this.career.net || !this.r?.meta || this.game || !this.foeOn || document.hidden) return;
    const [a, b] = [0, 1].map((s) => this.r.seats?.[s]), before = this.r.games?.[this.k - 1]?.cfg;
    if (!(a?.ready >= this.k && b?.ready >= this.k)) return;
    net.write(this.code, `games/${this.k}/cfg`, { k: this.k, t0: a.team, t1: b.team, f0: a.form, f1: b.form, ko: before ? 1 - before.ko : Math.random() < 0.5 ? 0 : 1 });
  }

  // Stand aus dem Protokoll nachspielen. Passt er nicht zusammen, wird die Partie ohne Wertung beendet.
  board() {
    const { m, ok } = replay(this.cfg, this.log);
    if (!ok) this.end(this.seat, 'void');
    return ok ? m : newMatch(this.cfg);
  }
  doneOf(n, s) { return this.game?.done?.[n]?.[s]; }                    // Ticks, nach denen der Plan stand (Mindbreaker)
  // Firebase zeigt eigene Schreibvorgänge sofort an, auch wenn der Server sie danach ablehnt. Solange einer
  // unbestätigt ist (`pending`), darf nichts abgerechnet werden.
  track(p) { this.pending++; return p.then((ok) => { this.pending--; this.change(); return ok; }); }
  send(entry) { return this.track(net.write(this.code, `games/${this.k}/log/${entry.n}`, entry)); }
  end(by, why) { return this.track(net.write(this.code, `games/${this.k}/end`, { by, why })); }

  // Sekunden, bis der verschwundene Mitspieler verliert. Wer selbst gerade erst kommt, wartet auch die volle Zeit.
  awayLeft() {
    if (this.foeOn || !this.game || !net.isUp()) return -1;
    return Math.max(0, Math.ceil((Math.max(this.r.on?.[1 - this.seat] || 0, this.since) + AWAY_MS - net.serverNow()) / 1000));
  }
  claim() { if (Date.now() - this.asked > 3000) { this.asked = Date.now(); this.end(1 - this.seat, 'left'); } }

  // Ergebnis nach dem Protokoll auf dem Server. Das Protokoll geht vor, danach zählt `end`.
  outcome() {
    const { m, ok } = replay(this.cfg, this.log), e = this.game.end;
    if (ok && settleBoard(m).phase === 'over') return { res: m.winner === this.seat ? 'won' : 'lost', why: '', m };
    if (!e) return null;
    return e.why === 'void' ? { res: 'void', why: 'void', m } : { res: e.by === this.seat ? 'lost' : 'won', why: e.why, m };
  }
  cash(res) { const p = cashNet(this.career, res); this.keep(); return p; }

  again() {
    if (!sit(this.career, { code: this.code, seat: this.seat, n: this.r.meta.league, k: this.k + 1 })) return false;
    this.k++; this.keep();
    net.write(this.code, `seats/${this.seat}/ready`, this.k);
    return true;
  }
  // Verlassen vor dem Anstoß. Erst absagen: danach lässt der Server keinen Anstoß mehr zu. false = Partie läuft schon.
  async leave() {
    const open = !!this.career.net;
    if (open && !net.isUp()) { this.close(); return true; }             // ohne Netz bleibt der Platz vorgemerkt
    await net.write(this.code, `seats/${this.seat}/ready`, -1);
    if (open) {
      let r; try { r = await net.readRoom(this.code); } catch { this.close(); return true; }
      if (r?.games?.[this.k]?.cfg) return false;
      this.cash('void');
      if (!r?.games) await (this.seat ? net.write(this.code, 'seats/1', null) : net.dropRoom(this.code));
    }
    this.close();
    return true;
  }
}
