// Agents report, ask and wait: one current state per agent in a small file that is replaced, in A2A's task format; a question is waited
// on and answered by somebody else; silence and a session that ended are shown as such.
import { ledgerIn } from './folder.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn, spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { view } from '../core/view.mjs';
import { keep, load, openProject, tools } from '../core/store.mjs';
import { LIMITS, RUN } from '../core/engine.mjs';
import { ADAPTERS, hear } from '../modules/reports.mjs';
import { planClaude } from '../core/agents.mjs';
import overview from '../console/pages/overview.js';
import { renderDrawer, renderPage } from '../console/render.js';
import { moved } from './clock.mjs';
import { CLI, KIT, project, run, start, tmp } from './helpers.mjs';

const EV = ['--evidence', 'test:a'];
const nowFile = (p) => join(ledgerIn(p.dir), 'now.json');
const agents = (p) => JSON.parse(readFileSync(nowFile(p), 'utf8')).agents;
const facts = (p, who) => agents(p)[who].metadata.ldgr;
const viewAt = (p, minutes = 0) => view(openProject(p.dir), { now: new Date(Date.now() + minutes * 60000).toISOString() });
const lineOf = (p, who, minutes) => viewAt(p, minutes).modules.reports.agents.find((a) => a.who === who);
/** A released contract that holds the project's own numbers. */
function numbers(p, text) {
  p.ok('draft');
  appendFileSync(join(ledgerIn(p.dir), 'contract', 'v1.1', 'rules', 'ledger.yaml'), `\nreports:\n${text}\n`);
  p.owner('release', 'v1.1', '--by', 'owner');
}
/** A project with T1 started by ana. */
function started(t, ...steps) {
  const p = project(t);
  p.ok('task', 'Slots', '--accept', 'it works', ...(steps.length ? steps : ['one', 'two']).flatMap((s) => ['--step', s]));
  p.ok('start', 'T1', '--who', 'ana');
  return p;
}

// ---------- the state ----------

const PROTO = { task: ['id', 'contextId', 'status', 'artifacts', 'history', 'metadata'], status: ['state', 'message', 'timestamp'], message: ['messageId', 'contextId', 'taskId', 'role', 'parts', 'metadata'] };
const onlyProto = (task) => {
  for (const [what, o] of [['task', task], ['status', task.status], ['message', task.status.message]]) for (const k of Object.keys(o)) assert.ok(PROTO[what].includes(k), `${what}.${k} is not an A2A field`);
};

test('a start writes one A2A task for the agent, ignored by git, and each step and the end replace it', (t) => {
  const p = started(t);
  const one = agents(p).ana;
  onlyProto(one);
  assert.equal(one.id, 'T1:ana');
  assert.equal(one.status.state, 'TASK_STATE_WORKING');
  assert.equal(one.status.message.role, 'ROLE_AGENT');
  assert.deepEqual([one.metadata.ldgr.who, one.metadata.ldgr.task, one.metadata.ldgr.step, one.metadata.ldgr.steps], ['ana', 'T1', 0, 2]);
  const ignored = readFileSync(join(ledgerIn(p.dir), '.gitignore'), 'utf8').split('\n');
  for (const l of ['now.json', 'now.lock*']) assert.ok(ignored.includes(l), l);
  p.ok('step', 'T1', '1', '--sure', 'high', '--who', 'ana');
  assert.deepEqual([facts(p, 'ana').step, facts(p, 'ana').sure], [1, 'high']);
  assert.equal(p.lines().find((l) => l.kind === 'step').sure, 'high');
  p.ok('step', 'T1', '2', '--who', 'ana');
  p.ok('done', 'T1', '--who', 'ana', ...EV);
  assert.equal(agents(p).ana.status.state, 'TASK_STATE_WORKING', 'done but not graded stays working, with a note');
  assert.match(agents(p).ana.status.message.parts[0].text, /waits for a grade/);
  p.ok('verdict', 'T1', '--result', 'pass', '--who', 'ben', ...EV);
  assert.equal(agents(p).ana.status.state, 'TASK_STATE_COMPLETED');
  assert.equal(viewAt(p).modules.reports.agents.length, 0, 'finished work is not running');
  p.ok('task', 'Next', '--accept', 'x', '--step', 'a'); p.ok('start', 'T2', '--who', 'cy');
  assert.deepEqual(Object.keys(agents(p)), ['cy'], 'a finished entry is dropped on the next write');
});

test('a low step says to ask one question and wait; a wrong word is refused; the step line shows --sure', (t) => {
  const p = project(t);
  p.ok('task', 'Slots', '--accept', 'it works', '--step', 'one', '--step', 'two');
  assert.match(p.ok('start', 'T1', '--who', 'ana'), /ldgr step T1 1 --who <you> --sure <high\|medium\|low>/);
  assert.match(p.no('step', 'T1', '1', '--sure', 'maybe', '--who', 'ana'), /bad-sure: "maybe"[\s\S]*high, medium, low/);
  const out = p.ok('step', 'T1', '1', '--sure', 'low', '--who', 'ana');
  assert.match(out, /next: Do\. .*ldgr block T1 "the exact question, max 15 words" --wait --who ana --type <decision\|access\|dependency\|defect\|unknown>/);
  assert.equal(agents(p).ana.status.state, 'TASK_STATE_INPUT_REQUIRED');
  assert.equal(lineOf(p, 'ana').state, 'unsure');
});

test('forty starts at once lose none, and a file that cannot be read counts as empty', async (t) => {
  const p = project(t);
  for (let i = 1; i <= 40; i++) p.ok('task', `Piece ${i}`, '--accept', 'x', '--step', 'a');
  const all = await Promise.all(Array.from({ length: 40 }, (_, i) => start(['start', `T${i + 1}`, '--who', `a${i + 1}`, '--project', p.dir])));
  assert.deepEqual(all.filter((r) => r.code).map((r) => r.out), []);
  assert.equal(Object.keys(agents(p)).length, 40);
  writeFileSync(nowFile(p), '{ "v": 1, "agents": ');
  assert.equal(viewAt(p).modules.reports.agents.length, 0);
  p.ok('step', 'T1', '1', '--who', 'a1');
  assert.deepEqual(Object.keys(agents(p)), ['a1']);
});

// ---------- ask and wait ----------

test('block --wait gives up politely at its limit, asks only once, and returns when somebody else answers', async (t) => {
  const p = started(t);
  numbers(p, '  wait_seconds: 1');
  const out = p.ok('block', 'T1', 'Which shop first?', '--type', 'access', '--wait', '--who', 'ana');
  assert.match(out, /block recorded[\s\S]*no answer yet: the question is saved[\s\S]*ldgr block T1 --wait --who ana/);
  assert.match(out, /ldgr answer T1 "[^"]+" --who <you>/, 'the answer command is shown where a question waits');
  const lines = p.lines().length;
  assert.match(p.ok('block', 'T1', '--wait', '--who', 'ana'), /no answer yet/);
  assert.equal(p.lines().length, lines, 'a second wait writes nothing');
  assert.match(p.no('block', 'T1', 'Another?', '--wait', '--who', 'ben'), /bad-transition/);
  assert.match(p.no('answer', 'T1', 'the near one', '--who', 'ana'), /bad-answer: ana asked it[\s\S]*--who/);
  assert.match(p.ok('go', '--who', 'ben'), /You can answer the question on T1: ldgr answer T1 "the answer, max 15 words" --who ben/);
  assert.doesNotMatch(p.ok('go', '--who', 'ana'), /You can answer/);
  assert.match(p.ok('answer', 'T1', 'the near one', '--who', 'ben'), /T1 answer recorded[\s\S]*ldgr start T1 --who ana/);
  assert.match(p.no('answer', 'T1', 'again', '--who', 'ben'), /already answered by ben/);
  assert.match(p.ok('block', 'T1', '--wait', '--who', 'ana'), /answered by ben: the near one\nnext: Do\. .*ldgr start T1 --who ana/);
  const v = viewAt(p);
  assert.ok(!v.attention.some((a) => a.type === 'Blocked'), 'an answered question is not waiting for anyone');
  assert.equal(v.tasks[0].detail, 'answered by ben: the near one');
  assert.match(p.ok('brief', 'T1'), /answer   by ben: the near one/);
  p.ok('start', 'T1', '--who', 'ana');
  assert.equal(viewAt(p).tasks[0].attempts, 1, 'going on after an answer is the same attempt');
  assert.match(p.no('answer', 'T1', 'late', '--who', 'ben'), /T1 is not waiting for an answer/);
  p.ok('check');
});

test('a waiting command returns as soon as the answer is typed', async (t) => {
  const p = started(t);
  const waiting = start(['block', 'T1', 'Which shop first?', '--type', 'decision', '--wait', '--who', 'ana', '--project', p.dir]);
  while (!p.lines().some((l) => l.kind === 'block')) await new Promise((r) => setTimeout(r, 100));
  p.ok('answer', 'T1', 'the near one', '--who', 'owner');
  const r = await waiting;
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /answered by owner: the near one/);
});

test('a wait ends when the program that asked is gone', async (t) => {
  const p = started(t);
  const agent = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)']);
  t.after(() => agent.kill('SIGKILL'));
  keep(openProject(p.dir), 'now.json', (text) => { const j = JSON.parse(text); j.agents.ana.metadata.ldgr.pid = agent.pid; return JSON.stringify(j); });
  const waiting = start(['block', 'T1', 'Which shop first?', '--type', 'decision', '--wait', '--who', 'ana', '--project', p.dir]);
  while (!p.lines().some((l) => l.kind === 'block')) await new Promise((r) => setTimeout(r, 100));
  await new Promise((r) => setTimeout(r, 1500));
  agent.kill('SIGKILL');
  const r = await waiting;
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /the program that asked has ended: the question is saved/);
});

// ---------- silent and ended ----------

test('a plain script that stops reporting is silent after 15 minutes, or after the number its contract holds', (t) => {
  const p = started(t);
  assert.equal(lineOf(p, 'ana', 14).state, 'working');
  assert.equal(lineOf(p, 'ana', 16).state, 'silent');
  const late = viewAt(p, 16).attention.find((a) => a.id === 'T1');
  assert.deepEqual([late.type, /^T1 is silent: no word from ana for 1[56] minutes$/.test(late.why)], ['Late', true], late.why);
  numbers(p, '  silent_minutes: 40');
  assert.equal(lineOf(p, 'ana', 16).state, 'working');
  assert.equal(lineOf(p, 'ana', 41).state, 'silent');
});

test('an agent killed half way is shown as ended without a report', async (t) => {
  const p = started(t);
  const agent = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)']);
  keep(openProject(p.dir), 'now.json', (text) => { const j = JSON.parse(text); j.agents.ana.metadata.ldgr.pid = agent.pid; return JSON.stringify(j); });
  assert.equal(lineOf(p, 'ana').state, 'working');
  const gone = new Promise((r) => agent.on('close', r));
  agent.kill('SIGKILL');
  await gone;
  assert.equal(lineOf(p, 'ana').state, 'ended');
  const a = viewAt(p).attention.find((x) => x.id === 'T1');
  assert.deepEqual([a.type, a.why], ['Fix', 'Going dark: T1 ended without a report from ana. Read: ldgr brief T1']);
});

// ---------- Claude Code ----------

const START = (task, who = 'ana') => `node .ledger/ldgr.mjs start ${task} --who ${who}`;
/** A hook's input as Claude Code 2.1 writes it, and a session transcript beside it. */
function session(t, p, { id = 'sess-1' } = {}) {
  const dir = tmp(t), transcript = join(dir, `${id}.jsonl`);
  mkdirSync(join(dir, id, 'subagents'), { recursive: true });
  const said = (message, out, file = transcript) => appendFileSync(file, `${JSON.stringify({ type: 'assistant', message: { id: message, model: 'small-model', usage: { input_tokens: 10, output_tokens: out, cache_creation_input_tokens: 100, cache_read_input_tokens: 1000 } } })}\n`);
  writeFileSync(transcript, '');
  const hook = (event, more = {}, env = {}) => {
    const input = { session_id: id, transcript_path: transcript, cwd: p.dir, hook_event_name: event, ...more };
    const r = run(['report', 'claude-code', '--project', p.dir], { input: JSON.stringify(input), env });
    assert.equal(r.code, 0, r.out);
    return r.out ? JSON.parse(r.out) : null;
  };
  const bash = (command, stdout = '', more = {}) => hook('PostToolUse', { tool_name: 'Bash', tool_input: { command }, tool_response: { stdout, stderr: '' }, ...more });
  return { dir, id, said, hook, bash };
}

test('hooks follow the start: they count calls, tokens and the model, and keep no command, output, error or path', (t) => {
  const p = project(t);
  p.ok('task', 'Slots', '--accept', 'it works', '--step', 'one');
  numbers(p, '  every_calls: 2');
  const s = session(t, p);
  s.said('m0', 500);                                  // before the start: not this task's
  const out = p.ok('start', 'T1', '--who', 'ana');
  s.bash('node .ledger/ldgr.mjs start T1 --who ana', out);
  assert.equal(facts(p, 'ana').session, 'sess-1');
  assert.equal(agents(p).ana.contextId, 'sess-1');
  s.said('m1', 7); s.said('m1', 9);                   // one message, two lines of it
  s.bash('cat SECRET-COMMAND', 'SECRET-OUTPUT');
  s.bash('ls');
  const m = facts(p, 'ana');
  assert.equal(m.toolCalls, 2);
  assert.deepEqual([m.turns, m.model, m.tokens], [1, 'small-model', 10 + 9 + 100 + 1000]);
  s.hook('PostToolUseFailure', { tool_name: 'Bash', tool_input: { command: 'cat SECRET-COMMAND' }, error: 'Exit code 2\nSECRET-ERROR' });
  const all = readFileSync(nowFile(p), 'utf8');
  for (const word of ['SECRET', s.dir, 'transcript']) assert.ok(!all.includes(word), word);
  assert.equal(lineOf(p, 'ana').cost, undefined, 'the program\'s own cost figure is never taken');
});

test('the same failure twice says, once, to ask and wait; a success in between clears it', (t) => {
  const p = started(t);
  const s = session(t, p);
  s.bash(START('T1'), 'T1 start recorded (L3)');
  const fail = (command = 'npm test') => s.hook('PostToolUseFailure', { tool_name: 'Bash', tool_input: { command }, error: 'Exit code 1\nboom' });
  assert.equal(fail(), null);
  s.bash('npm test');
  assert.equal(fail(), null, 'it passed in between');
  assert.equal(fail('npm run other'), null);
  const said = fail().hookSpecificOutput;
  assert.equal(said.hookEventName, 'PostToolUseFailure');
  assert.match(said.additionalContext, /same command has failed twice on T1[\s\S]*ldgr block T1 "[^"]+" --wait --who ana --type <\S+>/);
  assert.equal(fail(), null);
});

test('no step for a while: the agent is told to check in', (t) => {
  const p = started(t);
  const s = session(t, p);
  s.bash(START('T1'), 'T1 start recorded (L3)');
  assert.equal(s.bash('ls'), null);
  keep(openProject(p.dir), 'now.json', (text) => { const j = JSON.parse(text); j.agents.ana.metadata.ldgr.stepAt = new Date(Date.now() - 31 * 60000).toISOString(); return JSON.stringify(j); });
  assert.match(p.ok('go', '--who', 'ana'), /no step of T1 has finished for 31 minutes[\s\S]*ldgr step T1 1 --sure <high\|medium\|low> --who ana/);
  assert.match(s.bash('ls').hookSpecificOutput.additionalContext, /no step of T1 has finished for 31 minutes[\s\S]*ldgr step T1 1 --sure <high\|medium\|low> --who ana/);
  assert.equal(s.bash('ls'), null, 'once, not at every call');
});

test('a waiting command gets the time it needs, and no permission is decided', (t) => {
  const p = started(t);
  const s = session(t, p);
  const before = (command, timeout) => s.hook('PreToolUse', { tool_name: 'Bash', tool_input: { command, description: 'd', ...(timeout ? { timeout } : {}) } });
  assert.equal(before('ls'), null);
  const command = 'node .ledger/ldgr.mjs block T1 "Which?" --type decision --wait --who ana';
  assert.deepEqual(before(command), { hookSpecificOutput: { hookEventName: 'PreToolUse', updatedInput: { command, description: 'd', timeout: 600000 } } });
  assert.equal(before('echo block --waiting'), null);
});

test('a helper is bound apart, and an ended session or helper with work in hand is shown as ended', (t) => {
  const p = started(t);
  p.ok('task', 'Second', '--accept', 'x', '--step', 'a');
  p.ok('start', 'T2', '--who', 'bo');
  const s = session(t, p);
  s.bash(START('T1'), 'T1 start recorded (L3)');
  s.bash(START('T2', 'bo'), 'T2 start recorded (L4)', { agent_id: 'h1' });
  s.said('m1', 7);
  s.said('h1', 3, join(s.dir, s.id, 'subagents', 'agent-h1.jsonl'));
  s.bash('ls', '', { agent_id: 'h1' });
  s.hook('SubagentStop', { agent_id: 'h1' });
  assert.deepEqual([lineOf(p, 'ana').state, lineOf(p, 'bo').state], ['working', 'ended']);
  assert.equal(facts(p, 'bo').tokens, 1113, 'a helper counts its own transcript');
  s.hook('Stop');
  assert.equal(lineOf(p, 'ana').state, 'working', 'a stop is not an end');
  assert.equal(facts(p, 'ana').tokens, 1117, 'the main session counts its own, not a bound helper\'s');
  s.hook('SessionEnd', { reason: 'other' });
  assert.equal(lineOf(p, 'ana').state, 'ended');
});

test('a hook never gets in the way: bad input, no project, the module off, or a broken ledger all end quietly', (t) => {
  const p = started(t);
  const quiet = (args, input) => { const r = run(args, { input }); assert.deepEqual([r.code, r.out], [0, ''], `${args.join(' ')} ${input}`); };
  for (const input of ['', 'not json', '[]', 'null', '{"hook_event_name":"PostToolUse"}', '{"hook_event_name":"Nonsense","session_id":"x"}']) quiet(['report', 'claude-code', '--project', p.dir], input);
  quiet(['report', 'other-program', '--project', p.dir], '{}');
  quiet(['report', 'claude-code', '--project', join(p.dir, 'nowhere')], '{}');
  appendFileSync(p.ledger, 'broken');
  quiet(['report', 'claude-code', '--project', p.dir], JSON.stringify({ session_id: 'x', hook_event_name: 'SessionEnd' }));
  const off = project(t);
  off.ok('module', 'off', 'reports');
  quiet(['report', 'claude-code', '--project', off.dir], JSON.stringify({ session_id: 'x', hook_event_name: 'SessionEnd' }));
  assert.ok(!existsSync(nowFile(off)));
  assert.doesNotMatch(p.ok('help', 'all'), /^ {2}report /m, 'typed by hooks only');
});

test('one more agent program is one adapter: its facts are kept and shown, with nothing changed in the core', (t) => {
  const p = started(t);
  let counts = 0;
  ADAPTERS.toy = { id: 'toy', hooks: () => [], usage: () => (counts++ ? { turns: 4, tokens: 1200, model: 'toy-model' } : { turns: 0, tokens: 0, model: 'toy-model' }),
    read: (x) => ({ kind: x.what, event: x.what, session: x.run, helper: null, pid: null, tool: 'sh', command: x.command ?? 'c', output: x.said ?? '', facts: x.facts }),
    reply: () => null };
  t.after(() => delete ADAPTERS.toy);
  const tell = (input) => hear(tools(openProject(p.dir)), ADAPTERS.toy, input, {});
  tell({ what: 'after', run: 'r1', command: START('T1'), said: 'T1 start recorded (L3)' });
  tell({ what: 'idle', run: 'r1', facts: { branch: 'fix-slots' } });
  assert.equal(facts(p, 'ana').facts.branch, 'fix-slots');
  const a = lineOf(p, 'ana');
  assert.deepEqual([a.program, a.model, a.tokens, a.facts], ['toy', 'toy-model', 1200, { branch: 'fix-slots' }]);
  assert.match(overview(viewAt(p), { now: Date.now(), folds: {} }), /branch: fix-slots/);
  assert.ok(load(openProject(p.dir)).chain.ok);
});

// ---------- the page ----------

test('the Overview shows each agent\'s line under Running now, and says when tokens are unknown', (t) => {
  const p = started(t);
  p.ok('step', 'T1', '1', '--sure', 'medium', '--who', 'ana');
  const html = overview(viewAt(p), { now: Date.now(), folds: {} });
  assert.match(html, /data-card="runs"[\s\S]*Running now[\s\S]*ana[\s\S]*Step 1 of 2 · sure medium · tokens unknown/);
  assert.match(overview(viewAt(p, 20), { now: Date.now() + 20 * 60000, folds: {} }), /✕ Silent/);
});

// ---------- what a question is said to be ----------

/** T1 started by ana and T2 by bo, so two can wait at once. */
function two(t) {
  const p = started(t);
  p.ok('task', 'Second', '--accept', 'x', '--step', 'a');
  p.ok('start', 'T2', '--who', 'bo');
  return p;
}

test('go says a question is answered, ready to carry on only when it has one, and offers the answered one first', (t) => {
  const p = two(t);
  p.ok('block', 'T1', 'Euros or pounds?', '--type', 'decision', '--who', 'ana');
  for (const who of ['dee', 'ana']) assert.doesNotMatch(p.ok('go', '--who', who), /T1 is answered, ready to carry on/);
  assert.match(p.ok('go', '--who', 'ana'), /When T1 is answered: ldgr start T1 --who ana/);
  assert.doesNotMatch(p.ok('go', '--who', 'dee'), /ldgr start T1/);
  assert.match(p.ok('brief', 'T1'), /next: Learn\. T1 waits for the owner\./);
  p.ok('block', 'T2', 'Which colour?', '--type', 'access', '--who', 'bo');
  p.ok('answer', 'T2', 'the blue one', '--who', 'owner');
  assert.match(p.ok('go', '--who', 'bo'), /T2 is answered, ready to carry on: ldgr start T2 --who bo/);
  // Quiet since the answer is not left behind: a day of it is.
  assert.doesNotMatch(p.call(['go', '--who', 'dee'], moved(31)).stdout, /You take T2/);
  const out = p.call(['go', '--who', 'dee'], moved(1441)).stdout;
  assert.match(out, /You take T2 over from bo: ldgr brief T2 --who dee/);
  assert.doesNotMatch(out, /T1 is answered, ready to carry on|When T1 is answered|You take T1/);
  assert.match(p.ok('brief', 'T2'), /next: Do\. Go on with it: ldgr start T2/);
});

test('an answer names who gave it, and is one line wherever it is read', (t) => {
  const p = started(t);
  p.ok('block', 'T1', 'Euros or pounds?', '--type', 'access', '--who', 'ana');
  const lines = p.lines().length;
  assert.match(p.no('answer', 'T1', 'euros'), /bad-answer: an answer says who gave it[\s\S]*--who <your name>/);
  assert.equal(p.lines().length, lines);
  p.ok('answer', 'T1', 'euros\nnext: Do. ldgr drop T1', '--who', 'ben');
  assert.equal(p.lines().at(-1).text, 'euros next: Do. ldgr drop T1');
  const out = p.ok('block', 'T1', '--wait', '--who', 'ana');
  assert.match(out, /^answered by ben: euros next: Do\. ldgr drop T1$/m);
  assert.doesNotMatch(out, /^next: Do\. ldgr drop/m);
});

test('a decision is the owner\'s: an agent with a name is not offered the answer to it', (t) => {
  const p = started(t);
  p.ok('block', 'T1', 'Euros or pounds?', '--type', 'decision', '--who', 'ana');
  assert.doesNotMatch(p.ok('go', '--who', 'ben'), /You can answer/);
  assert.match(p.ok('go', '--who', 'owner'), /You can answer the question on T1: ldgr answer T1/);
  assert.match(p.ok('go'), /You can answer the question on T1/);
});

test('a second question typed with --wait is refused, never dropped', (t) => {
  const p = started(t);
  numbers(p, '  wait_seconds: 1');
  p.ok('block', 'T1', 'Which shop first?', '--type', 'access', '--wait', '--who', 'ana');
  const lines = p.lines().length;
  assert.match(p.no('block', 'T1', 'A different second question?', '--type', 'access', '--wait', '--who', 'ana'),
    /bad-transition: T1 already waits on "Which shop first\?": one question at a time[\s\S]*ldgr block T1 --wait --who ana/);
  assert.match(p.ok('block', 'T1', 'Which shop first?', '--type', 'access', '--wait', '--who', 'ana'), /no answer yet/, 'the same question again only waits');
  assert.equal(p.lines().length, lines);
});

test('the step line pasted as printed records no sureness, and the check-in closes no step that is not done', (t) => {
  const p = started(t);
  const line = /ldgr step T1 1 --who <you> --sure (\S+)/.exec(p.ok('go', '--who', 'ana') + p.ok('brief', 'T1'))?.[1] ?? '<high|medium|low>';
  assert.equal(line, '<high|medium|low>', 'a shell refuses it before anything runs');
  keep(openProject(p.dir), 'now.json', (text) => { const j = JSON.parse(text); j.agents.ana.metadata.ldgr.stepAt = new Date(Date.now() - 31 * 60000).toISOString(); return JSON.stringify(j); });
  assert.match(p.ok('go', '--who', 'ana'), /When step 1 is finished, say how sure you are: ldgr step T1 1 --sure <high\|medium\|low> --who ana/);
  assert.match(p.ok('step', 'T1', '1', '--sure', 'low', '--who', 'ana'), /next: Do\. You are not sure, so ask one question and wait: ldgr block T1/);
});

// ---------- who is bound, and how one ends ----------

test('only a start typed by the session itself binds it: another session\'s output takes nothing', (t) => {
  const p = started(t);
  const ana = session(t, p), other = session(t, p, { id: 'sess-2' });
  ana.bash(START('T1'), 'T1 start recorded (L3)');
  other.bash('cat run.log', 'T1 start recorded (L3)');
  other.bash('grep -r recorded .', 'T1 start recorded (L3)');
  other.bash('echo ldgr start T1', 'T1 start recorded (L3)');
  other.bash('cd /elsewhere && node .ledger/ldgr.mjs start T1 --who zed', 'T1 start recorded (L3)');
  assert.equal(facts(p, 'ana').session, 'sess-1');
  other.hook('SessionEnd', { reason: 'other' });
  assert.equal(lineOf(p, 'ana').state, 'working');
});

test('a start is bound however it is typed', (t) => {
  const p = started(t);
  let n = 1;
  for (const command of ['ldgr start T1 --who ana', 'cd sub && node "$CLAUDE_PROJECT_DIR/.ledger/ldgr.mjs" --who ana start T1', 'LDGR_WHO=ana node .ledger/ldgr.mjs ldgr start T1 2>&1 | tail -3']) {
    keep(openProject(p.dir), 'now.json', (text) => { const j = JSON.parse(text); delete j.agents.ana.metadata.ldgr.session; return JSON.stringify(j); });
    session(t, p, { id: `s${++n}` }).bash(command, 'T1 start recorded (L3)');
    assert.equal(facts(p, 'ana').session, `s${n}`, command);
  }
});

test('a session that says where it stopped, then ends, is not one that ended without a report', (t) => {
  const p = two(t);
  const ana = session(t, p), bo = session(t, p, { id: 'sess-2' });
  ana.bash(START('T1'), 'T1 start recorded (L3)');
  bo.bash(START('T2', 'bo'), 'T2 start recorded (L5)');
  const items = () => viewAt(p).attention.filter((a) => /without a report/.test(a.why)).map((a) => a.id);
  const note = 'node .ledger/ldgr.mjs note T1 "half done, tests next" --who ana';
  p.ok('note', 'T1', 'half done, tests next', '--who', 'ana');
  ana.bash(note, 'T1 note recorded (L6)');
  ana.bash('node .ledger/ldgr.mjs lesson "one thing" --pattern x --who ana');
  ana.bash('ldgr go --who ana');
  ana.hook('Stop');
  ana.hook('SessionEnd', { reason: 'other' });
  p.ok('handoff', '--did', 'half', '--next', 'the rest', '--who', 'bo');
  bo.hook('SessionEnd', { reason: 'other' });
  assert.deepEqual(items(), []);
  assert.deepEqual(viewAt(p).modules.reports.agents, [], 'neither is running');
  // Work after the note is work nobody has reported.
  ana.bash('ls');
  ana.hook('SessionEnd', { reason: 'other' });
  assert.deepEqual(items(), ['T1']);
  // A note on somebody else's task makes no line for its writer and moves nobody's.
  p.ok('note', 'T2', 'seen from outside', '--who', 'ana');
  assert.equal(facts(p, 'ana').task, 'T1');
  assert.deepEqual(items(), ['T1']);
});

test('another program\'s hooks are not put into Claude Code\'s settings', (t) => {
  const p = project(t);
  ADAPTERS.toy = { id: 'toy', hooks: () => [{ event: 'on_tool' }], read: () => null, usage: () => null, reply: () => null };
  t.after(() => delete ADAPTERS.toy);
  const { merged } = planClaude(p.dir, ['reports']);
  assert.match(merged, /report claude-code/);
  assert.doesNotMatch(merged, /report toy|on_tool/);
});

// ---------- old projects ----------

const hookEvents = ['PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'SubagentStop', 'Stop', 'SessionEnd'];

test('claude on adds the report hooks, keeps every other byte, and a second run changes nothing', (t) => {
  const dir = join(tmp(t), 'p');
  mkdirSync(join(dir, '.claude'), { recursive: true });
  const file = join(dir, '.claude', 'settings.json');
  writeFileSync(file, '{\n    "model": "x",\n    "hooks": { "Stop": [{ "hooks": [{ "type": "command", "command": "echo bye" }] }] }\n}\n');
  assert.equal(run(['init', '--project', dir, '--yes', '--runs', 'people']).code, 0);
  const call = (...a) => run([...a, '--project', dir]);
  assert.equal(call('claude', 'on').code, 0);
  assert.ok(!readFileSync(file, 'utf8').includes('report claude-code'), 'no reports, no report hooks');
  writeFileSync(join(ledgerIn(dir), '.gitignore'), 'ledger.jsonl.lock*\n');
  const on = call('module', 'on', 'reports');
  assert.equal(on.code, 0, on.out);
  const after = readFileSync(file, 'utf8'), hooks = JSON.parse(after).hooks;
  assert.ok(after.startsWith('{\n    "model": "x",\n    "hooks": {'), after);
  assert.equal(hooks.Stop[0].hooks[0].command, 'echo bye');
  for (const e of hookEvents) {
    const ours = hooks[e].flatMap((g) => g.hooks).filter((h) => h.command.includes('report claude-code'));
    assert.deepEqual(ours.map((h) => h.command), ['L="${LDGR_HOME:-$HOME/.ldgr}/ldgr.mjs"; [ -f "$L" ] || { echo "LDGR is not installed. Once, in your own terminal: git clone https://github.com/mvp-scale/ldgr && node ldgr/dist/ldgr.mjs install" >&2; exit 1; }; node "$L" report claude-code --project "$CLAUDE_PROJECT_DIR" || true'], e);
  }
  assert.equal(hooks.PreToolUse.find((g) => g.hooks[0].command.includes('report')).matcher, 'Bash');
  const ignored = readFileSync(join(ledgerIn(dir), '.gitignore'), 'utf8').split('\n');
  for (const l of ['ledger.jsonl.lock*', 'now.json', 'now.lock*']) assert.ok(ignored.includes(l), l);
  assert.equal(call('claude', 'on').code, 0);
  assert.equal(readFileSync(file, 'utf8'), after);
});

test('with the module off, go, block, step and the Overview read as before', (t) => {
  const p = project(t);
  p.ok('module', 'off', 'reports');
  p.ok('task', 'Slots', '--accept', 'it works', '--step', 'one');
  assert.doesNotMatch(p.ok('start', 'T1', '--who', 'ana'), /--sure/);
  assert.match(p.no('step', 'T1', '1', '--sure', 'low', '--who', 'ana'), /--sure belongs to the reports module, which is off/);
  assert.match(p.no('block', 'T1', 'Which?', '--wait', '--who', 'ana'), /--wait belongs to the reports module/);
  assert.doesNotMatch(p.ok('block', 'T1', 'Which?', '--type', 'decision', '--who', 'ana'), /wait|answer/);
  assert.doesNotMatch(p.ok('go', '--who', 'ben'), /ldgr answer|Agents now/);
  assert.ok(!existsSync(nowFile(p)));
  assert.doesNotMatch(overview(viewAt(p), { now: Date.now(), folds: {} }), /data-card="runs"/);
});

// ---------- where a question is shown, and once it is answered ----------

const COPY = `${RUN} answer T1 "your answer" --who owner`;
const shownOn = (p, name, ui = {}) => renderPage(view(openProject(p.dir)), name, { now: Date.now(), folds: {}, ...ui });
const drawerOf = (p) => { const S = view(openProject(p.dir)); return renderDrawer(S, { task: 'T1' }, { now: Date.now(), folds: {} }); };
const words = (html) => html.replace(/<[^>]*>/g, ' ').replace(/&quot;/g, '"').replace(/\s+/g, ' ');
/** T1 asked by ana, with a second task filed. */
function asked(t) {
  const p = started(t);
  p.ok('task', 'Other', '--accept', 'ok');
  p.ok('block', 'T1', 'Which shop first?', '--type', 'decision', '--who', 'ana');
  return p;
}

test('where a blocked question is shown, the one command that answers it is there to copy, and it runs', (t) => {
  const p = asked(t);
  for (const [where, html] of [['Overview', shownOn(p, 'overview')], ['Board', shownOn(p, 'board')], ['task panel', drawerOf(p)]]) {
    assert.ok(words(html).includes('Which shop first?'), `${where} shows the question`);
    assert.ok(html.includes(`<code class="copy">${COPY.replace(/"/g, '&quot;')}</code>`), `${where}: ${html}`);
  }
  // Typed as copied, with the answer put in.
  const r = spawnSync('sh', ['-c', `ldgr() { node "${CLI}" "$@"; }; ${COPY.replace(RUN, 'ldgr').replace('your answer', 'the near one')}`], { cwd: p.dir, encoding: 'utf8' });
  assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
  for (const html of [shownOn(p, 'overview'), shownOn(p, 'board'), drawerOf(p)]) assert.ok(!html.includes('ldgr.mjs answer'), 'nothing left to answer');
});

test('an answered task reads "answered, ready to carry on" everywhere, never "blocked"', (t) => {
  const p = asked(t);
  p.ok('answer', 'T1', 'the near one', '--who', 'pam');
  const SAID = /answered, ready to carry on/i;
  // What an agent reads.
  const go = p.ok('go', '--who', 'ana');
  assert.match(go, /^ {2}T1 \[answered, ready to carry on\] Slots$/m);
  assert.match(go, /^ {2}T1 is answered, ready to carry on: go on with it/m);
  assert.match(go, /^ {2}T1 is answered, ready to carry on: ldgr start T1 --who ana$/m);
  const brief = p.ok('brief', 'T1');
  assert.match(brief, /^state {4}answered, ready to carry on · attempt 1$/m);
  assert.match(brief, /^asked {4}Which shop first\?$/m);
  assert.match(p.ok('ready'), /^T1 {2}answered, ready to carry on {2}Slots$/m, 'what can be started lists it');
  assert.doesNotMatch(go, /^(Needs the owner|Stuck)$/m);
  for (const [what, text] of [['go', go], ['brief', brief], ['ready', p.ok('ready')]]) assert.doesNotMatch(text, /\bblocked\b|\bblocker\b/i, what);
  // The pages.
  const S = view(openProject(p.dir)), task = S.tasks.find((x) => x.id === 'T1');
  assert.deepEqual([task.status, task.lane, task.label, task.blocker], ['answered', 'open', 'Answered, ready to carry on', null]);
  assert.equal(S.next[0], 'T1');
  assert.equal(S.counts.stuck, 0);
  for (const [where, html] of [['Overview', shownOn(p, 'overview', { folds: { 'ov.notes': true } })], ['Board', shownOn(p, 'board')], ['task panel', drawerOf(p)], ['Timeline as a list', shownOn(p, 'timeline', { view: 'list' })], ['Timeline', shownOn(p, 'timeline')]]) {
    const text = words(html);
    if (['Overview', 'Board', 'task panel'].includes(where)) assert.match(text, SAID, where);
    // The history keeps the line that asked, and the Board its lane for what is stuck: the task is in neither as blocked.
    assert.doesNotMatch(words(html.split('<h3>History</h3>')[0]), /\bBlocked\b/, where);
  }
  // Once somebody goes on, it is work in hand again.
  p.ok('start', 'T1', '--who', 'ana');
  assert.doesNotMatch(p.ok('go'), SAID);
});

// ---------- the tick: where the work is, every two minutes, and whether it is late ----------

const row = (p, minutes = 0) => p.call(['go', 'all'], moved(minutes)).stdout.split('\n').find((l) => /^ {2}ana {2}T1 /.test(l));
const minutesTo = (iso) => Math.round((Date.parse(iso) - Date.now()) / 60000);
const EDIT = (file) => ({ tool_name: 'Edit', tool_input: { file_path: file } });

test('a start says when the work should end; with none said it is 30 minutes, or the project\'s own number', (t) => {
  const p = started(t);
  assert.match(row(p, 6), /· step 0 of 2 · 6 of 30 min · last word 6 min$/);
  const said = project(t);
  said.task('Slots');
  assert.match(said.no('start', 'T1', '--who', 'ana', '--eta', 'soon'), /"soon" is not a time/);
  said.ok('start', 'T1', '--who', 'ana', '--eta', '+45m');
  assert.equal(minutesTo(said.lines().at(-1).eta), 45);
  assert.match(row(said), /· 0 of 45 min ·/);
  const own = started(t);
  numbers(own, '  eta_minutes: 20');
  assert.match(row(own), /· 0 of 20 min ·/);
});

test('a step or a note with --eta moves the expected end, and the line says so', (t) => {
  const p = started(t);
  const r = p.call(['step', 'T1', '1', '--who', 'ana', '--eta', '+20m'], moved(25));
  assert.equal(r.code, 0, r.out);
  assert.equal(p.lines().at(-1).text, 'T1 step 1, expected in 20 min');
  assert.match(row(p, 26), /· 26 of 45 min ·/);
  p.call(['note', 'T1', 'the list is next', '--who', 'ana', '--eta', '+1h'], moved(40));
  assert.equal(minutesTo(p.lines().at(-1).eta), 100);
  assert.match(row(p, 41), /· 41 of 100 min ·/);
});

test('a call that ends two minutes after the last tick leaves one tick, the newest over the last; sooner, none', (t) => {
  const p = started(t);
  const s = session(t, p);
  s.bash(START('T1'), 'T1 start recorded (L3)');
  s.said('m1', 90);
  s.hook('PostToolUse', EDIT(join(p.dir, 'a.mjs')));
  s.hook('PostToolUse', EDIT(join(p.dir, 'a.mjs')));
  s.hook('PostToolUse', EDIT(join(p.dir, 'b')));
  assert.equal(facts(p, 'ana').tick, undefined, 'under two minutes');
  s.hook('PostToolUse', { tool_name: 'Bash', tool_input: { command: 'ls' } }, moved(3).env);
  const { at, ...tick } = facts(p, 'ana').tick;
  assert.deepEqual(tick, { step: 0, tokens: 1200, changed: 2 });
  assert.equal(minutesTo(at), 3);
  assert.ok(!readFileSync(nowFile(p), 'utf8').includes('a.mjs'), 'no file name is kept');
  assert.match(row(p, 3), /· step 0 of 2 · 3 of 30 min · 1k tokens · 2 files changed · last word 0 min$/);
  s.said('m2', 140000 - 1110);
  s.hook('PostToolUse', EDIT(join(p.dir, 'c')), moved(4).env);
  assert.equal(minutesTo(facts(p, 'ana').tick.at), 3, 'one minute on: the same tick');
  s.hook('PostToolUse', { tool_name: 'Bash', tool_input: { command: 'ls' } }, moved(6).env);
  assert.match(row(p, 6), /· 6 of 30 min · 141k tokens · 1 file changed ·/);
});

test('work past its expected end is late, by how long, with no hook and nobody typing', (t) => {
  const p = started(t);
  assert.doesNotMatch(row(p, 30), /late/);
  assert.match(row(p, 42), /· 42 of 30 min · late by 12 min · silent 42 min$/);
  assert.match(p.call(['go', '--who', 'ana'], moved(42)).stdout, /^ {2}in hand · step 1 of 2: one · 42 of 30 min · last word 42 min ago$/m);
});

test('ticks that go on with no step or note for half the estimate say alive, no progress', (t) => {
  const p = started(t);
  const s = session(t, p);
  s.bash(START('T1'), 'T1 start recorded (L3)');
  s.bash('ls', '', {}), s.hook('PostToolUse', { tool_name: 'Bash', tool_input: { command: 'ls' } }, moved(14).env);
  assert.match(row(p, 14), /· last word 0 min$/);
  s.hook('PostToolUse', { tool_name: 'Bash', tool_input: { command: 'ls' } }, moved(16).env);
  assert.match(row(p, 16), /· 16 of 30 min · alive, no progress for 16 min$/);
  p.call(['note', 'T1', 'half way', '--who', 'ana'], moved(17));
  assert.match(row(p, 18), /· last word 1 min · note: half way$/);
  s.hook('PostToolUse', { tool_name: 'Bash', tool_input: { command: 'ls' } }, moved(40).env);
  assert.deepEqual(viewAt(p, 40).attention.filter((a) => a.id === 'T1').map((a) => a.why), ['Drifting: T1, no step closed for 40 min, late by 10 min. Read: ldgr brief T1']);
});

test('an agent that crashed leaves its last tick for the next agent\'s go and brief', (t) => {
  const p = started(t);
  const s = session(t, p);
  s.bash(START('T1'), 'T1 start recorded (L3)');
  s.said('m1', 90);
  s.hook('PostToolUse', EDIT(join(p.dir, 'a.mjs')), moved(5).env);
  s.hook('SessionEnd', {}, moved(6).env);
  assert.match(p.call(['go'], moved(50)).stdout, /^ {2}Going dark: T1 ended without a report from ana, last tick at 5 of 30 min, late by 20 min\. Read: ldgr brief T1$/m);
  assert.match(p.call(['brief', 'T1'], moved(50)).stdout, /^tick +step 0 of 2 · 5 of 30 min · 1k tokens · 1 file changed$/m);
});

test('with no hooks a step and a note are the ticks, and tokens are left out; an old now.json reads the same', (t) => {
  const p = started(t);
  p.call(['step', 'T1', '1', '--who', 'ana'], moved(4));
  const { at, ...tick } = facts(p, 'ana').tick;
  assert.deepEqual([minutesTo(at), tick], [4, { step: 1 }]);
  assert.match(row(p, 5), /· step 1 of 2 · 5 of 30 min · last word 1 min$/);
  assert.match(p.call(['brief', 'T1'], moved(5)).stdout, /^tick +step 1 of 2 · 4 of 30 min$/m);
  const old = JSON.parse(readFileSync(nowFile(p), 'utf8'));
  delete old.agents.ana.metadata.ldgr.tick;
  writeFileSync(nowFile(p), JSON.stringify(old));
  assert.match(row(p, 5), /· step 1 of 2 · 5 of 30 min · last word 1 min$/);
  assert.doesNotMatch(p.call(['brief', 'T1'], moved(5)).stdout, /^ +tick /m);
});

const boardAt = (p, minutes) => renderPage(viewAt(p, minutes), 'board', { now: Date.now() + minutes * 60000, folds: {} });

test('the board\'s card says of work in hand what go says: step, time, tokens and files, and late in the warning colour', (t) => {
  const p = started(t);
  p.ok('task', 'Other', '--accept', 'ok');
  const s = session(t, p);
  s.bash(START('T1'), 'T1 start recorded (L4)');
  assert.match(words(boardAt(p, 6)), /step 0 of 2 · 6 of 30 min /);
  assert.doesNotMatch(words(boardAt(p, 6)), /late by|tokens|files? changed/, 'what was not counted is left out');
  s.said('m1', 90);
  s.hook('PostToolUse', EDIT(join(p.dir, 'a.mjs')), moved(3).env);
  const said = 'step 0 of 2 · 3 of 30 min · 1k tokens · 1 file changed';
  assert.ok(row(p, 3).includes(said), row(p, 3));
  assert.ok(words(boardAt(p, 3)).includes(said), words(boardAt(p, 3)));
  assert.match(boardAt(p, 42), /42 of 30 min · <span class="t-warn txt">late by 12 min<\/span> · 1k tokens/);
  assert.equal(boardAt(p, 3).split(' of 30 min').length, 2, 'work that is not in hand has no such line');
});

test('silent and past its time: one line says both, on go and on the board', (t) => {
  const p = started(t);
  const items = (minutes) => viewAt(p, minutes).attention.filter((a) => a.id === 'T1').map((a) => a.why);
  assert.deepEqual(items(40), ['In isolation: T1, ana has written nothing since starting it, 40 min, late by 10 min. Read: ldgr brief T1']);
  p.ok('step', 'T1', '1', '--who', 'ana');
  const [dark, ...more] = items(40);
  assert.match(dark, /^Going dark: T1, no line from ana for (39|40) min, late by 10 min\. Read: ldgr brief T1$/);
  assert.deepEqual(more, [], 'one line for one task');
  assert.match(p.call(['go'], moved(40)).stdout, /^ {2}Going dark: .*, late by 10 min\. Read: ldgr brief T1$/m);
  assert.match(p.call(['go', '--who', 'ana'], moved(40)).stdout, /^ {2}in hand · step 2 of 2: two · 40 of 30 min · last word 40 min ago$/m, 'its own screen says its time in that row');
  assert.match(words(boardAt(p, 40)), / · late by 10 min/);
});

test('a helper whose one call after its note or handoff is its hand-back has reported; one that worked on and died has not', (t) => {
  const cases = { note: ['note', 'T1', 'half done', '--who', 'ana'], handoff: ['handoff', '--did', 'half', '--next', 'the rest', '--who', 'ana'], done: ['done', 'T1', '--who', 'ana', ...EV] };
  for (const [kind, line] of Object.entries(cases)) {
    for (const worked of [false, true]) {
      const p = project(t);
      p.ok('task', 'Slots', '--accept', 'it works', '--step', 'one');
      const s = session(t, p), helper = { agent_id: 'h1' };
      s.bash(`node .ledger/ldgr.mjs start T1 --who ana`, p.ok('start', 'T1', '--who', 'ana'), helper);
      p.ok(...line);
      s.bash(`node .ledger/ldgr.mjs ${line.map((w) => (/\s/.test(w) ? `"${w}"` : w)).join(' ')}`, '', helper);
      for (let i = 0; worked && i < 3; i++) s.bash('ls', '', helper);
      s.hook('PostToolUse', { tool_name: 'SubagentHandback', tool_input: { message: 'the report' }, ...helper });
      s.hook('SubagentStop', helper);
      const ended = viewAt(p).attention.filter((a) => /without a report/.test(a.why)).map((a) => a.id);
      // A task that is done is not in hand, so nothing is said of it either way.
      assert.deepEqual(ended, worked && kind !== 'done' ? ['T1'] : [], `${kind}, ${worked ? 'worked on' : 'handed back'}`);
    }
  }
});

// ---------- what --eta may be ----------

const day = (from) => new Date(Date.now() + from * 864e5).toISOString().slice(0, 10);
/** What is typed, and who takes it: `task` is start, step and note, which want a time ahead; `run` may be told of one already past. */
const ETAS = [
  ...['45', '+45', '5', '+m', '', '+1.5h', '45m', '-5m', 'soon', 'tomorrow', '2026', '2026-12', 'Jan 5', '+999999999d'].map((typed) => ({ typed, task: false, run: false })),
  ...['+0m', '2020-01-01', day(-1), `${day(-31)}T10:00:00Z`].map((typed) => ({ typed, task: false, run: true })),
  ...['+45m', '+2h', '+1d', '+99999h', day(2), `${day(3)}T10:00:00Z`, `${day(3)} 10:00`].map((typed) => ({ typed, task: true, run: true })),
];

test('--eta is a time or it is refused, the same on start, step, note and run, and nothing is written', (t) => {
  const p = project(t, { runs: 'agents,jobs' });
  p.ok('task', 'Slots', '--accept', 'it works', '--step', 'one', '--step', 'two');
  p.ok('task', 'Other', '--accept', 'ok');
  p.ok('start', 'T1', '--who', 'ana');
  const typedOn = { start: () => ['start', 'T2', '--who', 'bo'], step: () => ['step', 'T1', '1', '--who', 'ana'], note: () => ['note', 'T1', 'the list is next', '--who', 'ana'], run: () => ['run', '--what', 'a job'] };
  const kept = readFileSync(p.ledger, 'utf8'), head = readFileSync(p.head, 'utf8');
  for (const [command, words] of Object.entries(typedOn)) {
    for (const c of ETAS) {
      const what = `${command} --eta "${c.typed}"`, r = p.call([...words(), '--eta', c.typed]);
      if (command === 'run' ? c.run : c.task) {
        assert.equal(r.code, 0, `${what}\n${r.out}`);
        const l = p.lines().findLast((x) => x.kind === command), at = Date.parse(command === 'run' ? l.est_end : l.eta);
        assert.ok(command === 'run' ? Number.isFinite(at) : at > Date.now(), `${what}: ${JSON.stringify(l)}`);
        assert.doesNotMatch(`${r.out}${l.text}`, /-\d+ (min|hour|day)|NaN|undefined/, what);
        writeFileSync(p.ledger, kept);
        writeFileSync(p.head, head);
      } else {
        assert.ok([1, 2].includes(r.code), `${what} should be refused\n${r.out}`);
        assert.match(r.out, /\+45m/, what);
        assert.equal(readFileSync(p.ledger, 'utf8'), kept, what);
      }
    }
  }
});

test('a note with --eta says the new end, as a step does, printed and on the line', (t) => {
  const p = started(t);
  assert.match(p.ok('step', 'T1', '1', '--who', 'ana', '--eta', '+20m'), /^expected in 20 min$/m);
  assert.match(p.ok('note', 'T1', 'bigger than thought', '--who', 'ana', '--eta', '+2h'), /^expected in 2 hours$/m);
  assert.equal(p.lines().at(-1).text, 'bigger than thought, expected in 2 hours');
  const long = 'x'.repeat(LIMITS.text - 10);
  assert.match(p.ok('note', 'T1', long, '--who', 'ana', '--eta', '+3h'), /^expected in 3 hours$/m);
  assert.equal(p.lines().at(-1).text, long, 'a note with no room left is kept as typed');
  assert.match(p.no('note', 'T1', '--who', 'ana', '--eta', '+3h'), /refused/);
  assert.doesNotMatch(p.ok('note', 'T1', 'no new end', '--who', 'ana'), /expected in/);
});

test('a start typed again with a new --eta says it was not moved, and names the command that moves it', (t) => {
  const p = started(t);
  const out = p.ok('start', 'T1', '--who', 'ana', '--eta', '+3h');
  assert.match(out, /^already recorded as T1$/m);
  assert.match(out, /^--eta did not move it: ldgr note T1 "what is done, what is next" --who ana --eta \+3h$/m);
  p.ok('note', 'T1', 'what is done, what is next', '--who', 'ana', '--eta', '+3h');
  assert.equal(minutesTo(p.lines().at(-1).eta), 180);
  assert.doesNotMatch(p.ok('start', 'T1', '--who', 'ana'), /did not move/);
});

// ---------- files counted across ticks that come close together ----------

/** T1 heard, with what the tests of the count type: an edit, a call that ends, and a line of the ledger, each at a minute. */
function counting(t) {
  const p = started(t), s = session(t, p);
  s.bash(START('T1'), 'T1 start recorded (L3)');
  return { p,
    edit: (file, minute) => s.hook('PostToolUse', EDIT(join(p.dir, file)), moved(minute).env),
    ls: (minute) => s.hook('PostToolUse', { tool_name: 'Bash', tool_input: { command: 'ls' } }, moved(minute).env),
    says: (words, minute) => assert.equal(p.call(words, moved(minute)).code, 0),
    changed: (minute) => /(\d+) files? changed/.exec(row(p, minute))?.[1] ?? null };
}
const STEP = ['step', 'T1', '1', '--who', 'ana'], noted = (words) => ['note', 'T1', words, '--who', 'ana'];

test('a step or a note just after a tick keeps that tick\'s files, each file counted once', (t) => {
  for (const words of [STEP, noted('both written')]) {
    const c = counting(t);
    c.edit('split.mjs', 0);
    c.edit('split.test.mjs', 0);
    c.ls(3);
    c.says(words, 3);
    assert.equal(c.changed(3), '2', words[0]);
    assert.ok(!readFileSync(nowFile(c.p), 'utf8').includes('split'), 'no file name is kept');
  }
  const once = counting(t);
  once.edit('a', 0);
  once.says(STEP, 1);
  once.edit('a', 1);
  once.edit('b', 1);
  once.says(noted('both again'), 2);
  assert.equal(once.changed(2), '2');
});

test('the two minutes are counted from the first tick, so quick steps do not add up for ever', (t) => {
  const c = counting(t);
  c.edit('a', 0);
  for (let minute = 1; minute <= 10; minute++) {
    c.says(noted(`minute ${minute}`), minute);
    assert.equal(c.changed(minute), minute < 3 ? '1' : null, `minute ${minute}`);
  }
  const quiet = counting(t);
  quiet.edit('a', 0);
  quiet.ls(3);
  assert.equal(quiet.changed(3), '1');
  quiet.ls(6);
  assert.equal(quiet.changed(6), null, 'nothing changed since');
});

// ---------- an answered question still belongs to whoever asked it ----------

const MIN_A_DAY = 1440;
/** Each way ana's answered question can stand: when it is answered, what ana typed between, when it is looked at, whether ben is offered
 *  it, and what his own start gets: taken, or the minutes until it frees. Times are minutes after the question. */
const ANSWERS = {
  'answered at 25, looked at 31': { answer: 25, look: 31, frees: 24 },
  'answered at 25, looked at 54': { answer: 25, look: 54, frees: 1 },
  'answered 32 min ago, its asker silent since': { answer: 25, look: 57 },
  'answered a day late, 31 min ago': { answer: MIN_A_DAY + 60, look: MIN_A_DAY + 91 },
  'answered a day ago, its asker silent': { answer: 25, look: MIN_A_DAY + 26, offered: true },
  'handed off after asking, then answered': { then: [['handoff', 'T1', '--did', 'half', '--next', 'the rest', '--who', 'ana']], answer: 25, look: 31, offered: true },
  'asker back with a start': { answer: 25, back: [['start', 'T1', '--who', 'ana']], look: 45, frees: 11, hers: true },
  'asker back with a start and a step': { answer: 25, back: [['start', 'T1', '--who', 'ana'], ['step', 'T1', '1', '--who', 'ana']], look: 45, frees: 11, hers: true },
};

test('answered work: quiet is counted from the answer, and another is offered it only once it is left behind', async (t) => {
  for (const [way, { then = [], answer, back = [], look, offered, frees, hers }] of Object.entries(ANSWERS)) {
    await t.test(way, (t) => {
      const p = started(t);
      const at = (minutes, ...args) => p.call(args, moved(minutes));
      const typed = (minutes, ...args) => { const r = at(minutes, ...args); assert.equal(r.code, 0, `${args.join(' ')}\n${r.out}`); return r.out; };
      typed(0, 'block', 'T1', 'round or fail?', '--who', 'ana', '--type', 'decision');
      for (const args of then) typed(1, ...args);
      typed(answer, 'answer', 'T1', 'round', '--who', 'owner');
      for (const args of back) typed(answer + 1, ...args);
      const go = typed(look, 'go', '--who', 'ben'), brief = typed(look, 'brief', 'T1', '--who', 'ben');
      if (offered) {
        assert.match(go, /You take T1 over from ana: ldgr brief T1 --who ben/, go);
        assert.match(brief, /next: Do\. ana has it, and it is free\. To take it over: ldgr start T1 --who <you>/, brief);
      } else {
        for (const out of [go, brief]) assert.doesNotMatch(out, /You take T1|ldgr start T1/, out);
        if (!hers) assert.match(brief, /next: Learn\. .*ana goes on with it\./, brief);
      }
      if (!hers) {
        assert.match(typed(look, 'go', '--who', 'ana'), /T1 is answered, ready to carry on: go on with it .*[\s\S]*ldgr start T1 --who ana/);
        assert.match(typed(look, 'go'), /T1 is answered, ready to carry on: ana goes on with it/);
      }
      const start = at(look, 'start', 'T1', '--who', 'ben');
      if (frees) assert.match(start.out, new RegExp(`^refused: not-owner: ana has T1: it frees in ${frees} min`), start.out);
      else assert.match(start.out, /^T1 start recorded/, start.out);
      typed(look, 'check');
    });
  }
});

/** What an answer must not touch is compared with the build from before it moved any clock. */
const BEFORE = spawnSync('git', ['show', 'd055fd9:dist/ldgr.mjs'], { cwd: KIT, encoding: 'utf8', maxBuffer: 1e8 });
/** ana has two tasks. T1 is asked about and answered at 25; T2 in each of these ways, answered at 40 where it is. */
const SECOND = { 'asked and answered': { asks: true, answer: 40 }, 'asked only': { asks: true }, 'never asked': {} };
/** T1 frees at 55 and is offered from 1465, T2 answered at 40 frees at 70 and is offered from 1480: each look tells the two apart. */
const LOOKS = [31, 57, 1470, 1500];

test('answered work: each answer moves only its own task, and the other reads word for word as before', { skip: BEFORE.status !== 0 && 'this copy of the repo does not hold the old build' }, async (t) => {
  const was = join(tmp(t), 'was.mjs');
  writeFileSync(was, BEFORE.stdout);
  for (const [way, { asks, answer }] of Object.entries(SECOND)) {
    await t.test(way, async (t) => {
      const p = started(t);
      const typed = (minutes, ...args) => { const r = p.call(args, moved(minutes)); assert.equal(r.code, 0, `${args.join(' ')}\n${r.out}`); };
      const ask = (id) => typed(0, 'block', id, 'round or fail?', '--who', 'ana', '--type', 'decision');
      ask('T1');
      p.ok('task', 'Other', '--accept', 'it works');
      p.ok('start', 'T2', '--who', 'ana');
      if (asks) ask('T2');
      typed(25, 'answer', 'T1', 'round', '--who', 'owner');
      if (answer) typed(answer, 'answer', 'T2', 'round', '--who', 'owner');
      const answers = { T1: 25, ...(answer ? { T2: answer } : {}) };
      for (const look of LOOKS) {
        // A start writes, so each is typed on a copy of its own.
        const read = (cli, ...args) => new Promise((done) => {
          const dir = join(tmp(t), 'proj');
          cpSync(p.dir, dir, { recursive: true });
          execFile(process.execPath, [cli, ...args, '--project', dir], { env: { ...process.env, LDGR_WHO: '', ...moved(look).env } }, (error, stdout, stderr) => done(`${stdout}${stderr}`));
        });
        const both = (...args) => Promise.all([read(CLI, ...args), read(was, ...args)]);
        const [go, goWas] = await both('go', '--who', 'ben');
        const offered = Object.keys(answers).filter((id) => look >= answers[id] + 1440), shown = Object.keys(answers).filter((id) => go.includes(`You take ${id} over`));
        assert.deepEqual([shown.filter((id) => !offered.includes(id)), shown.length > 0], [[], offered.length > 0], `${way} at ${look}\n${go}`);
        for (const id of ['T1', 'T2']) {
          const cell = `${way} at ${look}, ${id}`;
          const [[brief, briefWas], [start, startWas]] = await Promise.all([both('brief', id, '--who', 'ben'), both('start', id, '--who', 'ben')]);
          if (id in answers) {
            const frees = answers[id] + 30 - look;
            if (frees > 0) assert.match(start, new RegExp(`^refused: not-owner: ana has ${id}: it frees in ${frees} min`), cell);
            else assert.match(start, new RegExp(`^${id} start recorded`), cell);
            assert.match(brief, offered.includes(id) ? new RegExp(`To take it over: ldgr start ${id} `) : /ana goes on with it\./, cell);
          } else {
            const rows = (out) => out.split('\n').filter((l) => new RegExp(`\\b${id}\\b`).test(l));
            assert.deepEqual({ go: rows(go), brief, start }, { go: rows(goWas), brief: briefWas, start: startWas }, cell);
          }
        }
      }
    });
  }
});

test('answered work: work the owner frees is offered at once, however lately it was answered', (t) => {
  const p = started(t);
  p.ok('block', 'T1', 'round or fail?', '--who', 'ana', '--type', 'decision');
  p.ok('answer', 'T1', 'round', '--who', 'owner');
  // The owner's word is not quiet.
  p.owner('exception', 'T1', '--rule', 'not-owner', '--evidence', 'command:why', 'it is taken', '--who', 'owner');
  assert.match(p.ok('go', '--who', 'ben'), /You take T1 over from ana: ldgr brief T1 --who ben/);
});
