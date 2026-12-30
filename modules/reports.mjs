// Reports: agents say where they are, stop and ask, and wait. One current state for each agent is kept beside the ledger in now.json, in
// A2A 1.0's task format with LDGR's facts in metadata, and replaced each time; only a question and its answer are lines of the record.
// What an agent's own program can add between steps comes through an adapter. An answer is what its writer typed, never an approval;
// only the owner's signature puts another answer in the place of one already given.
import { createHash } from 'node:crypto';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import claude from '../adapters/claude-code.mjs';
import { AGENTS_CLEAR, ANSWERED, LIMITS, SILENT_MINUTES, answerMark, bad as refuse, blockTypes, covers, normWho, bare, prices, wrapped, RUN } from '../core/engine.mjs';
import { goOf, shellWord } from '../core/flow.mjs';

const FILE = 'now.json';
export const SURE = ['high', 'medium', 'low'];
/** How the choice is printed: pasted as it stands, a shell refuses the line, so no word is picked by accident. */
const SURE_ASKED = `<${SURE.join('|')}>`;
/** A project may hold its own under `reports` in its contract's rules. */
export const NUMBERS = { silent_minutes: SILENT_MINUTES, every_calls: 10, checkin_minutes: 30, wait_seconds: 540 };
export const ADAPTERS = { 'claude-code': claude };
const STATE = { working: 'TASK_STATE_WORKING', input: 'TASK_STATE_INPUT_REQUIRED', completed: 'TASK_STATE_COMPLETED', failed: 'TASK_STATE_FAILED', canceled: 'TASK_STATE_CANCELED' };
const OVER = new Set([STATE.completed, STATE.failed, STATE.canceled]);
const KEEP_MS = 864e5;
const WAITS = /ldgr(?:\.mjs)?["']?\s+block\b[\s\S]*\s--wait(?=\s|$)/;
const SPOKEN = ['start', 'step', 'block', 'reply', 'done', 'verdict', 'drop', 'note', 'handoff'];
/** The lines that say where their writer stopped, so a session that ends after one has reported. */
const LEAVING = ['note', 'handoff'];

const numbers = (rules) => Object.fromEntries(Object.entries(NUMBERS).map(([k, v]) => [k, Number(rules?.reports?.[k]) > 0 ? Number(rules.reports[k]) : v]));
const rulesOf = (st) => st.contract?.rules.ledger;
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const same = (a, b) => normWho(a) === normWho(b);
/** A decision is the owner's to make; anybody who knows may answer the rest. */
const forOwner = (type) => type === 'decision';
/** Whether an answer is written under a name the owner goes by. The name claims it; only the signature proves it. */
const namesOwner = (st, who) => ['owner', st.owner?.who].some((name) => name && same(name, who));
/** Beside an answer: that nobody signed it, where that matters. */
const unsigned = (st, t, answer) => (answer.signed ? '' : answerMark(st, t.blockType));
const minutes = (from, to) => Math.floor((Date.parse(to) - Date.parse(from)) / 60000);
/** Minutes since a moment, never less than none. */
const since = (at, now) => Math.max(0, minutes(at, now));
const print = (s) => createHash('sha256').update(String(s)).digest('hex').slice(0, 16);

/** The ldgr commands in a shell command, each as its verb and the words after it. Only the tool in a command's own place counts, so
 *  text that merely names one does not. */
function typed(command) {
  return String(command).split(/[;&|\n()]+/).flatMap((part) => {
    const words = part.trim().split(/\s+/).map((w) => w.replace(/["']/g, ''));
    const at = words.findIndex((w) => /(^|\/)ldgr(\.mjs)?$/.test(w));
    if (at < 0 || !words.slice(0, at).every((w) => /^((\S*\/)?(node|env|time|timeout|nohup)|\d+[smhd]?|[A-Za-z_]\w*=.*)$/.test(w))) return [];
    const rest = words.slice(at + 1), plain = rest.filter((w, i) => w !== 'ldgr' && !w.startsWith('-') && !(rest[i - 1]?.startsWith('--') && !rest[i - 1].includes('=')));
    return [plain];
  });
}

/** The agents in the file, by name. A file that cannot be read holds nobody. */
function parse(text) {
  try {
    const { agents } = JSON.parse(text);
    return Object.fromEntries(Object.entries(agents ?? {}).filter(([, e]) => e?.metadata?.ldgr?.task && e.status?.timestamp));
  } catch { return {}; }
}
const write = (agents) => `${JSON.stringify({ v: 1, agents })}\n`;
const facts = (e) => e.metadata.ldgr;
const mine = (agents, task, who) => Object.values(agents).find((e) => facts(e).task === task && same(facts(e).who, who));

/** Sets an entry's state, the one sentence that goes with it, and when it was last heard from. */
function mark(e, state, said, at) {
  const text = said ?? e.status.message.parts[0].text;
  e.status = { state: STATE[state] ?? state, message: { messageId: `${e.id}:${Date.parse(at)}`, taskId: e.id, role: 'ROLE_AGENT', parts: [{ text }] }, timestamp: at };
}

function entry(who, task, st, at) {
  const t = st.tasks[task], rules = rulesOf(st), n = numbers(rules);
  const e = { id: `${task}:${who}`, contextId: who, status: { message: { parts: [{ text: '' }] } }, metadata: { ldgr: { who, task, step: t?.step ?? 0, steps: t?.steps.length ?? 0, started: at, stepAt: at,
    every: n.every_calls, checkin: n.checkin_minutes, types: blockTypes(st.contract), card: t?.touches.length ? t.touches : undefined } } };
  mark(e, 'working', `started ${task}`, at);
  return e;
}

/** One line of the ledger, told to the file. */
function note(agents, st, l, at) {
  // It holds on the writer's own line only: a note on another agent's task makes no line and moves none.
  if (LEAVING.includes(l.kind)) {
    for (const e of Object.values(agents)) if (same(facts(e).who, l.who) && (!l.task || facts(e).task === l.task)) { facts(e).left = true; mark(e, e.status.state, null, at); }
    return;
  }
  const t = st.tasks[l.task];
  if (!t) return;
  if (l.kind === 'verdict' || l.kind === 'drop') {
    for (const e of Object.values(agents)) if (facts(e).task === l.task) mark(e, l.kind === 'drop' ? 'canceled' : l.result === 'pass' ? 'completed' : 'failed', l.kind === 'drop' ? 'dropped' : `graded: ${l.result}`, at);
    return;
  }
  // An answer is told to whoever asked; every other line to whoever wrote it.
  const who = l.kind === 'reply' ? t.who : l.who;
  if (!who) return;
  const key = Object.keys(agents).find((k) => same(k, who)) ?? who;
  if (l.kind === 'start') {
    for (const [k, e] of Object.entries(agents)) if (k !== key && facts(e).task === l.task) delete agents[k];       // taken over
    const was = agents[key] && facts(agents[key]).task === l.task ? facts(agents[key]) : null;
    agents[key] = entry(key, l.task, st, at);
    // Going on in the same session, what it used before still counts.
    if (was?.session) facts(agents[key]).before = { session: was.session, base: was.base, toolCalls: was.toolCalls, callsAt: was.toolCalls, outside: was.outside, turns: was.turns, tokens: was.tokens, model: was.model };
    return;
  }
  if (l.kind === 'reply') { if (mine(agents, l.task, who)) mark(mine(agents, l.task, who), 'input', `answered by ${l.who}`, at); return; }
  if (!agents[key] || facts(agents[key]).task !== l.task) agents[key] = entry(key, l.task, st, at);
  const e = agents[key], m = facts(e);
  delete m.ended;
  delete m.left;
  if (l.kind === 'step') {
    Object.assign(m, { step: l.step, stepAt: at, sure: l.sure, fails: [] });
    delete m.checked;
    mark(e, l.sure === 'low' ? 'input' : 'working', `step ${l.step} of ${m.steps}${l.sure ? `, sure ${l.sure}` : ''}`, at);
  } else if (l.kind === 'block') mark(e, 'input', l.text, at);
  else { m.done = true; mark(e, 'working', 'done, waits for a grade', at); }
}

/** A note, a handoff or a question says where its writer stands, so its program's tool calls are counted again from there. */
function countFromHere(agents, l) {
  if (![...LEAVING, 'block'].includes(l.kind)) return;
  for (const m of Object.values(agents).map(facts)) if (same(m.who, l.who) && (!l.task || m.task === l.task)) m.callsAt = m.toolCalls ?? 0;
}

/** Finished work and anything a day old leaves the file at the next write. */
function prune(agents, at) {
  for (const [k, e] of Object.entries(agents)) if (OVER.has(e.status.state) || Date.parse(at) - Date.parse(e.status.timestamp) > KEEP_MS) delete agents[k];
}

// The choice of type comes last and in angle brackets: pasted as it stands, a shell refuses the whole line.
const ask = (id, types, who) => `ldgr block ${id} "the exact question, max 15 words" --wait --who ${shellWord(who)} --type <${types.join('|')}>`;
/** What stands where the answer goes in the lines shown; typed as it stands, it is no answer. */
const SLOTS = ['your answer', 'the answer, max 15 words'];
const answerWith = (id) => `ldgr answer ${id} "${SLOTS[1]}" --who <you>`;
/** The line the owner types, in their own terminal. */
const ownerTypes = (id) => `${RUN} answer ${id} "${SLOTS[0]}" --who owner`;
const stepWith = (m) => `ldgr step ${m.task} ${m.step + 1} --sure ${SURE_ASKED} --who ${shellWord(m.who)}`;
const checkIn = (m, late, types) => `no step of ${m.task} has finished for ${late} minutes.${m.step < m.steps ? ` When step ${m.step + 1} is finished, say how sure you are: ${stepWith(m)}.` : ''} If the plan is not working, ask one question and wait: ${ask(m.task, types, m.who)}`;

// ---------- what a program's hooks say ----------

/** A name or a path as it lies from the project folder, however it was written. */
const fromRoot = (root, path) => relative(root, resolve(root, path)).split(sep).join('/');
/** Whether the card's list takes the file in. The whole folder, named as the project's own, takes in everything. */
const onCard = (root, card, file) => card.some((name) => { const named = fromRoot(root, name); return !named || covers(named, file); });
const nameOf = (path) => path.split('/').at(-1);
/** The test of a file on the card, told by its name, wherever it lies: the flow asks for it as proof, so writing it is the work. */
function cardsTest(root, card, file) {
  const tested = nameOf(file).replace(/^test[_-]|[._-](test|spec|check)(?=\.[^.]+$)/, '');
  return tested !== nameOf(file) && card.some((name) => nameOf(fromRoot(root, name)) === tested);
}
/** A file outside the project, the ledger's own, or a copy in a worktree is not the card's business. */
const ELSEWHERE = /^(\.\.(\/|$)|\.ledger\/|\.claude\/worktrees\/)/;

/** Files changed that the card does not name, the newest first, a few, each cut short. Nothing is said of a card that names files by a
 *  pattern, since what it takes in cannot be told. */
function sawChange(m, path, root) {
  if (!path || !m.card || m.card.some((name) => /[*?]|\{.*\}/.test(name))) return;
  const file = fromRoot(root, path);
  if (ELSEWHERE.test(file) || isAbsolute(file) || onCard(root, m.card, file) || cardsTest(root, m.card, file)) return;
  m.outside = [...new Set([file.slice(0, 60), ...(m.outside ?? [])])].slice(0, 3);
}

/** What the program knows that LDGR does not: its own facts, kept short, and a file it changed. Never a command, its output or what was
 *  written. */
function keepSeen(m, ev, root) {
  if (ev.facts) m.facts = Object.fromEntries(Object.entries({ ...m.facts, ...ev.facts }).slice(0, 8).map(([k, v]) => [k.slice(0, 30), String(v).slice(0, 60)]));
  sawChange(m, ev.changed, root);
}

/** The tasks a command started, as its output says. A start typed again by whoever holds the work writes nothing and says so, and a
 *  cleared agent's new session is bound by that too. */
function started(commands, output) {
  const asked = commands.filter(([verb]) => verb === 'start').map(([, task]) => task);
  return [...String(output ?? '').matchAll(/^(?:([TB]\d+) start recorded|already recorded as ([TB]\d+))/gm)].map((x) => x[1] ?? x[2]).filter((task) => asked.includes(task));
}

/** One thing an agent's program reported, told to the file; what is to be said back to the program, or null. */
export function hear(tools, adapter, input, env) {
  const ev = adapter.read(input, env);
  if (!ev) return null;
  const at = new Date().toISOString(), helper = ev.helper ?? null;
  const wait = ev.kind === 'before' && WAITS.test(ev.command) ? Math.min(adapter.callMs ?? Infinity, (numbers(tools.rules()).wait_seconds + 60) * 1000) : null;
  const seen = parse(tools.kept(FILE));
  // Bound only by a start this session typed itself: output alone can hold anybody's words.
  const commands = typed(ev.command), starts = ev.kind === 'after' ? started(commands, ev.output) : [];
  const bound = (e) => facts(e).session === ev.session && (ev.kind === 'ended' || (facts(e).helper ?? null) === helper);
  const helpers = Object.values(seen).filter((e) => facts(e).session === ev.session && facts(e).helper).map((e) => facts(e).helper);
  // Nothing of this session's is being followed: nothing to write.
  if (!starts.length && !Object.values(seen).some(bound)) return adapter.reply(ev.event, { timeoutMs: wait, input });
  // The transcript is read before the lock is taken, and only when it is time to report.
  const counted = new Map();
  const usage = (of) => { const k = of ?? ''; if (!counted.has(k)) counted.set(k, adapter.usage(input, { helper: of, skip: helpers })); return counted.get(k); };
  const due = (m) => starts.length || ['idle', 'ended', 'helper-ended'].includes(ev.kind) || ((ev.kind === 'after' || ev.kind === 'failed') && ((m.toolCalls ?? 0) + 1) % (m.every ?? NUMBERS.every_calls) === 0);
  // Counted again just before a task is finished, so the finish says what was used up to then.
  const finishing = ev.kind === 'before' ? commands.filter(([verb]) => verb === 'done').map(([, task]) => task) : [];
  if (starts.length) usage(helper);
  for (const e of Object.values(seen).filter(bound)) if (due(facts(e)) || finishing.includes(facts(e).task)) usage(facts(e).helper ?? null);

  let say = null;
  tools.keep(FILE, (text) => {
    const agents = parse(text);
    for (const task of starts) {
      // The start just typed made this line afresh. One that a session already holds was started somewhere else.
      const e = Object.values(agents).find((x) => facts(x).task === task && !facts(x).session);
      if (!e) continue;
      const m = facts(e), was = m.before?.session === ev.session ? m.before : null, used = usage(helper);
      delete m.before;
      // Where the session stood at the start. With nothing to read there, what it used before cannot be taken off, so it is unknown.
      // A helper with no transcript yet has used nothing.
      Object.assign(m, was ?? { base: used ? { turns: used.turns, tokens: used.tokens } : helper ? { turns: 0, tokens: 0 } : null, model: used?.model ?? undefined },
        { session: ev.session, helper: helper ?? undefined, pid: ev.pid ?? undefined, program: adapter.id, bound: at });
      e.contextId = ev.session;
    }
    const held = Object.values(agents).filter(bound).sort((a, b) => String(facts(b).bound).localeCompare(String(facts(a).bound)));
    // A session ending ends everything it holds; anything else is about the task it started last.
    for (const e of ['ended', 'helper-ended'].includes(ev.kind) ? held : held.filter((x, i) => i === 0 || finishing.includes(facts(x).task))) {
      const m = facts(e);
      if (ev.pid) m.pid = ev.pid;
      m.busy = ev.kind === 'before' ? true : undefined;
      if (['before', 'after', 'failed'].includes(ev.kind)) {
        delete m.ended;
        // Work done after a note is work nobody has reported. The ledger's own commands are not such work.
        if (!commands.length) delete m.left;
      }
      if (ev.kind === 'ended' || ev.kind === 'helper-ended') m.ended = at;
      if ((ev.kind === 'after' || ev.kind === 'failed') && !starts.includes(m.task)) m.toolCalls = (m.toolCalls ?? 0) + 1;
      const used = counted.get(m.helper ?? '');
      if (used && m.base) {
        const less = (x, from) => Math.max(0, x - from);
        Object.assign(m, { turns: less(used.turns, m.base.turns), tokens: less(used.tokens, m.base.tokens), model: used.model ?? m.model, price: used.price ?? undefined });
      }
      keepSeen(m, ev, tools.root);
      const working = e.status.state === STATE.working && !m.done;
      // A failure is remembered as two fingerprints, never as its words.
      if (ev.kind === 'after') m.fails = m.fails?.filter((f) => f.of !== print(ev.command));
      if (ev.kind === 'failed') {
        const of = print(ev.command), how = print(ev.failed), before = m.fails?.find((f) => f.of === of && f.how === how);
        if (before && !before.said && working) say = `LDGR: the same command has failed twice on ${m.task}. If the plan is not working, ask one question and wait: ${ask(m.task, m.types, m.who)}`;
        if (before) before.said = true;
        else m.fails = [...(m.fails ?? []), { of, how }].slice(-10);
      }
      if (ev.kind === 'after' && working) {
        const late = minutes(m.stepAt, at);
        if (late >= m.checkin && !(m.checked && minutes(m.checked, at) < m.checkin)) { m.checked = at; say = `LDGR: ${checkIn(m, late, m.types)}`; }
      }
      mark(e, e.status.state, null, at);
    }
    return write(agents);
  });
  return adapter.reply(ev.event, { say, timeoutMs: wait, input });
}

// ---------- what is read back ----------

/** Whether an agent's program has ended, as far as it was seen. */
const gone = (m) => Boolean(m.ended || (m.pid && !alive(m.pid)));
/** How whoever has work in hand is. 'left': it said where it stopped, and its program ended. */
const inHand = (m, quiet, limit) => (gone(m) ? (m.left ? 'left' : 'ended') : quiet >= limit ? 'silent' : m.sure === 'low' ? 'unsure' : 'working');

/** Each agent's line as it stands now: what the ledger says of its task, with what the file says of the agent. */
export function agentsNow(st, now = new Date().toISOString()) {
  const quiet = numbers(rulesOf(st)).silent_minutes;
  return Object.values(parse(st.files?.[FILE])).flatMap((e) => {
    const m = facts(e), t = st.tasks[m.task];
    if (!t || !['in_progress', 'blocked', 'completed'].includes(t.status) || (t.status === 'in_progress' && !same(t.who, m.who))) return [];
    const silent = since(e.status.timestamp, now), q = st.mod.reports.asked[t.id];
    const state = t.status === 'blocked' ? (q?.answer ? 'answered' : 'asking') : t.status === 'completed' ? 'done' : inHand(m, silent, quiet);
    // It said where it stopped and then ended: it reported, and it is not running.
    if (state === 'left' || (state === 'done' && silent >= quiet)) return [];
    return [{ who: m.who, task: m.task, state, silent, busy: Boolean(m.busy), step: t.step, steps: t.steps.length, sure: m.sure ?? null, stepAt: m.stepAt,
      question: state === 'asking' ? t.blockedBy : null, answer: state === 'answered' ? { ...q.answer, ...(unsigned(st, t, q.answer) ? { signed: false } : {}) } : null, program: m.program ?? null, started: m.started, heard: e.status.timestamp,
      toolCalls: m.toolCalls ?? null, turns: m.turns ?? null, tokens: m.tokens ?? null, model: m.model ?? null, facts: m.facts ?? {} }];
  });
}

/** The `alive` hook: true when the program of the task's holder is known to run, false when it is known to have ended, else nothing. */
function holderRuns(st, t) {
  const e = mine(parse(st.files?.[FILE]), t.id, t.who), m = e && facts(e);
  if (!m) return undefined;
  if (gone(m)) return false;
  return m.pid ? true : undefined;
}

// ---------- who has what, and what is unsaid ----------

/** One line on a task, kept under its writer: the last one, the newest note, and how sure the last step was. */
function tell(tasks, l, n) {
  const task = tasks.get(l.task) ?? { by: new Map() }, who = normWho(l.who), own = task.by.get(who) ?? {};
  tasks.set(l.task, task);
  task.by.set(who, own);
  own.last = { l, n };
  if (l.kind === 'note') own.note = l.text;
  if (l.kind === 'step' || l.kind === 'start') own.sure = l.sure;
  if (l.kind === 'block') task.asked = l.ts;
  if (l.kind === 'done') task.done = l;
}

/** The ledger read once, however many ask: each task's lines by writer, and each writer's last handoff that names no task. Kept beside the
 *  state it was read from until a line is added. */
const records = new WeakMap();
function onRecord(st) {
  const kept = records.get(st.lines);
  if (kept?.of === st.lines.size) return kept;
  const tasks = new Map(), handoffs = new Map();
  let n = 0;
  for (const l of st.lines.values()) {
    n += 1;
    // A warning is the tool's own line, not something its writer said.
    if (l.kind === 'warning') continue;
    if (l.task) tell(tasks, l, n);
    else if (l.kind === 'handoff') handoffs.set(normWho(l.who), { l, n });
  }
  const record = { of: st.lines.size, tasks, handoffs };
  records.set(st.lines, record);
  return record;
}

/** One task in hand: its holder's last line, and what the file adds where the holder's program is heard. */
function hand(record, t, e, now) {
  const own = record.tasks.get(t.id)?.by.get(normWho(t.who)), over = record.handoffs.get(normWho(t.who));
  // A handoff that names no task speaks for whatever its writer holds.
  const last = over && over.n > (own?.last.n ?? 0) ? over : own?.last;
  const unsaid = since(last?.l.ts ?? t.lastTs, now);
  return { t, m: e ? facts(e) : { sure: own?.sure }, last: last?.l, note: own?.note ?? null, unsaid,
    // A tool call that was heard is a word too.
    quiet: e ? Math.min(unsaid, since(e.status.timestamp, now)) : unsaid };
}

/** Every task in hand, by id: the ledger says who has it, so it is there with no file and no program. */
function hands(st, record, now) {
  const heard = new Map(Object.values(parse(st.files?.[FILE])).filter((e) => same(facts(e).who, st.tasks[facts(e).task]?.who)).map((e) => [facts(e).task, e]));
  return new Map(Object.values(st.tasks).filter((t) => t.status === 'in_progress').map((t) => [t.id, hand(record, t, heard.get(t.id), now)]));
}

/** What only a heard program adds: its tool calls since the last note or question, and the files it changed that the card does not name. */
function seenBy(m) {
  if (!m.program) return {};
  return { calls: (m.toolCalls ?? 0) - (m.callsAt ?? 0), ...(m.card ? { outside: m.outside ?? [] } : {}) };
}

/** The `running` hook: each task in hand, and how its agent is. */
function running(st, { now }) {
  const limit = numbers(rulesOf(st)).silent_minutes;
  return [...hands(st, onRecord(st), now).values()].map(({ t, m, note, quiet }) => ({ task: t.id, title: t.title, who: t.who, state: inHand(m, quiet, limit),
    step: t.step, steps: t.steps.length, sure: m.sure ?? null, quiet, busy: Boolean(m.busy), program: m.program ?? null, note, ...seenBy(m) }));
}

/** What a line was, in a word or two, to say what has happened since anything was last written down. */
const wasLine = (l) => (l?.kind === 'step' ? `step ${l.step}` : l?.kind === 'block' ? 'question' : l?.kind ?? 'start');

/** Work in hand whose holder's last line says nothing about where it stopped. */
function unsaidOf({ t, m, last, unsaid }, limit) {
  if (LEAVING.includes(last?.kind)) return [];
  // A program that ended without a report has nothing more to say, however lately it spoke.
  return [{ kind: 'unsaid', task: t.id, title: t.title, who: t.who, quiet: unsaid, after: wasLine(last), late: unsaid >= limit || (gone(m) && !m.left) }];
}

function asksOf(st, record, t, now) {
  const q = st.mod.reports.asked[t.id];
  if (q?.answer) return [];
  return [{ kind: 'asks', task: t.id, title: t.title, who: q?.who ?? t.who, quiet: since(record.tasks.get(t.id)?.asked ?? t.lastTs, now),
    type: t.blockType, question: t.blockedBy, owner: !AGENTS_CLEAR.includes(t.blockType) }];
}

function ungradedOf(record, t, now) {
  const done = record.tasks.get(t.id)?.done;
  return [{ kind: 'ungraded', task: t.id, title: t.title, who: done?.who ?? t.who, quiet: since(done?.ts ?? t.lastTs, now) }];
}

/** The `loose` hook: what would be lost, or left hanging, if the reader were cleared now. In the order the tasks were filed. */
function loose(st, { now }) {
  const record = onRecord(st), held = hands(st, record, now), limit = numbers(rulesOf(st)).silent_minutes;
  return Object.values(st.tasks).flatMap((t) => {
    if (t.status === 'in_progress') return unsaidOf(held.get(t.id), limit);
    if (t.status === 'blocked') return asksOf(st, record, t, now);
    return t.status === 'completed' ? ungradedOf(record, t, now) : [];
  });
}

/** The wait of `block --wait`: the ledger is read each second, with no lock held, until somebody answers or the limit comes. */
async function waitFor(tools, { id, who }) {
  const from = Date.now(), name = shellWord(who);
  console.log(forOwner(tools.load().st.tasks[id]?.blockType) ? `${id} waits for the owner, who types: ${ownerTypes(id)}` : `waiting for an answer. Whoever knows it types: ${answerWith(id)}`);
  const limit = numbers(tools.rules()).wait_seconds * 1000;
  // Only a program seen running when the wait began can be seen to end.
  const pid = () => { const e = mine(parse(tools.kept(FILE)), id, who); return e && facts(e).pid; };
  const asker = pid() && alive(pid()) ? pid() : null;
  for (let beat = from; ; await new Promise((r) => setTimeout(r, 1000))) {
    const { st, chain } = tools.load();
    if (chain.ok) {
      const t = st.tasks[id], q = st.mod.reports.asked[id];
      if (q?.answer) { console.log(`answered by ${q.answer.who}${unsigned(st, t, q.answer)}: ${q.answer.text}\nnext: Do. Go on with it: ldgr start ${id} --who ${name}`); return 0; }
      if (t.status !== 'blocked') { console.log(`${id} is no longer waiting for an answer\nnext: Learn. ${goOf(st)}`); return 0; }
    }
    if (asker && !alive(asker)) { console.log('the program that asked has ended: the question is saved'); return 0; }
    if (Date.now() - from >= limit) {
      console.log(`no answer yet: the question is saved\nnext: Learn. Take other work: ${chain.ok ? goOf(st) : 'ldgr go'}\n      To wait again: ldgr block ${id} --wait --who ${name}`);
      return 0;
    }
    if (Date.now() - beat >= 30000) {
      beat = Date.now();
      tools.keep(FILE, (text) => { const agents = parse(text), e = mine(agents, id, who); if (!e) return null; mark(e, e.status.state, null, new Date().toISOString()); return write(agents); });
    }
  }
}

/** A question nobody has answered is not started over: the start would erase it. */
function checkStart(st, l, bad) {
  const t = st.tasks[l.task], q = st.mod.reports.asked[l.task];
  if (l.imported || t?.status !== 'blocked' || !q || q.answer) return;
  bad('unanswered', `${t.id} waits for ${forOwner(t.blockType) ? 'the owner' : 'an answer'}`, `take other work: ${goOf(st)}`);
}

/** A second answer is the owner's alone. Under the owner's name it goes on to be asked for the signature. */
function checkOverrule(st, l, q, bad) {
  const had = `${l.task} is already answered by ${q.answer.who}`;
  if (!st.owner) bad('bad-answer', `${had}, and with no owner key nobody can overrule it`, `the owner sets one, once, in their own terminal: ${RUN} key`);
  if (!namesOwner(st, l.who)) bad('bad-answer', had, `whoever asked goes on: ldgr start ${l.task} --who ${shellWord(q.who)}`);
}

function checkReply(st, l, bad) {
  const t = st.tasks[l.task], q = st.mod.reports.asked[l.task];
  if (!t) bad('unknown-task', `no task "${l.task ?? ''}"`, 'name the task whose question you answer: ldgr answer T1 "..."');
  if (t.status !== 'blocked' || !q) bad('bad-answer', `${t.id} is not waiting for an answer`, 'ldgr go says what is');
  if (q.answer) checkOverrule(st, l, q, bad);
  if (SLOTS.some((s) => same(s, l.text))) bad('bad-answer', `"${l.text}" only shows where the answer goes`, `put your own answer in its place: ldgr answer ${t.id} "..." --who ${shellWord(l.who)}`);
  // `agent` is what a line is signed with when nobody gave a name.
  if (normWho(l.who) === 'agent') bad('bad-answer', 'an answer says who gave it', `ldgr answer ${t.id} "..." --who <your name>`);
  if (same(l.who, q.who)) bad('bad-answer', `${q.who} asked it, so the answer comes from someone else`, `ldgr answer ${t.id} "..." --who <whoever answers>`);
}

/** What whoever asked reads next: who answers, and how to wait for it. */
function afterAsking(st, { task: id, type, who }) {
  const [waits, answers] = forOwner(type) ? [`${id} waits for the owner. `, `The owner types: ${ownerTypes(id)}`] : ['', `Whoever knows the answer types: ${answerWith(id)}`];
  return `Learn. ${waits}Take other work: ${goOf(st)}\n      ${answers}\n      Or wait here for it: ldgr block ${id} --wait --who ${shellWord(who)}`;
}

export default {
  id: 'reports',
  on: { runs: ['agents'] },
  kinds: ['reply'],
  dayOne: ['bad-answer', 'bad-sure'],
  files: [FILE],
  // Each program's settings get that program's own hooks.
  agentHooks: (program) => (Object.hasOwn(ADAPTERS, program) ? ADAPTERS[program].hooks().map((h) => ({ ...h, run: `report ${program}` })) : []),
  init: () => ({ asked: bare() }),
  check(st, l, { bad, replay }) {
    if (replay) return;
    if (l.kind === 'step' && l.sure !== undefined && !SURE.includes(l.sure)) bad('bad-sure', `"${l.sure}" is not how sure you are`, `use one of: ${SURE.join(', ')}`);
    if (l.kind === 'start') checkStart(st, l, bad);
    if (l.kind === 'reply') checkReply(st, l, bad);
  },
  // An answer in place of another is the owner's: no agent's word takes the place of one already given.
  needsOwner(st, l) {
    const had = l.kind === 'reply' && st.mod.reports.asked[l.task]?.answer;
    return had ? `replace the answer of ${had.who} on ${l.task}` : null;
  },
  commit(st, l) {
    const { asked } = st.mod.reports;
    if (l.kind === 'block') asked[l.task] = { who: l.who, answer: null };
    else if (l.kind === 'reply' && asked[l.task]) asked[l.task].answer = { who: l.who, text: l.text, ts: l.ts, ...(l.sig ? { signed: true } : {}) };
    else if (['start', 'done', 'verdict', 'drop'].includes(l.kind)) delete asked[l.task];
  },
  answered: (st, t) => (t.status === 'blocked' ? st.mod.reports.asked[t.id]?.answer ?? null : null),
  extend: {
    step: { flags: ['--sure'], usage: `[--sure ${SURE_ASKED}]`, line: ({ id, text, flag }) => {
      const sure = flag.one('--sure');
      return sure === undefined ? {} : { sure, text: `${id} step ${text}, sure ${sure}` };
    } },
    // What the agent's program counted since the task was taken goes on its finish. What was typed wins, and nothing counted is left unsaid.
    done: { prepare({ st, id, who, flag }) {
      const e = mine(parse(st.files?.[FILE]), id, who), m = e && facts(e);
      return m ? Object.fromEntries([['tokens', m.tokens || undefined], ['model', m.model?.slice(0, LIMITS.model)], ['price', prices(st.contract).includes(m.price) ? m.price : undefined]].filter(([k, v]) => v && flag.one(`--${k}`) === undefined)) : {};
    } },
    block: {
      flags: ['--wait'], boolean: ['--wait'], usage: '[--wait]',
      // Asked already, by the same agent: only wait. Another question is refused, never dropped.
      already(st, { id, who, text }) {
        if (st.tasks[id]?.status !== 'blocked' || !same(st.mod.reports.asked[id]?.who, who)) return false;
        const first = st.tasks[id].blockedBy;
        if (text && text !== first) refuse('bad-transition', `${id} already waits on "${first}": one question at a time`, `wait for that one: ldgr block ${id} --wait --who ${shellWord(who)}`);
        return true;
      },
      then: (flag) => (flag.one('--wait') ? waitFor : null),
    },
  },
  verbs: {
    answer: {
      usage: 'answer <id> "the answer"    answer the question a blocked task waits on',
      id: /^[TB]\d+$/,
      says: 'answer',
      // One line wherever it is read: a break in it could pass for the tool's own next line.
      line: ({ id, who, text }) => ({ kind: 'reply', who, task: id, text: text.replace(/\s+/g, ' ').trim() }),
    },
  },
  // Typed by an agent program's hooks, never by a person or an agent: in no help, and it ends quietly whatever happens.
  hooked: {
    report({ tools, args, input, env }) {
      const adapter = Object.hasOwn(ADAPTERS, args[0]) ? ADAPTERS[args[0]] : null;
      const reply = adapter && hear(tools, adapter, JSON.parse(input()), env);
      if (reply) process.stdout.write(JSON.stringify(reply));
    },
  },
  written(tools, st, lines) {
    const told = lines.filter((l) => SPOKEN.includes(l.kind) && (l.task || l.kind === 'handoff'));
    if (!told.length) return;
    tools.keep(FILE, (text) => {
      const agents = parse(text), at = new Date().toISOString();
      prune(agents, at);
      for (const l of told) { note(agents, st, l, at); countFromHere(agents, l); }
      return write(agents);
    }, { waitMs: 10000 });
  },
  stepped: () => ` --sure ${SURE_ASKED}`,
  next(st, line) {
    const id = line.task;
    if (line.kind === 'step' && line.sure === 'low') return `Do. You are not sure, so ask one question and wait: ${ask(id, blockTypes(st.contract), line.who)}`;
    if (line.kind === 'block') return afterAsking(st, line);
    const q = line.kind === 'reply' && st.mod.reports.asked[id];
    return q ? `Do. ${q.who} goes on: ldgr start ${id} --who ${shellWord(q.who)}` : null;
  },
  // Shown where a question waits, to anyone but the one who asked it.
  // A decision is the owner's to make, so an agent with a name is not offered it.
  moves(st, who) {
    const open = (x) => x.status === 'blocked' && st.mod.reports.asked[x.id] && !st.mod.reports.asked[x.id].answer;
    const theirs = (x) => who && (same(st.mod.reports.asked[x.id].who, who) || (forOwner(x.blockType) && !same(who, 'owner')));
    const t = Object.values(st.tasks).find((x) => open(x) && !theirs(x));
    return t ? [[`You can answer the question on ${t.id}`, answerWith(t.id)]] : [];
  },
  brief(st, t) {
    if (t.status !== 'blocked' || !st.mod.reports.asked[t.id]) return [];
    const { answer } = st.mod.reports.asked[t.id];
    if (answer) return wrapped('answer', `by ${answer.who}${unsigned(st, t, answer)}: ${answer.text}`);
    // The owner's line stands on its own, so it is copied whole.
    return forOwner(t.blockType) ? [...wrapped('answer', `none yet: ${t.id} waits for the owner`), `         ${ownerTypes(t.id)}`] : wrapped('answer', `none yet: ${answerWith(t.id)}`);
  },
  task: (st, t) => { const a = t.status === 'blocked' && st.mod.reports.asked[t.id]?.answer; return a ? { detail: `answered by ${a.who}${unsigned(st, t, a)}: ${a.text}` } : {}; },
  /** Said by go beside a question that waits, so that whoever reads it can pass it to the owner as it is. */
  toAnswer: (st, id) => (st.tasks[id]?.status === 'blocked' && st.mod.reports.asked[id] && !st.mod.reports.asked[id].answer ? `the owner answers: ${ownerTypes(id)}` : null),
  // What no hook can say to a program without them: its own agent, long without a step, is told in `go`.
  go(st, { now, who }) {
    const own = who && agentsNow(st, now).find((a) => same(a.who, who) && ['working', 'unsure'].includes(a.state));
    const late = own ? minutes(own.stepAt, now) : 0;
    return own && late >= numbers(rulesOf(st)).checkin_minutes ? ['Check in', `  - ${checkIn(own, late, blockTypes(st.contract))}`] : [];
  },
  attention(st, { now }) {
    const agents = agentsNow(st, now);
    // An answer nobody is waiting at: the asker took other work, so it is kept in sight until somebody goes on.
    const waiting = Object.values(st.tasks).filter((t) => t.status === 'blocked' && st.mod.reports.asked[t.id]?.answer && !agents.some((a) => a.task === t.id))
      .map((t) => ({ type: 'Note', tone: 'info', why: `${t.id} is ${ANSWERED}: ${st.mod.reports.asked[t.id].who} goes on with it (answered by ${st.mod.reports.asked[t.id].answer.who}${unsigned(st, t, st.mod.reports.asked[t.id].answer)})`, href: `#/task/${t.id}`, id: t.id }));
    return [...waiting, ...agents.flatMap((a) => (a.state === 'silent' ? [{ type: 'Late', tone: 'warn', why: `${a.task} is silent: no word from ${a.who} for ${a.silent} minutes${a.busy ? ', in a command' : ''}`, href: `#/task/${a.task}`, id: a.task, stands: 'quiet' }]
      : a.state === 'ended' ? [{ type: 'Fix', tone: 'warn', why: `${a.task} ended without a report from ${a.who}`, href: `#/task/${a.task}`, id: a.task, stands: 'quiet' }] : []))];
  },
  view: (st, { now }) => ({ agents: agentsNow(st, now) }),
  alive: holderRuns,
  running,
  loose,
};
