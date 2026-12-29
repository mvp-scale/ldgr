// Routes, navigation and the frame around a page, as pure functions of the view: no DOM, so node can test every one.
import { E, arr, obj, num, str, short, plural, money, on, byId, card, cmd, needing, needs, needWords, heldWave, budget, tells, aside, sentences } from './lib.js';
import how from './pages/how.js';
import overview from './pages/overview.js';
import board from './pages/board.js';
import waves from './pages/waves.js';
import activity from './pages/activity.js';
import spend from './pages/spend.js';
import timeline from './pages/timeline.js';
import decisions from './pages/decisions.js';
import { goals, built } from './pages/standards.js';
import rules from './pages/rules.js';
import lessons from './pages/lessons.js';
import { journey, people } from './pages/journey.js';
import { taskDrawer, capDrawer } from './pages/drawer.js';

export const PAGES = {
  how: { title: 'How it works', group: 'guide', fn: how },
  overview: { title: 'Overview', group: 'pipeline', fn: overview },
  timeline: { title: 'Timeline', group: 'pipeline', fn: timeline },
  board: { title: 'Board', group: 'pipeline', fn: board },
  waves: { title: 'Waves', group: 'pipeline', fn: waves },
  activity: { title: 'Activity', group: 'pipeline', fn: activity },
  spend: { title: 'Spend', group: 'pipeline', module: 'spend', fn: spend },
  goals: { title: 'Goals', group: 'value', module: 'standards', fn: goals },
  journey: { title: 'Journey', group: 'value', module: 'journey', fn: journey },
  people: { title: 'People', group: 'value', module: 'journey', fn: people },
  built: { title: 'Stack', group: 'governance', module: 'standards', fn: built },
  decisions: { title: 'Decisions', group: 'governance', fn: decisions },
  lessons: { title: 'Lessons', group: 'governance', fn: lessons },
  rules: { title: 'Rules', group: 'governance', fn: rules },
};
/** Addresses that were pages once still land where their content went. */
const MOVED = { standards: 'built', assumptions: 'decisions', sources: 'built' };
const pageId = (id) => { const now = Object.hasOwn(MOVED, id) ? MOVED[id] : id; return Object.hasOwn(PAGES, now) ? now : 'overview'; };
const MODULE_TITLES = { sessions: 'Sessions', recheck: 'Recheck', spend: 'Spend', runs: 'Runs', knowledge: 'Knowledge', sources: 'Sources', journey: 'Journey', standards: 'Standards', reports: 'Reports' };

const ICON = (d, cls) => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const CHEV = ICON('<path d="m9 6 6 6-6 6"/>', 'chev');
export const GROUPS = [
  { id: 'guide', title: 'Guide', icon: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>' },
  { id: 'pipeline', title: 'Pipeline', icon: '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.5 6H14a4 4 0 0 1 4 4v5.5"/>' },
  { id: 'value', title: 'Value', icon: '<path d="M6 3h12l4 6-10 12L2 9z"/><path d="M2 9h20M12 21 8 9l4-6 4 6-4 12"/>' },
  { id: 'governance', title: 'Governance', icon: '<path d="M12 3v18M7 21h10M5 7h14"/><path d="m5 7-3 6a3 3 0 0 0 6 0z"/><path d="m19 7-3 6a3 3 0 0 0 6 0z"/>' },
];

const safeDecode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
/** "#/board" is a page; "#/built/database" is that page with one part opened, and "#/waves/W2", "#/goals/G1" and "#/decisions/D4"
 *  likewise name one thing on theirs, as "#/overview/runs" names its running card; "#/task/T1" and "#/cap/x" open the drawer over whatever page is showing. */
const OPENS = ['overview', 'built', 'waves', 'goals', 'decisions'];

/** Adds a page, and the sidebar group it sits in, that is not part of the console: what is shown while working on the tool.
 *  A page with `levels` has addresses under its own. */
export function addPage(id, page, group) {
  PAGES[id] = page;
  if (page.levels) OPENS.push(id);
  if (!GROUPS.some((g) => g.id === group.id)) GROUPS.push(group);
}
export function parseRoute(hash) {
  const h = str(hash).replace(/^#\/?/, '');
  if (h.startsWith('task/')) return { task: safeDecode(h.slice(5)) };
  if (h.startsWith('cap/')) return { cap: safeDecode(h.slice(4)) };
  const [name, ...rest] = h.split('/'), page = pageId(name);
  const known = Object.hasOwn(PAGES, name) || Object.hasOwn(MOVED, name);   // an unknown address opens nothing
  return known && OPENS.includes(page) && rest.join('/') ? { page, open: safeDecode(rest.join('/')) } : { page };
}

export const broken = (S) => !!S && S.chain?.ok === false;

export function brokenPage(S) {
  const c = obj(S.chain);
  return `<div class="card broken" role="alert"><h2>The ledger does not replay</h2><p>No work is shown, because what the file says can no longer be trusted.</p>${c.error ? `<pre class="code">${E(c.error)}</pre>` : ''}<p>Run ${cmd('ldgr check')} to find the line. If a write was cut off between the append and the head pin, ${cmd('ldgr pin-head')} repairs it; anything else is refused until the file is restored.</p><div class="small">${plural(num(c.lines), 'line')}${c.head ? ` · last good head ${E(c.head)}` : ''}</div></div>`;
}

/** Whether a project has a page: the module it draws from is on. */
const there = (S, p) => !p.module || on(S, p.module);

export function renderPage(S, page, ui) {
  const p = PAGES[pageId(page)];
  if (broken(S)) return brokenPage(S);
  if (!there(S, p)) return card('', `<div class="empty">The ${E(MODULE_TITLES[p.module])} module is off for this project. Turn it on with ${cmd('ldgr module on ' + p.module)}</div>`);
  return p.fn(S, ui);
}

export function renderDrawer(S, route, ui) {
  if (!S || broken(S)) return '';
  if (route.task !== undefined) return taskDrawer(S, route.task, ui);
  if (route.cap !== undefined) return on(S, 'journey') ? capDrawer(S, route.cap) : `<button type="button" class="x" data-act="close" aria-label="Close">✕</button><h2 id="dtitle">Journey is off</h2><div class="small">The Journey module is off for this project.</div>`;
  return '';
}

export function navGroups(S) {
  return GROUPS.map((g) => ({ ...g, pages: Object.entries(PAGES).filter(([, p]) => p.group === g.id && there(S, p)).map(([id, p]) => ({ id, title: p.title })) })).filter((g) => g.pages.length);
}

export function sidebar(S, page, open = {}, rail = false) {
  return navGroups(S).map((g) => {
    if (g.pages.length === 1) { const [p] = g.pages, on = p.id === page; return `<section class="grp one"><a class="grph${on ? ' on' : ''}" href="#/${p.id}" title="${E(p.title)}"${on ? ' aria-current="page"' : ''}>${ICON(g.icon, 'gi')}<span class="lbl">${E(p.title)}</span></a></section>`; }
    const here = g.pages.some((p) => p.id === page), isOpen = Object.hasOwn(open, g.id) ? open[g.id] : here;
    return `<section class="grp${isOpen ? ' open' : ''}${here ? ' has-on' : ''}" data-g="${g.id}"><button class="grph" type="button" data-act="nav" data-id="${g.id}" aria-expanded="${isOpen && !rail}" aria-controls="g-${g.id}" title="${g.title}">${ICON(g.icon, 'gi')}<span class="lbl">${g.title}</span>${CHEV}</button><div class="grpb" id="g-${g.id}"><div>${g.pages.map((p) => `<a href="#/${p.id}"${p.id === page ? ' class="on" aria-current="page"' : ''}>${E(p.title)}</a>`).join('')}</div></div></section>`;
  }).join('');
}

/** The status light and sentence in the header. */
export function health(S) {
  if (!S) return { level: 'amber', sentence: 'Loading…' };
  if (broken(S)) return { level: 'red', sentence: 'Ledger broken · work is hidden until it replays' };
  const counted = needing(S), tasks = byId(S);
  const level = counted.some((a) => a.tone === 'stop') ? 'red' : counted.length ? 'amber' : 'green';
  const live = [...tasks.values()].find((t) => t.lane === 'in_progress'), next = tasks.get(str(arr(S.next)[0])), held = heldWave(S);
  // Work that a wave holds back is waiting, not idle.
  const doing = live ? `Working · ${str(live.id)} ${str(live.title)}` : next ? `Idle · next ${str(next.id)} ${str(next.title)}` : !tasks.size ? 'New project · no tasks yet' : held ? `Waiting · ${str(held.id)}: ${arr(held.waits).join('; ')}` : 'Idle · nothing ready';
  return { level, sentence: `${short(doing, 90)} · ${needWords(needs(S).n)}`, says: needs(S).says };
}

export function chainPill(S) {
  const c = obj(S?.chain);
  return broken(S) ? { cls: 'pill bad', long: `✕ chain broken · ${plural(num(c.lines), 'line')}`, short: '✕ broken', tip: str(c.error) }
    : { cls: 'pill', long: '✓ Intact', short: '✓ Intact', tip: `${plural(num(c.lines), 'entry', 'entries')}, none changed or missing. Last: ${str(c.head)}` };
}

export function footer(S) {
  if (!S) return '—';
  const { spent: sum, guard, says } = budget(S), shown = on(S, 'spend') && !broken(S), why = sentences(says, 'total', ...(guard === null ? [] : ['guard']));
  const said = sum === 'unknown' ? `cost unknown${guard === null ? '' : ', guard ' + money(guard)}` : `${sum}${guard === null ? '' : ' of ' + money(guard)}`;
  const spent = shown ? ` · <span${tells(why)}>${E(said)}</span>${aside(why)}` : '';
  return `${plural(num(S.chain?.lines), 'entry', 'entries')}${spent}`;
}
