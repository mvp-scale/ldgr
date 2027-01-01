// Early warning: the signs of an agent in trouble, each under its own name, said in `go` and on the console's first page. A sign says what
// LDGR can see and never more. With no agent program it sees ledger lines only, so a busy agent that writes nothing looks like a gone one,
// and whether work serves its goal only a grade can say.
import { blockTypes, normWho, setting, stuck } from '../core/engine.mjs';
import { lateBy, shellWord, span } from '../core/flow.mjs';
import { missingProof } from '../core/proof.mjs';

export const NAMES = { going_dark: 'Going dark', in_isolation: 'In isolation', deciding_alone: 'Deciding alone', drifting: 'Drifting', claiming_done: 'Claiming done', repeating: 'Repeating' };

/** One number for each sign, as this project sets it. */
const numbers = (st) => Object.fromEntries(Object.keys(NAMES).map((k) => [k, setting(st, `watch.${k}`)]));
const minutes = (from, to) => Math.max(0, Math.floor((Date.parse(to) - Date.parse(from)) / 60000));
/** A name or a proof, short enough that the command after it is never cut. */
const cut = (s, most = 20) => (String(s).length > most ? `${String(s).slice(0, most - 1)}…` : String(s));
/** A sign about one task, or with `href` about a wave. What to type is the task's brief unless the sign says otherwise. */
const sign = (name, id, fact, more = {}) => ({ sign: name, id, fact, type: 'Late', verb: 'Read', command: `ldgr brief ${id}`, href: `#/task/${id}`, ...more });

// ---------- what the ledger holds ----------

/** One line on a task, told to the facts of whoever last started it. */
function read(f, l) {
  if (l.kind === 'warning') { f.disordered ||= l.rule === 'step-order'; return; }
  if (l.kind === 'done') f.doneAt = l.ts;
  // Somebody else's words on finished work: they looked at it and did not grade it.
  if (l.kind === 'note' && f.doneAt && normWho(l.who) !== f.who) f.looked.set(normWho(l.who), l.who);
  if (normWho(l.who) !== f.who) return;
  f.wrote = true;
  if (l.kind === 'step') Object.assign(f, { stepAt: l.ts, unsure: l.sure === 'low' ? l.step : null });
  if (l.kind === 'block') Object.assign(f, { unsure: null, decided: null });
}
/** A decision that is nobody's to approve: not a tool proposed by a recon, not a yes, not a rule. */
const onItsOwn = (l) => l.kind === 'decision' && !l.pick && !l.from && !l.rule && !l.approves?.length;

/** Work in hand or waiting for its grade: the only work whose lines a sign reads, so a long project costs no more to watch. */
const underWay = (t) => ['in_progress', 'completed'].includes(t.status);

/** What the holder of each such task has written since it last took it: one pass over the ledger. */
function sinceStarts(st) {
  const by = new Map(), live = new Set(Object.values(st.tasks).filter(underWay).map((t) => t.id));
  for (const l of st.lines.values()) {
    if (l.kind === 'start' && live.has(l.task)) by.set(l.task, { who: normWho(l.who), at: l.ts, stepAt: l.ts, wrote: false, looked: new Map() });
    else if (by.has(l.task)) read(by.get(l.task), l);
    // A decision names no task: it is its writer's, on whatever that writer holds.
    else if (onItsOwn(l)) for (const f of by.values()) if (f.who === normWho(l.who)) f.decided = l.decision;
  }
  return by;
}

/** What one task's signs are read from. `heard` is its holder's program, where one reports. */
function facts(st, t, { record, programs, late, n, now }) {
  const f = record.get(t.id), heard = programs.get(t.id), said = st.said.get(normWho(t.who));
  const unsaid = minutes(said?.ts ?? t.lastTs, now);
  // A late task's line says that too, so its holder's name gives up the room.
  return { st, t, f, heard, n, now, name: cut(t.who, late.has(t.id) ? 12 : 20),
    quiet: heard ? Math.min(unsaid, heard.quiet) : unsaid,
    // Work handed off, or left with a note by a program that then ended, has nobody to wait for.
    passed: heard?.state === 'left' || (said?.kind === 'handoff' && [t.id, null].includes(said.task)) };
}
const subject = ({ t }) => t.id;

// ---------- work in hand ----------

/** A program that ended with no note, or nothing heard at all. Where only the ledger is known, a `line` is all there is to hear. */
function darkSign(c, word) {
  const gone = c.heard?.state === 'ended';
  return sign('going_dark', c.t.id, gone ? `${c.t.id} ended without a report from ${c.name}${c.heard.tickAt == null ? '' : `, last tick at ${c.heard.tickAt} of ${c.heard.est} min`}` : `${subject(c)}, no ${word} from ${c.name} for ${span(c.quiet)}`,
    { type: gone ? 'Fix' : 'Late', over: ['quiet', 'stalled'], own: gone ? 'your program ended with no note' : `no ${word} from you for ${span(c.quiet)}` });
}

function isolationSign(c) {
  const waited = minutes(c.f.at, c.now), calls = c.heard?.calls;
  return sign('in_isolation', c.t.id, `${subject(c)}, ${c.name} has written nothing since starting it, ${span(waited)}${calls ? `, ${calls} tool calls` : ''}`,
    { over: ['quiet', 'stalled'], own: `nothing written since your start, ${span(waited)}` });
}

/** Lost time, at most once: the program's end, then silence where it is heard, then nothing written since the start, then silence. */
function quietSign(c) {
  if (c.passed) return null;
  if (c.heard?.state === 'ended' || (c.heard && c.quiet >= c.n.going_dark)) return darkSign(c, 'word');
  if (c.f && !c.f.wrote && minutes(c.f.at, c.now) >= c.n.in_isolation) return isolationSign(c);
  return c.quiet >= c.n.going_dark ? darkSign(c, 'line') : null;
}

function driftSign(c) {
  const drift = (fact, own) => sign('drifting', c.t.id, `${c.t.id}, ${fact}`, { own });
  const [outside] = c.heard?.outside ?? [];
  if (outside) return drift(`${c.name} changed ${cut(outside, 30)}, which its card does not name`, `${cut(outside, 30)} is not on ${c.t.id}'s card`);
  if (c.f?.disordered) return drift('a step was closed out of order', 'a step was closed out of order');
  if (c.passed || c.t.step >= c.t.steps.length) return null;
  const open = minutes(c.f?.stepAt ?? c.t.lastTs, c.now);
  return open >= c.n.drifting ? drift(`no step closed for ${span(open)}`, `no step closed for ${span(open)}`) : null;
}

/** A choice made with nobody asked: a step closed unsure, a decision of one's own, or a long run of tool calls with nothing said. */
function aloneSign(c, isolated) {
  const alone = (fact, own) => sign('deciding_alone', c.t.id, `${c.t.id}, ${fact}`, { own, ask: true });
  if (c.f?.unsure) return alone(`step ${c.f.unsure} closed unsure, no question asked`, `step ${c.f.unsure} closed unsure, no question asked`);
  if (c.f?.decided) return alone(`${c.name} wrote ${c.f.decided} mid-task and asked nothing`, `you wrote ${c.f.decided} and asked nothing`);
  const calls = c.heard?.calls;
  // Nothing written at all is said once, as isolation, with the calls beside it.
  return !isolated && calls >= c.n.deciding_alone ? alone(`${calls} tool calls and no note or question`, `${calls} tool calls and no note or question`) : null;
}

function handSigns(c) {
  const time = quietSign(c) ?? driftSign(c);
  return [time, aloneSign(c, time?.sign === 'in_isolation')];
}

// ---------- work said to be done ----------

/** The finished tasks whose own check no longer gives the claim, as the recheck module says while it is on. */
const changedClaims = (st) => new Set(st.on.filter((m) => m.id === 'recheck').flatMap((m) => m.attention?.(st) ?? []).map((a) => a.id));

/** Done and waiting for its grade, with something that does not add up, or with nobody coming. */
function doneSign(st, t, { record, n, now }) {
  const claim = (fact, verb = 'Check') => sign('claiming_done', t.id, fact, { type: 'Grade', over: ['grade'], verb });
  const lost = st.root && missingProof(st.root, t.evidence);
  if (lost) return claim(`${t.id} is done, but ${cut(`${lost.type}:${lost.ref}`, 30)} is not there`);
  // Whoever else had a hand in it could not grade it anyway.
  const looked = [...(record.get(t.id)?.looked ?? [])].filter(([key]) => !t.workers.has(key)).map(([, who]) => who);
  if (looked.length) return claim(looked.length > 1 ? `${t.id}, ${looked.length} agents looked and none graded it` : `${t.id}, ${cut(looked[0])} left a note and no verdict`, 'Read');
  if (t.step < t.steps.length) return claim(`${t.id} is done with ${t.steps.length - t.step} of ${t.steps.length} steps open`);
  const waited = minutes(record.get(t.id)?.doneAt ?? t.lastTs, now);
  return waited >= n.claiming_done ? claim(`${t.id} is done, not graded for ${span(waited)}`, 'Grade') : null;
}

function claimSign(st, t, shared) {
  if (shared.changed.has(t.id)) return sign('claiming_done', t.id, `${t.id}'s claim no longer holds (verify-all)`, { type: 'Fix', tone: 'stop', over: ['claim', 'grade'] });
  return t.status === 'completed' ? doneSign(st, t, shared) : null;
}

// ---------- the same mistake again ----------

// The plain search comes first: a pattern with letter classes is slow to build, and a long project asks this for every failed task.
const namesWord = (text, word) => text.toLowerCase().includes(word.toLowerCase()) && new RegExp(`(^|[^\\p{L}\\p{N}])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}])`, 'iu').test(text);

/** A lesson the task's brief held whose tag the fail's own words name. */
function taggedLesson(st, id) {
  const held = st.mod.knowledge?.held?.[id] ?? [];
  const last = st.failures.findLast((x) => x.task === id);
  // A fail typed with no words says only what to see, and a tag found there would be chance.
  const said = [last?.text, last?.because?.text].filter((x) => x && !x.startsWith('see ')).join(' ');
  return st.mod.knowledge?.lessons.find((l) => held.includes(l.id) && l.pattern && namesWord(said, l.pattern));
}

function failSign(st, t) {
  // Work handed in again is the grade's to judge.
  if (!t.failed || ['completed', 'passed', 'dropped'].includes(t.status)) return null;
  const again = (fact) => sign('repeating', t.id, fact, { type: 'Fix' });
  if (stuck(st, t.id)) return again(`${t.id} failed twice the same way`);
  const lesson = taggedLesson(st, t.id);
  return lesson ? again(`${t.id}'s fail names ${cut(lesson.pattern)}, the tag of lesson ${lesson.id} its brief held`) : null;
}

/** The tasks of one wave that failed, by cause. `other` is no one cause, so it is never counted as one. */
function byCause(st, wave) {
  const causes = new Map();
  for (const { task, because } of st.failures) {
    if (st.tasks[task].wave !== wave || !because || because.cause === 'other') continue;
    causes.set(because.cause, (causes.get(because.cause) ?? new Set()).add(task));
  }
  return [...causes];
}

/** Told while the wave is open and one of the failed tasks has still to pass. */
function waveSigns(st, n) {
  const open = (id) => !['passed', 'dropped'].includes(st.tasks[id].status);
  return Object.values(st.waves).filter((w) => !w.closed).flatMap((w) => byCause(st, w.id)
    .filter(([, tasks]) => tasks.size >= n.repeating && [...tasks].some(open))
    .map(([cause, tasks]) => sign('repeating', w.id, `${w.id}, ${tasks.size} tasks failed from one cause, ${cause}`, { type: 'Fix', command: `ldgr go ${w.id}`, href: `#/timeline/${w.id}` })));
}

// ---------- every sign ----------

/** Late is said on the first sign of a late task, whichever it is, so no sign takes its place. Where the agent's own line says it is silent
 *  or ended, and late beside that, the list of what wants attention does not say it a second time. */
function sayLate(found, late) {
  const unsaid = new Map(late);
  for (const s of found) {
    const a = unsaid.get(s.id);
    if (!a) continue;
    unsaid.delete(s.id);
    Object.assign(s, { late: `, ${lateBy(a.late)}`, told: ['silent', 'ended'].includes(a.state) && !s.over?.includes('quiet'), over: [...(s.over ?? []), 'late'] });
  }
  return found;
}

function signs(st, now) {
  const rows = st.on.flatMap((m) => m.running?.(st, { now }) ?? []);
  const programs = new Map(rows.filter((a) => a.program || a.state === 'ended').map((a) => [a.task, a]));
  const late = new Map(rows.filter((a) => a.late).map((a) => [a.task, a]));
  const shared = { record: sinceStarts(st), programs, late, n: numbers(st), now, changed: changedClaims(st) };
  const onTasks = Object.values(st.tasks).flatMap((t) => [...(t.status === 'in_progress' ? handSigns(facts(st, t, shared)) : []), claimSign(st, t, shared), failSign(st, t)].filter(Boolean));
  return [...sayLate(onTasks, late), ...waveSigns(st, shared.n)];
}

/** A sign as the console and the lead read it: its name, what was seen, and what to type. `said` is the same without the command, for a
 *  screen that has it on the line above. */
const item = (s) => {
  const said = `${NAMES[s.sign]}: ${s.fact}${s.told ? '' : s.late ?? ''}`;
  return { type: s.type, tone: s.tone ?? 'warn', why: `${said}. ${s.verb}: ${s.command}`, said, href: s.href, id: s.id, sign: s.sign, ...(s.over ? { over: s.over } : {}) };
};

/** The line an agent can type about its own work: ask where a choice was made alone, else say where the work stands. */
function ownCommand(st, s, who) {
  if (s.sign === 'repeating') return s.command;
  if (s.ask) return `ldgr block ${s.id} "the exact question, max 15 words" --who ${shellWord(who)} --type <${blockTypes(st).join('|')}>`;
  return `ldgr note ${s.id} "what is done, what is next" --who ${shellWord(who)}`;
}

export default {
  id: 'watch',
  on: { runs: ['agents'] },
  view: () => ({}),                  // each sign is in the view's attention list
  attention: (st, { now }) => signs(st, now).map(item),
  /** For an agent with work in hand: the signs on it, said to it. For a planner: all of them, or those of one wave. A lead reads the most
   *  urgent from the attention list. */
  go(st, { level, who, now, wave }) {
    if (level === 'lead') return [];
    if (level === 'planner') {
      const seen = signs(st, now).filter((s) => !wave || s.id === wave || st.tasks[s.id]?.wave === wave);
      return seen.length ? ['Signs', ...seen.map((s) => `  ${item({ ...s, told: false }).why}`)] : [];
    }
    const mine = (s) => st.tasks[s.id]?.status === 'in_progress' && normWho(st.tasks[s.id].who) === normWho(who);
    return signs(st, now).filter(mine).map((s) => `  ${NAMES[s.sign]}: ${s.own ?? s.fact}: ${ownCommand(st, s, who)}`);
  },
};
