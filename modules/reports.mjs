// Reports: agents say where they are, stop and ask, and wait. One current state for each agent is kept beside the ledger in now.json, in
// A2A 1.0's task format with LDGR's facts in metadata, and replaced each time; only a question and its answer are lines of the record.
// What an agent's own program can add between steps comes through an adapter. An answer is what its writer typed, never an approval;
// only the owner's signature puts another answer in the place of one already given.
import { createHash } from 'node:crypto';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import claude from '../adapters/claude-code.mjs';
import { AGENTS_CLEAR, ANSWERED, LIMITS, SETTINGS, answerMark, bad as refuse, blockTypes, covers, eta, normWho, bare, prices, setting, wrapped, RUN } from '../core/engine.mjs';
import { goOf, inTime, lateBy, shellWord, span, takeUp } from '../core/flow.mjs';
import { NOTHING, kindsOf, less, plus, within } from '../core/tokens.mjs';

const FILE = 'now.json';
export const SURE = ['high', 'medium', 'low'];
/** How the choice is printed: pasted as it stands, a shell refuses the line, so no word is picked by accident. */
const SURE_ASKED = `<${SURE.join('|')}>`;
export const ADAPTERS = { 'claude-code': claude };
const STATE = { working: 'TASK_STATE_WORKING', input: 'TASK_STATE_INPUT_REQUIRED', completed: 'TASK_STATE_COMPLETED', failed: 'TASK_STATE_FAILED', canceled: 'TASK_STATE_CANCELED' };
const OVER = new Set([STATE.completed, STATE.failed, STATE.canceled]);
const KEEP_MS = 864e5;
/** How long a session's own count is kept, and how long what the hook before a command counted waits for that command. */
const SESSION_MS = 30 * KEEP_MS, READY_MS = 600000;
/** The least time between two ticks that a program's hooks leave. */
const TICK_MS = 120000;
const WAITS = /ldgr(?:\.mjs)?["']?\s+block\b[\s\S]*\s--wait(?=\s|$)/;
const SPOKEN = ['start', 'step', 'block', 'reply', 'done', 'verdict', 'drop', 'note', 'handoff'];
/** The lines that say where their writer stopped, so a session that ends after one has reported. */
const LEAVING = ['note', 'handoff'];

/** One of this module's numbers, as the project sets it: `from` is a state, or what `tools.rules` gives. */
const number = (from, name) => setting(from, `reports.${name}`);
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
/** What is kept of each session, beside its agents: what it used that is on record already, its helpers, and where its graders began. */
function sessionsIn(text) {
  try { return JSON.parse(text).sessions ?? {}; } catch { return {}; }
}
/** The file as it is written: its agents, and its sessions as they were unless they are given. */
function write(agents, text, sessions = sessionsIn(text)) {
  const kept = Object.entries(sessions).filter(([, s]) => Date.now() - Date.parse(s.at) < SESSION_MS);
  return `${JSON.stringify({ v: 1, agents, ...(kept.length ? { sessions: Object.fromEntries(kept) } : {}) })}\n`;
}
const facts = (e) => e.metadata.ldgr;
const mine = (agents, task, who) => Object.values(agents).find((e) => facts(e).task === task && same(facts(e).who, who));

/** Sets an entry's state, the one sentence that goes with it, and when it was last heard from. */
function mark(e, state, said, at) {
  const text = said ?? e.status.message.parts[0].text;
  e.status = { state: STATE[state] ?? state, message: { messageId: `${e.id}:${Date.parse(at)}`, taskId: e.id, role: 'ROLE_AGENT', parts: [{ text }] }, timestamp: at };
}

/** The files to say at this tick, by their prints. A tick less than two minutes after the first of its run adds to what that run has, so a
 *  step typed right after work does not wipe the count. */
function filesAt(m, at) {
  const joins = Date.parse(at) - Date.parse(m.counted?.from) < TICK_MS;
  m.counted = { from: joins ? m.counted.from : at, files: [...new Set([...(joins ? m.counted.files : []), ...(m.seen ?? [])])].slice(0, 99) };
  delete m.seen;
  return m.counted.files.length;
}
/** Where the work is, the newest over the last: the step, what was used where a program is heard, and how many files changed since the
 *  ticks before. A step and a note are ticks too, so a program with no hooks has them, without tokens. */
function tick(m, at) {
  m.tick = { at, step: m.step, ...(m.program ? { tokens: Number.isInteger(m.tokens) ? m.tokens : undefined, changed: filesAt(m, at) } : {}) };
}
const tickDue = (m, at) => Date.parse(at) - Date.parse(m.tick?.at ?? m.bound ?? at) >= TICK_MS;

function entry(who, task, st, at) {
  const t = st.tasks[task];
  const e = { id: `${task}:${who}`, contextId: who, status: { message: { parts: [{ text: '' }] } }, metadata: { ldgr: { who, task, step: t?.step ?? 0, steps: t?.steps.length ?? 0, started: at, stepAt: at,
    every: number(st, 'every_calls'), checkin: number(st, 'checkin_minutes'), types: blockTypes(st), card: t?.touches.length ? t.touches : undefined } } };
  mark(e, 'working', `started ${task}`, at);
  return e;
}

/** One line of the ledger, told to the file. */
function note(agents, st, l, at) {
  // It holds on the writer's own line only: a note on another agent's task makes no line and moves none.
  if (LEAVING.includes(l.kind)) {
    for (const e of Object.values(agents)) if (same(facts(e).who, l.who) && (!l.task || facts(e).task === l.task)) { Object.assign(facts(e), { left: true, back: undefined }); mark(e, e.status.state, null, at); }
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
    if (was?.session) facts(agents[key]).before = { session: was.session, base: was.base, toolCalls: was.toolCalls, callsAt: was.toolCalls, outside: was.outside, turns: was.turns, tokens: was.tokens, counts: was.counts, model: was.model };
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

/** A note, a handoff or a question says where its writer stands, so its program's tool calls are counted again from there. A step, a note
 *  and a handoff are ticks. */
function countFromHere(agents, l, at) {
  if (![...LEAVING, 'block', 'step'].includes(l.kind)) return;
  for (const m of Object.values(agents).map(facts)) {
    if (!same(m.who, l.who) || (l.task && m.task !== l.task)) continue;
    if (l.kind !== 'step') m.callsAt = m.toolCalls ?? 0;
    if (l.kind !== 'block') tick(m, at);
  }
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

// ---------- what a session used that is no task's work: its grading, and what it read for a whole wave ----------

const usedOf = ({ tokens, counts }) => ({ tokens, counts: counts ?? null });
const newSession = () => ({ taken: NOTHING, helpers: [], from: {}, said: {} });

/** What a command asks of the session's own count: a card was read, which is where grading it begins; a grade; or a cost. */
function countAsked(ev, commands) {
  const of = (verb) => commands.filter(([v]) => v === verb).map(([, id]) => id);
  return { read: ev.kind === 'after' && of('brief').length > 0, grades: ev.kind === 'before' ? of('verdict') : [], cost: ev.kind === 'before' && of('cost').length > 0 };
}
const anyAsked = (wants) => wants.read || wants.grades.length > 0 || wants.cost;
/** The helpers of this session that are counted apart: those with work here, now or before, and one that has just read a card. */
function helpersOf(session, kept, seen, reader) {
  const working = Object.values(seen).map(facts).filter((m) => m.session === session && m.helper).map((m) => m.helper);
  return [...new Set([...(kept?.helpers ?? []), ...(reader ? [reader] : []), ...working])];
}

/** Keeps what the session has used where a card is read or graded, and before a cost, what it used that no line has yet: what its lead read
 *  for everybody, and each helper's first turn. Work still in hand is left for its own finish. `usage` counts one agent, `all` the session. */
function keepCount(sessions, { ev, helper, wants, agents, usage, all }) {
  const key = helper ?? '', s = sessions[ev.session] ??= newSession(), at = new Date().toISOString();
  s.at = at;
  if (helper && !s.helpers.includes(helper)) s.helpers.push(helper);
  const used = wants.read || wants.grades.length ? usage(helper) : null;
  // A helper with no transcript yet has used nothing; a session that cannot be read has no place to count from.
  if (wants.read) s.from[key] = used ? usedOf(used) : helper ? NOTHING : undefined;
  if (used && s.from[key]) for (const id of wants.grades) s.said[`verdict ${id}`] = { ...less(used, s.from[key]), model: used.model, price: used.price, key, now: usedOf(used), at };
  if (!wants.cost || !all) return;
  const inHand = Object.values(agents).map(facts).filter((m) => m.session === ev.session && m.base && !m.done)
    .flatMap((m) => { const u = usage(m.helper ?? null); return u ? [less(u, m.base)] : []; });
  s.said.cost = { ...less(all, inHand.reduce(plus, s.taken)), at };
}

/** What the hook before this command counted for it, in whichever session that was: the newest. */
const countFor = (sessions, name) => Object.values(sessions).filter((s) => Date.now() - Date.parse(s.said[name]?.at) < READY_MS)
  .sort((a, b) => b.said[name].at.localeCompare(a.said[name].at))[0];

/** Puts one figure of an agent on record: whatever else that agent has in hand, a task or a card to grade, counts on without it. */
function record(sessions, agents, { session, key, used, now }) {
  const s = sessions[session], past = (from) => plus(from, within(used, less(now, from)));
  s.taken = plus(s.taken, used);
  if (s.from[key]) s.from[key] = past(s.from[key]);
  for (const m of Object.values(agents).map(facts)) if (m.session === session && (m.helper ?? '') === key && m.base && !m.done) Object.assign(m.base, past(m.base));
}

const isFigure = (m) => Number.isInteger(m?.tokens);
/** A line is on record, so what was counted for it is not counted again. */
function taken(sessions, agents, l) {
  if (l.kind === 'done') {
    const e = mine(agents, l.task, l.who), m = e && facts(e);
    if (sessions[m?.session] && m.base && isFigure(m)) record(sessions, agents, { session: m.session, key: m.helper ?? '', used: usedOf(m), now: plus(m.base, usedOf(m)) });
    return;
  }
  const name = l.kind === 'cost' ? 'cost' : `verdict ${l.task}`, s = ['cost', 'verdict'].includes(l.kind) && countFor(sessions, name), said = s && s.said[name];
  if (!said) return;
  delete s.said[name];
  // Money typed by hand took none of the session's tokens.
  if (l.kind === 'cost' && l.tokens !== said.tokens) return;
  if (!said.now) { s.taken = plus(s.taken, usedOf(said)); return; }
  record(sessions, agents, { session: Object.keys(sessions).find((k) => sessions[k] === s), key: said.key, used: usedOf(said), now: said.now });
  s.from[said.key] = said.now;
}
/** What was counted, as the fields of a line. What was typed wins, and nothing counted is left unsaid. */
function asFields(st, said, flag) {
  if (!said) return {};
  const typed = flag.one('--tokens') !== undefined;
  const fields = { tokens: said.tokens || undefined, counts: said.tokens && !typed ? kindsOf(said.counts, said.tokens) : undefined, model: said.model?.slice(0, LIMITS.model), price: prices(st).includes(said.price) ? said.price : undefined };
  return Object.fromEntries(Object.entries(fields).filter(([k, v]) => v && flag.one(`--${k}`) === undefined));
}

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
const ELSEWHERE = /^(\.\.(\/|$)|\.(ledger|ldgr)\/|\.claude\/worktrees\/)/;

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
function keepSeen(m, ev, root, at) {
  if (ev.facts) m.facts = Object.fromEntries(Object.entries({ ...m.facts, ...ev.facts }).slice(0, 8).map(([k, v]) => [k.slice(0, 30), String(v).slice(0, 60)]));
  // A changed file is counted for the next tick by its print, never kept by name.
  if (ev.changed) m.seen = [...new Set([...(m.seen ?? []), print(ev.changed)])].slice(0, 99);
  sawChange(m, ev.changed, root);
  if (['after', 'failed'].includes(ev.kind) && tickDue(m, at)) tick(m, at);
}

/** Work done after a note is work nobody has reported. The one call a helper makes after it is how it hands its answer back, so a helper
 *  has worked on only at its second. */
function workedOn(m, ev) {
  if (!m.left) return;
  if (!m.helper || m.back) delete m.left;
  else if (ev.kind !== 'before') m.back = true;
}

/** The tasks a command started, as its output says. A start typed again by whoever holds the work writes nothing and says so, and a
 *  cleared agent's new session is bound by that too. */
function started(commands, output) {
  const asked = commands.filter(([verb]) => verb === 'start').map(([, task]) => task);
  return [...String(output ?? '').matchAll(/^(?:([TB]\d+) start recorded|already recorded as ([TB]\d+))/gm)].map((x) => x[1] ?? x[2]).filter((task) => asked.includes(task));
}

/** Whether it is time to count again: its program stops or ends, it has made as many calls as the project counts by, or a tick is due. */
const due = (ev, m, at) => ['idle', 'ended', 'helper-ended'].includes(ev.kind) || (['after', 'failed'].includes(ev.kind) && (((m.toolCalls ?? 0) + 1) % (m.every ?? SETTINGS['reports.every_calls'].core) === 0 || tickDue(m, at)));

/** What each of these agents has used so far, and the whole session where that is asked. The transcript is read here, before the lock is
 *  taken, and only when it is time to report. */
function countNow(adapter, input, { helpers, now, whole }) {
  const counted = new Map();
  const usage = (of) => { const k = of ?? ''; if (!counted.has(k)) counted.set(k, adapter.usage(input, { helper: of, skip: helpers })); return counted.get(k); };
  for (const of of now) usage(of);
  return { counted, usage, all: whole ? adapter.usage(input, { helper: null, skip: [] }) : null };
}

/** One thing an agent's program reported, told to the file; what is to be said back to the program, or null. */
export function hear(tools, adapter, input, env) {
  const ev = adapter.read(input, env);
  if (!ev) return null;
  const at = new Date().toISOString(), helper = ev.helper ?? null;
  const wait = ev.kind === 'before' && WAITS.test(ev.command) ? Math.min(adapter.callMs ?? Infinity, (number(tools.rules(), 'wait_seconds') + 60) * 1000) : null;
  const seen = parse(tools.kept(FILE));
  // Bound only by a start this session typed itself: output alone can hold anybody's words.
  const commands = typed(ev.command), starts = ev.kind === 'after' ? started(commands, ev.output) : [];
  const bound = (e) => facts(e).session === ev.session && (ev.kind === 'ended' || (facts(e).helper ?? null) === helper);
  const wants = countAsked(ev, commands), counting = starts.length > 0 || anyAsked(wants);
  const helpers = helpersOf(ev.session, sessionsIn(tools.kept(FILE))[ev.session], seen, wants.read && helper);
  // Nothing of this session's is being followed: nothing to write.
  if (!counting && !Object.values(seen).some(bound)) return adapter.reply(ev.event, { timeoutMs: wait, input });
  // Counted again just before a task is finished, so the finish says what was used up to then.
  const finishing = ev.kind === 'before' ? commands.filter(([verb]) => verb === 'done').map(([, task]) => task) : [];
  const now = Object.values(seen).filter(bound).map(facts).filter((m) => starts.length || due(ev, m, at) || finishing.includes(m.task)).map((m) => m.helper ?? null);
  const { counted, usage, all } = countNow(adapter, input, { helpers, now: counting ? [helper, ...now] : now, whole: wants.cost });

  let say = null;
  tools.keep(FILE, (text) => {
    const agents = parse(text), sessions = sessionsIn(text);
    if (counting) keepCount(sessions, { ev, helper, wants, agents, usage, all });
    for (const task of starts) {
      // The start just typed made this line afresh. One that a session already holds was started somewhere else.
      const e = Object.values(agents).find((x) => facts(x).task === task && !facts(x).session);
      if (!e) continue;
      const m = facts(e), was = m.before?.session === ev.session ? m.before : null, used = usage(helper);
      delete m.before;
      // Where the session stood at the start. With nothing to read there, what it used before cannot be taken off, so it is unknown.
      // A helper with no transcript yet has used nothing.
      Object.assign(m, was ?? { base: used ? { turns: used.turns, ...usedOf(used) } : helper ? { turns: 0, ...NOTHING } : null, model: used?.model ?? undefined },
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
        // The ledger's own commands are not work that wants reporting.
        if (!commands.length) workedOn(m, ev);
      }
      if (ev.kind === 'ended' || ev.kind === 'helper-ended') m.ended = at;
      if ((ev.kind === 'after' || ev.kind === 'failed') && !starts.includes(m.task)) m.toolCalls = (m.toolCalls ?? 0) + 1;
      const used = counted.get(m.helper ?? '');
      if (used && m.base) {
        Object.assign(m, { turns: Math.max(0, used.turns - m.base.turns), ...less(used, m.base), model: used.model ?? m.model, price: used.price ?? undefined });
      }
      keepSeen(m, ev, tools.root, at);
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
    return write(agents, text, sessions);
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
  const quiet = number(st, 'silent_minutes');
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
  // The expected end is the newest one said since the work was taken.
  if (l.kind === 'start') Object.assign(own, { began: l.ts, eta: l.eta });
  else if (l.eta) own.eta = l.eta;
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

/** When its holder took the work, and the minutes it was given: to the newest expected end said since, else the project's number. */
const beganOf = (own, t) => own?.began ?? t.lastTs;
const estOf = (own, began, allowed) => (own?.eta ? Math.max(1, Math.round((Date.parse(own.eta) - Date.parse(began)) / 60000)) : allowed);

/** One task in hand: its holder's last line, and what the file adds where the holder's program is heard. */
function hand(record, t, e, now, allowed) {
  const own = record.tasks.get(t.id)?.by.get(normWho(t.who)), over = record.handoffs.get(normWho(t.who));
  // A handoff that names no task speaks for whatever its writer holds.
  const last = over && over.n > (own?.last.n ?? 0) ? over : own?.last;
  const unsaid = since(last?.l.ts ?? t.lastTs, now);
  const began = beganOf(own, t);
  return { t, m: e ? facts(e) : { sure: own?.sure }, last: last?.l, note: own?.note ?? null, unsaid, began, est: estOf(own, began, allowed),
    // A tool call that was heard is a word too.
    quiet: e ? Math.min(unsaid, since(e.status.timestamp, now)) : unsaid };
}

/** Every task in hand, by id: the ledger says who has it, so it is there with no file and no program. */
function hands(st, record, now) {
  const heard = new Map(Object.values(parse(st.files?.[FILE])).filter((e) => same(facts(e).who, st.tasks[facts(e).task]?.who)).map((e) => [facts(e).task, e]));
  return new Map(Object.values(st.tasks).filter((t) => t.status === 'in_progress').map((t) => [t.id, hand(record, t, heard.get(t.id), now, number(st, 'eta_minutes'))]));
}

/** What only a heard program adds: its tool calls since the last note or question, and the files it changed that the card does not name. */
function seenBy(m) {
  if (!m.program) return {};
  return { calls: (m.toolCalls ?? 0) - (m.callsAt ?? 0), ...(m.card ? { outside: m.outside ?? [] } : {}) };
}

/** The `running` hook: each task in hand, and how its agent is. */
function running(st, { now }) {
  const limit = number(st, 'silent_minutes');
  return [...hands(st, onRecord(st), now).values()].map(({ t, m, note, quiet, unsaid, began, est }) => {
    const state = inHand(m, quiet, limit), spent = since(began, now);
    // Late is worked out here, on reading, so it is said of an agent that crashed and of one with no hooks.
    return { task: t.id, title: t.title, who: t.who, state, step: t.step, steps: t.steps.length, sure: m.sure ?? null, quiet, busy: Boolean(m.busy), program: m.program ?? null, note, ...seenBy(m),
      spent, est, late: Math.max(0, spent - est), tokens: m.tick?.tokens ?? null, changed: m.tick?.changed ?? null, tickAt: m.tick ? since(began, m.tick.at) : null,
      // Heard, and no line for half its time: a tool call is not progress.
      stalled: m.program && ['working', 'unsure'].includes(state) && unsaid * 2 >= est ? unsaid : 0 };
  });
}

/** What the board says on the card of work in hand: the words `go` says, with the one that says late told apart. */
const timesNow = (st, now) => running(st, { now }).map((a) => ({ task: a.task, said: inTime({ ...a, sure: undefined }), late: a.late ? lateBy(a.late) : null }));

/** Work in hand that nobody is heard on, and for how many minutes: silent past the project's time, or its program ended, as `go` counts it. */
const quietNow = (st, now) => running(st, { now }).filter((a) => ['silent', 'ended', 'left'].includes(a.state)).map((a) => ({ task: a.task, minutes: a.quiet }));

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
  const record = onRecord(st), held = hands(st, record, now), limit = number(st, 'silent_minutes');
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
  const limit = number(tools.rules(), 'wait_seconds') * 1000;
  // Only a program seen running when the wait began can be seen to end.
  const pid = () => { const e = mine(parse(tools.kept(FILE)), id, who); return e && facts(e).pid; };
  const asker = pid() && alive(pid()) ? pid() : null;
  for (let beat = from; ; await new Promise((r) => setTimeout(r, 1000))) {
    const { st, chain } = tools.load();
    if (chain.ok) {
      const t = st.tasks[id], q = st.mod.reports.asked[id];
      if (q?.answer) { console.log(`answered by ${q.answer.who}${unsigned(st, t, q.answer)}: ${q.answer.text}\nnext: Do. Go on with it: ${takeUp(st, t, who)}`); return 0; }
      if (t.status !== 'blocked') { console.log(`${id} is no longer waiting for an answer\nnext: Learn. ${goOf(st)}`); return 0; }
    }
    if (asker && !alive(asker)) { console.log('the program that asked has ended: the question is saved'); return 0; }
    if (Date.now() - from >= limit) {
      console.log(`no answer yet: the question is saved\nnext: Learn. Take other work: ${chain.ok ? goOf(st) : 'ldgr go'}\n      To wait again: ldgr block ${id} --wait --who ${name}`);
      return 0;
    }
    if (Date.now() - beat >= 30000) {
      beat = Date.now();
      tools.keep(FILE, (text) => { const agents = parse(text), e = mine(agents, id, who); if (!e) return null; mark(e, e.status.state, null, new Date().toISOString()); return write(agents, text); });
    }
  }
}

/** A question nobody has answered is not started over: the start would erase it. */
function checkStart(st, l, bad) {
  const t = st.tasks[l.task], q = st.mod.reports.asked[l.task];
  if (l.imported || l.whenAnswered || t?.status !== 'blocked' || !q || q.answer) return;
  bad('unanswered', `${t.id} waits for ${forOwner(t.blockType) ? 'the owner' : 'an answer'}`, `take other work: ${goOf(st)}`);
}

/** A second answer is the owner's alone. Under the owner's name it goes on to be asked for the signature. */
function checkOverrule(st, l, q, bad) {
  const had = `${l.task} is already answered by ${q.answer.who}`;
  if (!st.owner) bad('bad-answer', `${had}, and with no owner key nobody can overrule it`, `the owner sets one, once, in their own terminal: ${RUN} key`);
  if (!namesOwner(st, l.who)) bad('bad-answer', had, `whoever asked goes on: ${takeUp(st, st.tasks[l.task], q.who)}`);
}

/** The fix for an answer given to no waiting task; none while nothing waits. A task is filled in only when it is the one typed, or
 *  the only one that waits and none was typed. */
function whichAnswer(st, l) {
  const waits = Object.keys(st.mod.reports.asked).filter((id) => st.tasks[id]?.status === 'blocked' && !st.mod.reports.asked[id].answer);
  if (!waits.length) return null;
  const typed = l.task ?? /^[tb]\d+\b/i.exec(l.text)?.[0];
  const meant = typed ? waits.find((id) => id === typed.toUpperCase()) : waits.length === 1 && waits[0];
  const line = ((meant ? [meant] : waits).every((id) => forOwner(st.tasks[id].blockType)) ? ownerTypes : answerWith)(meant || '<id>');
  if (meant) return `name the task whose question you answer: ${line}`;
  const those = waits.length > 1 ? `${waits.slice(0, -1).join(', ')} and ${waits.at(-1)} wait` : `${waits[0]} waits`;
  return `${those}; name the one you answer: ${line}`;
}

function checkReply(st, l, bad) {
  const t = st.tasks[l.task], q = st.mod.reports.asked[l.task];
  if (!t) bad('unknown-task', l.task ? `no task "${l.task}"` : 'no task was named', whichAnswer(st, l) ?? 'name the task whose question you answer: ldgr answer T1 "..."');
  if (t.status !== 'blocked' || !q) bad('bad-answer', `${t.id} is not waiting for an answer`, whichAnswer(st, l) ?? 'ldgr go says what is');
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

const expectedIn = (at) => `expected in ${span(Math.max(1, Math.round((Date.parse(at) - Date.now()) / 60000)))}`;

/** When the work should end, said where it is taken or moved on the way: `--eta +45m`. */
const EXPECTED = { flags: ['--eta'], usage: '[--eta +45m]',
  line({ flag }) {
    const at = eta(flag.one('--eta'), { ahead: true });
    return at === undefined ? {} : { eta: at };
  },
  // What is typed again writes nothing, so the end did not move, and that is said.
  told({ l, again, flag }) {
    const typed = flag.one('--eta');
    if (typed === undefined) return null;
    return again ? `--eta did not move it: ldgr note ${l.task} "what is done, what is next" --who ${shellWord(l.who)} --eta ${/\s/.test(typed) ? `"${typed}"` : typed}` : expectedIn(l.eta);
  } };

/** A note that moves the end says so on its line, where the line has room. */
const NOTE = { ...EXPECTED, line({ text, flag }) {
  const moved = EXPECTED.line({ flag }), said = moved.eta && text.trim() ? `${text}, ${expectedIn(moved.eta)}` : '';
  return said && said.length <= LIMITS.text ? { ...moved, text: said } : moved;
} };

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
    start: EXPECTED,
    note: NOTE,
    step: { ...EXPECTED, flags: ['--sure', '--eta'], usage: `[--sure ${SURE_ASKED}] ${EXPECTED.usage}`, line: ({ id, text, flag }) => {
      const sure = flag.one('--sure'), moved = EXPECTED.line({ flag });
      const said = sure === undefined && !moved.eta ? {} : { text: `${id} step ${text}${sure ? `, sure ${sure}` : ''}${moved.eta ? `, ${expectedIn(moved.eta)}` : ''}` };
      return { ...(sure === undefined ? {} : { sure }), ...moved, ...said };
    } },
    // What the agent's program counted since the task was taken goes on its finish. What was typed wins, and nothing counted is left unsaid.
    done: { prepare({ st, id, who, flag }) {
      const e = mine(parse(st.files?.[FILE]), id, who);
      return asFields(st, e && facts(e), flag);
    } },
    // What a grader used since it read the card, or since its last grade.
    verdict: { prepare({ st, id, flag }) { return asFields(st, countFor(sessionsIn(st.files?.[FILE]), `verdict ${id}`)?.said[`verdict ${id}`], flag); } },
    // A wave's cost with no money: what its lead's session used that no task and no grade has. Beside money typed, nothing is filled in.
    cost: { prepare({ st, flag }) {
      const typed = flag.one('--usd') !== undefined || flag.one('--tokens') !== undefined || flag.one('--wave') === undefined;
      return typed ? {} : asFields(st, countFor(sessionsIn(st.files?.[FILE]), 'cost')?.said.cost, flag);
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
    const told = lines.filter((l) => l.kind === 'cost' || (SPOKEN.includes(l.kind) && (l.task || l.kind === 'handoff')));
    if (!told.length) return;
    tools.keep(FILE, (text) => {
      const agents = parse(text), sessions = sessionsIn(text), at = new Date().toISOString();
      prune(agents, at);
      for (const l of told) { if (l.kind !== 'cost') { note(agents, st, l, at); countFromHere(agents, l, at); } taken(sessions, agents, l); }
      return write(agents, text, sessions);
    }, { waitMs: 10000 });
  },
  stepped: () => ` --sure ${SURE_ASKED}`,
  next(st, line) {
    const id = line.task;
    if (line.kind === 'step' && line.sure === 'low') return `Do. You are not sure, so ask one question and wait: ${ask(id, blockTypes(st), line.who)}`;
    if (line.kind === 'block') return afterAsking(st, line);
    const q = line.kind === 'reply' && st.mod.reports.asked[id];
    return q ? `Do. ${q.who} goes on: ${takeUp(st, st.tasks[id], q.who)}` : null;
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
    // Work in hand: where its agent got to at the last tick, which stays when the agent is gone.
    const e = t.status === 'in_progress' && mine(parse(st.files?.[FILE]), t.id, t.who), at = e && facts(e).tick;
    if (at) { const h = hands(st, onRecord(st), at.at).get(t.id); return wrapped('tick', inTime({ ...at, steps: t.steps.length, spent: since(h.began, at.at), est: h.est }).join(' · ')); }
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
    return own && late >= number(st, 'checkin_minutes') ? ['Check in', `  - ${checkIn(own, late, blockTypes(st))}`] : [];
  },
  attention(st, { now }) {
    const agents = agentsNow(st, now);
    // An answer nobody is waiting at: the asker took other work, so it is kept in sight until somebody goes on.
    const waiting = Object.values(st.tasks).filter((t) => t.status === 'blocked' && st.mod.reports.asked[t.id]?.answer && !agents.some((a) => a.task === t.id))
      .map((t) => ({ type: 'Note', tone: 'info', why: `${t.id} is ${ANSWERED}: ${st.mod.reports.asked[t.id].who} goes on with it (answered by ${st.mod.reports.asked[t.id].answer.who}${unsigned(st, t, st.mod.reports.asked[t.id].answer)})`, href: `#/task/${t.id}`, id: t.id }));
    // Late is said on the line that is there for a quiet task, and on one of its own only where the agent is still heard.
    const times = new Map(running(st, { now }).map((r) => [r.task, r])), late = (a) => (times.get(a.task)?.late ? lateBy(times.get(a.task).late) : '');
    const also = (a) => (late(a) ? `, ${late(a)}` : '');
    return [...waiting, ...agents.flatMap((a) => (a.state === 'silent' ? [{ type: 'Late', tone: 'warn', why: `${a.task} is silent: no word from ${a.who} for ${a.silent} minutes${a.busy ? ', in a command' : ''}${also(a)}`, href: `#/task/${a.task}`, id: a.task, stands: 'quiet' }]
      : a.state === 'ended' ? [{ type: 'Fix', tone: 'warn', why: `${a.task} ended without a report from ${a.who}${also(a)}`, href: `#/task/${a.task}`, id: a.task, stands: 'quiet' }]
        // A sign on the task says late itself, and takes this line's place.
        : late(a) && ['working', 'unsure'].includes(a.state) ? [{ type: 'Late', tone: 'warn', why: `${a.task} is ${late(a)}: ${a.who}, ${inTime({ spent: times.get(a.task).spent, est: times.get(a.task).est }).join(', ')}`, href: `#/task/${a.task}`, id: a.task, stands: 'late' }] : []))];
  },
  view: (st, { now }) => ({ agents: agentsNow(st, now), quiet: quietNow(st, now), times: timesNow(st, now) }),
  alive: holderRuns,
  running,
  loose,
};
