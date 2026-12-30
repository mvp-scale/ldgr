// How heavy each console page is on a big ledger: node sim/pages-size.mjs <project>. Free, reads only.
import { view } from '../core/view.mjs'; import { openProject } from '../core/store.mjs'; import { PAGES, renderPage } from '../console/render.js';
const t0 = performance.now(), S = JSON.parse(JSON.stringify(view(openProject(process.argv[2])))), kb = (x) => `${Math.round(JSON.stringify(x).length / 1024)} KB`;
console.log(`data ${kb(S)}, worked out in ${Math.round(performance.now() - t0)} ms; heaviest: ${Object.entries(S).map(([k, v]) => [k, JSON.stringify(v)?.length ?? 0]).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, n]) => `${k} ${Math.round(n / 1024)} KB`).join(', ')}`);
const f = {}; for (const t of S.tasks) for (const [k, v] of Object.entries(t)) f[k] = (f[k] ?? 0) + JSON.stringify(v ?? null).length;
console.log(`a task's heaviest: ${Object.entries(f).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, n]) => `${k} ${Math.round(n / 1024)} KB`).join(', ')}`);
for (const id of Object.keys(PAGES)) { const at = performance.now(), html = renderPage(S, id, { now: Date.now(), folds: {}, waveOpen: [], tlOpen: [], actOpen: [] }); console.log(`  ${id.padEnd(10)} ${String(Math.round(html.length / 1024)).padStart(5)} KB  ${String((html.match(/<[a-z]/g) ?? []).length).padStart(6)} elements  ${Math.round(performance.now() - at)} ms`); }
