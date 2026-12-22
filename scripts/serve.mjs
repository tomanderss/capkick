// Kleiner Webserver für Entwicklung und Tests: node scripts/serve.mjs [Port]
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' };
// `patch(pfad, text)` darf Textdateien beim Ausliefern verändern (Tests für Updates).
export const serve = (port, patch) => new Promise((ok) => {
  const s = http.createServer(async (q, r) => {
    const p = normalize(decodeURIComponent(q.url.split('?')[0])).replace(/^(\.\.[/\\])+/, '');
    try { let b = await readFile(join(root, p.endsWith('/') ? `${p}index.html` : p)); if (patch && p.endsWith('.js')) b = patch(p, String(b)); r.writeHead(200, { 'content-type': types[extname(p)] || 'text/html' }); r.end(b); }
    catch { r.writeHead(404); r.end(); }
  }).listen(port, () => ok(s));
});
if (process.argv[1] === fileURLToPath(import.meta.url)) { const p = Number(process.argv[2]) || 8100; await serve(p); console.log(`http://localhost:${p}`); }
