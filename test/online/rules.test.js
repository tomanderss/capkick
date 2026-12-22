// Sicherheitsregeln direkt gegen den Datenbank-Emulator, ohne App.
import test from 'node:test';
import assert from 'node:assert/strict';
const NOW = { '.sv': 'timestamp' }, DB = 'http://127.0.0.1:9100/capkick', NS = 'ns=demo-capkick-default-rtdb';
async function user() {
  const r = await (await fetch('http://127.0.0.1:9199/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"returnSecureToken":true}' })).json();
  const call = (method, path, body) => fetch(`${DB}${path && `/${path}`}.json?${NS}${r.idToken ? `&auth=${r.idToken}` : ''}`, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  return { uid: r.localId, put: async (p, v) => (await call('PUT', p, v)).ok, patch: async (v) => (await call('PATCH', '', v)).ok, del: async (p) => (await call('DELETE', p)).ok, get: async (p) => { const x = await call('GET', p); return x.ok ? x.json() : 'nein'; } };
}
const seat = (u, o = {}) => ({ uid: u.uid, ready: 1, name: 'A', team: 'crown', form: 'square', ...o });
const meta = (u, o = {}) => ({ host: u.uid, v: 1, at: NOW, league: 5, rule: 'g2', turn: 15, mind: 0, ...o });
const cfg = (k = 1) => ({ k, t0: 'crown', t1: 'bolt', f0: 'square', f1: 'square', ko: 0 });
const entry = (o = {}) => ({ n: 0, s: 0, k: 5, id: 5, x: 0, y: -500, h: 'x', ...o });
const fresh = () => String(100000 + Math.floor(Math.random() * 900000));
async function room({ on = true, mind = 0, start = true } = {}) {
  const [a, b, x] = await Promise.all([user(), user(), user()]), code = fresh(), R = `rooms/${code}`;
  assert.ok(await a.patch({ [`${R}/meta`]: meta(a, { mind }), [`${R}/seats/0`]: seat(a) })); assert.ok(await b.put(`${R}/seats/1`, seat(b)));
  if (on) assert.ok(await a.put(`${R}/on/0`, true) && await b.put(`${R}/on/1`, true));
  if (start) assert.ok(await a.put(`${R}/games/1/cfg`, cfg()));
  return { a, b, x, code, R };
}

test('Raum: nur der Gastgeber legt an, Tisch bleibt wie er ist, zwei Plätze', async () => {
  const { a, b, x, code, R } = await room({ start: false });
  assert.equal(await x.put(`${R}/meta`, meta(x)), false, 'überschreiben'); assert.equal(await a.put(`${R}/meta/league`, 1), false, 'Einsatz ändern'); assert.equal(await a.put(`${R}/meta/rule`, 'g1'), false);
  assert.equal(await x.put(`${R}/seats/1`, seat(x)), false, 'Platz stehlen'); assert.equal(await x.put(`${R}/seats/2`, seat(x)), false); assert.equal(await a.put(`${R}/seats/1`, seat(a)), false);
  assert.equal(await b.put(`${R}/seats/1`, seat(b, { name: 'x'.repeat(17) })), false, 'Name zu lang'); assert.equal(await x.put(`${R}/on/0`, NOW), false, 'andere abmelden');
  const c = fresh(); assert.equal(await x.patch({ [`rooms/${c}/meta`]: meta(a), [`rooms/${c}/seats/0`]: seat(a) }), false, 'im Namen anderer'); assert.equal(await x.put('rooms/abc/meta', meta(x)), false);
  assert.equal(await x.del(R), false); assert.equal(await b.del(R), false); assert.equal(await x.get('rooms'), 'nein', 'keine Liste aller Räume'); assert.equal((await b.get(R)).meta.league, 5);
  assert.ok(await a.del(R), 'ohne Partie darf der Gastgeber löschen'); assert.equal(await b.get(R), null); assert.ok(code);
});

test('Anstoß erst, wenn beide zugesagt haben, und nur einmal', async () => {
  const { a, b, x, R } = await room({ start: false });
  await b.put(`${R}/seats/1/ready`, -1); assert.equal(await a.put(`${R}/games/1/cfg`, cfg()), false, 'Gast hat abgesagt');
  await b.put(`${R}/seats/1/ready`, 1); assert.equal(await x.put(`${R}/games/1/cfg`, cfg()), false); assert.equal(await a.put(`${R}/games/2/cfg`, cfg(2)), false, 'Partie 2 ohne Zusage');
  assert.ok(await a.put(`${R}/games/1/cfg`, cfg())); assert.equal(await a.put(`${R}/games/1/cfg`, { ...cfg(), ko: 1 }), false); assert.equal(await a.del(R), false, 'läuft schon');
});

test('Züge: nur eigene, der Reihe nach, nie nachträglich, keine nach dem Ende', async () => {
  const { a, b, x, R } = await room(), L = `${R}/games/1/log`;
  assert.equal(await x.put(`${L}/0`, entry()), false, 'Fremder'); assert.equal(await b.put(`${L}/0`, entry()), false, 'für den anderen schießen'); assert.equal(await a.put(`${L}/1`, entry({ n: 1 })), false, 'überspringen');
  assert.ok(await a.put(`${L}/0`, entry())); assert.equal(await a.put(`${L}/0`, entry({ y: -900 })), false, 'ändern'); assert.equal(await a.del(`${L}/0`), false);
  assert.ok(await a.put(`${L}/1`, entry({ n: 1, s: 1, id: 0, y: 0, k: 1800 })), 'Zeit des anderen abgelaufen');
  assert.equal(await a.put(`${R}/games/1/end`, { by: 1, why: 'quit' }), false, 'für den anderen aufgeben'); assert.equal(await a.put(`${R}/games/1/end`, { by: 1, why: 'left' }), false, 'der andere ist da');
  await b.put(`${R}/on/1`, NOW); assert.equal(await a.put(`${R}/games/1/end`, { by: 1, why: 'left' }), false, 'erst eben weg'); assert.equal(await b.put(`${R}/on/1`, 5), false, 'Zeit fälschen');
  assert.ok(await b.put(`${R}/games/1/end`, { by: 1, why: 'quit' })); assert.equal(await a.put(`${R}/games/1/end`, { by: 0, why: 'void' }), false); assert.equal(await a.put(`${L}/2`, entry({ n: 2 })), false);
});

test('Mindbreaker: Plan bleibt geheim, bis beide da sind, und steht dann fest', async () => {
  const { a, b, x, code, R } = await room({ mind: 1 }), P = `plans/${code}/1/0`, done = (s, text) => ({ [`${P}/${s}`]: text, [`${R}/games/1/done/0/${s}`]: 100 });
  assert.ok(await a.patch(done(0, '5,0,-900'))); assert.equal(await b.get(`${P}/0`), 'nein'); assert.equal(await b.get(P), 'nein'); assert.equal(await x.get(`${P}/0`), 'nein'); assert.equal(await a.get(`${P}/0`), '5,0,-900');
  assert.equal(await a.patch({ [`${P}/0`]: '5,0,-100' }), false, 'nachträglich ändern'); assert.equal(await a.put(`${P}/1`, '10,0,900'), false, 'für den anderen planen'); assert.equal(await x.put(`${P}/1`, ''), false);
  const e = { n: 0, s: 2, k: 100, a: '5,0,-900', b: '10,0,900', h: 'x' }; assert.equal(await a.put(`${R}/games/1/log/0`, e), false, 'zweiter Plan fehlt');
  assert.ok(await b.patch(done(1, '10,0,900'))); assert.equal(await b.get(`${P}/0`), '5,0,-900'); assert.equal(await a.get(`${P}/1`), '10,0,900');
  assert.equal(await b.put(`${R}/games/1/log/0`, { ...e, a: '5,0,-1' }), false, 'verfälschter Plan'); assert.ok(await b.put(`${R}/games/1/log/0`, e));
});

test('Zielen zeigen nur die, die am Tisch sitzen', async () => {
  const { a, x, code } = await room(); assert.ok(await a.put(`aim/${code}/0`, '5,0,1,1')); assert.equal(await a.put(`aim/${code}/1`, '5,0,1,1'), false); assert.equal(await x.put(`aim/${code}/0`, 'x'), false); assert.equal(await a.put(`aim/${code}/0`, 'x'.repeat(50)), false);
});
