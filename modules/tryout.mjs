// The dry run: `ldgr try W1` plays a wave before any agent is paid for. The engine that judges real lines judges these, on the state in
// memory, and stand-in agents type only what the rules ask of them: it shows what LDGR allows and refuses, never what a model would do.
// Nothing is written, and no command a card names is run.
import { Violation, apply, brief, heldBy, holdOf, ready, serialise, shown, unmet } from '../core/engine.mjs';
import { nextAfter, nextFor } from '../core/flow.mjs';

const GRADER = 'grader';
const PROOF = [{ type: 'command', ref: 'dry-run' }];
const AS_PROOF = '--evidence command:dry-run';
const INDENT = ' '.repeat(22);

// ---------- what is typed, and what is read ----------

/** A command and its answer: who typed it and about how many tokens reading the answer costs them, at four characters each. */
function call(d, who, command, answer, told = []) {
  const tokens = Math.ceil(answer.length / 4);
  d.read.set(who, (d.read.get(who) ?? 0) + tokens);
  // The figure comes first, so that a long command does not push it out of line.
  d.out.push(`  ${who.padEnd(8)}reads ${String(tokens).padStart(4)}  ldgr ${command}`, ...told.map((line) => `${INDENT}${line}`));
}

const now = (d) => new Date(d.at).toISOString();

/** One write, judged as a real one would be, and answered as the tool answers it. True when the rules take it. */
function write(d, who, command, line) {
  try {
    const { line: l, warnings } = apply(d.st, JSON.parse(serialise(d.st, { who, ts: now(d), ...line })));
    const next = nextAfter(d.st, l);
    const warned = warnings.map((w) => `warned: ${w.rule} (${w.text})`);
    call(d, who, command, [`${l.task} ${l.kind} recorded (${l.id})`, ...warned, ...(next ? [`next: ${next}`] : [])].join('\n'), warned);
    return true;
  } catch (e) {
    if (!(e instanceof Violation)) throw e;
    const refused = `refused: ${e.rule}: ${e.message}`;
    call(d, who, command, `${refused}\n  fix: ${e.fix}`, [refused]);
    return false;
  }
}

/** The go screen of one who asks, where the project has one. */
function look(d, who, level, command, wave) {
  const ctx = { level, wave, who: level === 'worker' ? who : undefined, config: d.config, now: now(d) };
  const screen = d.st.on.map((m) => m.screen?.(d.st, ctx)).find(Boolean);
  if (screen) call(d, who, command, screen);
}

function read(d, who, id) {
  const next = nextFor(d.st, id, who);
  call(d, who, `brief ${id} --who ${who}`, `${brief(d.st, id)}${next ? `\n\nnext: ${next}` : ''}`);
}

// ---------- the moves ----------

/** A new stand-in: it reads where things stand, then the task. */
function arrive(d, id) {
  const who = `a${++d.agents}`;
  look(d, who, 'worker', `go --who ${who}`);
  read(d, who, id);
  return who;
}

const start = (d, who, id) => write(d, who, `start ${id} --who ${who}`, { kind: 'start', task: id, text: `${id} started` });

/** Closes each step still open and hands the task in, with a claim in place of what its command would print. */
function finish(d, who, id) {
  const t = d.st.tasks[id];
  for (let n = t.step + 1; n <= t.steps.length; n++) write(d, who, `step ${id} ${n} --who ${who}`, { kind: 'step', task: id, step: n, text: `${id} step ${n}` });
  const evidence = t.validator ? [...PROOF, { type: 'validate', ref: 'dry-run' }] : PROOF;
  return write(d, who, `done ${id} --who ${who} ${AS_PROOF}`, { kind: 'done', task: id, text: `${id} completed`, evidence, claim: '{"dry_run":true}' });
}

function grade(d, id, result) {
  read(d, GRADER, id);
  const t = d.st.tasks[id];
  const criteria = (t.acceptance.length ? t.acceptance : [t.title]).map((criterion) => ({ criterion, result }));
  return write(d, GRADER, `verdict ${id} --result ${result} --who ${GRADER} ${AS_PROOF}`, { kind: 'verdict', task: id, result, text: `${id} ${result}`, evidence: PROOF, criteria });
}

/** The first agent takes the task and says no more: another is refused until the hold has ended, then takes it over. */
function goQuiet(d, first, id) {
  d.out.push(`${INDENT}${first} goes quiet`);
  const second = arrive(d, id);
  start(d, second, id);
  const minutes = (holdOf(d.st, d.st.tasks[id], now(d))?.minutes ?? 0) + 1;
  d.at += minutes * 60000;
  d.out.push(`${INDENT}${minutes} minutes pass`);
  return start(d, second, id) ? second : null;
}

/** A planted fail: no new try until the reason is written, then another agent does it again. */
function failOnce(d, id) {
  grade(d, id, 'fail');
  const next = arrive(d, id);
  start(d, next, id);
  const why = 'planted by the dry run';
  write(d, GRADER, `postmortem ${id} --cause other --resolution retry --who ${GRADER} ${AS_PROOF} "${why}"`,
    { kind: 'postmortem', task: id, cause: 'other', resolution: 'retry', text: why, evidence: PROOF });
  return start(d, next, id) && finish(d, next, id) && grade(d, id, 'pass');
}

// ---------- the wave ----------

/** One task from where it stands to a pass. A hard one also meets a quiet agent and a planted fail. */
function play(d, id, hard) {
  const t = d.st.tasks[id];
  d.out.push('', `${id} ${t.title}`);
  if (t.status === 'completed') return grade(d, id, 'pass');
  let who = arrive(d, id);
  if (!start(d, who, id)) return false;
  if (hard) who = goQuiet(d, who, id);
  if (!who || !finish(d, who, id)) return false;
  return hard ? failOnce(d, id) : grade(d, id, 'pass');
}

const tasksOf = (st, wave) => Object.values(st.tasks).filter((t) => t.wave === wave && t.status !== 'dropped');

/** The next task of the wave that somebody could move on: the ready ones in the order they are handed out, then those to grade. */
function nextOf(st, wave, tried) {
  const toGrade = tasksOf(st, wave).filter((t) => t.status === 'completed').map((t) => t.id);
  return [...ready(st).map((x) => x.task), ...toGrade].find((id) => st.tasks[id].wave === wave && !tried.has(id));
}

/** Why a task has not passed, in the words its state gives. */
function why(st, t) {
  if (t.status === 'in_progress') return `is in hand by ${t.who}`;
  if (t.status === 'blocked') return `waits for an answer to ${t.who}'s question`;
  if (t.status === 'failed' && t.unexplained) return 'failed, and why is not written';
  const needs = unmet(st, t);
  if (needs.length) return `waits for ${needs.join(', ')}`;
  return heldBy(st, t) ?? `is ${shown(st, t)}`;
}

/** What each read in all, what did not pass and why, and how the wave ended. */
function ending(d, wave) {
  const all = tasksOf(d.st, wave), left = all.filter((t) => t.status !== 'passed');
  const read = [...d.read].map(([who, tokens]) => `${who} ${tokens}`).join(', ');
  const end = left.length ? `${all.length - left.length} of ${all.length} tasks of ${wave} passed.` : `All ${all.length} tasks of ${wave} passed under the rules.`;
  return ['', ...left.map((t) => `Not passed: ${t.id} ${why(d.st, t)}`), `Read in all: ${read || 'nobody'} tokens (4 characters each)`, end];
}

/** The whole wave as lines to print. `d` is the play: the state in memory, a clock that moves only when told, and who has read what. */
function playWave(st, config, wave) {
  const d = { st, config, at: Date.now(), agents: 0, read: new Map(), out: [
    `A dry run of ${wave}: the real rules, in memory, with stand-in agents. Nothing is written, and no card's command is run.`,
    'It shows what LDGR allows and refuses, not what a model would do.', ''] };
  look(d, 'lead', 'planner', `go ${wave}`, wave);
  const tried = new Set();
  // Only the first task taken from the start is made hard: once is enough to see it.
  let hard = true;
  for (let id = nextOf(st, wave, tried); id; id = nextOf(st, wave, tried)) {
    tried.add(id);
    const taken = st.tasks[id].status !== 'completed';
    play(d, id, hard && taken);
    if (taken) hard = false;
  }
  return [...d.out, ...ending(d, wave)];
}

function tryWave({ st, config, args }) {
  const [wave, ...extra] = args;
  if (!wave || extra.length || !Object.hasOwn(st.waves, wave)) {
    console.error(`refused: ${wave && !extra.length ? `no wave "${wave}"` : 'try takes one wave'}\n  fix: ldgr try W1, for a wave that exists`);
    return 2;
  }
  console.log(playWave(st, config, wave).join('\n'));
  return 0;
}

export default {
  id: 'tryout',
  offer: { runs: ['agents'] },       // off until asked for: it changes nothing about how work is done
  view: () => ({}),
  verbs: {
    try: { usage: 'try W1    play a wave with stand-in agents, in memory: nothing is written', unsaid: true, run: tryWave },
  },
};
