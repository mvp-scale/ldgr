// The console in the browser: fetch the view, listen for changes, draw with the pure functions in render.js.
import { ago, obj, str, arr } from './lib.js';
import { PAGES, parseRoute, renderPage, renderDrawer, sidebar, freshness, footer, broken } from './render.js';

const $ = (s) => document.querySelector(s);
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('ledger.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('ledger.' + k, JSON.stringify(v)); } catch { /* private mode */ } },
};

let S = null, etag = null, fetched = 0, mode = 'Connecting', failed = '';
let page = 'overview', open = '', drawer = null, opener = null, depth = 0, polling = 0, seenAtEntry = '', how = 0, call = 'go';
const nav = { open: { pipeline: true }, ...obj(store.get('nav', {})) };
let rail = !!nav.rail || location.search.includes('rail');
const phone = () => matchMedia('(max-width:820px)').matches;
/** The room a drawing has inside a card, in pixels: a chart is drawn that wide and never stretched, so its text is the size of all other text. */
const room = () => { const v = $('#view'); if (!v?.clientWidth) return 0; const s = getComputedStyle(v); return Math.floor(v.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) - 30); };
const ui = () => ({ now: Date.now(), narrow: phone(), room: room(), waveOpen: store.get('waves.open', []), filters: obj(store.get('filters', {})), tlOpen: store.get('tl.open', []), actOpen: [...actOpen], seen: seenAtEntry, how, call, open, view: obj(store.get('views', {}))[page] ?? views[page], folds: obj(store.get('folds', {})) });
const actOpen = new Set(), views = {};
/** The way a page was last seen is how it is seen next time. */
const look = (id, view) => { if (view) { views[id] = view; store.set('views', { ...obj(store.get('views', {})), [id]: view }); } };
const seenKey = () => 'seen.' + str(S?.name);

async function load() {
  try {
    const r = await fetch('/api/state', { headers: etag ? { 'If-None-Match': etag } : {}, cache: 'no-store' });
    if (r.status !== 304) {
      if (!r.ok) throw new Error(`the server answered ${r.status}`);
      const next = await r.json();
      etag = r.headers.get('ETag');
      S = next;
    }
    fetched = Date.now(); failed = '';
    if (mode === 'Offline') mode = 'Live';
  } catch (e) {
    failed = str(e?.message ?? e); mode = 'Offline';
  }
  render();
}

function connect() {
  if (!window.EventSource || location.search.includes('static')) { mode = 'Static'; tick(); return; }
  let fails = 0;
  const es = new EventSource('/api/events');
  const changed = () => load();
  es.addEventListener('change', changed);
  // An agent goes silent, and work late, without any file changing, so while either is shown the heartbeat looks again.
  es.addEventListener('heartbeat', () => { const { agents, times } = obj(obj(S?.modules).reports); if (arr(agents).length || arr(times).length) load(); });
  es.onmessage = (e) => { if (str(e.data).includes('change')) changed(); };
  es.onopen = () => { fails = 0; mode = 'Live'; load(); };
  es.onerror = () => { mode = 'Reconnecting'; tick(); if (++fails >= 3) { es.close(); poll(); } };
}
function poll() { mode = 'Live'; if (!polling) polling = setInterval(load, 10000); }

/** Replace markup only when it changed, and give the keyboard its place back afterwards. */
function paint(el, html) {
  if (el.dataset.html === html) return false;
  const a = el.contains(document.activeElement) ? document.activeElement : null;
  const key = a && (a.getAttribute('data-act') ? `[data-act="${CSS.escape(a.getAttribute('data-act'))}"]${a.hasAttribute('data-id') ? `[data-id="${CSS.escape(a.getAttribute('data-id'))}"]` : ''}` : a.getAttribute('href') ? `[href="${CSS.escape(a.getAttribute('href'))}"]` : null);
  el.innerHTML = html;
  el.dataset.html = html;
  if (key) el.querySelector(key)?.focus({ preventScroll: true });
  return true;
}

function tick() {
  const pill = $('#live');
  const live = mode === 'Live';
  pill.className = 'pill num ' + (live ? 'live' : 'stale');
  pill.title = `${mode} · checked ${ago(fetched ? new Date(fetched).toISOString() : null)}`;
  paint(pill, freshness(S, Date.now(), mode));
}

function chrome() {
  // Said only when it is wrong: a file nobody has touched needs no badge.
  const chain = $('#chain'), bad = broken(S);
  chain.hidden = !bad;
  chain.textContent = bad ? 'Ledger was changed' : '';
  chain.title = bad ? str(S.chain?.error) : '';
  const name = str(S?.name);
  $('#brand').textContent = name;
  $('#mark').textContent = $('#hmark').textContent = [...name.trim()][0]?.toUpperCase() ?? '';
  $('#proj').title = name;
  $('#hproj').textContent = name;
  document.title = [name || 'LDGR', PAGES[page].title].join(' · ');
  paint($('#nav'), sidebar(S, page, nav.open, rail));
  paint($('#foot'), footer(S));
  $('#ver').textContent = S?.tool ? `v${str(S.tool)}` : '';
  $('#side').classList.toggle('rail', rail);
  const label = rail ? 'Expand sidebar' : 'Collapse sidebar';
  $('#railbtn').setAttribute('aria-label', label);
  $('#railbtn').title = label;
  tick();
}

function view() {
  const el = $('#view');
  if (!S) { paint(el, failed ? '<div class="card broken" role="alert"><h2>The ledger server is not reachable</h2><p>Start it with <code>ldgr serve</code>, then reload this page.</p></div>' : '<div class="empty">Loading…</div>'); return; }
  const top = el.scrollTop, left = el.querySelector('.kan')?.scrollLeft ?? 0;
  if (paint(el, renderPage(S, page, ui()))) { el.scrollTop = top; const k = el.querySelector('.kan'); if (k) k.scrollLeft = left; }
}

function panel() {
  const d = $('#drawer'), html = drawer && S ? renderDrawer(S, drawer, ui()) : '';
  const wasOpen = d.classList.contains('open');
  if (html) {
    const key = str(drawer.task ?? drawer.cap), same = d.dataset.key === key;
    if (paint($('#dbody'), html) && !same) d.scrollTop = 0;
    d.dataset.key = key;
  }
  d.classList.toggle('open', !!html);
  d.inert = !html;
  $('#scrim').classList.toggle('open', !!html);
  $('#app').inert = !!html;
  if (html && !wasOpen) d.querySelector('.x')?.focus({ preventScroll: true });
  if (!html && wasOpen) { (opener && document.contains(opener) ? opener : document.querySelector(`#view [href="${CSS.escape(opener?.getAttribute?.('href') ?? '#none')}"]`))?.focus({ preventScroll: true }); delete d.dataset.key; }
}

function render() { chrome(); view(); panel(); }

// What the address opens (a part, a wave, a goal, a decision, a practice) may sit below the fold.
const toPart = () => { if (open) $('#view').querySelector('[data-at]')?.scrollIntoView?.({ block: 'nearest' }); };

function route() {
  const r = parseRoute(location.hash);
  menu(false);
  if (r.page) {
    const moved = r.page !== page;
    // A page with levels starts each one at its top.
    const deeper = PAGES[r.page].levels && (r.open ?? '') !== open;
    drawer = null; depth = 0;
    if (moved && r.page === 'activity') { seenAtEntry = store.get(seenKey(), ''); }
    page = r.page; open = r.open ?? ''; look(page, r.view);
    const group = PAGES[page].group;
    if (moved) { nav.open[group] = true; saveNav(); }
    render();
    if (moved || deeper) $('#view').scrollTop = 0;
    toPart();
    if (page === 'activity' && arr(S?.feed)[0]) store.set(seenKey(), str(S.feed[0].id));
  } else {
    drawer = r;
    depth += 1;
    render();
  }
}

function closeDrawer() {
  if (!drawer) return;
  if (depth > 0 && history.length > depth) { history.go(-depth); depth = 0; } else location.hash = '#/' + page;
}

/** What the address opened shuts on the first click, like any other. The address lets go of it too, so a link to it works again. */
function letGo() { open = ''; history.replaceState(null, '', '#/' + page); }
const saveNav = () => store.set('nav', { open: nav.open, rail });
function menu(open) {
  $('#side').classList.toggle('menu', open);
  $('#menubtn').setAttribute('aria-expanded', String(open));
  $('#menuscrim').classList.toggle('open', open);
}
function toggle(key, id) { const s = new Set(store.get(key, [])); s.has(id) ? s.delete(id) : s.add(id); store.set(key, [...s]); }

const ACTS = {
  nav(el) {
    const id = el.dataset.id, section = el.closest('.grp');
    if (rail) { rail = false; nav.open[id] = true; } else nav.open[id] = !section.classList.contains('open');
    saveNav(); chrome();
  },
  rail() { rail = !rail; saveNav(); chrome(); },
  menu() { menu(!$('#side').classList.contains('menu')); },
  close: closeDrawer,
  fold(el) {
    if (el.dataset.id === `ov.${open}` || el.dataset.id === 'waves.closed') letGo();
    store.set('folds', { ...obj(store.get('folds', {})), [el.dataset.id]: el.dataset.open !== 'true' }); view();
  },
  how(el) { how = Number(el.dataset.id); view(); },
  call(el) { call = el.dataset.id; view(); document.querySelector(`[data-act=call][data-id="${call}"]`)?.focus({ preventScroll: true }); },
  wave(el) { const id = el.dataset.id; if (id === open) { letGo(); store.set('waves.open', store.get('waves.open', []).filter((x) => x !== id)); } else toggle('waves.open', id); view(); },
  group(el) { const id = el.dataset.id; actOpen.has(id) ? actOpen.delete(id) : actOpen.add(id); view(); },
  timeline(el) {
    const id = el.dataset.id, s = new Set(store.get('tl.open', []));
    s.delete(id); s.delete('-' + id); s.add(el.dataset.open === 'true' ? '-' + id : id);
    store.set('tl.open', [...s]); view();
  },
  theme() {
    const r = document.documentElement;
    r.dataset.theme = r.dataset.theme === 'dark' ? 'light' : 'dark';
    store.set('theme', r.dataset.theme);
  },
};

function start() {
  const theme = store.get('theme', null) ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.dataset.theme = theme === 'dark' ? 'dark' : 'light';
  document.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]');
    if (act && act.tagName !== 'SELECT') { ACTS[act.dataset.act]?.(act); return; }
    if (e.target.id === 'scrim') return closeDrawer();
    if (e.target.id === 'menuscrim') return menu(false);
    const link = e.target.closest('a[href^="#/"]');
    if (link) { if (!drawer) opener = link; if (link.getAttribute('href') === location.hash) menu(false); return; }
    const row = e.target.closest('[data-href]');
    if (row && !e.target.closest('a,button')) { opener = row.querySelector('a'); location.hash = row.dataset.href; }
  });
  document.addEventListener('change', (e) => { if (e.target.dataset?.act === 'filter') { store.set('filters', { ...obj(store.get('filters', {})), [e.target.dataset.id]: e.target.value }); view(); $('#view').scrollTop = 0; } });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (drawer) closeDrawer(); else menu(false); }
    const act = e.target.closest?.('g[data-act]');
    if (act && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); ACTS[act.dataset.act]?.(act); }
  });
  window.addEventListener('hashchange', route);
  matchMedia('(max-width:820px)').addEventListener('change', () => render());
  let drawn = room();      // the charts are drawn for the width
  if (window.ResizeObserver) new ResizeObserver(() => { if (room() !== drawn && S && !broken(S)) { drawn = room(); view(); } }).observe($('#view'));
  setInterval(() => { if (S && !broken(S)) { view(); panel(); } tick(); }, 30000);   // relative times move on
  setInterval(() => { if (mode === 'Live') load(); }, 60000);
  setInterval(tick, 1000);   // seconds pass in the pill
  const first = parseRoute(location.hash);
  if (first.page) { page = first.page; open = first.open ?? ''; look(page, first.view); } else drawer = first;
  if (page === 'activity') seenAtEntry = store.get('seen.last', '');
  nav.open[PAGES[page].group] ??= true;
  chrome(); view();
  load().then(() => {
    toPart();
    if (page === 'activity' && arr(S?.feed)[0]) { seenAtEntry = store.get(seenKey(), ''); view(); store.set(seenKey(), str(S.feed[0].id)); }
    connect();
  });
}

start();
