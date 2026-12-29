import { E, arr, obj, num, isNum, str, short, plural, money, ago, ms, on, mod, tasksOf, byId, taskHref, taskLink, capsOf, capState, needing, needs, needWords, budget, tells, aside, sentences, std, inForce, goalMet, answerWith, notSigned, heldWave, waveLink, hrefTo, card, fold, folding, table, bar, empty, cmd, NOT_PROTECTED, HINT, at } from '../lib.js';

const DAY = 864e5;
/** A figure with what it is called, a bar and a line of note. `says` is what the big number counts, `tip` is on hover of the note. */
const tile = (name, big, unit, meter, note, { says = '', tip = '', more = '' } = {}) => card(E(name), `<div class="big num"${tells(says)}>${E(big)}${unit ? `<span class="unit">${unit.startsWith('/') ? '' : ' '}${E(unit)}</span>` : ''}</div>${meter}<div class="small"${tells(tip || more)}>${note}</div>${aside([says, more].filter(Boolean).join(' '))}`);

function progressTile(S) {
  const c = obj(S.counts), total = num(c.total), passed = num(c.passed), pct = (n) => (total ? (100 * num(n)) / total : 0);
  const meter = bar([[pct(passed), 'var(--good)', 'passed'], [pct(c.awaiting), 'var(--q3)', 'awaiting verdict'], [pct(c.live), 'var(--wip)', 'in progress'], [pct(c.stuck), 'var(--amber)', 'stuck']], '', `${passed} of ${total} tasks passed`);
  return tile('Progress', String(passed), `/${total} tasks passed`, meter, total ? `${num(c.live)} in progress · ${num(c.awaiting)} awaiting verdict` : `No tasks yet: ${cmd(HINT.task)}`,
    { says: sentences(c.says, 'passed', 'total'), more: total ? sentences(c.says, 'live', 'awaiting') : '' });
}

function needsTile(S) {
  const { n, says } = needs(S), notes = arr(S.attention).length - needing(S).length;
  return tile('Needs you', String(n), 'to look at', bar([[n ? 100 : 0, 'var(--amber)']]), `${num(obj(S.counts).ready)} ready to start${notes ? ` · ${plural(notes, 'note')}` : ''}`,
    { says, more: sentences(obj(S.counts).says, 'ready') });
}

function velocityTile(S, ui) {
  const v = obj(S.velocity), last7 = num(v.last7), prev7 = num(v.prev7), now = ui.now;
  const passed = tasksOf(S).filter((t) => t.status === 'passed' && t.verdict).map((t) => ms(t.verdict.ts)).filter((x) => x !== null);
  const perDay = Array.from({ length: 14 }, (_, i) => passed.filter((e) => e > now - (14 - i) * DAY && e <= now - (13 - i) * DAY).length);
  const max = Math.max(1, ...perDay), agrees = perDay.slice(7).reduce((a, x) => a + x, 0) === last7 && last7 + prev7 > 0;   // a sparkline that disagrees with the number is left out
  const spark = agrees ? `<svg class="spark" viewBox="0 0 56 16" width="56" height="16" role="img" aria-label="tasks passed per day, last 14 days">${perDay.map((n, i) => `<rect x="${i * 4}" y="${16 - (16 * n) / max}" width="3" height="${(16 * n) / max}" fill="var(--accent)"><title>${n}</title></rect>`).join('')}</svg>` : '';
  return card('Velocity', `<div class="split"><div class="big num"${tells(v.says)}>${last7}<span class="unit"> ${last7 === 1 ? 'task' : 'tasks'} this week</span></div>${spark}</div>${aside(v.says)}<div class="small">${last7 === prev7 ? 'Same as' : `${Math.abs(last7 - prev7)} ${last7 > prev7 ? 'more' : 'fewer'} than`} the week before</div>`);
}

function trustTile(S, ui) {
  const r = mod(S, 'recheck'), total = num(r.total), matched = num(r.matched), changed = arr(r.changed);
  // Claims are counted by the last replay, so work with claims that was never replayed is named from the tasks.
  if (!total) return tile('Trust', '0', 'claims', bar([]), `${plural(claimed(S).length, 'claim')} never replayed: ${cmd(HINT.verify)}`, { says: r.says });
  const note = r.checked ? `${changed.length} changed · checked ${E(ago(r.checked, ui.now))}` : `Never replayed: ${cmd(HINT.verify)}`;
  return tile('Trust', String(matched), `/${total} claims replay`, bar([[(100 * matched) / total, 'var(--good)'], [(100 * changed.length) / total, 'var(--amber)']], '', `${matched} of ${total} claims replay`), note, { says: r.says, tip: changed.length ? 'changed: ' + changed.map(str).join(', ') : '' });
}

function budgetTile(S, ui) {
  const { total, spent, uncosted, reserved, guard, left, says } = budget(S);
  const top = Math.max(guard ?? 0, total + reserved, 0.000001), pct = (n) => (100 * n) / top;
  const meter = bar([[pct(total), guard !== null && total > guard ? 'var(--red)' : 'var(--accent)', 'spent'], [pct(reserved), 'var(--q3)', 'reserved by plans']], guard !== null ? `<i class="guard" style="left:${Math.min(99.4, pct(guard)).toFixed(2)}%" title="${E('guard ' + money(guard))}"></i>` : '', `${spent} spent of ${money(guard)}`);
  const room = left === null ? 'no guard set' : left >= 0 ? `${money(left)} left after reserves` : `${money(-left)} over guard`;
  return tile('Budget', spent, '', meter, E([room, uncosted].filter(Boolean).join(' · ')),
    { says: says.total, more: left === null ? '' : says.left });
}

/** Each capability is one of four, as the Journey page's dot says: done, no longer holds, not started (grey), and the rest in work. */
function targetTile(S) {
  const caps = capsOf(S), n = caps.length;
  const of = (c) => { const [tone] = capState(S, c); return tone === 'good' ? 'done' : tone === 'stop' ? 'gone' : tone === 'quiet' ? 'idle' : 'work'; };
  const states = caps.map(of), count = (state) => states.filter((s) => s === state).length;
  const done = count('done'), gone = count('gone');
  const note = [[count('work'), 'in work'], [count('idle'), 'not started'], [gone, gone === 1 ? 'no longer holds' : 'no longer hold']].filter(([k]) => k).map(([k, words]) => `${k} ${words}`).join(' · ');
  return tile('Target', String(done), `/${n} capabilities done`, bar([[(100 * done) / n, 'var(--good)'], [(100 * count('work')) / n, 'var(--wip)'], [(100 * gone) / n, 'var(--red)']], '', `${done} of ${n} capabilities done`), `${note}${note ? ' · ' : ''}<a href="#/journey">Journey</a>`, { says: 'Capabilities whose every task a different agent passed.' });
}

/** How long something has been going: "3m", and under a minute said as such, so that "for <1m" reads on a phone. */
const since = (t, now) => ago(t, now).replace(' ago', '').replace('just now', '<1m');

/** How an agent stands, as said on its line. */
const AGENT = { working: ['', '● Working'], unsure: ['t-warn', '? Unsure'], asking: ['t-warn', '? Waits for an answer'], answered: ['', '✓ Answered, ready to carry on'],
  silent: ['t-stop', '✕ Silent'], ended: ['t-stop', '✕ Ended, no report'], done: ['', '✓ Done, not graded'] };
const many = (n) => (n < 1000 ? String(n) : n < 1e6 ? `${(n / 1000).toFixed(n < 1e4 ? 1 : 0)}k` : `${(n / 1e6).toFixed(1)}M`);

/** A table that a narrow screen stacks: each cell carries its column's name, which it shows beside it. */
const stacked = (heads, rows) => `<div class="stacked">${table(heads, rows.map((cells) => `<tr>${cells.map(([cell, cls], i) => `<td data-th="${heads[i]}"${cls || cell === '—' ? ` class="${[cls, cell === '—' ? 'none' : ''].filter(Boolean).join(' ')}"` : ''}>${cell}</td>`).join('')}</tr>`))}</div>`;

/** Each agent's line: how it stands, its step, what it has used where its program says, and when it was last heard from. */
function agentRows(S, ui, agents) {
  return agents.map((a) => {
    const [cls, word] = AGENT[a.state] ?? ['', a.state];
    const now = [a.steps ? `Step ${num(a.step)} of ${num(a.steps)}` : '', a.sure ? `sure ${str(a.sure)}` : '', a.toolCalls ? plural(num(a.toolCalls), 'tool call') : '',
      isNum(a.tokens) ? `${many(num(a.tokens))} tokens` : 'tokens unknown', str(a.model), ...Object.entries(obj(a.facts)).map(([k, v]) => `${k}: ${str(v)}`)].filter(Boolean).join(' · ');
    const said = a.question ? `Asks: ${short(a.question, 110)}` : a.answer ? `${str(a.answer.who)} answered${notSigned(a.answer) ? ' (not signed)' : ''}: ${short(a.answer.text, 110)}` : '';
    return [[cls ? `<span class="txt ${cls}">${word}</span>` : word, 'nw'], [`<b>${E(a.who)}</b>${a.program ? ` <span class="small">${E(a.program)}</span>` : ''}`],
      [`${E(now)}${said ? `<div class="small">${E(said)}</div>` : ''}${a.question ? answerWith(S, byId(S).get(str(a.task))) : ''}`, 'wrap'], [a.task ? taskLink(S, a.task) : '—'], [E(ago(a.heard, ui.now)), 'num nw']];
  });
}

/** The one place running work is watched: each agent's line, and each run with the command that collects it, what failed staying for as
 *  long as it is warned about. With none of these it is not there. An address that opens it unfolds it. */
function running(S, ui) {
  const runs = on(S, 'runs') ? mod(S, 'runs') : {}, agents = on(S, 'reports') ? arr(mod(S, 'reports').agents) : [];
  const live = arr(runs.running), failed = arr(runs.failed), opened = ui.open === 'runs';
  if (!live.length && !failed.length && !agents.length) return '';
  const row = (r, state, time, end) => [[state, 'nw'], [`<b>${E(r.id)}</b>`], [E(r.what ?? ''), 'wrap'], [E(r.where ?? '—')], [r.task ? taskLink(S, r.task) : '—'], [time, 'num nw'], [end, 'num nw'],
    [r.collect ? `<code>${E(r.collect)}</code>` : '—', 'wrap']];
  const rows = [...live.map((r) => {
    const start = ms(r.started), end = ms(r.est_end);
    return row(r, r.late ? '<span class="t-stop txt">✕ Late</span>' : '● Running', start === null ? '—' : E(since(r.started, ui.now)), end === null ? '—' : E((end < ui.now ? 'was due ' : 'due ') + ago(r.est_end, ui.now)));
  }), ...failed.map((r) => row(r, '<span class="t-stop txt">✕ Failed</span>', '—', E('ended ' + ago(r.ended, ui.now))))];
  const late = live.filter((r) => r.late).length, bad = (n, word) => (n ? `<span class="txt t-stop">${n} ${word}</span>` : '');
  const gone = (state) => agents.filter((a) => a.state === state).length;
  const summary = [agents.length ? plural(agents.length, 'agent') : '', live.length ? `${live.length} running` : '', bad(gone('silent'), 'silent'), bad(gone('ended'), 'ended'), bad(late, 'late'), bad(failed.length, 'failed')].filter(Boolean).join(', ');
  const body = (agents.length ? stacked(['State', 'Agent', 'Now', 'Task', 'Heard'], agentRows(S, ui, agents)) : '')
    + (rows.length ? `${stacked(['State', 'Run', 'What', 'Where', 'Task', 'Running', 'End', 'Collect with'], rows)}<div class="small foot-note">Late = past its estimated end. The collect command is shown to copy. The console never runs it.</div>` : '');
  return fold(opened ? { ...ui, folds: { ...ui.folds, 'ov.runs': true } } : ui, 'ov.runs', 'Running now', summary, body, true, ` data-card="runs"${at('runs', ui.open)}`);
}

/** The reason without the task's own id in front of it, which the row already shows. */
function reason(a) {
  const why = str(a.why), id = str(a.id);
  const rest = id && why.startsWith(id) ? why.slice(id.length).replace(/^\s*(is|:)?\s*/, '') : why;
  return rest.replace(/^./, (x) => x.toUpperCase());
}

/** What needs attention and what is next, in one table with the type of each. Everything that needs someone is listed, so the count beside
 *  it is the count on the page; the notes, which are never counted, are folded under it. */
function todo(S, ui) {
  const all = arr(S.attention).filter(Boolean), tasks = byId(S), counted = needing(S), { n, says } = needs(S);
  const sev = { stop: ['red', '✕'], warn: ['amber', '!'], info: ['blue', 'i'] };
  const line = (cls, glyph, type, what) => `<tr><td><span class="sev ${cls}" aria-hidden="true">${glyph}</span> ${E(type)}</td><td>${what}</td></tr>`;
  const row = (a) => {
    const [cls, glyph] = sev[a.tone] ?? sev.info;
    const href = str(a.href).startsWith('#/') ? str(a.href) : tasks.has(str(a.id)) ? taskHref(a.id) : '';
    const name = tasks.get(str(a.id))?.title;
    return line(cls, glyph, str(a.type), name ? `<a href="${E(href)}"><b>${E(a.id)}</b> ${E(short(name, 60))}</a><div class="small">${E(short(reason(a), 110))}</div>${a.type === 'Blocked' ? answerWith(S, tasks.get(str(a.id))) : ''}` : href ? `<a href="${E(href)}">${E(short(a.why, 110))}</a>` : E(short(a.why, 110)));
  };
  const kinds = (rows) => `<table class="kinds"><thead><tr><th scope="col">Type</th><th scope="col">What</th></tr></thead><tbody>${rows.join('')}</tbody></table>`;
  const next = arr(S.next).map((id) => tasks.get(str(id))).filter(Boolean);
  const rows = [...counted.map(row), ...next.slice(0, 5).map((t) => line('', '→', 'Next', `<a href="${E(taskHref(t.id))}"><b>${E(t.id)}</b> ${E(short(t.title, 60))}</a>${t.wave ? ` <span class="small">${E(short(t.wave, 16))}</span>` : ''}`))];
  const held = heldWave(S), notes = all.filter((a) => !counted.includes(a));
  const patterns = on(S, 'knowledge') ? arr(mod(S, 'knowledge').patterns).filter((p) => num(p.count) > 1) : [];
  const recurring = patterns.length ? `<div class="small foot-note ruled">Recurring: ${patterns.slice(0, 5).map((p) => `${E(p.pattern)} ×${num(p.count)}`).join(' · ')}</div>` : '';
  return card('Attention and next', (counted.length ? `<div class="small"${tells(says)}>${needWords(n)}</div>${aside(says)}` : '<div class="empty">✓ Clear</div>')
    + (rows.length ? kinds(rows) : '')
    + (next.length ? `<div class="small foot-note">${plural(next.length, 'task')} ready · <a href="#/board">Board →</a></div>` : held ? heldBack(held) : empty('Nothing is ready. File work with', HINT.task))
    + (notes.length ? `<div class="fold">${folding(ui, 'ov.notes', 'h4', 'Notes', String(notes.length), kinds(notes.map(row)), false)}</div>` : '') + recurring);
}

/** What the project is measured on, and where each count stands. */
function goals(S) {
  const rows = inForce(std(S).goals).map((g) => `<tr data-href="${E(hrefTo('goals', g.id))}"><td><a href="${E(hrefTo('goals', g.id))}"><b>${E(g.id)}</b></a> ${E(short(g.text, 90))}</td><td>${g.now ? `<b>${E(g.now)}</b>` : '<span class="small">not measured yet</span>'}</td><td class="small">target ${E(g.target)}</td><td>${goalMet(g)}</td></tr>`);
  return card('Goals', rows.length ? `<table class="list"><tbody>${rows.join('')}</tbody></table>` : empty('No goal yet. Say what must be true, and how it is counted:', HINT.goal));
}

/** What a wave that may not start yet says: its work is filed and held back, so asking for more work would be wrong. */
const heldBack = (w) => `<div class="empty">Nothing can start yet: ${waveLink(w.id)} waits. ${E(arr(w.waits).join('; '))}</div>`;

/** The claims a replay would run again. */
const claimed = (S) => tasksOf(S).filter((t) => t.claim && t.status !== 'dropped');

/** The figures across the top, in order. One more is one entry: how to `draw` it and, when it needs data of its own, `when` that data
 *  is there and what shows `otherwise`. */
export const TILES = [
  { draw: targetTile, when: (S) => on(S, 'journey') && capsOf(S).some((c) => num(c.total) > 0), otherwise: progressTile },   // tasks name a capability
  { draw: trustTile, when: (S) => on(S, 'recheck') && claimed(S).length > 0, otherwise: needsTile },
  { draw: velocityTile },
  { draw: budgetTile, when: (S) => on(S, 'spend') },
];

export default function overview(S, ui) {
  const tiles = TILES.map((t) => (!t.when || t.when(S) ? t.draw : t.otherwise)).filter(Boolean).map((draw) => draw(S, ui));
  const first = byId(S).get(str(arr(S.next)[0]));
  const lead = S.focus?.text ? `Focus · ${str(S.focus.text)}` : first ? `Next · ${str(first.id)} ${str(first.title)}` : '';
  // The project opens its own page: its name, and what it is for when the owner has said so.
  const purpose = str(S.north_star?.statement);
  const phase = on(S, 'standards') ? obj(mod(S, 'standards').stage) : {};
  return `<div class="hero"><h2>${E(str(S.name))}</h2>${purpose ? `<p>${E(purpose)}</p>` : ''}</div><div class="title"><h2>Overview</h2>${phase.name ? `<span class="pill" title="${E(phase.why)}">Stage · ${E(phase.name)}</span>` : ''}${lead ? `<span class="pill lead" title="${E(lead)}">${E(short(lead, 90))}</span>` : ''}</div>
<div class="stack">${S.owner || !S.name ? '' : `<div class="small">${E(NOT_PROTECTED)}</div>`}${running(S, ui)}<div class="grid tiles n${tiles.length}">${tiles.join('')}</div>
${on(S, 'standards') ? goals(S) : ''}${todo(S, ui)}</div>`;
}
