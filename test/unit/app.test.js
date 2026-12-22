import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { TEXT } from '../../js/i18n.js';
import { TEAMS, RULES } from '../../js/config.js';
import { CRESTS } from '../../js/art.js';
const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

test('alle Sprachen haben dieselben Texte, alles Genutzte gibt es', () => {
  const keys = Object.keys(TEXT.de).sort();
  for (const l of Object.keys(TEXT)) assert.deepEqual(Object.keys(TEXT[l]).sort(), keys, l);
  for (const id of [...TEAMS.map((x) => x.id), ...RULES.map((r) => r.id)]) assert.ok(TEXT.de[id], id);
  for (const m of read('js/app.js').matchAll(/\bt\('(\w+)'/g)) assert.ok(TEXT.de[m[1]] !== undefined, m[1]);
  for (const x of TEAMS) assert.ok(CRESTS[x.id], x.id);
});

test('Offline-Liste: jede Datei steht drin und existiert', () => {
  const list = [...read('sw.js').match(/ASSETS = \[([\s\S]*?)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  for (const f of list) assert.ok(existsSync(new URL(f, root)), f);
  for (const d of ['js', 'css', 'icons']) for (const f of readdirSync(new URL(d, root))) assert.ok(list.includes(`${d}/${f}`), `${d}/${f} fehlt in sw.js`);
  for (const i of JSON.parse(read('manifest.json')).icons) assert.ok(list.includes(i.src), i.src);
  assert.match(read('sw.js'), /cache: 'reload'/, 'Update darf keine zwischengespeicherten Dateien übernehmen');
  assert.ok(read('sw.js').includes(`capkick-${JSON.parse(read('package.json')).version}`), 'Version in sw.js und package.json gleich halten');
});
