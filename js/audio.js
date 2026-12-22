// audio.js — alle Klänge werden erzeugt, es gibt keine Tondateien.
let ctx = null, master = null, noise = null, enabled = true;

export function setSound(on) { enabled = on; if (master) master.gain.value = on ? 0.7 : 0; }

// Muss aus einer Berührung heraus aufgerufen werden, sonst bleibt der Browser stumm.
export function unlockAudio() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      const comp = ctx.createDynamicsCompressor(); comp.connect(ctx.destination);
      master = ctx.createGain(); master.gain.value = enabled ? 0.7 : 0; master.connect(comp);
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  } catch { ctx = null; }
}

function env(vol, len, at = 0, attack = 0.002) {
  const g = ctx.createGain(), t = ctx.currentTime + at;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  g.connect(master);
  return g;
}
function tone(freq, to, vol, len, type = 'sine', at = 0) {
  const o = ctx.createOscillator(), t = ctx.currentTime + at;
  o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
  o.connect(env(vol, len, at)); o.start(t); o.stop(t + len + 0.02);
}
function hiss(freq, q, vol, len, at = 0, attack = 0.002) {
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), t = ctx.currentTime + at;
  s.buffer = noise; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  s.connect(f); f.connect(env(vol, len, at, attack)); s.start(t, Math.random()); s.stop(t + len + 0.02);
}

const loud = (v) => Math.min(1, v / 1500) ** 1.3;
const SOUNDS = {
  clash: (v) => { const l = loud(v), k = 0.94 + Math.random() * 0.12; for (const [f, a, d] of [[2150, .2, .16], [3480, .13, .1], [5320, .08, .07]]) tone(f * k, f * k * 0.99, a * l, d * (0.6 + l)); hiss(4200, 1, 0.16 * l, 0.03); },
  kick: (v) => { const l = loud(v); tone(230, 85, 0.75 * l, 0.13); hiss(1700, 0.8, 0.3 * l, 0.035); tone(2600, 2500, 0.05 * l, 0.08); },
  wall: (v) => { const l = loud(v); tone(190, 120, 0.4 * l, 0.09, 'triangle'); hiss(700, 1.2, 0.2 * l, 0.04); },
  net: (v) => hiss(2600, 0.6, 0.3 * loud(v), 0.24),
  shot: (p) => { hiss(900 + p * 900, 1.4, 0.12 + 0.2 * p, 0.09); tone(1500, 700, 0.06, 0.05); },
  whistle: () => { for (const [at, len] of [[0, .14], [.19, .34]]) { tone(2350, 2330, 0.13, len, 'square', at); tone(2430, 2400, 0.1, len, 'sine', at); } },
  final: () => { for (const [at, len] of [[0, .16], [.24, .16], [.48, .7]]) { tone(2350, 2310, 0.13, len, 'square', at); tone(2430, 2390, 0.1, len, 'sine', at); } },
  goal: () => { hiss(620, 0.5, 0.55, 1.9, 0, 0.25); hiss(1300, 0.7, 0.28, 1.6, 0.05, 0.3); [392, 523, 659, 784].forEach((f, i) => tone(f, f, 0.16, 0.5, 'triangle', 0.09 * i)); },
  sad: () => { hiss(420, 0.6, 0.35, 1.2, 0, 0.2); [392, 349, 294].forEach((f, i) => tone(f, f * 0.98, 0.14, 0.4, 'triangle', 0.16 * i)); },
  coins: () => { for (let i = 0; i < 6; i++) { const f = 2300 + i * 190; tone(f, f * 0.98, 0.12, 0.16, 'sine', i * 0.06); tone(f * 1.52, f * 1.5, 0.06, 0.1, 'sine', i * 0.06); } },
  rise: () => [523, 659, 784, 1047, 1319].forEach((f, i) => { tone(f, f, 0.2, 0.45, 'triangle', 0.1 * i); tone(f * 2, f * 2, 0.06, 0.3, 'sine', 0.1 * i); }),
  reveal: () => { for (let i = 0; i < 5; i++) hiss(500 + i * 260, 1.2, 0.1 + i * 0.05, 0.1, i * 0.09); tone(330, 660, 0.2, 0.55, 'triangle', 0.42); },
  back: () => { tone(420, 1500, 0.16, 0.2); tone(1900, 1850, 0.12, 0.16, 'sine', 0.2); hiss(4200, 1, 0.12, 0.05, 0.2); },
  tick: () => tone(1150, 1100, 0.14, 0.05, 'square'),
  tap: () => { tone(2900, 2800, 0.05, 0.05); hiss(3800, 1, 0.05, 0.02); },
};

export function play(name, v = 1) {
  if (!ctx || !enabled || ctx.state !== 'running') return;
  try { SOUNDS[name](v); } catch { /* Ton ist nie wichtiger als das Spiel */ }
}

// Stöße eines Bildes: höchstens die lautesten vier.
export function playHits(events) {
  events.filter((e) => e.v > 40 && SOUNDS[e.type]).sort((a, b) => b.v - a.v).slice(0, 4).forEach((e) => play(e.type, e.v));
}
