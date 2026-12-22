import test from 'node:test';
import assert from 'node:assert/strict';
import { stakeOf, prizeOf, skillOf, placeOf, PLACES, newCareer, parseCareer, dumpCareer, reserveOf, canPlay, suggest, enter, settle, streak, winsIn, formatCaps, drawOpponent, drawForm, goalsOf, ruleOf, sit, cashNet, topTable } from '../../js/league.js';
import { TEXT } from '../../js/i18n.js';
import { FORMATIONS, ruleById } from '../../js/config.js';
import { mulberry32 } from '../../js/bot.js';

const play = (c, n, won) => { assert.ok(enter(c, n, {}), `Liga ${n}`); return settle(c, won); };

test('Einsätze: 0, 5, 10, 25, 50 … immer das 2- bis 2,5-Fache, ohne Ende und ohne Rundungsfehler', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => Number(stakeOf(n))), [0, 5, 10, 25, 50, 100, 250, 500, 1000, 2500]);
  for (let n = 2; n < 400; n++) { const a = stakeOf(n), b = stakeOf(n + 1); assert.ok(b >= a * 2n && 2n * b <= a * 5n, `Liga ${n}`); }
  assert.equal(prizeOf(1), 1n); assert.equal(prizeOf(3), 10n);
});

test('Bot wird mit jeder Liga stärker, nie sprunghaft, und erreicht das Maximum nie', () => {
  assert.equal(skillOf(1), 0);
  for (let n = 1; n < 300; n++) { const d = skillOf(n + 1) - skillOf(n); assert.ok(d > 0 && d < 0.025, `Liga ${n}: ${d}`); }
  assert.ok(skillOf(5) < 0.06 && skillOf(25) < 0.45 && skillOf(50) > 0.9 && skillOf(300) < 1);
});

test('Liga 1 kostet nichts und bringt 1, ab Liga 2 geht es um den Einsatz', () => {
  const c = newCareer();
  assert.equal(play(c, 1, false).delta, 0n); assert.equal(c.caps, 0n);
  for (let i = 0; i < 4; i++) assert.equal(play(c, 1, true).up, 0);
  assert.equal(play(c, 1, true).up, 2); assert.equal(c.caps, 5n);
  assert.equal(play(c, 2, true).delta, 5n); assert.equal(c.caps, 10n);
  assert.equal(play(c, 2, false).delta, -5n); assert.equal(c.caps, 5n);
  assert.equal(play(c, 2, false).delta, -5n); assert.equal(c.caps, 0n);
  assert.equal(c.max, 2, 'freie Ligen bleiben frei'); assert.ok(!canPlay(c, 2)); assert.equal(suggest(c), 1);
});

test('Einsatz ist ab dem Anstoß weg, eine Partie wird nur einmal abgerechnet', () => {
  const c = { ...newCareer(), caps: 60n, max: 5 };
  assert.ok(enter(c, 5, {})); assert.equal(c.caps, 10n);
  assert.ok(!enter(c, 2, {}), 'keine zweite Partie nebenher');
  settle(c, true); assert.equal(c.caps, 110n); assert.equal(settle(c, true), null); assert.equal(c.caps, 110n);
  assert.ok(!enter(c, 6, {}), 'gesperrte Liga');
});

test('Aufstieg ab Liga 3 braucht Form und Kronkorken', () => {
  const c = { ...newCareer(), caps: 5000n, max: 3 };
  play(c, 3, true); play(c, 3, true); assert.equal(c.max, 3); assert.equal(streak(c), 2);
  play(c, 2, true); assert.equal(streak(c), 2, 'tiefere Ligen zählen nicht');
  assert.equal(play(c, 3, true).up, 4); assert.equal(c.form, '');
  for (const w of [1, 0, 1, 1, 0, 1, 0, 1]) play(c, 4, !!w);
  assert.equal(c.max, 4); assert.equal(winsIn(c), 5);
  play(c, 4, false); assert.equal(play(c, 4, true).up, 5, '6 aus 10 reicht auch ohne Serie');
  const poor = { ...newCareer(), caps: 10n, max: 3 };
  for (let i = 0; i < 2; i++) play(poor, 3, true);
  poor.caps = 20n; play(poor, 3, true); assert.ok(poor.ready); assert.equal(poor.max, 3);
  play(poor, 3, false); assert.ok(poor.ready, 'geschaffte Form verfällt nicht');
  poor.caps = 49n; assert.equal(play(poor, 1, true).up, 4, 'steigt auf, sobald die Kronkorken reichen');
});

test('ein Aufstieg wirft niemanden mit einer Niederlage auf null zurück', () => {
  for (let n = 3; n < 120; n++) {
    const c = { ...newCareer(), caps: reserveOf(n) - 1n, max: n - 1, ready: true };
    play(c, 1, false); assert.equal(c.max, n - 1, `Liga ${n} zu früh frei`);
    assert.equal(play(c, 1, true).up, n); assert.equal(suggest(c), n);
    play(c, n, false); assert.ok(c.caps >= stakeOf(n)); assert.ok(suggest(c) < n && suggest(c) >= n - 2, 'danach wird eine leichtere Liga vorgeschlagen');
  }
});

test('Speichern und Laden, kaputte Daten schaden nicht', () => {
  const c = { ...newCareer(), caps: 123456789012345678901n, max: 51, form: 'WL' };
  assert.deepEqual(parseCareer(dumpCareer(c)), c);
  for (const bad of [null, '', '{', '[]', '{"caps":-3,"max":"x","form":5}', '{"caps":"1e9"}']) assert.deepEqual(parseCareer(bad), newCareer());
  assert.equal(parseCareer({ caps: '10', max: 3, open: { n: 3 } }).caps, 20n, 'unlesbare Partie: Einsatz zurück');
});

test('Zahlen sind lesbar und werden nie aufgerundet', () => {
  assert.deepEqual([0n, 999n, 2500n, 25000n, 100000n, 2500000n, 1999999n, -50n].map((v) => formatCaps(v).replace('\u00a0', ' ')), ['0', '999', '2.500', '25.000', '100 Tsd.', '2,5 Mio.', '1,99 Mio.', '−50']);
  assert.equal(formatCaps(2500000n, 'en'), '2.5M'); assert.equal(formatCaps(25n * 10n ** 47n), '2,5e48');
  for (let n = 1; n < 300; n++) for (const l of ['de', 'en']) assert.ok(formatCaps(stakeOf(n), l).length <= 12, formatCaps(stakeOf(n), l));
});

test('Gegner wechseln, sehen nie aus wie man selbst, jeder Ort hat einen Namen', () => {
  const seen = new Set();
  for (let i = 0; i < 80; i++) { const o = drawOpponent(20, 'crown'); assert.notEqual(o.team, 'crown'); assert.ok(Math.abs(o.skill - skillOf(20)) <= 0.036); seen.add(o.form); }
  assert.equal(seen.size, FORMATIONS.length, 'alle Formationen kommen vor');
  for (const p of PLACES) for (const l of Object.keys(TEXT)) assert.ok(TEXT[l][p], `${p} ${l}`);
  assert.equal(placeOf(1), PLACES[0]); assert.equal(placeOf(9999), PLACES.at(-1));
});

test('nötige Tore steigen mit der Liga: 2, 3, 4', () => {
  assert.deepEqual([1, 10, 11, 25, 26, 400].map(goalsOf), [2, 2, 3, 3, 4, 4]);
  for (let n = 1; n < 60; n++) assert.equal(ruleById(ruleOf(n)).target, goalsOf(n));
});

test('Bot-Formation: zufällig eine der vorhandenen, nie zweimal hintereinander', () => {
  const rng = mulberry32(4), count = {}; let last = '';
  for (let i = 0; i < 600; i++) { const f = drawForm(rng, last); assert.ok(FORMATIONS.some((x) => x.id === f)); assert.notEqual(f, last); count[f] = (count[f] || 0) + 1; last = f; }
  assert.ok(Object.values(count).length === FORMATIONS.length && Object.values(count).every((n) => n > 60), JSON.stringify(count));
});

test('Mindbreaker: eigene Leiter, gemeinsamer Vorrat, Form zählt ab Liga 1', () => {
  const c = parseCareer({ caps: '1000', max: 7, form: 'WW' }), m = c.mind;
  assert.deepEqual([m.max, m.caps, suggest(m)], [1, 1000n, 1]); assert.ok(!canPlay(m, 2));
  play(m, 1, false); assert.equal(m.max, 1, 'Niederlage macht nichts frei'); play(m, 1, true); play(m, 1, true); assert.equal(m.max, 1);
  assert.equal(play(m, 1, true).up, 2); assert.equal(c.caps, 1003n); assert.deepEqual([c.max, c.form, c.games], [7, 'WW', 0], 'klassisch bleibt unberührt');
  play(m, 2, true); assert.equal(c.caps, 1008n); play(c, 7, true); assert.equal(m.caps, 1258n); assert.equal(m.form, 'W');
  assert.ok(enter(c, 5, {})); assert.ok(enter(m, 2, {}), 'in beiden Spielarten darf eine Partie offen sein'); assert.equal(c.caps, 1203n);
  const back = parseCareer(dumpCareer({ ...c, open: null })); assert.deepEqual([back.mind.max, back.mind.form, back.caps, back.mind.open], [2, 'W', 1208n, null], 'unlesbare Partie: Einsatz zurück');
  back.mind.caps += 1n; assert.equal(back.caps, 1209n);
});

test('Online-Tisch: Einsatz liegt auf dem Tisch, Sieg verdoppelt, Abbruch gibt ihn zurück', () => {
  const c = { ...newCareer(), caps: 60n, max: 2 }, seat = { code: '123456', seat: 1, n: 5, k: 1 };
  assert.equal(topTable(c), 5); assert.ok(sit(c, seat)); assert.equal(c.caps, 10n); assert.ok(!sit(c, { ...seat, n: 1 }), 'nur ein Tisch');
  assert.deepEqual(parseCareer(dumpCareer(c)), c, 'übersteht das Schließen');
  assert.equal(cashNet(c, 'void').delta, 0n); assert.equal(c.caps, 60n); assert.equal(cashNet(c, 'won'), null, 'nur einmal');
  sit(c, seat); assert.equal(cashNet(c, 'won').delta, 50n); assert.equal(c.caps, 110n); assert.equal(c.max, 3, 'Kronkorken zählen für den Aufstieg');
  sit(c, seat); assert.equal(cashNet(c, 'lost').delta, -50n); assert.equal(c.caps, 60n); assert.equal(c.games, 0);
  assert.ok(!sit(c, { ...seat, n: 6 })); sit(c, { ...seat, n: 1 }); assert.equal(cashNet(c, 'won').delta, 1n);
  assert.equal(parseCareer({ caps: '5', net: { code: 'x', seat: 3 } }).net, null);
});
