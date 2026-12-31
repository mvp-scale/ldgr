// Small pure helpers shared by every page. No DOM here: pages return strings, so tests can render them in node.
export const E = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const arr = (x) => (Array.isArray(x) ? x : []);
export const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
export const num = (x, d = 0) => (x === null || x === undefined || x === '' || !Number.isFinite(Number(x)) ? d : Number(x));
export const isNum = (x) => x !== null && x !== undefined && x !== '' && Number.isFinite(Number(x));
export const str = (x) => (x === null || x === undefined ? '' : typeof x === 'object' ? JSON.stringify(x) : String(x));
export const short = (s, n) => { const t = str(s); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
/** A tiny cost is shown with its own figures, never as zero. */
export const money = (v) => {
  if (!isNum(v)) return '—';
  const n = Number(v), size = Math.abs(n);
  return '$' + (n !== 0 && size < 0.001 ? String(Number(n.toPrecision(3))) : n.toFixed(size < 1 && n !== 0 ? 3 : 2));
};
export const words = (s) => str(s).replace(/_/g, ' ');
/** A counted figure in full, and "unknown" for one nobody recorded: never zero. */
export const count = (v) => (isNum(v) ? Number(v).toLocaleString('en-US') : 'unknown');
export const costOf = (v) => (isNum(v) ? money(v) : 'unknown');
export const PRICE = { batch: 'Batch', realtime: 'Real time' };

const time = (t) => { const n = t ? Date.parse(t) : NaN; return Number.isFinite(n) ? n : null; };
export const ms = time;
export function ago(t, now = Date.now()) {
  const at = time(t);
  if (at === null) return '—';
  const s = (now - at) / 1000;
  if (s < -60) return 'in ' + dur(-s);
  return s < 60 ? 'just now' : s < 3600 ? `${Math.floor(s / 60)}m ago` : s < 86400 ? `${Math.floor(s / 3600)}h ago` : `${Math.floor(s / 86400)}d ago`;
}
export const dur = (s) => (!Number.isFinite(s) ? '—' : s < 3600 ? `${Math.max(0, Math.round(s / 60))}m` : s < 172800 ? `${(s / 3600).toFixed(1)}h` : `${Math.round(s / 86400)}d`);
export const day = (t) => (time(t) === null ? '—' : new Date(t).toISOString().slice(0, 10));
export const stamp = (t) => (time(t) === null ? '—' : new Date(t).toISOString().slice(0, 16).replace('T', ' ') + ' UTC');

export const on = (S, id) => arr(S?.modules_on).includes(id);
export const mod = (S, id) => obj(obj(S?.modules)[id]);
export const tasksOf = (S) => arr(S?.tasks);
export const byId = (S) => new Map(tasksOf(S).map((t) => [str(t.id), t]));

export const taskHref = (id) => '#/task/' + encodeURIComponent(str(id));
export const capHref = (id) => '#/cap/' + encodeURIComponent(str(id));
/** A link to a task when the view holds it, plain text when it does not. */
export function taskLink(S, id, label = id) {
  if (id === null || id === undefined || id === '') return '';
  return tasksOf(S).some((t) => t.id === id) ? `<a href="${E(taskHref(id))}">${E(label)}</a>` : E(label);
}

export const TONES = ['good', 'live', 'stop', 'warn', 'ready', 'quiet', 'info'];
export const tone = (t) => (TONES.includes(t) ? t : 'quiet');
export const badge = (t, text) => `<span class="badge t-${tone(t)}">${E(text)}</span>`;
/** A task's state as every list shows it. A claim that no longer holds is said beside it: a pass does not outlive that. */
/** A state in words, with what a blocked task is stuck on. */
export const stateWords = (t) => (t.blocker ? `${t.label || t.status} (${t.blocker})` : t.label || t.status);
export const taskBadge = (t) => badge(t.tone, stateWords(t)) + (t.claim_changed === true ? ` ${badge('stop', 'no longer holds')}` : '');
/** Newest first, with what was replaced below what stands. */
export const newest = (list) => [...arr(list)].sort((a, b) => Number(!!a?.superseded) - Number(!!b?.superseded) || str(b?.ts).localeCompare(str(a?.ts)));
export const dot = (t) => `<i class="sdot t-${tone(t)}" aria-hidden="true"></i>`;

export const cmd = (c) => `<code>${E(c)}</code>`;

/** The commands shown as hints. Each runs as written; the tests run every one. */
export const HINT = {
  task: 'ldgr task "Title of the work" --accept "what must be true"',
  wave: 'ldgr wave --title "Title" --goal "what it achieves"',
  budgetWave: 'ldgr wave --title "Title" --goal "what it achieves" --budget 10',
  run: 'ldgr run --what "what is running" --eta +1h',
  cost: 'ldgr cost --usd 1.50 "what it paid for"',
  lesson: 'ldgr lesson "what was learned" --pattern short-tag',
  assumption: 'ldgr assumption "what you take to be true"',
  source: 'ldgr source --url https://example.org/page --file saved-page.html',
  goal: 'ldgr goal "what must be true" --measure "what is counted" --target "0 of 200"',
  approach: 'ldgr approach "how we will do it" --tests "test first" --confidence new --principle "what settles an argument"',
  practice: 'ldgr practice "a rule to hold to" --check "how to test it" --area all',
  standards: 'ldgr standards --start base',
  foundation: 'ldgr foundation',
  decision: 'ldgr decision "what was decided" --evidence file:notes.txt',
  verify: 'ldgr verify-all',
  draft: 'ldgr draft',
  release: 'ldgr release --by owner',
};
/** A word as typed in a shell. */
export const shq = (s) => (/^[\w.:-]+$/.test(str(s)) ? str(s) : `'${str(s).replace(/'/g, `'\\''`)}'`);
export const taskIn = (flag, id) => `${HINT.task} --${flag} ${shq(id)}`;
/** An empty state always says which command fills it. `say` is trusted text written in this console. */
export const empty = (say, command) => `<div class="empty">${E(say)}${command ? ` ${cmd(command)}` : ''}</div>`;
/** The bar under a page's promise: what is counted here, then the filter and the views. Nothing else goes in it, and with none of them it is not there. */
export const controls = (count = '', filter = '', views = '') => (count || filter || views ? `<div class="title">${count ? `<span class="sub">${E(count)}</span>` : ''}${filter || views ? `<div class="ctl">${filter}${views}</div>` : ''}</div>` : '');
/** What a page is filtered by. A choice that is no longer offered is all of it. */
export const chosen = (page, ui, options) => { const want = str(obj(ui?.filters)[page]); return options.some(([id]) => id === want) ? want : 'all'; };
/** The one filter of a page: [id, name, how many] for each choice, the first being all. With one choice there is nothing to pick. */
export const picker = (page, ui, label, options) => (options.length < 2 ? '' : `<select data-act="filter" data-id="${page}" aria-label="${E(label)}">${options.map(([id, name, n]) => `<option value="${E(id)}"${id === chosen(page, ui, options) ? ' selected' : ''}>${E(name)} (${n})</option>`).join('')}</select>`);
/** The one switch of a page that is seen more than one way. Each view has its own address. */
export const switcher = (page, ui) => `<div class="views">${Object.entries(obj(ui?.views)).map(([id, name]) => `<a${id === ui.view ? ' class="on" aria-current="true"' : ''} href="#/${page}/${id}">${E(name)}</a>`).join('')}</div>`;
export const card = (heading, body, attrs = '') => `<div class="card"${attrs}>${heading ? `<h3>${heading}</h3>` : ''}${body}</div>`;
/** A heading that opens and shuts what is under it. `ui.folds` remembers what the reader chose; `open` is how it starts. */
export const folding = (ui, id, level, heading, summary, body, open = true) => {
  const chosen = obj(ui?.folds)[id], show = typeof chosen === 'boolean' ? chosen : open;
  return `<${level}><button type="button" class="foldh" data-act="fold" data-id="${E(id)}" data-open="${show}" aria-expanded="${show}"><svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg><span>${E(heading)}</span><span class="aside">${summary}</span></button></${level}><div${show ? '' : ' hidden'}>${body}</div>`;
};
/** A card that folds to its heading and a short summary. */
export const fold = (ui, id, heading, summary, body, open = true, attrs = '') => `<section class="card fold"${attrs}>${folding(ui, id, 'h3', heading, summary, body, open)}</section>`;
export const table = (heads, rows) => `<div class="tw"><table><thead><tr>${heads.map((h) => `<th scope="col">${E(h)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
/** A table of words, which a narrow screen stacks: each cell says its column, so none is off to the side. */
export const labelled = (heads, rows) => `<div class="labelled">${table(heads, rows.map((row) => { let i = 0; return row.replace(/<td/g, () => `<td data-th="${E(heads[i++] ?? '')}"`); }))}</div>`;
export const bar = (segments, extra = '', label = '') => `<div class="bar"${label ? ` role="img" aria-label="${E(label)}"` : ''}>${segments.map(([pct, color, tip]) => (num(pct) > 0 ? `<span style="width:${Math.min(100, num(pct)).toFixed(2)}%;background:${color}"${tip ? ` title="${E(tip)}"` : ''}></span>` : '')).join('')}${extra}</div>`;

/** Evidence arrives as {type, ref} objects or "type:ref" strings. */
export const evidence = (e) => (e && typeof e === 'object' ? [e.type, e.ref].filter((x) => x !== null && x !== undefined && x !== '').map(str).join(':') : str(e));
export const evidenceList = (x) => (Array.isArray(x) ? x : x ? [x] : []).map(evidence).filter(Boolean);
/** Only plain web addresses become links. */
export const webLink = (u, label = u) => (/^https?:\/\//i.test(str(u)) ? `<a href="${E(u)}" target="_blank" rel="noopener noreferrer">${E(label)}</a>` : E(label));

/** Evidence as it is shown: a web address is a link, anything else is text. */
export const evidenceLink = (e) => { const label = evidence(e), m = /^url:(.+)$/.exec(label); return m ? webLink(m[1], label) : E(label); };

// Every page takes its figures from here, or from where the view already worked them out, so no two of them can disagree.
// Each has a sentence that says what it counts: `tells` shows it on hover of what holds the number, `aside` reads it out after.
/** A wave's agents as `go` says them: who is working, the most it allows, what can start now. */
export const crewOf = (S, wave) => str(S.modules?.sessions?.crew?.[wave]);
export const tells = (says) => (says ? ` title="${E(says)}"` : '');
export const aside = (says) => (says ? `<span class="sr">${E(says)}</span>` : '');
export const sentences = (says, ...ids) => ids.map((id) => obj(says)[id]).filter(Boolean).join(' ');
/** Tasks passed and in all, as the view counted them, and the sentences for the two. `of` is "waves" or "goals"; the wave "~none" is
 *  the work in no wave. A goal also names the tasks in its total. */
export function tally(S, of, id) {
  const c = obj(obj(obj(S?.counts)[of])[id]);
  return { passed: num(c.passed), total: num(c.total), tasks: arr(c.tasks), says: sentences(obj(S?.counts).says, 'passed', 'total') };
}
/** What an agent has to see to, and what only the owner can settle, as the view marked them. How many the owner has is `counts.needs_you`. */
export const needing = (S) => arr(S?.attention).filter((a) => a && !a.note && !a.you);
export const needsOwner = (S) => arr(S?.attention).filter((a) => a?.you);
export const needs = (S) => ({ n: num(obj(S?.counts).needs_you), says: str(obj(obj(S?.counts).says).needs_you) });
/** The budget as the spend module worked it out; `guard` and `left` are null with no guard. `spent` is the total in words: unknown where
 *  work finished and no cost was recorded at all, and `uncosted` says how much work that sum leaves out. */
export function budget(S) {
  const s = mod(S, 'spend'), known = (x) => (isNum(x) ? num(x) : null), none = num(s.uncosted);
  return { total: num(s.total), spent: s.total === null ? 'unknown' : money(num(s.total)), uncosted: none ? `${plural(none, 'finished task has', 'finished tasks have')} no recorded cost` : '',
    reserved: num(s.reserved), guard: known(s.guard), left: known(s.left), says: obj(s.says) };
}

// The owner's signature, and correcting an entry. Approvals count only once signed; with no key yet, the pages say they are not protected.
export const NOT_PROTECTED = 'Approvals are not protected: no owner key is set.';
/** How `ldgr` is typed where the ledger is served from: the view says it. */
export const runOf = (S) => str(obj(S).run) || 'node ~/.ldgr/ldgr.mjs';
/** A command a person copies into their own terminal, where `ldgr` alone is not a command. One click selects all of it. */
export const typed = (S, command) => `<code class="copy">${E(command.replace(/^ldgr /, `${runOf(S)} `))}</code>`;
export const notSigned = (x) => (x?.signed === false ? 'not signed' : '');
/** Whether a decision recorded the spending limit. */
const setsLimit = (d) => arr(d?.evidence).some((e) => e?.type === 'config' && /^(budget=|guard )/.test(str(e.ref)));
/** The one command that replaces each kind of entry. Each runs as written; the tests run them. An empty one is not offered. */
export const REPLACE = {
  decision(S, d) {
    if (std(S).lock?.id === d.id) return 'ldgr decision "why it opens again" --lock off --evidence file:notes.txt';
    const rules = d.pick || arr(d.approves).length || d.rule, over = `--supersedes ${shq(d.id)} --evidence file:notes.txt`;
    if (rules && locked(S)) return '';
    if (d.pick) return `ldgr decision "why this one" --pick "its name" --area ${shq(arr(d.areas)[0])} ${over}`;
    if (arr(d.approves).length) return `ldgr decision "why it is taken back" ${over}`;
    if (d.rule) return `ldgr decision "why it no longer holds" --rule ${shq(d.rule)} --mode warn ${over}`;
    // What a setting recorded is changed by the command that changes the setting.
    const set = arr(d.evidence).find((e) => e?.type === 'config');
    // Offered once, on the newest record of the limit: the decisions come newest first.
    if (set) return on(S, 'spend') && arr(S.decisions).find(setsLimit)?.id === d.id ? 'ldgr budget 50 "why"' : '';
    return `ldgr decision "what holds instead"${arr(d.areas).length ? ` --area ${shq(arr(d.areas).join(','))}` : ''} ${over}`;
  },
  goal: (S, g) => (locked(S) ? '' : `ldgr goal "what must be true" --measure "what is counted" --target "0 of 200" --supersedes ${shq(g.id)}`),
  practice: (S, p) => (locked(S) ? '' : `ldgr practice "a better rule" --check "how to test it" --area ${shq(p.area ?? 'all')} --supersedes ${shq(p.id)}`),
  lesson: (S, l) => `ldgr lesson "what is true instead" --pattern ${shq(l.pattern || 'short-tag')} --supersedes ${shq(l.id)}`,
  assumption: (S, a) => `ldgr assumption "what is true instead" --supersedes ${shq(a.id)}`,
};
/** The command that answers what a task asks, for whoever knows to copy. Only while it waits: once answered its state says so. */
export const answerWith = (S, t) => (on(S, 'reports') && t?.status === 'blocked' ? `<div class="small">Answer: ${typed(S, `ldgr answer ${t.id} "your answer" --who owner`)}</div>` : '');
/** The id of an entry, which opens its row and, once open, shuts it. `back` is where shutting leads. */
export const rowId = (page, id, ui, back = '') => (str(id) ? `<a href="${E(id === ui?.open ? hrefTo(page, back) : hrefTo(page, id))}"><b>${E(id)}</b></a>` : '');
/** On the row that is open: the command that replaces the entry. `owners` says that only the owner can run it; their command is typed
 *  out whole, as the view `S` says. */
export const replaceWith = (ui, id, command, owners = false, S = null) => (command && str(id) && id === ui?.open
  ? `<div class="small">Replace it: ${owners ? `${typed(S, command)} the owner runs this in their own terminal` : cmd(command)}</div>` : '');

// Standards: goals, practices and the parts the project is built on. With the module off every list is empty.
export const std = (S) => (on(S, 'standards') ? mod(S, 'standards') : {});
/** Locked: the rules do not change, so no page offers a command that would change one. */
export const locked = (S) => obj(std(S).stage).name === 'locked';
export const partsOf = (S) => arr(std(S).parts).filter((p) => str(p?.area));
/** Not replaced, and not a proposal still waiting for its grade. */
export const inForce = (list) => arr(list).filter((x) => x && !x.superseded && !x.proposed);
// An address may name one thing on its page: "#/timeline/W2". The page opens it and marks it with `at`, and the app scrolls there.
export const hrefTo = (page, id) => `#/${page}` + (str(id) ? '/' + encodeURIComponent(str(id)) : '');
export const at = (id, open) => (str(id) && str(id) === str(open) ? ` data-at="${E(id)}"` : '');
export const builtHref = (area) => hrefTo('built', area);
export const waveLink = (id, tip = '') => `<a href="${E(hrefTo('timeline', id))}"${tip ? ` title="${E(tip)}"` : ''}>${E(id)}</a>`;
export const decisionLink = (id) => `<a href="${E(hrefTo('decisions', id))}">${E(id)}</a>`;
export const isNone = (pick) => str(pick).toLowerCase() === 'none';
/** What an area is built on, said one way everywhere. Takes a part, or the part a task was started on. */
export const builtOn = (p) => (p?.pick && !isNone(p.pick) ? str(p.pick) : p?.id ? 'no tool needed' : 'not chosen yet');
/** A part by its area and what it is built on, linked to its row. */
export const partLink = (p) => `<a href="${E(builtHref(p.area))}">${E(`${str(p.area)}: ${builtOn(p)}`)}</a>`;
/** What must be said beside a part wherever it is named: that a tool waits for the owner's yes, or, for the part a task was started on,
 *  what has replaced it since. Nothing for an approved tool, an area that needs none, or one with nothing chosen. */
export function partNote(S, p) {
  const now = partsOf(S).find((x) => x.area === p?.area), waits = now?.state === 'chosen' && !now.approved ? 'waits for the owner\'s yes' : '';
  const said = p?.current === false ? `since replaced${now ? ` by ${builtOn(now)}` : ''}${waits ? `, which ${waits}` : ''}` : waits;
  return said ? ` <span class="small">${E(said)}</span>` : '';
}
export const goalLink = (id, tip = '') => `<a href="${E(hrefTo('goals', id))}"${tip ? ` title="${E(tip)}"` : ''}>${E(id)}</a>`;
/** A practice links to the part it belongs to; one held by every task, or by an area that is no part, to its own row. */
export function practiceLink(S, id) {
  const area = arr(std(S).practices).find((p) => p?.id === id)?.area;
  return on(S, 'standards') ? `<a href="${E(builtHref(partsOf(S).some((p) => p.area === area) ? area : id))}">${E(id)}</a>` : E(id);
}
/** With more closed waves than this, they are listed as one row until it is opened. */
export const CLOSED_SHOWN = 3;
/** The first wave that may not start yet. Its work is held back, so nothing is ready and nothing is idle. */
export const heldWave = (S) => arr(S?.waves).find((w) => w?.gate === 'waiting');
export const goalMet = (g) => (g?.met === true ? badge('good', 'met') : g?.met === false ? badge('warn', 'not met') : '');

export const runsOn = (S, id) => (on(S, 'runs') ? arr(mod(S, 'runs').running).filter((r) => r.task === id) : []);
export const capsOf = (S) => arr(mod(S, 'journey').stages).flatMap((s) => arr(s.domains).flatMap((d) => arr(d.capabilities).map((c) => ({ ...c, stage: s, domain: d }))));
export const capName = (S, id) => (on(S, 'journey') ? str(capsOf(S).find((c) => c.id === id)?.name ?? id ?? '') : '');
/** How a capability stands. One with a claim that no longer holds is never called passed, whatever its verdicts say. */
export function capState(S, c) {
  const ids = arr(c?.tasks), n = num(c?.total), passed = num(c?.passed), tasks = byId(S);
  const gone = ids.filter((id) => tasks.get(str(id))?.claim_changed === true).length;
  if (!n) return ['quiet', 'not started, no work filed'];
  if (gone) return ['stop', `${passed} of ${n} passed, ${gone} no longer ${gone === 1 ? 'holds' : 'hold'}`];
  if (passed === n) return ['good', 'all passed'];
  // In work: an agent is on it, or some of it has been begun. Tasks filed and never begun are not started.
  const begun = passed > 0 || ids.some((id) => { const t = tasks.get(str(id)); return t && t.status !== 'dropped' && num(t.attempts) > 0; });
  return num(c.active) || begun ? [num(c.active) ? 'live' : 'warn', `${passed} of ${n} passed, in work`] : ['quiet', `${passed} of ${n} passed, not started`];
}
