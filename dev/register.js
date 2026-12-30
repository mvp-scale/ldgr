// Adds the Architecture and Simulations pages to the console, then fetches what they show. It awaits nothing at the top, so it has run
// before the app starts.
import { addPage } from '../console/render.js';
import page from './page.js';
import sims from './sims.js';

const DEV = { id: 'dev', title: 'Dev', icon: '<path d="m8 7-5 5 5 5M16 7l5 5-5 5"/>' };
let map = null, failed = '', results = null, unread = '';
addPage('dev', { title: 'Architecture', group: 'dev', levels: true, fn: (S, ui) => page(map, ui.open, { narrow: ui.narrow, failed, ui }) }, DEV);
addPage('sims', { title: 'Simulations', group: 'dev', fn: (S, ui) => sims(results, { failed: unread, ui }) }, DEV);

const get = (path) => fetch(path, { cache: 'no-store' }).then((r) => { if (!r.ok) throw new Error(`the server answered ${r.status}`); return r.json(); });
/** The app redraws on a change of address; this tells it to look again. */
const redraw = (at) => { if (location.hash.startsWith(at)) window.dispatchEvent(new Event('hashchange')); };

get('/dev/map.json').then((m) => { map = m; }).catch((e) => { failed = String(e?.message ?? e); }).finally(() => redraw('#/dev'));

/** Read again every five seconds while the page is open, and drawn again only when something is new. */
let seen = '';
const read = () => get('/dev/sims.json').then((r) => { results = r; unread = ''; }).catch((e) => { unread = String(e?.message ?? e); })
  .finally(() => { const now = JSON.stringify(results) + unread; if (now !== seen) { seen = now; redraw('#/sims'); } });
read();
setInterval(() => { if (location.hash.startsWith('#/sims')) read(); }, 5000);
window.addEventListener('hashchange', (e) => { if (e.isTrusted && location.hash.startsWith('#/sims')) read(); });
