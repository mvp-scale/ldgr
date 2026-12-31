// Adds the Architecture and Simulations pages to the console, then fetches what they show. It awaits nothing at the top, so it has run
// before the app starts.
import { addPage } from '../console/render.js';
import page from './page.js';
import sims, { chosen, playable, played } from './sims.js';
import { BEAT, PACE, SPEEDS, clampAt, verbOf } from './replay.js';
import { lastOf } from './screen.js';

const DEV = { id: 'dev', title: 'Dev', icon: '<path d="m8 7-5 5 5 5M16 7l5 5-5 5"/>' };
const play = { at: 0, n: 0, playing: false, speed: 1, picked: null, tab: 'replay', run: 'chain' };
let screen = {}, timer = null, map = null, failed = '', results = null, unread = '';
addPage('dev', { title: 'Architecture', group: 'dev', levels: true, fn: (S, ui) => page(map, ui.open, { narrow: ui.narrow, failed, ui }) }, DEV);
addPage('sims', { title: 'Simulations', group: 'dev', fn: (S, ui) => { screen = ui; return sims(results, { failed: unread, ui, play }); } }, DEV);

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

// ---------- the replay: it moves its own part of the page, so the rest stands still ----------
/** One command on or back; on a phone, which shows a whole step at once, one step. */
function moved(r, by) {
  const n = play.n + by; if (!screen.narrow && n >= 0 && n <= lastOf(r, play.at)) return { n };
  const at = clampAt(r, play.at + by); return at === play.at ? {} : { at, n: by < 0 ? lastOf(r, at) : 0 };
}
const run = () => chosen(results, play.run)?.route;
function show(change = {}) {
  const r = run(), box = document.getElementById('replay'); if (!r || !box) return;
  Object.assign(play, { picked: null }, change); play.at = clampAt(r, play.at); if (play.at === r.scenes.length - 1) play.playing = false;
  const was = document.activeElement?.dataset?.replay; box.innerHTML = played(r, { ...play, run: chosen(results, play.run).id }, screen, playable(results));
  if (was) box.querySelector(`[data-replay="${was}"]${was === 'at' ? '.on' : ''}`)?.focus({ preventScroll: true });
  clearTimeout(timer); if (play.playing) timer = setTimeout(() => (document.getElementById('replay') ? show(moved(r, 1)) : Object.assign(play, { playing: false })), (screen.narrow ? PACE : BEAT) / play.speed);
}
const DO = {
  play: (r) => show({ playing: !play.playing, ...(!play.playing && play.at === r.scenes.length - 1 ? { at: 0, n: 0 } : {}) }), back: (r) => show({ playing: false, ...moved(r, -1) }), next: (r) => show({ playing: false, ...moved(r, 1) }),
  // The other tab changes the rest of the page too.
  tab: (r, el) => { Object.assign(play, { tab: el.dataset.n, playing: false }); redraw('#/sims'); },
  run: (r, el) => show({ run: el.dataset.n, playing: false, at: 0, n: 0 }),
  speed: () => show({ speed: SPEEDS[(SPEEDS.indexOf(play.speed) + 1) % SPEEDS.length] }), at: (r, el) => show({ playing: false, at: Number(el.dataset.n), n: 0 }),
};
/** A call on the map goes to where the run first typed it; one it never used says what it is for. */
function call(r, id) { const at = r.scenes.findIndex((s) => s.calls.includes(id)); show(at < 0 ? { playing: false, picked: id } : { playing: false, at, n: Math.max(0, r.scenes[at].typed.findIndex((c) => verbOf(c) === id)), picked: id }); document.querySelector(`#replay [data-act=call][data-id="${id}"]`)?.focus({ preventScroll: true }); }
function act(e) {
  const box = e.target.closest?.('#replay'), r = run(); if (!box || !r) return; const el = e.target.closest('[data-replay],[data-act=call]'); if (!el) return;
  if (e.type === 'keydown' && (!['Enter', ' '].includes(e.key) || el.tagName === 'BUTTON')) return;
  e.preventDefault(); e.stopImmediatePropagation(); if (el.dataset.replay) DO[el.dataset.replay](r, el); else call(r, el.dataset.id);
}
for (const type of ['click', 'keydown']) window.addEventListener(type, act, true);
