// Adds the Architecture page to the console, then fetches the map. It awaits nothing at the top, so it has run before the app starts.
import { addPage } from '../console/render.js';
import page from './page.js';

let map = null, failed = '';
addPage('dev', { title: 'Architecture', group: 'dev', levels: true, fn: (S, ui) => page(map, ui.open, { narrow: ui.narrow, failed, ui }) },
  { id: 'dev', title: 'Dev', icon: '<path d="m8 7-5 5 5 5M16 7l5 5-5 5"/>' });

fetch('/dev/map.json', { cache: 'no-store' })
  .then((r) => { if (!r.ok) throw new Error(`the server answered ${r.status}`); return r.json(); })
  .then((m) => { map = m; })
  .catch((e) => { failed = String(e?.message ?? e); })
  // The app redraws on a change of address; this tells it to look again.
  .finally(() => { if (location.hash.startsWith('#/dev')) window.dispatchEvent(new Event('hashchange')); });
