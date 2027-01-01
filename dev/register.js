// Adds the Architecture and Simulations pages to the console, then fetches what they show. It awaits nothing at the top, so it has run
// before the app starts.
import { addPage } from '../console/render.js';
import page from './page.js';
import sims, { addressed, callsOf, chosen, playable, played } from './sims.js';
import { BEAT, PACE, SPEEDS, clampAt, verbOf } from './replay.js';
import { ended, lastOf } from './screen.js';

const DEV = { id: 'dev', title: 'Dev', icon: '<path d="m8 7-5 5 5 5M16 7l5 5-5 5"/>' };
const play = { at: 0, n: 0, mark: false, playing: false, speed: 1, picked: null, tab: 'replay', run: 'chain', kept: '' };
let screen = {}, timer = null, map = null, failed = '', results = null, unread = '';
addPage('dev', { title: 'Architecture', group: 'dev', levels: true, fn: (S, ui) => page(map, ui.open, { narrow: ui.narrow, failed, ui }) }, DEV);
// With `levels`, one kept run has an address of its own: #/sims/<folder>, and /<which calls> after it.
addPage('sims', { title: 'Simulations', group: 'dev', levels: true, fn: (S, ui) => { screen = ui; const [folder] = addressed(ui.open); if (ui.open) { play.tab = 'results'; want(folder); } return sims(results, { failed: unread, ui, play, full: ui.open ? runs[folder] : undefined }); } }, DEV);

const get = (path) => fetch(path, { cache: 'no-store' }).then((r) => { if (!r.ok) throw new Error(`the server answered ${r.status}`); return r.json(); });
/** The app redraws on a change of address; this tells it to look again. */
const redraw = (at) => { if (location.hash.startsWith(at)) window.dispatchEvent(new Event('hashchange')); };

get('/dev/map.json').then((m) => { map = m; }).catch((e) => { failed = String(e?.message ?? e); }).finally(() => redraw('#/dev'));

/** One run with its answers, read once: a kept run is never rewritten. */
const runs = {};
function want(folder) {
  if (Object.hasOwn(runs, folder)) return;
  runs[folder] = null;
  get(`/dev/run/${encodeURIComponent(folder)}.json`).then((r) => { runs[folder] = r; }, (e) => { runs[folder] = { error: String(e?.message ?? e) }; }).finally(() => redraw('#/sims'));
}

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
const run = () => chosen(results, play.run, play.kept)?.route;
/** Whether there is nothing left to play: a phone shows a whole step at once. */
const over = (r) => (screen.narrow ? play.at === r.scenes.length - 1 : ended(r, play.at, play.n));
function show(change = {}) {
  Object.assign(play, { picked: null, mark: false }, change); const r = run(), box = document.getElementById('replay'); if (!r || !box) return;
  play.at = clampAt(r, play.at); if (over(r)) play.playing = false;
  const was = document.activeElement?.dataset?.replay, words = document.activeElement?.getAttribute('aria-label'), now = chosen(results, play.run, play.kept); box.innerHTML = played(r, { ...play, run: now.id, kept: now.folder }, screen, playable(results));
  if (was) box.querySelector(`[data-replay="${was}"]${was === 'at' ? '.on' : was === 'kept' ? `[aria-label="${words}"]` : ''}`)?.focus({ preventScroll: true });
  clearTimeout(timer); if (play.playing) timer = setTimeout(() => (document.getElementById('replay') ? show(moved(r, 1)) : Object.assign(play, { playing: false })), (screen.narrow ? PACE : BEAT) / play.speed);
}
/** Another run is shown from its start. */
const pick = (id, kept) => { const to = chosen(results, id, kept); show({ run: id, kept: id === 'random' ? to.folder : play.kept, playing: false, at: 0, n: 0 }); };
const DO = {
  play: (r) => show({ playing: !play.playing, ...(!play.playing && over(r) ? { at: 0, n: 0 } : {}) }), back: (r) => show({ playing: false, ...moved(r, -1) }), next: (r) => show({ playing: false, ...moved(r, 1) }),
  // The other tab changes the rest of the page too.
  tab: (r, el) => { Object.assign(play, { tab: el.dataset.n, playing: false }); redraw('#/sims'); },
  run: (r, el) => pick(el.dataset.n, play.kept), kept: (r, el) => pick('random', el.dataset.n), broke: (r) => show({ playing: false, ...r.broke }),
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

// ---------- one kept run, opened ----------
/** A number plays the run from its call; "Show it" brings the call that broke into view, whatever the filter. */
window.addEventListener('click', (e) => {
  const el = e.target.closest?.('[data-run]'), [folder, only] = addressed(screen.open), row = runs[folder]; if (!el || !row?.route) return;
  const i = Number(el.dataset.n);
  if (el.dataset.run === 'call') {
    const { at, n } = callsOf(row.route)[i];
    Object.assign(play, { tab: 'replay', run: row.id, kept: row.folder, at, n, mark: true, playing: false, picked: null }); location.hash = '#/sims';
    return;
  }
  const filter = document.querySelector(`#view select[data-id="sims:${folder}"]`), into = () => document.getElementById(`call-${i}`)?.scrollIntoView({ block: 'center' });
  if (filter && filter.value !== 'all') { filter.value = 'all'; filter.dispatchEvent(new Event('change', { bubbles: true })); }
  // An address that says which calls draws the page once more, so the row is looked for after that.
  if (only) setTimeout(into); else into();
});
/** A choice made in the filter takes the place of the one the address named. */
window.addEventListener('change', (e) => {
  const [folder, only] = addressed(screen.open);
  if (only && e.target.dataset?.id === `sims:${folder}`) location.hash = `#/sims/${encodeURIComponent(folder)}`;
});
/** Back from a run, the list is where it was left. */
let left = 0;
window.addEventListener('hashchange', (e) => {
  if (!e.isTrusted) return;
  const was = new URL(e.oldURL).hash, view = document.getElementById('view');
  if (was === '#/sims' && location.hash.startsWith('#/sims/')) left = view.scrollTop;
  // After the app has drawn the list again, which it starts at the top.
  else if (was.startsWith('#/sims/') && location.hash === '#/sims' && play.tab === 'results') setTimeout(() => { view.scrollTop = left; });
});
