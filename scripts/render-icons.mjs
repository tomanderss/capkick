// Erzeugt die App-Icons aus demselben Korken, der auch im Spiel liegt: node scripts/render-icons.mjs
import { createRequire } from 'node:module';
import { capSVG } from '../js/art.js';
import { teamById } from '../js/config.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const cap = capSVG({ ...teamById('crown') });
const page = (size, scale) => `<body style="margin:0"><style>.cap{position:absolute;left:50%;top:50%;width:${scale * 100}%;transform:translate(-50%,-50%)}</style>
<div style="position:relative;width:${size}px;height:${size}px;overflow:hidden;background:#1B8157">
<svg viewBox="0 0 100 100" style="position:absolute;inset:0"><rect width="100" height="50" fill="#1F8C60"/><g fill="none" stroke="#FFF8E7" stroke-opacity=".75" stroke-width="2.4"><path d="M0 50H100"/><circle cx="50" cy="50" r="${scale * 59}"/></g><circle cx="51.6" cy="53" r="${scale * 48}" fill="#041C16" fill-opacity=".34"/></svg>${cap}</div>`;
const b = await chromium.launch();
for (const [name, size, scale] of [['icon-180', 180, 0.74], ['icon-192', 192, 0.74], ['icon-512', 512, 0.74], ['icon-maskable-512', 512, 0.62]]) {
  const p = await b.newPage({ viewport: { width: size, height: size } });
  await p.setContent(page(size, scale));
  await p.screenshot({ path: new URL(`../icons/${name}.png`, import.meta.url).pathname });
  await p.close();
}
await b.close();
