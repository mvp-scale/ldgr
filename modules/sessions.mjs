// Sessions: what one session leaves for the next. A handoff line (did, next, why, blocked) and `go`, the restart screens: a lead's, a
// worker's and a planner's. What was typed picks the screen, and each is filled up to its own limit, however large the project.
import { AGENTS_CLEAR, ANSWERED, alike, answerMark, answered, attention, heldBy, needsSomeone, normWho, onlyLooked, ready, stateNow, stateSaid, stuck, unmet, waveStatus } from '../core/engine.mjs';
import { filled, handMoves, moves, movesFor, otherMoves, shellWord, span } from '../core/flow.mjs';

/** The most each screen may print, in tokens of four characters. */
const LIMITS = { lead: 400, worker: 250, planner: 1200 };
const cut = (s, n = 100) => (String(s).length > n ? `${String(s).slice(0, n - 1)}…` : String(s));
const isBlocked = (h) => h.blocked && h.blocked.toLowerCase() !== 'none';
const tasksOf = (st) => Object.values(st.tasks);
const same = (a, b) => normWho(a) === normWho(b);
const isOpen = (t) => !['passed', 'dropped'].includes(t.status);
const setAside = (t) => t.status === 'failed' && !t.pendingRetry && t.unexplained === 0;

/** A handoff is out of date once work on its task has moved past it. */
const fresh = (st, h) => !!h && (!h.task || ![...st.lines.values()].slice(h.n).some((l) => l.task === h.task && ['step', 'done', 'verdict', 'drop'].includes(l.kind)));

/** Work that can be handed to somebody: what is ready, and a failure whose reason is written, left to be taken. */
const toHandOut = (st) => [...ready(st).map((r) => st.tasks[r.task]), ...tasksOf(st).filter((t) => setAside(t) && !unmet(st, t).length && !heldBy(st, t))].filter((t) => !stuck(st, t.id));

// ---------- filling a screen ----------

/** One part of a screen: a heading, or none, the rows under it, and how soon it is filled: the lowest rank first. */
const part = (rank, head, rows, name = head) => (rows.length || head ? [{ rank, head, rows, name }] : []);
const size = (line) => line.length + 1;
/** Room kept for the line that says a row was cut, and for the one that names the parts left out. */
const MORE = 16, LEFT = 120;

/** Fills a screen up to its limit. Every part gets its heading and first row, the most urgent first; then rows are added in turns. A part
 *  that is cut says how many more there are, and a part with no room at all is named at the end. A row is never cut in two. */
function fill(parts, limit, rest) {
  // A screen that fits is printed whole: room is kept for the lines about what was cut only where something is.
  const whole = parts.flatMap((p) => [...(p.head ? [p.head] : []), ...p.rows]).join('\n');
  if (size(whole) <= limit * 4) return whole;
  const taken = new Map(), urgent = [...parts].sort((a, b) => a.rank - b.rank), more = (p, n) => (p.rows.length > n ? MORE : 0);
  let room = limit * 4 - LEFT;
  const take = (p, n, cost) => { if (cost <= room) { room -= cost; taken.set(p, n); } return taken.get(p) === n; };
  for (const p of urgent) {
    const n = Math.min(1, p.rows.length);
    take(p, n, [p.head, ...p.rows.slice(0, n)].reduce((sum, line) => sum + (line ? size(line) : 0), more(p, n)));
  }
  for (let grew = true; grew;) {
    grew = false;
    for (const p of urgent) {
      const n = taken.get(p);
      if (n === undefined || n >= p.rows.length) continue;
      const cost = size(p.rows[n]) - more(p, n) + more(p, n + 1);
      if (take(p, n + 1, cost)) grew = true;
    }
  }
  const lines = parts.filter((p) => taken.has(p)).flatMap((p) => [...(p.head ? [p.head] : []), ...p.rows.slice(0, taken.get(p)), ...(p.rows.length > taken.get(p) ? [`  and ${p.rows.length - taken.get(p)} more`] : [])]);
  const left = parts.filter((p) => !taken.has(p)).map((p) => `${p.name}${p.rows.length ? ` ${p.rows.length}` : ''}`);
  return [...lines, ...(left.length ? [`Not shown: ${left.join(', ')} (${rest})`] : [])].join('\n');
}

/** A module's section of go as parts: a line that is not indented heads the indented ones under it. */
function sections(rank, lines) {
  const out = [];
  for (const line of lines) {
    if (line.startsWith('  ') && out.length) out.at(-1).rows.push(line);
    else out.push({ rank, head: line, rows: [], name: line.split(':')[0] });
  }
  return out;
}
/** What spend says: a wave's budget row is cut last, with the goals and the wave. */
const spendParts = (rank, lines) => sections(rank, lines).map((p) => (p.name.startsWith('Budget ') ? { ...p, rank: 0 } : p));
/** What each module says on this level, by its id. */
const saidBy = (st, ctx) => Object.fromEntries(st.on.map((m) => [m.id, m.go?.(st, ctx) ?? []]));

// ---------- the first line ----------

/** At most two names, and how many more: the first line stays one line. */
const named = (all) => (all.length > 3 ? `${all.slice(0, 2).join(', ')} and ${all.length - 2} more` : all.join(', '));
function safeToClear(loose) {
  const [unsaid, asks, grade] = ['unsaid', 'asks', 'ungraded'].map((kind) => loose.filter((x) => x.kind === kind && (kind !== 'unsaid' || x.late)).length);
  const what = [...(unsaid ? [`${unsaid} no note`] : []), ...(asks ? [`${asks} question${asks > 1 ? 's' : ''}`] : []), ...(grade ? [`${grade} to grade`] : [])];
  if (what.length) return `no, ${unsaid + asks + grade} loose (${what.join(', ')})`;
  // Whoever leads can be cleared, but an agent that has just spoken still holds what it has not written down.
  const holding = [...new Map(loose.map((x) => [normWho(x.who), x.who])).values()];
  return holding.length ? `yes, but not ${named(holding)}: no note yet` : 'yes';
}
/** A worker loses only what it holds and has not written down, however lately it spoke. */
function safeForWorker(loose, who) {
  const [first, ...others] = loose.filter((x) => x.kind === 'unsaid' && same(x.who, who));
  return first ? `no, ${first.task} has no note since ${first.after}${others.length ? `, and ${others.length} more` : ''}` : 'yes';
}
function firstLine(name, level, loose, who) {
  const safe = !loose ? 'not known, the reports module is off' : level === 'worker' ? safeForWorker(loose, who) : safeToClear(loose);
  return part(0, null, [`${name} · ${level} · safe to clear: ${safe}`]);
}
const unprotected = (st) => part(0, null, st.owner ? [] : ['Approvals are not protected: no owner key is set']);

// ---------- what the parts hold ----------

/** A row, and under it what a module says beside a question that waits: the command that answers, for the owner. */
const withAnswer = (st, id, row) => [row, ...st.on.map((m) => m.toAnswer?.(st, id)).filter(Boolean).map((x) => `    ${x}`)].join('\n');
/** A question that waits: who asked what. */
function questionRow(st, t, loose) {
  const asker = loose?.find((x) => x.kind === 'asks' && x.task === t.id)?.who ?? t.who;
  return withAnswer(st, t.id, `  ${t.id} ${asker} asks (${t.blockType}): ${cut(t.blockedBy, 90)}`);
}
/** A failure with no reason written is told with the command that writes it. */
function attentionRow(st, a) {
  const t = st.tasks[a.id], how = a.type === 'Fix' && t?.status === 'failed' && t.unexplained > 0 ? `: ${movesFor(st, t).at(-1)[1]}` : a.see ? `: ${a.see}` : '';
  return `  ${cut(a.why)}${how}`;
}
/** What needs someone, split into the signs of trouble, what waits for the owner and what is stuck. `signed` holds what a sign is on, which
 *  is not listed again. A module that tells of agents at work has its quiet ones shown with them, so it is not asked for them again here. */
function troubles(st, { loose }, now) {
  const on = st.on.map((m) => (m.running ? { ...m, attention: undefined } : m));
  const owner = [], stopped = [];
  const all = attention({ ...st, on }, { now }).filter(needsSomeone), signs = all.filter((a) => a.sign), signed = new Set(signs.map((a) => a.id));
  const stops = all.filter((a) => !a.sign);
  for (const a of stops) {
    const t = st.tasks[a.id];
    // To grade says one, and Running the other.
    if (a.type === 'Grade' || (a.type === 'Late' && t?.status === 'in_progress')) continue;
    const theirs = a.type === 'Approve' || a.owner === true || (a.type === 'Blocked' && a.owner !== false);
    (theirs ? owner : stopped).push(a.type === 'Blocked' && t?.status === 'blocked' ? questionRow(st, t, loose) : attentionRow(st, a));
  }
  const twice = tasksOf(st).filter((t) => stuck(st, t.id) && !signed.has(t.id)).map((t) => movesFor(st, t)[0].join(': '));
  // A sign's sentence is never cut: it ends with the command.
  return { signs, signed, owner, stopped: [...stopped, ...twice.map((row) => `  ${row}`)] };
}

const ENDED = ['ended', 'left'];
const lastWord = (a) => ({ silent: `silent ${a.quiet} min`, ended: 'ended without a report', left: 'left a note and ended' })[a.state] ?? `last word ${a.quiet} min`;
/** One agent's work: the steps it has closed, how sure it was, when it was last heard, and the newest note it wrote. */
function runningRow(a, ledgerOnly) {
  const facts = [...(a.steps ? [`step ${a.step} of ${a.steps}`] : []), ...(a.sure ? [`sure ${a.sure}`] : []), lastWord(a), ...(a.busy ? ['in a command'] : []),
    ...(ledgerOnly && !a.program ? ['ledger only'] : []), ...(a.note ? [`note: ${cut(a.note, 60)}`] : [])];
  return `  ${a.who}  ${a.task} ${cut(a.title, 40)} · ${facts.join(' · ')}${ENDED.includes(a.state) ? `: ldgr brief ${a.task}` : ''}`;
}
/** Agents at work, and those whose program ended with the work still in hand. */
function runningParts(running) {
  const none = running.every((a) => !a.program);
  const rows = (some) => some.map((a) => runningRow(a, !none));
  const live = rows(running.filter((a) => !ENDED.includes(a.state)));
  return { live: part(6, live.length ? `Running${none ? ' · ledger lines only' : ''}` : null, live, 'Running'),
    ended: rows(running.filter((a) => ENDED.includes(a.state))) };
}
/** Work in hand that has been quiet past the limit with nothing written, and whose agent can still be asked. */
function looseRows({ loose, running }, signed) {
  const gone = running.filter((a) => ENDED.includes(a.state)).map((a) => a.task);
  return (loose ?? []).filter((x) => x.kind === 'unsaid' && x.late && !gone.includes(x.task) && !signed.has(x.task))
    .map((x) => `  ${x.task} ${x.who}: ${x.quiet} min since its last line, no note: ldgr note ${x.task} "what is done, what is next" --who ${shellWord(x.who)}`);
}

/** How the work of a wave, or of the project, stands: how much has passed, then what each of the rest waits on. */
function countsOf(st, tasks) {
  const takable = new Set(toHandOut(st).map((t) => t.id)), count = (test) => tasks.filter(test).length;
  const all = count((t) => t.status !== 'dropped');
  const rest = [[count((t) => t.status === 'in_progress'), 'in hand'], [count((t) => t.status === 'blocked' && !answered(st, t)), 'asks'], [count((t) => t.status === 'blocked' && answered(st, t)), 'answered'],
    [count((t) => t.status === 'completed'), 'to grade'], [count((t) => t.status === 'failed' && !takable.has(t.id)), 'failed'], [count((t) => takable.has(t.id)), 'ready'], [count((t) => t.status === 'open' && !takable.has(t.id)), 'waiting']];
  return [`${count((t) => t.status === 'passed')} of ${all} passed`, ...rest.filter(([n]) => n).map(([n, word]) => `${n} ${word}`)].join(' · ');
}
/** The wave under way, or else one whose work so far has passed, and how much open work is outside it. */
function waveRow(st) {
  const tasks = tasksOf(st);
  if (!tasks.length) return [];
  const under = Object.keys(st.waves).filter((id) => !st.waves[id].closed && tasks.some((t) => t.wave === id)), w = under.find((id) => tasks.some((t) => t.wave === id && isOpen(t))) ?? under[0];
  if (!w) return [`Work   ${countsOf(st, tasks)}`];
  const elsewhere = tasks.filter((t) => t.wave !== w && isOpen(t)).length;
  return [`Wave   ${w} ${cut(st.waves[w].title, 30)}: ${countsOf(st, tasks.filter((t) => t.wave === w))}${elsewhere ? ` · ${elsewhere} open elsewhere` : ''}`];
}

const closeable = (st) => Object.keys(st.waves).filter((w) => waveStatus(st, w) === 'completed')
  .map((w) => (onlyLooked(st, w) ? `${w} has its research, and no work yet: file it` : `wave ${w} is complete: close it`))[0];
/** The next step when no task gives one: why the work is held, a wave to close, or what a module says. */
function idleStep(st) {
  const busy = tasksOf(st).some((t) => ['in_progress', 'blocked', 'completed'].includes(t.status) || (t.status === 'failed' && t.unexplained > 0)) || toHandOut(st).length;
  if (busy) return [];
  // A task whose budget is spent is named under Stuck, with what to type, and is not said twice.
  const spent = (t) => st.on.some((m) => m.holds?.(st, t)), held = tasksOf(st).filter((t) => heldBy(st, t)), waits = held.find((t) => !spent(t));
  if (held.length && !waits) return [];
  return [`  ${(waits && heldBy(st, waits)) ?? closeable(st) ?? st.on.map((m) => m.step?.(st)).find(Boolean) ?? 'nothing is open: file the next piece of work'}`];
}

/** Who typed the answer a blocked task has, said beside it. */
const answeredRow = (st, t, goesOn) => `  ${t.id} is ${ANSWERED}: ${goesOn} on with it (answered by ${answered(st, t).who}${answerMark(st, t.blockType)})`;

function handoffRows(st, most) {
  const h = st.mod.sessions.handoff;
  if (!h) return [];
  return [`  handoff by ${h.who}, ${h.ts.slice(0, 10)}${h.task ? `, on ${h.task}` : ''}: did ${cut(h.did, most)}; next ${cut(h.next, most)}${h.why ? `; why ${cut(h.why, most)}` : ''}${isBlocked(h) ? `; blocked ${cut(h.blocked, most)}` : ''}`];
}
/** The last three lines of work, after what the last session handed over. */
function stoppedRows(st) {
  const work = [...st.lines.values()].filter((l) => ['start', 'step', 'done', 'verdict', 'block'].includes(l.kind)).slice(-3);
  const rows = [...handoffRows(st), ...work.map((l) => `  ${l.ts.slice(0, 10)} ${l.who}: ${cut(l.task && !String(l.text).startsWith(l.task) ? `${l.task} ${l.text}` : l.text, 90)}`)];
  return rows.length ? rows : ['  no work recorded yet'];
}

const stageOf = (st) => st.on.map((m) => m.stage?.(st)).find(Boolean);
function stagePart(st, rank) {
  const at = stageOf(st);
  return part(rank, at ? 'Stage' : null, at ? [`  ${at.name}: ${cut(at.why, 90)}`] : [], 'Stage');
}
const commandRows = (list) => list.map(([when, type]) => `  ${when}: ${type}`);
const commands = (rank, list) => part(rank, list.length ? 'Next' : null, commandRows(list), 'Next');
/** A heading only where there is something under it. */
const under = (rank, head, rows) => part(rank, rows.length ? head : null, rows, head);

const stateOf = (st, t) => (answered(st, t) ? ANSWERED : stateSaid(stateNow(st, t)));
/** What a waiting task waits for, beside it. */
const afterRow = (st, t) => { const needs = t.status === 'open' ? unmet(st, t) : []; return needs.length ? ` · after ${needs.join(', ')}` : ''; };
const openRow = (st, t) => `  ${t.id} [${stateOf(st, t)}] ${cut(t.title, 70)}${afterRow(st, t)}`;

// ---------- the lead's screen ----------

/** The work to grade, and the signs that are left over. A sign on finished work stands under that work's row, which has the command, and
 *  such work is listed first, so it is not the row that is cut. A sign's sentence is never cut: it ends with its command. */
function gradeRows(st, signs) {
  const done = tasksOf(st).filter((t) => t.status === 'completed'), ids = new Set(done.map((t) => t.id));
  const under = new Map(signs.filter((a) => a.over?.includes('grade') && ids.has(a.id)).map((a) => [a.id, a]));
  const row = (t) => [`  ${t.id} ${cut(t.title, 40)} (${t.who} did it): ldgr brief ${t.id}`, ...(under.has(t.id) ? [`    ${under.get(t.id).said}`] : [])].join('\n');
  return { grade: [...done].sort((a, b) => under.has(b.id) - under.has(a.id)).map(row), rest: signs.filter((a) => under.get(a.id) !== a).map((a) => `  ${a.why}`) };
}

function goalRows(lines) {
  return lines.length > 2 ? [...lines.slice(0, 2), `  and ${lines.length - 2} more goals`] : lines;
}

function leadParts(st, ctx, f) {
  const { standards = [], runs = [], spend = [], ...others } = saidBy(st, ctx);
  const { signs, signed, owner, stopped } = troubles(st, f, ctx.now);
  const { grade, rest } = gradeRows(st, signs);
  const { live, ended } = runningParts(f.running.filter((a) => !(ENDED.includes(a.state) && signed.has(a.task))));
  const asked = tasksOf(st).filter((t) => t.status === 'blocked' && answered(st, t));
  return [
    ...part(0, null, goalRows(standards), 'Goals'), ...part(0, null, waveRow(st), 'Wave'), ...stagePart(st, 10), ...under(1, 'Next step', idleStep(st)),
    ...under(1, 'Needs the owner', owner), ...under(2, 'Signs', rest), ...live, ...sections(6.5, runs), ...under(2, 'Stuck', [...ended, ...stopped]),
    ...under(5, 'Answered', asked.map((t) => answeredRow(st, t, `${t.who} goes`))),
    ...under(4, 'To grade', grade),
    ...under(7, 'Hand out next', toHandOut(st).map((t) => `  ${t.id} ${cut(t.title, 40)}: ldgr brief ${t.id}`)),
    ...under(3, 'Loose', looseRows(f, signed)), ...under(9, 'Where we stopped', handoffRows(st, 60)),
    ...spendParts(11, spend), ...sections(12, Object.values(others).flat()), ...commands(8, otherMoves(st, ctx.who)),
  ];
}

// ---------- the worker's screen ----------

/** The worker's own tasks that stopped to ask: answered, or still waiting. */
const ownAsked = (st, t) => (answered(st, t) ? answeredRow(st, t, 'go') : withAnswer(st, t.id, `  ${t.id} ${cut(t.title, 40)} · waits for an answer (${t.blockType}): ${cut(t.blockedBy, 90)}`));
const taskLine = (t, moved) => `${t.id} ${cut(t.title, 50)}${t.wave ? ` · wave ${t.wave}` : ''}${moved ? ` · ${moved}` : ''}`;
/** Where the work in hand is: the step being worked, how sure the last one was, and when its agent last wrote or was heard. */
function inHandRow(t, at) {
  const step = !t.steps.length ? [] : [t.step < t.steps.length ? `step ${t.step + 1} of ${t.steps.length}: ${t.steps[t.step]}` : `all ${t.steps.length} steps closed`];
  return `  ${['in hand', ...step, ...(at?.sure ? [`sure ${at.sure}`] : []), ...(at ? [`last word ${at.quiet} min ago`] : [])].join(' · ')}`;
}

/** The signs that say work has stood still. A check-in says the same at more length, so it goes under the sign's name, once. */
const STILL = /^ {2}(Going dark|In isolation|Drifting: no step)/;
function underSign(checkIn, signs) {
  const still = checkIn.length ? signs.find((line) => STILL.test(line)) : undefined;
  return still ? { checkIn: [still.trim().split(':')[0], ...checkIn.slice(1)], signs: signs.filter((line) => line !== still) } : { checkIn, signs };
}

/** An agent with work in hand: that work, and what it may type about it. */
function handParts(st, ctx, f, held, asked) {
  const [t, ...more] = held, { standards = [], reports = [], runs = [], watch = [] } = saidBy(st, ctx);
  const { checkIn, signs } = underSign(reports, watch);
  const also = more.length ? [`  also in hand: ${more.slice(0, 5).map((x) => x.id).join(', ')}${more.length > 5 ? ` and ${more.length - 5} more` : ''}`] : [];
  const h = st.mod.sessions.handoff;
  const { work, asking, stopping } = handMoves(st, t, ctx.who, reports.length > 0);
  const others = [...filled(asked.flatMap((x) => movesFor(st, x, ctx.who)), ctx.who), ...otherMoves(st, ctx.who)];
  // A cleared agent reads what must be true before anything else, so that row is never the one cut.
  const [read, ...rest] = work;
  return [
    ...part(1, taskLine(t, standards[0]), [inHandRow(t, f.running.find((a) => a.task === t.id)), ...also], t.id), ...sections(2, checkIn), ...under(2.5, 'Signs', signs),
    ...under(4, 'Yours, asked', asked.map((x) => ownAsked(st, x))), ...sections(5, runs), ...under(6, 'Where we stopped', fresh(st, h) ? handoffRows(st, 60) : []),
    // Each on its own, so that a full screen cuts a long list of what the work lacks and never the way to ask or to stop.
    ...commands(1.5, [read]), ...part(3.2, null, commandRows(rest), 'Next'), ...part(3, null, commandRows(asking), 'Next'), ...part(1.6, null, commandRows(stopping), 'Next'), ...part(6, null, commandRows(others), 'Next'),
  ];
}

/** An open task, and beside work whose holder has gone silent, who that is and for how long. */
function idleRow(st, t, running) {
  const quiet = running.find((a) => a.task === t.id && a.state === 'silent');
  return `${openRow(st, t)}${quiet ? ` · ${quiet.who}, silent ${span(quiet.quiet)}` : ''}`;
}
/** That nothing is filed, or nothing open, in the words the lead reads under the same heading. */
function emptyRows(st) {
  if (!tasksOf(st).length) return ['  nothing is filed yet'];
  if (tasksOf(st).some(isOpen)) return [];
  const step = idleStep(st);
  return step.some((row) => row.startsWith('  nothing is open')) ? step : ['  nothing is open', ...step];
}
/** What a worker with nothing in hand is told of the whole: that there is no work, and then, as once the project is locked, where it
 *  stands. */
function wholeParts(st) {
  const tasks = tasksOf(st), shown = tasks.length && (!tasks.some(isOpen) || stageOf(st)?.name === 'locked');
  return [...under(0.5, 'Next step', emptyRows(st)), ...(shown ? stagePart(st, 0.7) : [])];
}

/** An agent with nothing in hand: its own questions, what it can take or grade, and what others wait on. */
function idleParts(st, ctx, f, asked) {
  const { standards = [], reports = [], runs = [], ...others } = saidBy(st, ctx);
  const h = st.mod.sessions.handoff, mine = new Set(asked.map((t) => t.id));
  const waiting = tasksOf(st).filter((t) => t.status === 'blocked' && !answered(st, t) && !mine.has(t.id));
  const forOwner = (t) => !AGENTS_CLEAR.includes(t.blockType);
  return [
    ...wholeParts(st), ...sections(1, standards), ...under(1, 'Yours, asked', asked.map((x) => ownAsked(st, x))), ...sections(2, reports),
    ...under(5, 'Needs the owner', waiting.filter(forOwner).map((t) => questionRow(st, t, f.loose))),
    ...under(4, 'Stuck', waiting.filter((t) => !forOwner(t)).map((t) => questionRow(st, t, f.loose))),
    ...under(6, 'Open tasks', tasksOf(st).filter((t) => isOpen(t) && !waiting.includes(t)).map((t) => idleRow(st, t, f.running))),
    ...sections(7, runs), ...under(8, 'Where we stopped', fresh(st, h) ? handoffRows(st, 60) : []), ...sections(9, Object.values(others).flat()),
    ...commands(3, moves(st, ready(st)[0]?.task, ctx.who)),
  ];
}

function workerParts(st, ctx, f) {
  const own = tasksOf(st).filter((t) => same(t.who, ctx.who));
  const held = own.filter((t) => t.status === 'in_progress'), asked = own.filter((t) => t.status === 'blocked');
  return held.length ? handParts(st, ctx, f, held, asked) : idleParts(st, ctx, f, asked);
}

// ---------- the planner's screen ----------

/** Decisions in force, newest first. What an area is built on is said as such. The owner's yes to it is not a decision of its own here. */
function decisionRows(st) {
  const built = (d) => (d.pick ? `${d.areas[0]}: ${d.pick === 'none' ? 'no tool needed' : d.pick}, because ` : '');
  const held = st.decisionLog.filter((d) => !d.superseded && !d.proposed && !d.instead && !d.approves.length).reverse();
  return held.length ? held.map((d) => `  ${d.id} ${cut(built(d) + d.text)}`) : ['  none'];
}
const WAVE_STATE = { open: 'open', completed: 'complete', closed: 'closed' };
const waveLine = (st, w) => `  ${w} ${cut(st.waves[w].title, 30)} (${WAVE_STATE[waveStatus(st, w)]}): ${countsOf(st, tasksOf(st).filter((t) => t.wave === w))}`;
/** How many closed waves are listed: a year of them would push the open one off the screen. */
const CLOSED_LISTED = 3;
/** The waves still open, then the latest that closed, and how many came before. */
function waveRows(st, only) {
  if (only) return [waveLine(st, only)];
  const all = Object.keys(st.waves), closed = all.filter((w) => st.waves[w].closed).reverse(), before = closed.slice(CLOSED_LISTED);
  return [...all.filter((w) => !st.waves[w].closed), ...closed.slice(0, CLOSED_LISTED)].map((w) => waveLine(st, w))
    .concat(before.length ? [`  ${before.length} closed before these; one of them: ldgr go ${before[0]}`] : []);
}

/** A closed wave, as a summary: what it was for, how it went, what was learned, and what a module says it took. Worked out from its lines
 *  each time, so nothing is archived; today's plan is no part of it. */
function closedParts(st, ctx) {
  const w = st.waves[ctx.wave], end = st.ceremonies.find((c) => c.ceremony === w.closedBy), tasks = tasksOf(st).filter((t) => t.wave === w.id);
  const passed = tasks.filter((t) => t.status === 'passed'), dropped = tasks.filter((t) => t.status === 'dropped').length;
  const went = `${passed.length} of ${tasks.length - dropped} passed, ${passed.filter((t) => !t.fails).length} first time${dropped ? `, ${dropped} dropped` : ''}`;
  const rows = [...(w.goal ? [`  for: ${w.goal}`] : []), `  went: ${went}`, ...(end?.text ? [`  learned: ${end.text}`] : [])];
  // Of what the modules say, only what is about this wave.
  const took = saidBy(st, ctx).spend ?? [], at = took.findIndex((l) => l.includes(` ${w.id}:`));
  return [...part(1, `${w.id} ${w.title} (closed${end ? ` ${String(end.ts).slice(0, 10)}` : ''})`, rows), ...(at < 0 ? [] : sections(2, took.slice(at)))];
}

/** Under a ready task: who to send it, and why, as the task names them; or that nobody has been named. Nothing else says who takes it. */
const sendRow = (st, t) => (!ready(st).some((r) => r.task === t.id) ? '' : `\n    ${t.send ? `send ${t.send.who}: ${t.send.why}` : 'send: not said'}`);

function plannerParts(st, ctx) {
  if (st.waves[ctx.wave]?.closed) return closedParts(st, ctx);
  const { standards = [], runs = [], spend = [], knowledge = [], ...others } = saidBy(st, ctx);
  const open = tasksOf(st).filter((t) => isOpen(t) && (!ctx.wave || t.wave === ctx.wave));
  return [
    ...stagePart(st, 1), ...sections(1, standards), ...under(2, 'Waves', waveRows(st, ctx.wave)), ...part(3, 'Active decisions', decisionRows(st)),
    ...sections(4, knowledge), ...under(6, 'Where we stopped', stoppedRows(st)),
    ...under(5, 'Open tasks', open.map((t) => `${openRow(st, t)}${t.who && t.status !== 'open' ? ` · ${t.who}` : ''}${t.wave ? ` · ${t.wave}` : ''}${ctx.sends === false ? '' : sendRow(st, t)}`)),
    ...sections(7, runs), ...spendParts(8, spend), ...sections(9, Object.values(others).flat()), ...commands(9, otherMoves(st, ctx.who, ctx.wave, true)),
  ];
}

// ---------- which screen ----------

const PARTS = { lead: leadParts, worker: workerParts, planner: plannerParts };
const REST = { lead: 'ldgr go all', worker: 'ldgr go all', planner: 'ldgr ready' };

/** The level is what was typed, never guessed: nothing is the lead's, a name the worker's, "all" or a wave the planner's. */
function levelOf(st, args, who) {
  if (!args.length) return { level: who ? 'worker' : 'lead' };
  const [word, ...extra] = args;
  if (extra.length) return null;
  if (word === 'all') return { level: 'planner' };
  return Object.hasOwn(st.waves, word) ? { level: 'planner', wave: word } : null;
}

/** Whether the parts, as printed whole, are over a screen's limit. */
const overfull = (parts, limit) => parts.flatMap((p) => [...(p.head ? [p.head] : []), ...p.rows]).join('\n').length > limit * 4;

function screen(st, ctx) {
  const { now, who, level, wave, config } = ctx;
  // With no module to say what is loose, nothing is known to be safe.
  const loose = st.on.some((m) => m.loose) ? st.on.flatMap((m) => m.loose?.(st, { now }) ?? []) : null;
  const read = { loose, running: st.on.flatMap((m) => m.running?.(st, { now }) ?? []) };
  const build = (sends) => [...firstLine(level === 'worker' ? who : config.name, wave ? `${level} ${wave}` : level, loose, who), ...(level === 'worker' ? [] : unprotected(st)), ...PARTS[level](st, { ...ctx, sends }, read)];
  // A planner's send lines are the first to go: when the screen is full with them, it is shown without any, so no task row goes for them.
  const withSends = build(true);
  const parts = level === 'planner' && overfull(withSends, LIMITS[level]) ? build(false) : withSends;
  return fill(parts, LIMITS[level], REST[level]);
}

function go({ st, config, who, args = [] }) {
  // `agent` is what a command is signed with when nobody gave a name.
  const name = who === 'agent' ? undefined : who, at = levelOf(st, args, name);
  if (!at) { console.error(`refused: go takes "all" or a wave, not "${args.join(' ')}"\n  fix: ldgr go, ldgr go all, or ldgr go W1 for a wave that exists`); return 2; }
  const ctx = { ...at, who: name, config, now: new Date().toISOString() };
  console.log(screen(st, ctx));
  return 0;
}

export default {
  id: 'sessions',
  on: { runs: ['agents'] },
  kinds: ['handoff'],
  screen,                            // the text of a go screen, for one who plays it (the dry run)
  dayOne: ['bad-handoff'],
  init: () => ({ handoff: null }),
  check(st, l, { bad }) {
    if (l.kind !== 'handoff') return;
    for (const f of ['did', 'next']) if (typeof l[f] !== 'string' || !l[f].trim()) bad('bad-handoff', `a handoff says what was done and what comes next; "${f}" is missing`, 'ldgr handoff [T1] --did "..." --next "..."');
    if (l.task && !st.tasks[l.task]) bad('unknown-task', `no task "${l.task}"`, 'name a task that exists, or none');
  },
  /** A handoff typed again, with nothing else written by its writer since, is the one on record. */
  repeats(st, l) {
    if (l.kind !== 'handoff') return null;
    const last = [...st.lines.values()].findLast((x) => x.kind !== 'warning' && same(x.who, l.who));
    return last && alike(l, last) ? { id: last.id, line: last } : null;
  },
  commit(st, l) {
    if (l.kind !== 'handoff') return;
    st.mod.sessions.handoff = { ts: l.ts, who: l.who, task: l.task ?? null, did: l.did, next: l.next, why: l.why ?? '', blocked: l.blocked ?? 'none', n: st.n };
  },
  verbs: {
    handoff: {
      usage: 'handoff [T1] --did "..." --next "..." [--why "..."] [--blocked "..."]',
      flags: ['--did', '--next', '--why', '--blocked'],
      id: /^[TB]\d+$/,
      line: ({ id, who, flag }) => ({ kind: 'handoff', who, task: id, did: flag.one('--did'), next: flag.one('--next'), why: flag.one('--why'),
        blocked: flag.one('--blocked') ?? 'none', text: cut(`handoff: ${flag.one('--next') ?? ''}`) }),
    },
    go: {
      usage: 'go [--who <you>]    where things stand and what to type: a lead\'s screen, or yours. go all, go W1: a planner\'s',
      run: go,
    },
  },
  view: () => ({}),                  // the handoff is read in `go`; no page shows it
  attention(st) {
    const h = st.mod.sessions.handoff;
    if (!h || !isBlocked(h) || !fresh(st, h)) return [];
    return [{ type: 'Blocked', tone: 'stop', why: `Waiting: ${h.blocked}`, href: h.task ? `#/task/${h.task}` : '#/overview', id: h.task ?? '' }];
  },
};
