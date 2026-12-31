// Activity: one row a task that changed, with what it took and what was planned for it. Every line is a filter away.
import { E, arr, str, short, ago, stamp, ms, dur, money, count, isNum, num, mod, tasksOf, taskHref, tells, dot, stateWords, controls, card, empty, taskLink, plural, HINT, picker, chosen } from '../lib.js';

export const GLYPH = { goal: '◎', wave: '▤', task: '□', add: '□', start: '▶', step: '·', note: '…', block: '✕', drop: '⊘', done: '✓', verdict: '⚑', exception: '!', decision: '✓', lesson: '✎', assumption: '≈', key: '✓', ceremony: '◇', postmortem: '◇', opportunity: '✦', focus: '➤', warning: '!', handoff: '⇄', cost: '$', plan: '$', run: '⇪', source: '⤓', answer: '↩', recheck: '↻', verify: '↻', module: '⚙' };

/** A goal is stored under an older word, and an answer to a question as a reply. */
export const KIND = { aim: 'goal', reply: 'answer' };
const kindOf = (e) => str(KIND[e.kind] ?? e.kind);
const glyph = (e) => `<span aria-hidden="true">${E(GLYPH[kindOf(e)] ?? '·')}</span>`;
const dayName = (t) => (ms(t) === null ? 'Undated' : new Date(t).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }));

/** Neighbours that `same` gives one key fold into one; a null key never folds. */
function folded(items, same) {
  const groups = [];
  for (const x of items) {
    const k = same(x), g = groups.at(-1);
    if (k !== null && g?.k === k) g.items.push(x); else groups.push({ k, items: [x] });
  }
  return groups;
}
const lineKey = (e) => `${str(e.kind)}|${str(e.task)}|${str(e.text)}`;

/** The list under its days, newest first, with a mark above what was already there at the last look. */
function dated(items, when, old, draw) {
  let day = '', out = '', divided = false;
  for (const x of items) {
    const d = dayName(when(x));
    if (!divided && out && old(x)) { out += '<div class="newdiv"></div>'; divided = true; }
    if (d !== day) { out += `<div class="day">${E(d)}</div>`; day = d; }
    out += draw(x);
  }
  return out;
}

const times = (n, key, open) => (n > 1 ? ` <button type="button" class="link" data-act="group" data-id="${E(key)}" aria-expanded="${open}">×${n} ${open ? '▾' : '▸'}</button>` : '');

// ---------- every line, as the ledger has them ----------

function lines(S, ui, feed) {
  const open = new Set(arr(ui.actOpen));
  const row = (e, n, key, sub) => `<div class="ev${sub ? ' sub' : ''}">${glyph(e)}<span class="k">${E(kindOf(e))}</span><span class="t">${e.task ? `<b>${taskLink(S, e.task)}</b> ` : ''}<span title="${E(e.text)}">${E(short(e.text, 160))}</span>${times(n, key, open.has(key))}</span><span class="small num who" title="${E(stamp(e.ts))}">${e.who ? E(e.who) + ' · ' : ''}${E(ago(e.ts, ui.now))}</span></div>`;
  return dated(folded(feed, lineKey), (g) => g.items[0].ts, (g) => Boolean(ui.seen) && str(g.items[0].id) === ui.seen, ({ items }) => {
    const [e] = items, key = str(e.id);
    return row(e, items.length, key, false) + (items.length > 1 && open.has(key) ? items.slice(1).map((x) => row(x, 1, '', true)).join('') : '');
  });
}

// ---------- what one task took ----------

/** Hands-on time, a figure for each stretch from a start to a finish. A question or a drop ends one too: waiting is not work. `missed`
 *  says a stretch could not be measured. */
function stretches(t, now) {
  const spans = [];
  let from = null, missed = false;
  for (const h of arr(t.history)) {
    const at = ms(h.ts);
    if (at === null) continue;
    if (h.kind === 'start') from ??= at;
    else if (['done', 'block', 'drop'].includes(h.kind)) {
      if (from !== null) spans.push(Math.max(0, at - from) / 1000); else missed ||= h.kind === 'done';
      from = null;
    }
  }
  const running = from !== null && t.status === 'in_progress';
  if (running) spans.push(Math.max(0, now - from) / 1000);
  return { spans, running, missed: missed || (from !== null && !running) };
}

const exact = (seconds) => {
  const s = Math.round(seconds), two = (n) => String(n).padStart(2, '0');
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m ${two(s % 60)}s` : `${Math.floor(s / 3600)}h ${two(Math.floor(s / 60) % 60)}m ${two(s % 60)}s`;
};
const inShort = (n) => (n < 1000 ? String(n) : n < 999500 ? `${Math.round(n / 1000)}k` : `${(n / 1e6).toFixed(1)}M`);

/** One cell of a row. `name` is its column, told to a screen reader, which does not see the heads. */
const cell = (cls, body, tip = '', name = '') => `<span class="${cls}"${tells(tip)}>${name ? `<span class="sr">${name} </span>` : ''}${body}</span>`;
const DASH = '<span class="faint">—</span>';
const LEAST = '<span class="small">at least</span> ';
// Each column gives its cell, and in `more` what an opened row says of it: a hover cannot be reached by touch or keys. `narrow` marks
// what a wider row already shows in a column.
const said = (text, narrow = false) => ({ text, narrow });
const column = (cls, body, tip, name, more = [said(tip)]) => ({ html: cell(cls, body, tip, name), more });

function timeCell(t, now) {
  const { spans, running, missed } = stretches(t, now);
  if (!spans.length) return column('atm num', DASH, missed ? 'no start and finish on record' : 'not started', 'time');
  const total = spans.reduce((a, b) => a + b, 0);
  const tip = `${spans.map(exact).join(' + ')}${running ? ', still running' : ''}${missed ? '; a try with no start or finish on record is not counted' : ''}`;
  return column('atm num', `${missed ? LEAST : ''}${E(total < 60 ? 'under 1m' : dur(total))}${running ? ' <span class="small">so far</span>' : ''}`, tip, 'time', [said(`time ${tip}`)]);
}

/** Tokens as the spend module added them up; with it off, as the task's own lines say. */
function tokensCell(t, sums) {
  const tokens = isNum(sums.tokens) ? sums.tokens : t.used?.tokens, least = arr(sums.partial).includes('tokens');
  if (!isNum(tokens)) return column('atk num', DASH, 'tokens not recorded', 'tokens');
  const exactly = `${least ? 'at least ' : ''}${count(tokens)} tokens`;
  return column('atk num', `${least ? LEAST : ''}${E(inShort(num(tokens)))}`, exactly, 'tokens', [said(exactly, num(tokens) < 1000)]);
}

function costCell(t, sums) {
  if (!isNum(t.usd)) return column('acost num', DASH, 'cost not recorded', 'cost');
  const least = arr(sums.partial).includes('usd'), tip = least ? 'a record of this task gave no cost, so this sum misses it' : '';
  return column('acost num', `${least ? LEAST : ''}${E(money(t.usd))}`, tip, 'cost', least ? [said(tip)] : []);
}

/** The task's budget against its cost. A sum that misses something can only be said to be at least over, or at most under. */
function planCell(t, sums) {
  const c = (body, tip, more) => column('aplan num', body, tip, 'against plan', more);
  if (!isNum(t.budget)) return c(DASH, 'no cost was planned');
  // The column says what was planned, and the cost column that none is recorded: the opened row has no more to add.
  if (!isNum(t.usd)) return c(E(`${money(t.budget)} planned`), 'cost not recorded', []);
  const by = Number((num(t.usd) - num(t.budget)).toPrecision(12)), part = arr(sums.partial).includes('usd');
  const tip = `${part ? 'at least ' : ''}${money(t.usd)} of ${money(t.budget)} planned${t.status === 'passed' ? '' : ', so far'}`;
  if (by > 0) return c(`<span class="txt t-stop">${part ? 'at least ' : ''}${E(money(by))} over</span>`, tip);
  return c(!part && by === 0 ? 'on plan' : `${part ? 'at most ' : ''}${E(money(Math.abs(by)))} under`, tip);
}

/** Who has the task or had it last, and on hover who graded it. Filing a task is not having it. */
function whoCell(t) {
  const last = (kinds) => arr(t.history).findLast((h) => kinds.includes(h.kind))?.who;
  const who = t.who || last(['start', 'step', 'done']), grader = t.verdict?.who ?? last(['verdict']);
  const has = who || 'nobody has had it', graded = grader ? `graded by ${grader}` : 'not graded';
  return column('aw', who ? E(who) : DASH, `${has}, ${graded}`, 'who', [said(has, true), said(graded)]);
}

// ---------- the rows ----------

const CHEV = '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';

/** A line of an opened task, without the task's id or title said again. */
function bareText(t, h) {
  const text = str(h.text), bare = text.startsWith(`${t.id} `) ? text.slice(str(t.id).length + 1) : text;
  return h.kind === 'task' && bare === t.title ? 'filed' : bare;
}

/** The small lines of one task, newest first, under what its row does not show. Lines that say the same are one, with how many. */
function body(ui, t, more) {
  const line = `<div class="aline small">${more.filter((x) => x.text).map((x) => `<span${x.narrow ? ' class="aonly"' : ''}>${E(x.text)}</span>`).join('')}</div>`;
  const by = new Map();
  for (const h of [...arr(t.history)].reverse()) {
    const text = bareText(t, h), key = `${h.kind}|${text}`;
    if (by.has(key)) by.get(key).n += 1; else by.set(key, { h, text, n: 1 });
  }
  const small = [...by.values()].map(({ h, text, n }) => `<div class="ev sub">${glyph(h)}<span class="k">${E(kindOf(h))}</span><span class="t"><span title="${E(text)}">${E(short(text, 160))}</span>${n > 1 ? ` <span class="small num">×${n}</span>` : ''}</span><span class="small num who" title="${E(stamp(h.ts))}">${h.who ? E(h.who) + ' · ' : ''}${E(ago(h.ts, ui.now))}</span></div>`).join('');
  return `<div class="abody">${line}<div class="small"><a href="${E(taskHref(t.id))}">Open ${E(t.id)}</a></div>${small}</div>`;
}

function taskRow(S, ui, t) {
  const open = arr(ui.actOpen).includes(t.id), gone = t.claim_changed === true;
  const sums = arr(mod(S, 'spend').by_task).find((r) => r.name === t.id) ?? {};
  const state = { html: `<span class="ast wst"${tells(str(t.detail))}>${CHEV}${dot(gone ? 'stop' : t.tone)}<span>${E(gone ? 'No longer holds' : stateWords(t))}</span></span>`, more: [said(str(t.detail))] };
  const tries = num(t.attempts), changed = stamp(t.last);
  const columns = [state, { html: cell('at', `<b>${E(t.id)}</b> ${E(t.title)}`), more: [] }, whoCell(t), column('an num', String(tries), '', 'tries', [said(plural(tries, 'try', 'tries'), true)]),
    timeCell(t, ui.now), tokensCell(t, sums), costCell(t, sums), planCell(t, sums), column('al num', E(ago(t.last, ui.now)), changed, 'last change', [said(`changed ${changed}`)])];
  const row = `<button type="button" class="arow click" data-act="group" data-id="${E(t.id)}" aria-expanded="${open}">${columns.map((c) => c.html).join('')}</button>`;
  return row + (open ? body(ui, t, columns.flatMap((c) => c.more)) : '');
}

/** A change that belongs to no task: one line, with no numbers. */
function looseRow(ui, items) {
  const [e] = items, key = str(e.id), open = arr(ui.actOpen).includes(key);
  const one = (x, more) => `<div class="arow aloose"><span class="ast">${glyph(x)}<span class="k">${E(kindOf(x))}</span></span><span class="at">${x.task ? `<b>${E(x.task)}</b> ` : ''}<span title="${E(x.text)}">${E(short(x.text, 160))}</span>${more}${x.who ? ` <span class="small">· ${E(x.who)}</span>` : ''}</span><span class="al num"${tells(stamp(x.ts))}>${E(ago(x.ts, ui.now))}</span></div>`;
  return one(e, times(items.length, key, open)) + (items.length > 1 && open ? items.slice(1).map((x) => one(x, '')).join('') : '');
}

const HEADS = [['ast', 'Result'], ['at', 'Task'], ['aw', 'Who'], ['an', 'Tries'], ['atm', 'Time'], ['atk', 'Tokens'], ['acost', 'Cost'], ['aplan', 'Against plan'], ['al', 'Last change']];
const head = `<div class="arow ahead" aria-hidden="true">${HEADS.map(([cls, name]) => `<span class="${cls}">${name}</span>`).join('')}</div>`;

/** The tasks and the changes of no task, in one list by time. Where two are of one moment, the later line of the ledger is first. */
function merged(S) {
  const feed = arr(S.feed), tasks = tasksOf(S), ids = new Set(tasks.map((t) => t.id)), place = new Map();
  feed.forEach((e, i) => { if (!place.has(e.task)) place.set(e.task, i); });
  const rows = [...tasks.map((t) => ({ t, ts: t.last, i: place.get(t.id) ?? feed.length })), ...feed.map((e, i) => ({ e, ts: e.ts, i })).filter((r) => !ids.has(r.e.task))];
  return rows.sort((a, b) => (ms(b.ts) ?? 0) - (ms(a.ts) ?? 0) || a.i - b.i);
}

/** The list of rows, under the heads. */
function rowsOf(S, ui, rows) {
  const looked = ms(arr(S.feed).find((e) => str(e.id) === ui.seen)?.ts);
  const groups = folded(rows, (r) => (r.e ? lineKey(r.e) : null));
  return head + dated(groups, (g) => g.items[0].ts, (g) => looked !== null && (ms(g.items[0].ts) ?? 0) <= looked,
    ({ items }) => (items[0].t ? taskRow(S, ui, items[0].t) : looseRow(ui, items.map((r) => r.e))));
}

export default function activity(S, ui) {
  const all = arr(S.feed), rows = merged(S), tasks = rows.filter((r) => r.t).length;
  const kinds = [...new Set(all.map(kindOf))].filter(Boolean).sort().map((k) => [k, k.replace(/^./, (x) => x.toUpperCase()), all.filter((e) => kindOf(e) === k).length]);
  const options = [['all', 'By task', tasks], ...(all.length ? [['lines', 'Every line', all.length], ...kinds] : [])];
  const filter = chosen('activity', ui, options), feed = filter === 'lines' ? all : all.filter((e) => kindOf(e) === filter);
  const counted = filter !== 'all' ? (feed.length ? `latest ${plural(feed.length, 'entry', 'entries')}` : '')
    : tasks ? `${plural(tasks, 'task')} changed` : rows.length ? plural(rows.length, 'change') : '';
  const out = filter !== 'all' ? lines(S, ui, feed) : rows.length ? rowsOf(S, ui, rows) : '';
  return controls(counted, picker('activity', ui, 'Show entries of', options)) + card('', out || empty('Nothing recorded yet. The first entry comes from', HINT.task), ' data-feed="1"').replace('class="card"', 'class="card feed"');
}
