// Routes, navigation and the frame around a page, as pure functions of the view: no DOM, so node can test every one.
import { E, obj, num, str, plural, money, on, card, cmd, budget, tells, aside, sentences } from './lib.js';
import how from './pages/how.js';
import overview from './pages/overview.js';
import board from './pages/board.js';
import activity from './pages/activity.js';
import spend from './pages/spend.js';
import timeline from './pages/timeline.js';
import decisions from './pages/decisions.js';
import { goals, built } from './pages/standards.js';
import rules from './pages/rules.js';
import lessons from './pages/lessons.js';
import journey from './pages/journey.js';
import { pitch, domain, partOf } from './pages/pitch.js';
import { taskDrawer, capDrawer } from './pages/drawer.js';

/** Every page, in the order the panel shows them. `promise` is the one thing the page is for, said at its top. A page seen more than one way names its `views`, the first being how it starts; `opens` is
 *  the view that shows one thing the address names. */
export const PAGES = {
  overview: { title: 'Overview', promise: 'See what needs you.', group: 'home', fn: overview },
  board: { title: 'Board', promise: 'See where every task stands.', group: 'pipeline', fn: board },
  activity: { title: 'Activity', promise: 'See everything that changed.', group: 'pipeline', fn: activity },
  timeline: { title: 'Timeline', promise: 'See what is left, and when.', group: 'pipeline', fn: timeline, views: { chart: 'Chart', list: 'List' }, opens: 'list' },
  spend: { title: 'Spend', promise: 'Know what the work costs.', group: 'pipeline', module: 'spend', fn: spend, views: { wave: 'Wave', model: 'Model', vendor: 'Vendor' } },
  pitch: { title: 'Pitch', promise: 'Why this project exists.', group: 'foundation', fn: pitch },
  domain: { title: 'Domain', promise: 'The world it lives in.', group: 'foundation', fn: domain },
  journey: { title: 'Journey', promise: 'What people go through, step by step.', group: 'foundation', module: 'journey', or: 'foundation', fn: journey, views: { phases: 'Phases', people: 'People' } },
  goals: { title: 'Goals', promise: 'Know if we are succeeding.', group: 'foundation', module: 'standards', fn: goals },
  built: { title: 'Stack', promise: 'What it is built on, and why.', group: 'foundation', module: 'standards', fn: built },
  lessons: { title: 'Lessons', promise: 'What we learned, so it is not repeated.', group: 'governance', fn: lessons },
  decisions: { title: 'Decisions', promise: 'What we chose, and why.', group: 'governance', fn: decisions },
  rules: { title: 'Rules', promise: 'What every agent must follow.', group: 'governance', fn: rules },
  how: { title: 'How it works', promise: 'Agents are guided. Knowledge is never guessed.', group: 'guide', fn: how },
};
const pageId = (id) => (Object.hasOwn(PAGES, id) ? id : 'overview');
const MODULE_TITLES = { sessions: 'Sessions', recheck: 'Recheck', spend: 'Spend', runs: 'Runs', knowledge: 'Knowledge', sources: 'Sources', journey: 'Journey', foundation: 'Foundation', standards: 'Standards', reports: 'Reports' };

const ICON = (d, cls) => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const CHEV = ICON('<path d="m9 6 6 6-6 6"/>', 'chev');
export const GROUPS = [
  { id: 'home', title: 'Overview', icon: '<path d="M4 11 12 4l8 7"/><path d="M6 9.500V20h12V9.500"/>' },
  { id: 'pipeline', title: 'Pipeline', icon: '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.5 6H14a4 4 0 0 1 4 4v5.5"/>' },
  { id: 'foundation', title: 'Foundation', icon: '<path d="M6 3h12l4 6-10 12L2 9z"/><path d="M2 9h20M12 21 8 9l4-6 4 6-4 12"/>' },
  { id: 'governance', title: 'Governance', icon: '<path d="M12 3v18M7 21h10M5 7h14"/><path d="m5 7-3 6a3 3 0 0 0 6 0z"/><path d="m19 7-3 6a3 3 0 0 0 6 0z"/>' },
  { id: 'guide', title: 'How it works', icon: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>' },
];

const safeDecode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
/** "#/board" is a page; "#/timeline/list" is that page seen one way; "#/built/database" is that page with one part opened, and
 *  "#/timeline/W2", "#/goals/G1" and "#/decisions/D4" likewise name one thing on theirs, as "#/overview/runs" names its running card;
 *  "#/task/T1" and "#/cap/x" open the drawer over whatever page is showing. */
const OPENS = ['overview', 'built', 'timeline', 'goals', 'decisions', 'lessons'];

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
  const [name, ...rest] = h.split('/'), page = pageId(name), said = safeDecode(rest.join('/'));
  if (!said || page !== name) return { page };          // an unknown address opens nothing
  const { views, opens } = PAGES[page];
  if (views && Object.hasOwn(views, said)) return { page, view: said };
  return OPENS.includes(page) ? { page, open: said, ...(opens ? { view: opens } : {}) } : { page };
}

export const broken = (S) => !!S && S.chain?.ok === false;

export function brokenPage(S) {
  const c = obj(S.chain);
  return `<div class="card broken" role="alert"><h2>The ledger does not replay</h2><p>No work is shown, because what the file says can no longer be trusted.</p>${c.error ? `<pre class="code">${E(c.error)}</pre>` : ''}<p>Run ${cmd('ldgr check')} to find the line. If a write was cut off between the append and the head pin, ${cmd('ldgr pin-head')} repairs it; anything else is refused until the file is restored.</p><div class="small">${plural(num(c.lines), 'line')}${c.head ? ` · last good head ${E(c.head)}` : ''}</div></div>`;
}

/** Whether a project has a page: the module it draws from is on, or the other one it can be drawn from. */
const there = (S, p) => !p.module || on(S, p.module) || (p.or !== undefined && on(S, p.or));

/** The top of every page: its name and its promise. On Overview that is the project, and the first sentence of its pitch. */
function heading(S, id) {
  const { title, promise } = PAGES[id], pitch = id === 'overview' ? str(partOf(S, 'pitch')?.row?.text ?? S.north_star?.statement).split(/(?<=[.!?])\s/)[0] : '';
  return promise ? `<div class="hero"><h1>${E((id === 'overview' && str(S.name)) || title)}</h1><p>${E(pitch || promise)}</p></div>` : '';
}

export function renderPage(S, page, ui) {
  const p = PAGES[pageId(page)];
  if (broken(S)) return brokenPage(S);
  const top = heading(S, pageId(page));
  if (!there(S, p)) return top + card('', `<div class="empty">The ${E(MODULE_TITLES[p.module])} module is off for this project. Turn it on with ${cmd('ldgr module on ' + p.module)}</div>`);
  return top + p.fn(S, p.views ? { ...ui, view: Object.hasOwn(p.views, str(ui?.view)) ? ui.view : Object.keys(p.views)[0], views: p.views } : ui);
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

/** What the pill in the header says: how long ago the work last changed, in one unit; or that the page cannot know. */
export function freshness(S, now, mode) {
  const at = Date.parse(S?.last ?? '');
  if (S && Number.isNaN(at) && mode === 'Live') return 'No updates yet';
  if (Number.isNaN(at) || !['Live', 'Static'].includes(mode)) return mode;
  const s = Math.max(0, Math.floor((now - at) / 1000));
  return `Last update ${s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`} ago`;
}

export function footer(S) {
  if (!S) return '—';
  const { spent: sum, guard, says } = budget(S), shown = on(S, 'spend') && !broken(S), why = sentences(says, 'total', ...(guard === null ? [] : ['guard']));
  const said = sum === 'unknown' ? `cost unknown${guard === null ? '' : ', limit ' + money(guard)}` : `${sum}${guard === null ? '' : ' of ' + money(guard)}`;
  const spent = shown ? ` · <span${tells(why)}>${E(said)}</span>${aside(why)}` : '';
  const kept = broken(S) ? '' : 'Every entry is as it was written: none changed or missing.';
  return `<span${tells(kept)}>${plural(num(S.chain?.lines), 'entry', 'entries')}</span>${aside(kept)}${spent}`;
}
