// net.js — Verbindung zu Firebase (Realtime Database + Anmeldung). Wird erst geladen, wenn jemand online spielt.
// Gleiches Projekt und gleiche Anmeldung wie Coop Number Games, eigener Bereich `capkick/`.
// Die Werte unten sind öffentlich; geschützt wird über die Regeln in firebase/database.rules.json.
import { PROTO } from './online.js';

const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);     // Entwicklung und Tests: immer der Emulator
const CONFIG = LOCAL
  ? { apiKey: 'demo', projectId: 'demo-capkick', databaseURL: 'http://127.0.0.1:9100?ns=demo-capkick-default-rtdb' }
  : {
    apiKey: 'AIzaSyAVpCzaRbJu6C1nSNRQCjD3MLwf5wijPbY', authDomain: 'coop-number-sums.firebaseapp.com',
    databaseURL: 'https://coop-number-sums-default-rtdb.europe-west1.firebasedatabase.app', projectId: 'coop-number-sums',
    storageBucket: 'coop-number-sums.firebasestorage.app', messagingSenderId: '380862882686', appId: '1:380862882686:web:87d4831bd678ca2723092f',
  };

let starting = null, fb = null, offset = 0, up = false;
const upCalls = new Set();
export const serverNow = () => Date.now() + offset;
export const isUp = () => up;

const late = (p, ms = 12000) => Promise.race([p, new Promise((_, no) => { setTimeout(() => no(new Error('timeout')), ms); })]);
// 'net' = keine Verbindung, 'rules' = Server lehnt ab
const kindOf = (e) => (/permission/i.test(`${e?.code} ${e?.message}`) ? 'rules' : 'net');

export function connect() {
  starting ||= late((async () => {
    const [app, auth, db] = await Promise.all(['app', 'auth', 'database'].map((n) => import(`../vendor/firebase/firebase-${n}.js`)));
    const a = app.initializeApp(CONFIG), au = auth.getAuth(a), base = db.getDatabase(a);
    if (LOCAL) auth.connectAuthEmulator(au, 'http://127.0.0.1:9199', { disableWarnings: true });
    // Erst abwarten, ob eine bestehende Anmeldung zurückkommt. Sofort anonym anzumelden würde sie überschreiben.
    const user = await new Promise((ok, no) => {
      let tried = false;
      auth.onAuthStateChanged(au, (u) => { if (u) ok(u); else if (!tried) { tried = true; auth.signInAnonymously(au).catch(no); } }, no);
    });
    fb = { ...db, base, uid: user.uid, name: user.isAnonymous ? '' : user.displayName || '' };
    db.onValue(db.ref(base, '.info/serverTimeOffset'), (s) => { offset = s.val() || 0; });
    db.onValue(db.ref(base, '.info/connected'), (s) => { up = s.val() === true; upCalls.forEach((f) => f(up)); });
    return { uid: fb.uid, name: fb.name };
  })()).catch((e) => { starting = null; throw Object.assign(new Error('connect'), { kind: kindOf(e) }); });
  return starting;
}

const at = (code, path = '') => fb.ref(fb.base, `capkick/rooms/${code}${path && `/${path}`}`);
const ask = async (p) => { try { return await late(p); } catch (e) { throw Object.assign(new Error('ask'), { kind: kindOf(e) }); } };

export const readRoom = async (code) => (await ask(fb.get(at(code)))).val();

export async function openRoom(table, seat) {
  for (let i = 0; ; i++) {
    const code = String(100000 + Math.floor(Math.random() * 900000));
    try {
      await ask(fb.update(at(code), { meta: { ...table, host: fb.uid, v: PROTO, at: fb.serverTimestamp() }, 'seats/0': { ...seat, uid: fb.uid, ready: 1 } }));
      return code;
    } catch (e) { if (e.kind !== 'rules' || i >= 3) throw e; }             // Code vergeben: nächster Versuch
  }
}
export const dropRoom = (code) => fb.update(fb.ref(fb.base, 'capkick'), { [`rooms/${code}`]: null, [`plans/${code}`]: null }).then(() => true, () => false);
export const takeSeat = (code, seat) => ask(fb.set(at(code, 'seats/1'), { ...seat, uid: fb.uid, ready: 1 }));

// true = angenommen, false = abgelehnt (jemand war schneller). Ohne Netz wartet der Aufruf, bis es wieder da ist.
export const write = (code, path, value) => fb.set(at(code, path), value).then(() => true, () => false);

// Mindbreaker: Plan verdeckt ablegen und im selben Schreibvorgang „fertig“ melden. Lesbar wird er erst, wenn beide da sind.
export const writePlan = (code, k, n, seat, text, ticks) => fb.update(fb.ref(fb.base, 'capkick'), { [`plans/${code}/${k}/${n}/${seat}`]: text, [`rooms/${code}/games/${k}/done/${n}/${seat}`]: ticks }).then(() => true, () => false);
export const readPlans = (code, k, n) => Promise.all([0, 1].map(async (s) => (await ask(fb.get(fb.ref(fb.base, `capkick/plans/${code}/${k}/${n}/${s}`)))).val() ?? ''));

// Nach längerer Zeit im Hintergrund ist die alte Leitung oft tot, ohne dass es jemand merkt: neu aufbauen.
export const redial = () => { if (fb) { fb.goOffline(fb.base); fb.goOnline(fb.base); } };

// Raum beobachten und selbst als anwesend gelten. Rückgabe beendet beides.
export function watch(code, seat, onRoom) {
  const me = at(code, `on/${seat}`);
  const here = (is) => { if (is) fb.onDisconnect(me).set(fb.serverTimestamp()).then(() => fb.set(me, true)).catch(() => {}); };
  upCalls.add(here); here(up);
  const off = fb.onValue(at(code), (s) => onRoom(s.val()));
  return () => {
    off(); upCalls.delete(here);
    fb.onDisconnect(me).cancel().catch(() => {}); fb.set(me, fb.serverTimestamp()).catch(() => {});
  };
}

// Zielen live zeigen: flüchtiger Knoten neben dem Raum, höchstens etwa zehnmal pro Sekunde.
let aimAt = 0, aimTimer = 0;
const aimRef = (code, seat) => fb.ref(fb.base, `capkick/aim/${code}/${seat}`);
export function sendAim(code, seat, text) {
  clearTimeout(aimTimer);
  const go = () => { aimAt = Date.now(); fb.set(aimRef(code, seat), text).catch(() => {}); };
  const wait = text === null ? 0 : 100 - (Date.now() - aimAt);
  if (wait <= 0) go(); else aimTimer = setTimeout(go, wait);
}
export const watchAim = (code, seat, cb) => fb.onValue(aimRef(code, seat), (s) => cb(s.val()), () => {});
