// What `ldgr serve --dev` adds to the server: the page with the view switched in, the map, the simulations' results,
// and this folder's own files by exact name.
// Loaded only when the tool runs from its source, so none of it is built into dist/ldgr.mjs.
import { resolve } from 'node:path';
import { folder } from '../core/assets.mjs';
import modules from '../modules/index.mjs';
import { buildMap } from './map.mjs';
import words from './words.mjs';
import { latest } from '../sim/results.mjs';

const KIT = resolve(import.meta.dirname, '..');
const OWN = folder(import.meta.dirname);
const BROWSER = ['register.js', 'page.js', 'sims.js', 'replay.js', 'screen.js', 'dev.css'];

/** The list is read every few seconds, so it goes without what LDGR answered to each call; one run is read with it. */
export const listBody = (rows) => JSON.stringify(rows, (key, value) => (key === 'answer' && typeof value === 'string' ? undefined : value));
export function runBody(rows, folder) { const row = rows.find((r) => r.folder === folder && r.route); return row ? JSON.stringify(row) : null; }
const kept = () => latest(resolve(KIT, 'sim/runs'));

/** The answer to one address, or null to leave it to the server. `console` is the server's own file list. */
export default function answers(path, consoleFiles) {
  if (path === '/') {
    // The script goes before the app's, so the page is registered by the time the app reads the address.
    const page = consoleFiles.read('index.html');
    return page === null ? null : { ext: '.html', body: page.replace('</head>', '<link rel="stylesheet" href="/dev/dev.css">\n</head>')
      .replace('<script type="module" src="/console/app.js">', '<script type="module" src="/dev/register.js"></script>\n<script type="module" src="/console/app.js">') };
  }
  if (path === '/dev/map.json') return { ext: '.json', body: JSON.stringify(buildMap(KIT, words, modules)) };
  if (path === '/dev/sims.json') return { ext: '.json', body: listBody(kept()) };
  const run = /^\/dev\/run\/(.+)\.json$/.exec(path)?.[1];
  if (run) { const body = runBody(kept(), run); return body === null ? null : { ext: '.json', body }; }
  const name = path.startsWith('/dev/') ? path.slice('/dev/'.length) : '';
  return BROWSER.includes(name) ? { ext: name.slice(name.lastIndexOf('.')), body: OWN.read(name) } : null;
}
