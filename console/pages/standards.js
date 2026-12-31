// The two pages of the standards module. Goals: what must be true, how it is counted and what moves it. Stack: one
// part to an area, and the practices each part is held to.
import { E, arr, obj, num, str, short, plural, ago, day, stamp, on, mod, tasksOf, taskLink, std, locked, partsOf, inForce, builtHref, builtOn, partLink, partNote, goalLink, waveLink, decisionLink, at, goalMet, isNone, evidenceLink, webLink, shq, controls, card, fold, labelled, empty, cmd, HINT, badge, taskBadge, tells, aside, tally, notSigned, REPLACE, replaceWith, rowId, typed } from '../lib.js';

const CONFIDENCE = { here: ['good', 'Proven here'], elsewhere: ['info', 'Proven elsewhere'], new: ['warn', 'New: try it first'] };
const cell = (label, value) => (value ? `<div><h4>${label}</h4>${value}</div>` : '');
const lines = (items) => items.map((x) => `<div>${x}</div>`).join('');
const turnedDown = (over) => arr(over).map((o) => E(`${str(o?.name)}: ${str(o?.why)}`));
const decisionOf = (S, id) => obj(arr(S.decisions).find((d) => d?.id === id));
const replacedBy = (r) => (r.replaced_by ? `<div class="small">replaced by ${E(r.replaced_by)}</div>` : '');

/** What a recon has proposed and nobody has graded yet. A proposal that was struck is never shown. */
function waiting(S, kinds) {
  const m = std(S), waits = (r) => r && r.proposed && !r.superseded, replaces = (r) => (arr(r.replaces).length ? `<div class="small">replaces ${E(arr(r.replaces).join(', '))}</div>` : '');
  const rows = [
    ...arr(m.goals).filter(waits).map((g) => [g, E(g.text) + replaces(g), E(`${str(g.measure)}, target ${str(g.target)}`)]),
    ...(kinds === 'all' ? arr(m.practices).filter(waits).map((p) => [p, E(p.text) + replaces(p), E(p.check)]) : []),
    ...(kinds === 'all' ? arr(S.decisions).filter((d) => waits(d) && d.pick).map((d) => [d, `<b>${E(`${str(arr(d.areas)[0])}: ${isNone(d.pick) ? 'no tool needed' : str(d.pick)}`)}</b><div>${E(d.text)}</div>${lines(turnedDown(d.over).map((x) => `<span class="small">not ${x}</span>`))}`, arr(d.evidence).map(evidenceLink).join(', ')]) : []),
  ];
  if (!rows.length) return '';
  return card('Proposed, waiting for a grade', labelled(['', 'Proposal', 'Check or source', 'From'], rows.map(([r, what, check]) => `<tr><td><b>${E(r.id)}</b></td><td class="wrap">${what}</td><td class="wrap small">${check}</td><td>${taskLink(S, r.proposed)}</td></tr>`))
    + '<div class="small foot-note">These come into force when a different agent passes the task that proposed them.</div>');
}

// ---------- Goals ----------

function goalCard(S, g, ui) {
  const open = obj(ui).open;
  // Dropped work moves nothing. How much of the rest has passed is said before the list, which may be long.
  const parts = partsOf(S).filter((p) => arr(p.goals).includes(g.id)), waves = arr(S.waves).filter((w) => arr(w.moves).includes(g.id)), work = tally(S, 'goals', g.id);
  const proof = arr(g.evidence).map(evidenceLink).join(', ');
  const behind = g.now ? [g.by ? `counted by ${E(g.by)}` : '', g.measured ? E(day(g.measured)) : ''].filter(Boolean).join(' · ') + (proof ? `<div class="small">${proof}</div>` : '') : '';
  const movers = [['Parts', parts.map((p) => partLink(p) + partNote(S, p)).join(' · ')], ['Waves', waves.map((w) => waveLink(w.id, w.title)).join(', ')],
    ['Tasks', work.total ? `<span${tells(work.says)}>${work.passed} of ${work.total} passed</span> <span class="small">${work.tasks.map((id) => taskLink(S, id)).join(', ')}</span>${aside(work.says)}` : '']].filter(([, x]) => x);
  return card(`${rowId('goals', g.id, ui)} ${E(g.text)} <span class="aside">${goalMet(g) || (g.now ? '' : badge('quiet', 'not measured yet'))}</span>`,
    `<div class="handoff">${cell('Counted', `<div>${E(g.measure)}</div>`)}${cell('Now', `<div>${g.now ? `<b>${E(g.now)}</b>` : '<span class="faint">—</span>'}</div>`)}${cell('Target', `<div>${E(g.target)}</div>`)}${cell('Behind the count', behind && `<div>${behind}</div>`)}</div>
<div class="ruled"><h4>Moved by</h4>${movers.length ? lines(movers.map(([name, list]) => `<span class="small">${name}</span> ${list}`)) : '<div class="faint">nothing yet</div>'}</div>${replaceWith(ui, g.id, REPLACE.goal(S, g))}`, ` data-goal="${E(g.id)}"${at(g.id, open)}`);
}

export function goals(S, ui) {
  const all = arr(std(S).goals), live = inForce(all), gone = all.filter((g) => g && g.superseded && !g.proposed);
  return controls(live.length ? plural(live.length, 'goal') : '')
    + `<div class="stack">${live.length ? live.map((g) => goalCard(S, g, ui)).join('') : card('', locked(S) ? empty('No goal. The project is locked, so its rules do not change.', '') : empty('No goal yet. Say what must be true, and how it is counted:', HINT.goal))}${waiting(S, 'goals')}${gone.length
      ? fold(ui, 'go.gone', 'No longer aimed at', String(gone.length), labelled(['', 'What had to be true', 'Counted', 'Target'], gone.map((g) => `<tr class="superseded"><td><b>${E(g.id)}</b>${replacedBy(g)}</td><td class="wrap">${E(g.text)}</td><td class="wrap">${E(g.measure)}</td><td>${E(g.target)}</td></tr>`)), false) : ''}</div>`;
}

// ---------- Stack ----------

/** How the project does things, for the Rules page. */
export function approach(S) {
  const a = std(S).approach ? obj(std(S).approach) : null;
  if (!a) return card('Principles and approach', locked(S) ? empty('Not stated. The project is locked, so its rules do not change.', '') : empty('Not stated yet. Say how it will be done, and how you will know:', HINT.approach));
  const [tone, word] = CONFIDENCE[a.confidence] ?? ['quiet', 'Not stated'], principles = arr(a.principles);
  return card('Principles and approach', `${principles.length ? `<ol class="five">${principles.map((p) => `<li>${E(p)}</li>`).join('')}</ol>` : ''}<div class="handoff${principles.length ? ' ruled' : ''}">${cell('How', `<div>${E(a.text)}</div>`)}${cell('Tests', `<div>${E(a.tests)}</div>`)}${cell('Confidence', `<div>${badge(tone, word)}</div>`)}${cell('Not decided', lines(arr(a.unknown).map(E)) || '<div class="faint">Nothing open</div>')}</div>`);
}

const areaName = (a) => (a === 'all' ? 'Every task' : a === 'ui' || a === 'ai' ? a.toUpperCase() : str(a).replace(/-/g, ' ').replace(/^./, (x) => x.toUpperCase()));
/** How a practice has done: first-time passes when it has been judged, where it came from when it has not, and the tasks that broke it. */
const record = (S, p) => [num(p.judged) ? `${num(p.first)} of ${plural(num(p.judged), 'task')} passed first time` : E(p.basis), arr(p.broken).length ? `broken on ${arr(p.broken).map((t) => taskLink(S, t)).join(', ')}` : ''].filter(Boolean).join(' · ');
const origin = (S, p) => (!p.from ? '' : `<div class="small">from ${/^K/.test(str(p.from)) ? `lesson ${on(S, 'knowledge') ? `<a href="#/lessons">${E(p.from)}</a>` : E(p.from)}` : taskLink(S, p.from)}</div>`);
const practiceTable = (S, ui, list, back = '', open = str(obj(ui).open)) => labelled(['', 'Practice', 'Check', 'Record'], list.map((p) => `<tr${p.superseded ? ' class="superseded"' : p.id === open ? ' class="on"' : ''}${at(p.id, open)}><td>${p.superseded ? `<b>${E(p.id)}</b>${replacedBy(p)}` : rowId('built', p.id, ui, back)}</td><td class="wrap">${E(p.text)}${origin(S, p)}</td><td class="wrap small">${E(p.check)}</td><td class="small">${record(S, p)}${p.superseded ? '' : replaceWith(ui, p.id, REPLACE.practice(S, p))}</td></tr>`));

/** A source the ledger saved a copy of says so, with the note typed beside it. */
function sourceLines(S, p) {
  const kept = on(S, 'sources'), items = kept ? arr(mod(S, 'sources').items) : [];
  const saved = (u) => { const s = items.find((x) => x?.url === u); return s ? `${s.note ? ` ${E(s.note)}` : ''} <span class="small">saved <code title="${E(s.hash)}">${E(short(s.hash, 9))}</code></span>` : ''; };
  const cited = arr(p.evidence).map((e) => (e && typeof e === 'object' ? str(e.ref) : str(e).replace(/^url:/, '')));
  // A source may have backed a pick that was replaced since: it stays, and says which.
  const old = (u) => { const d = arr(p.earlier).map((id) => decisionOf(S, id)).find((x) => arr(x.evidence).some((e) => e?.ref === u)); return d ? ` <span class="small">for ${E(d.pick)}, an earlier pick</span>` : ''; };
  return [...arr(p.evidence).map((e, i) => evidenceLink(e) + saved(cited[i])), ...(kept ? arr(p.sources).filter((u) => !cited.includes(u)).map((u) => webLink(u) + saved(u) + old(u)) : [])];
}

/** One part opened: why, what was turned down, where it came from, what it is held to, what it replaced and who builds on it. */
function detail(S, ui, p) {
  const mine = inForce(std(S).practices).filter((x) => arr(p.practices).includes(x.id));
  const why = p.why ? `<div>${E(p.why)}</div><div class="small">${decisionLink(p.id)}${p.who ? ` · ${E(p.who)}` : ''}${p.ts ? ` · <span title="${E(stamp(p.ts))}">${E(day(p.ts))}</span>` : ''}</div>` : '';
  const proposed = arr(p.proposed).map((id) => { const d = decisionOf(S, id); return `<b>${E(id)}</b> ${E(`${isNone(d.pick) ? 'no tool needed' : str(d.pick)}: ${str(d.text)}`)}<div class="small">in ${taskLink(S, d.proposed ?? d.from) || 'a task'}, ${d.instead ? 'instead: it waits for the owner\'s yes' : 'waiting for a grade'}</div>${lines(turnedDown(d.over).map((x) => `<span class="small">not ${x}</span>`))}`; });
  const earlier = arr(p.earlier).map((id) => { const d = decisionOf(S, id); return `${decisionLink(id)} ${E(`${str(d.pick)}: ${str(d.text)}`)}${d.replaced_by ? ` <span class="small">replaced by ${E(d.replaced_by)}</span>` : ''}`; });
  const also = arr(S.decisions).filter((d) => d && !d.superseded && !d.pick && !arr(d.approves).length && arr(d.areas).includes(p.area)).map((d) => `${decisionLink(d.id)} ${E(d.text)}`);
  const tasks = tasksOf(S).filter((t) => arr(p.tasks).includes(t.id)).map((t) => { const started = arr(t.parts).find((x) => x?.area === p.area); return `${taskLink(S, t.id)} ${E(short(t.title, 70))} ${taskBadge(t)}${started && started.current === false ? ` <span class="small">started on ${E(builtOn(started))}</span>` : ''}`; });
  return card(`<span class="split"><span>${E(`${str(p.area)}: ${builtOn(p)}`)}</span><a href="#/built">Close</a></span>`,
    `<div class="handoff">${cell('Why', why)}${cell('Turned down', lines(turnedDown(p.over)))}${cell('Source', lines(sourceLines(S, p)))}${cell('For', lines(arr(p.goals).map((id) => `${goalLink(id)} ${E(goalText(S, id))}`)))}${cell('Waves', arr(p.waves).map((w) => waveLink(w, arr(S.waves).find((x) => x?.id === w)?.title)).join(', '))}${cell('Proposed', lines(proposed))}${cell('Earlier', lines(earlier))}${cell('Also decided', lines(also))}</div>
${mine.length ? `<h4>Held to</h4>${practiceTable(S, ui, mine, p.area)}` : ''}${tasks.length ? `<h4>Built on it</h4>${lines(tasks)}` : ''}${!mine.length && !tasks.length && !why ? '<div class="faint">Nothing is recorded for this area yet.</div>' : ''}`, at(p.area, p.area));
}

const goalText = (S, id) => str(arr(std(S).goals).find((g) => g?.id === id)?.text);
const goalsOf = (S, p) => arr(p.goals).map((id) => goalLink(id, goalText(S, id))).join(' ') || '—';
const rowHead = (p, open) => `<tr data-href="${E(builtHref(p.area))}"${p.area === open ? ' class="on"' : ''}><td><a href="${E(builtHref(p.area))}"><b>${E(p.area)}</b></a></td>`;

/** The stack: every area with a tool, or with none chosen yet. An area that needs no tool is held to its practices all the same, and
 *  sits further down. */
function stackRow(S, p, open) {
  const chosen = p.state === 'chosen', by = obj(p.approved);
  const builtCell = chosen ? `<b>${E(p.pick)}</b>` : `<span class="faint">not chosen yet</span>${arr(p.waits).map((w) => `<div class="small">${waveLink(w)} waits for it</div>`).join('')}${arr(p.proposed).map((id) => { const d = decisionOf(S, id); return `<div class="small">${E(isNone(d.pick) ? 'no tool needed' : d.pick ?? id)} proposed in ${taskLink(S, d.proposed ?? d.from) || 'a task'}</div>`; }).join('')}`;
  const proof = arr(p.evidence).map(evidenceLink).join(', ');
  const researched = chosen ? `${p.from ? taskLink(S, p.from) : `recorded by ${E(p.who ?? 'nobody named')}`}${proof ? `<div class="small">${proof}</div>` : ''}` : '—';
  // The yes is the owner's, and it is a record of its own: whoever typed it only recorded it.
  const unsigned = notSigned(decisionOf(S, by.id));
  const approved = !chosen ? '—' : p.approved ? `${by.id && !by.whole ? decisionLink(by.id) : 'yes'} <span class="small"${by.ts ? ` title="${E(stamp(by.ts))}"` : ''}>${E(['recorded by', by.who ?? 'nobody named', by.ts ? day(by.ts) : ''].filter(Boolean).join(' '))}${unsigned ? ` · ${unsigned}` : ''}</span>` : badge('warn', 'waits for the owner\'s yes');
  return `${rowHead(p, open)}<td class="wrap">${builtCell}</td><td>${goalsOf(S, p)}</td><td class="wrap">${researched}</td><td class="num">${arr(p.practices).length}</td><td>${approved}</td></tr>`;
}

/** The commands that fill the stack. Each runs as written; none is offered once the project is locked. */
function hints(S, parts) {
  if (locked(S)) return [];
  const open = parts.find((p) => p.state === 'open'), area = shq(open ? open.area : 'database');
  const waits = parts.filter((p) => p.state === 'chosen' && !p.approved).map((p) => str(p.area));
  return [
    ...(open || !parts.length ? [`ldgr decision "why this one" --pick "its name" --area ${area} --evidence url:https://example.org/page`, `ldgr decision "why no tool is needed" --pick none --area ${area} --evidence file:notes.txt`] : ['', '']),
    waits.length ? `ldgr decision "the owner's words" --approves ${shq(waits.join(','))} --evidence file:notes.txt` : '',
  ];
}

function stack(S, parts, open) {
  const [pick, none, yes] = hints(S, parts), rows = parts.filter((p) => p.state !== 'none'), first = parts.find((p) => p.state === 'open');
  if (!parts.length) return card('The stack', empty(`Nothing is recorded yet about what ${str(S.name) || 'this project'} is built on.${pick ? ' Say what one area is built on:' : ''}`, pick) + (none ? `<div class="small foot-note">An area that needs no tool says so too: ${cmd(none)}</div>` : ''));
  const notes = [pick ? `Choose for ${E(first.area)}: ${cmd(pick)}` : '', none ? `Or say it needs no tool: ${cmd(none)}` : '', yes ? `One yes from the owner covers every part that waits, typed in their own terminal: ${typed(S, yes)}` : ''].filter(Boolean).map((x) => `<div class="small foot-note">${x}</div>`).join('');
  return card('The stack', (rows.length ? labelled(['Part', 'Built on', 'For', 'Researched', 'Practices', 'Approved'], rows.map((p) => stackRow(S, p, open))) : '<div class="faint">No area needs a tool.</div>') + notes);
}

/** Every recorded source that no part cites, so none is ever left off the page. */
export function sourcesCard(S, ui, heading, items) {
  const all = arr(mod(S, 'sources').items), total = num(mod(S, 'sources').total, all.length);
  if (!all.length) return card(heading, empty('No sources yet. Record one with', HINT.source));
  if (!items.length) return '';
  const rows = [...items].sort((a, b) => str(b?.ts).localeCompare(str(a?.ts))).map((x) => `<tr><td class="wrap url">${x?.url ? webLink(x.url) : '—'}${x?.note ? `<div class="small">${E(x.note)}</div>` : ''}</td><td>${x?.hash ? `<code title="${E(x.hash)}">${E(short(x.hash, 20))}</code>` : '—'}</td><td>${x?.task ? taskLink(S, x.task) : '—'}</td><td class="small nw" title="${E(stamp(x?.ts))}">${E(ago(x?.ts, obj(ui).now))}</td></tr>`);
  return card(heading, labelled(['Address', 'Content hash', 'Task', 'When'], rows) + (total > all.length ? `<div class="small foot-note">The newest ${all.length} of ${plural(total, 'source')} are kept in view.</div>` : ''));
}

export function built(S, ui) {
  const m = std(S), parts = partsOf(S), open = str(obj(ui).open), all = arr(m.practices), live = inForce(all), gone = all.filter((p) => p && p.superseded && !p.proposed);
  const shown = parts.find((p) => p.area === open) ?? parts.find((p) => open && arr(p.practices).includes(open)), none = parts.filter((p) => p.state === 'none');
  const at = (list) => (shown && list.includes(shown) ? detail(S, ui, shown) : '');
  // Practices that belong to no part: those every task is held to, then those of an area nothing is built in yet.
  const loose = [...new Set(live.map((p) => str(p.area)))].filter((a) => !parts.some((p) => p.area === a)).sort((a, b) => (b === 'all') - (a === 'all') || a.localeCompare(b));
  const also = (none.length ? card('', labelled(['Part', 'Built on', 'For', 'Why', 'Practices'], none.map((p) => `${rowHead(p, open)}<td class="nw">no tool needed</td><td>${goalsOf(S, p)}</td><td class="wrap">${E(p.why)}</td><td class="num">${arr(p.practices).length}</td></tr>`))) : '') + at(none)
    + loose.map((a) => { const mine = live.filter((p) => str(p.area) === a), named = mine.some((p) => p.id === open); return fold(named ? { ...ui, folds: {} } : ui, `st.${a}`, areaName(a), plural(mine.length, 'practice'), practiceTable(S, ui, mine), named || a === 'all' || loose.length < 4); }).join('');
  const cited = new Set(parts.flatMap((p) => arr(p.sources)));
  return controls(parts.length ? plural(parts.length, 'part') : '')
    + `<div class="stack">${waiting(S, 'all')}${stack(S, parts, open)}${at(parts.filter((p) => p.state !== 'none'))}${also ? `<h3 class="sech">Also held to</h3>${also}` : ''}${live.length ? '' : card('Practices', locked(S) ? empty('None held. The project is locked, so its rules do not change.', '') : empty('None held yet. Start from a tested few:', HINT.standards))}${on(S, 'sources') ? sourcesCard(S, ui, cited.size ? 'Other sources' : 'Sources', arr(mod(S, 'sources').items).filter((x) => !cited.has(x?.url))) : ''}${gone.length ? fold(ui, 'st.gone', 'No longer held', String(gone.length), practiceTable(S, ui, gone), false) : ''}</div>`;
}
