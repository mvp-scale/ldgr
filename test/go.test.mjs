// `go` by level: what was typed picks the screen (a lead, a worker or a planner), each is filled up to its own limit, and says on its first
// line whether the reader is safe to clear. The limits hold however large the project is.
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import test from 'node:test';
import sessions from '../modules/sessions.mjs';
import { append, load, openProject, readConfig } from '../core/store.mjs';
import { apply, hashOf, serialise } from '../core/engine.mjs';
import { RUN, project } from './helpers.mjs';
import { moved } from './clock.mjs';

const LIMITS = { lead: 400, worker: 250, planner: 1200 };
const tokens = (text) => Math.ceil(text.length / 4);
const EV = ['--evidence', 'test:a'];
const agent = (i) => (i ? `agent-number-${i}` : 'ana');
const TITLE = 'Split every bill to the cent for all the people';          // about as long as a title may be
const ASK = 'Do we round half up or to even when a bill does not split?';

/** One task of the middle of a project: passed, in hand, asked, finished, failed, or left to take, turn about. */
function move(add, id, i, agents) {
  const who = agent(i % agents);
  const start = () => add({ kind: 'start', who, task: id, text: `${id} started` });
  const done = () => add({ kind: 'done', who, task: id, text: `${id} done`, evidence: [{ type: 'test', ref: 'a' }] });
  const verdict = (result) => add({ kind: 'verdict', who: 'gale', task: id, result, criteria: [{ criterion: 'it works', result }], text: `${id} ${result}`, evidence: [{ type: 'test', ref: 'a' }] });
  const ask = (type) => add({ kind: 'block', who, task: id, type, text: ASK });
  if (i % 8 === 0) { start(); done(); verdict('pass'); }
  if (i % 8 === 1) start();
  if (i % 8 === 2) { start(); ask('decision'); }
  if (i % 8 === 3) { start(); ask('dependency'); }
  if (i % 8 === 4) { start(); done(); }
  if (i % 8 === 5) { start(); done(); verdict('fail'); }
}

/** A project of so many tasks and agents, written through the engine in one go: a command for each line would take minutes. */
function big(t, tasks, agents) {
  const p = project(t, { runs: 'agents,jobs,paid-models', flags: ['--budget', '100'], research: 'yes' });
  p.ok('goal', 'Bills split to the cent for everyone at the table', '--measure', 'bills that do not add up', '--target', '0 of 200');
  p.ok('standards', '--start', 'base,database');
  p.ok('wave', '--title', 'Split the bill', '--goal', 'A bill is split');
  const { st } = load(openProject(p.dir));
  const written = [];
  const add = (line) => {
    const put = (row) => { const text = serialise(st, { ts: new Date().toISOString(), ...row }); written.push(text); return apply(st, JSON.parse(text)); };
    for (const w of put(line).warnings) put({ kind: 'warning', who: 'ldgr', rule: w.rule, text: w.text, fix: w.fix, ...(line.task ? { task: line.task } : {}) });
  };
  for (let i = 0; i < tasks; i++) {
    const id = `T${i + 1}`;
    add({ kind: 'task', who: 'lead', task: id, title: TITLE, text: TITLE, acceptance: ['it works'], steps: ['one', 'two'], ...(i % 2 ? {} : { wave: 'W1' }) });
    move(add, id, i, agents);
  }
  const text = `${p.read()}${written.join('\n')}\n`;
  writeFileSync(p.ledger, text);
  writeFileSync(p.head, `L${text.split('\n').length - 1} ${hashOf(written.at(-1))} ${Buffer.byteLength(text)}\n`);
  return p;
}

/** The three screens of a project, printed by the module itself: no program is started for each. */
function screens(p, who = 'ana') {
  const project = openProject(p.dir), config = readConfig(project), { st, chain } = load(project);
  assert.ok(chain.ok, chain.error);
  const print = (args, name) => {
    const lines = [], log = console.log;
    console.log = (line) => lines.push(line);
    try { assert.equal(sessions.verbs.go.run({ st, config, args, who: name, project }), 0); } finally { console.log = log; }
    return `${lines.join('\n')}\n`;
  };
  return { lead: print([], 'agent'), worker: print([], who), planner: print(['all'], 'agent'), wave: print(['W1'], 'agent'), idle: print([], 'zed') };
}

test('what was typed picks the screen, and its first line names the level and whether it is safe to clear', (t) => {
  const p = project(t);
  p.ok('wave', '--title', 'Split', '--goal', 'g');
  p.task('Split a bill', '--wave', 'W1');
  const first = (...args) => p.ok('go', ...args).split('\n')[0];
  assert.equal(first(), 'proj · lead · safe to clear: yes');
  assert.equal(first('--who', 'ana'), 'ana · worker · safe to clear: yes');
  assert.equal(first('all'), 'proj · planner · safe to clear: yes');
  assert.equal(first('W1'), 'proj · planner W1 · safe to clear: yes');
  assert.equal(first('all', '--who', 'ana'), 'proj · planner · safe to clear: yes');
  assert.equal(p.call(['go'], { env: { LDGR_WHO: 'ana' } }).out.split('\n')[0], 'ana · worker · safe to clear: yes');
  for (const args of [['W9'], ['everything'], ['all', 'W1']]) {
    const said = p.call(['go', ...args]);
    assert.equal(said.code, 2, said.out);
    assert.match(said.out, /go takes "all" or a wave/);
  }
});

test('a worker is told its own step, its brief and the four lines it may type, and why it is not safe to clear', (t) => {
  const p = project(t);
  p.ok('goal', 'Bills split to the cent', '--measure', 'bills that do not add up', '--target', '0 of 200');
  p.ok('standards', '--start', 'base');
  p.ok('wave', '--title', 'Split', '--goal', 'g');
  p.task('Split a bill', '--wave', 'W1'); p.task('Show each share', '--wave', 'W1');
  p.ok('start', 'T1', '--who', 'ana'); p.ok('step', 'T1', '1', '--who', 'ana', '--sure', 'high');
  const out = p.ok('go', '--who', 'ana');
  assert.match(out, /^ana · worker · safe to clear: no, T1 has no note since step 1\n/);
  assert.match(out, /^T1 Split a bill · wave W1 · moves G1 Bills split to the cent$/m);
  assert.match(out, /^ {2}in hand · step 2 of 2: two · sure high · last word 0 min ago$/m);
  assert.match(out, /^Next\n {2}what must be true: ldgr brief T1\n {2}step closed: ldgr step T1 2 --who ana --sure <high\|medium\|low>\n {2}it works: ldgr done T1 --who ana --evidence test:<file>\n {2}a choice that touches a goal, the stack or another package: ldgr block T1 "[^"]+" --who ana --type <[a-z|]+>\n {2}any other choice, or stopping: ldgr note T1 "what you chose, what is next" --who ana$/m);
  assert.doesNotMatch(out, /T2/, 'only its own package');
  p.ok('note', 'T1', 'rounding is done, the share list is next', '--who', 'ana');
  assert.match(p.ok('go', '--who', 'ana'), /^ana · worker · safe to clear: yes\n/);
});

test('a lead sees what needs the owner, who is running, what to grade, what to hand out and what is loose', (t) => {
  const p = project(t);
  p.ok('goal', 'Bills split to the cent', '--measure', 'bills that do not add up', '--target', '0 of 200');
  p.ok('standards', '--start', 'base');
  p.ok('wave', '--title', 'Split', '--goal', 'g');
  for (const title of ['Split a bill', 'Round the odd cent', 'Show each share', 'Share by link']) p.task(title, '--wave', 'W1');
  p.ok('start', 'T1', '--who', 'ana'); p.ok('step', 'T1', '1', '--who', 'ana', '--sure', 'high');
  p.ok('start', 'T2', '--who', 'ben'); p.ok('block', 'T2', 'Round half up or to even?', '--type', 'decision', '--who', 'ben');
  p.ok('start', 'T3', '--who', 'cy'); p.ok('done', 'T3', '--who', 'cy', ...EV);
  const out = p.ok('go');
  assert.match(out, /^proj · lead · safe to clear: no, 2 loose \(1 question, 1 to grade\)\n/);
  assert.match(out, /^Wave {3}W1 Split: 0 of 4 passed · 1 in hand · 1 asks · 1 to grade · 1 ready$/m);
  assert.match(out, new RegExp(`^Needs the owner\\n {2}T2 ben asks \\(decision\\): Round half up or to even\\?\\n {4}the owner answers: ${RUN} answer T2 "your answer" --who owner$`, 'm'));
  assert.match(out, /^Running · ledger lines only\n {2}ana {2}T1 Split a bill · step 1 of 2 · sure high · last word 0 min$/m);
  assert.match(out, /^To grade\n {2}T3 Show each share \(cy did it\): ldgr brief T3$/m);
  assert.match(out, /^Hand out next\n {2}T4 Share by link: ldgr brief T4$/m);
  assert.doesNotMatch(out, /^Loose$/m, 'nothing is past the limit of silence');
  assert.doesNotMatch(out, /New work|ldgr lesson/, 'the fixed lines wait until nothing is open');
  // Another took the last task twenty minutes ago and has written nothing since.
  const made = append(openProject(p.dir), [{ kind: 'start', who: 'dee', task: 'T4', text: 'T4 started', ts: new Date(Date.now() - 20 * 60000).toISOString() }]);
  assert.ok(made.ok, made.why);
  const later = p.ok('go');
  assert.match(later, /^proj · lead · safe to clear: no, 3 loose \(1 no note, 1 question, 1 to grade\)$/m);
  assert.match(later, /^Loose\n {2}T4 dee: 20 min since its last line, no note: ldgr note T4 "what is done, what is next" --who dee$/m);
});

test('the fullest worker screen still fits, and keeps the brief, the way to ask and the way to stop', (t) => {
  const p = project(t, { research: 'yes' }), who = 'agent-number-129', title = 'Recon of everything the money part is built upon';
  const areas = 'payments-and-refunds-ledger,database-and-its-migrations,notifications-to-everybody';
  p.ok('goal', 'Every bill is split to the cent and nobody ever pays twice for the same', '--measure', 'bills that do not add up', '--target', '0 of 200');
  p.ok('standards', '--start', 'base');
  p.ok('wave', '--title', 'Everything about the money and the bills', '--goal', 'g', '--area', areas);
  p.ok('task', title, '--recon', areas, '--accept', 'what it is built on', '--step', 'ask everybody, look everywhere, and propose it all', '--wave', 'W1');
  p.ok('start', 'T1', '--who', who);
  const out = p.ok('go', '--who', who);
  assert.ok(tokens(out) <= LIMITS.worker, `${tokens(out)} tokens\n${out}`);
  for (const line of ['what must be true: ldgr brief T1\n', 'ldgr block T1 ', 'ldgr note T1 ']) assert.ok(out.includes(line), `${line}\n${out}`);
});

test('the three fixed lines come only when nothing is open', (t) => {
  const p = project(t);
  for (const args of [[], ['--who', 'ana']]) assert.match(p.ok('go', ...args), /New work, or a goal to reach: ldgr task [\s\S]*Something every later agent should know: ldgr lesson/);
  p.task();
  for (const args of [[], ['--who', 'ana'], ['all']]) assert.doesNotMatch(p.ok('go', ...args), /New work|Something every later agent/);
});

test('the lead is told which agents are not safe to clear, however lately they spoke', (t) => {
  const p = project(t);
  const first = (...args) => p.ok('go', ...args).split('\n')[0];
  for (const [id, who] of [['T1', 'ana'], ['T2', 'ben'], ['T3', 'cy'], ['T4', 'dee']]) { p.task(`Part ${id}`); p.ok('start', id, '--who', who); }
  assert.match(first(), / · lead · safe to clear: yes, but not ana, ben and 2 more: no note yet$/);
  for (const [id, who] of [['T2', 'ben'], ['T3', 'cy'], ['T4', 'dee']]) p.ok('note', id, 'half is written, the rest is next', '--who', who);
  assert.match(first(), / · lead · safe to clear: yes, but not ana: no note yet$/);
  assert.match(first('all'), / · planner · safe to clear: yes, but not ana: no note yet$/);
  p.ok('note', 'T1', 'half is written, the rest is next', '--who', 'ana');
  assert.match(first(), / · lead · safe to clear: yes$/);
});

test('a screen heads nothing that is not there, and counts what one agent holds beyond a few', (t) => {
  const p = project(t);
  for (let n = 1; n <= 9; n++) p.task(`Part ${n}`);
  assert.doesNotMatch(p.ok('go'), /^Running/m, 'nobody is at work');
  for (let n = 1; n <= 9; n++) p.ok('start', `T${n}`, '--who', 'ana');
  assert.match(p.ok('go', '--who', 'ana'), /^ {2}also in hand: T2, T3, T4, T5, T6 and 3 more$/m);
});

test('with the reports module off, go does not say it is safe to clear', (t) => {
  const p = project(t);
  p.ok('module', 'off', 'reports');
  p.task(); p.ok('start', 'T1', '--who', 'ana');
  assert.match(p.ok('go'), /^proj · lead · safe to clear: not known, the reports module is off\n/);
  assert.match(p.ok('go', '--who', 'ana'), /^ana · worker · safe to clear: not known, the reports module is off\n/);
});

for (const [tasks, agents] of [[5, 3], [50, 3], [50, 30], [500, 3], [500, 30]]) {
  test(`each screen stays under its limit with ${tasks} tasks and ${agents} agents`, (t) => {
    const said = screens(big(t, tasks, agents));
    for (const [level, text] of Object.entries(said)) {
      const limit = LIMITS[{ wave: 'planner', idle: 'worker' }[level] ?? level];
      assert.ok(tokens(text) <= limit, `${level}: ${tokens(text)} tokens, limit ${limit}\n${text}`);
      assert.match(text.split('\n')[0], / · safe to clear: /);
      assert.doesNotMatch(text, /ldgr [^\n]*…/, `${level}: a command is never cut`);
    }
    if (tasks > 8) assert.match(said.lead, /\n {2}and \d+ more\n/);
    for (const head of ['Needs the owner', 'Running', 'To grade', 'Hand out next']) if (tasks >= 8) assert.match(said.lead, new RegExp(`^${head}`, 'm'), said.lead);
  });
}

test('the lead sees the open wave also while none of its work is open, and no wave once it is closed', (t) => {
  const p = project(t);
  p.ok('wave', '--title', 'Split', '--goal', 'a bill is split');
  p.ok('task', 'Recon: money', '--recon', 'money', '--wave', 'W1', '--accept', 'one tool', '--step', 'look');
  p.ok('start', 'T1', '--who', 'ana'); p.ok('step', 'T1', '1', '--who', 'ana'); p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a'); p.ok('verdict', 'T1', '--result', 'pass', '--who', 'ben', '--evidence', 'test:b');
  assert.match(p.ok('go'), /^Wave {3}W1 Split: 1 of 1 passed$/m);
  p.ok('ceremony', '--closes', 'W1', '--who', 'ana', 'learned');
  assert.match(p.ok('go'), /^Work {3}1 of 1 passed$/m);
});

/** A project with something under every heading of the lead's screen, and more than the screen holds. */
function everything(t) {
  const p = project(t, { runs: 'agents,jobs,paid-models', flags: ['--budget', '100'] });
  for (const n of [1, 2, 3]) p.ok('goal', `Bills split to the cent, part ${n}`, '--measure', 'bills that do not add up', '--target', '0 of 200');
  p.ok('standards', '--start', 'base');
  for (let w = 1; w <= 4; w++) p.ok('wave', '--title', `Split ${w}`, '--goal', 'g', '--budget', '5');
  const work = (id, who, wave = 'W1') => { p.task(`Part ${id}`, '--wave', wave); p.ok('start', id, '--who', who); };
  for (const [id, who] of [['T1', 'ana'], ['T2', 'ben']]) { work(id, who); p.ok('block', id, 'Round half up or to even?', '--type', 'decision', '--who', who); }
  work('T3', 'cy'); p.ok('block', 'T3', 'Which file holds the rates?', '--type', 'dependency', '--who', 'cy');
  for (const [id, who] of [['T4', 'dee'], ['T5', 'eve']]) { work(id, who); p.ok('done', id, '--who', who, ...EV); p.ok('verdict', id, '--result', 'fail', '--who', 'gale', ...EV); }
  work('T6', 'fay'); p.ok('block', 'T6', 'Is a penny a cent?', '--type', 'decision', '--who', 'fay'); p.ok('answer', 'T6', 'yes', '--who', 'owner');
  for (const [id, who] of [['T7', 'hal'], ['T8', 'ida']]) { work(id, who, 'W2'); p.ok('done', id, '--who', who, ...EV); }
  p.task('Part T9', '--wave', 'W3'); p.task('Part T10', '--wave', 'W4');
  // Two took work twenty minutes and two hours ago and have written nothing since.
  p.task('Part T11', '--wave', 'W2'); p.task('Part T12', '--wave', 'W2');
  const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
  const made = append(openProject(p.dir), [['T11', 'jo', 20], ['T12', 'kim', 120]].map(([task, who, min]) => ({ kind: 'start', who, task, text: `${task} started`, ts: ago(min) })));
  assert.ok(made.ok, made.why);
  p.ok('cost', '--usd', '9', '--task', 'T1');
  p.ok('run', '--what', 'the long check');
  p.ok('handoff', '--did', 'the split', '--next', 'the rounding', '--who', 'ana');
  return p;
}

/** The lead's screen with no limit, and go all as it is printed. */
function both(p) {
  const { st, chain } = load(openProject(p.dir)), config = readConfig(openProject(p.dir));
  assert.ok(chain.ok, chain.error);
  const ctx = { config, now: new Date().toISOString() };
  return { whole: sessions.screen(st, { ...ctx, level: 'lead', limit: 1e6 }), lead: sessions.screen(st, { ...ctx, level: 'lead' }), all: sessions.screen(st, { ...ctx, level: 'planner' }) };
}

/** The headings under which go all says a row in words of its own, and the fact it must still hold. */
const IN_ITS_WORDS = {
  Goal: (row) => { const [, id, text, target] = row.match(/^Goal {3}(G\d+) (.*): .*, target (.*)$/); return new RegExp(`^ {2}${id} ${text}.*${target}$`, 'm'); },
  Wave: (row) => { const [, id, counts] = row.match(/^Wave {3}(W\d+) [^:]*: (.*?)(?: · \d+ open elsewhere)?$/); return new RegExp(`^ {2}${id} .*: ${counts}$`, 'm'); },
  'To grade': (row) => { const [, id, who] = row.match(/^ {2}(T\d+) .*\((.*) did it\)/); return new RegExp(`^ {2}${id} \\[to grade\\] .* · ${who} · `, 'm'); },
  'Hand out next': (row) => new RegExp(`^ {2}${row.match(/T\d+/)[0]} \\[`, 'm'),
};
const escaped = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Every line of the uncut lead screen, but its first, is looked for in go all; returns the headings seen. */
function allSaid(whole, all) {
  const seen = new Set();
  let head = '';
  for (const row of whole.split('\n').slice(1)) {
    if (!row.startsWith(' ')) { head = row.split(/ {3}|:| ·/)[0]; seen.add(head); }
    // The bare heading of a part go all says in its own words is not looked for: its rows are.
    // A sign under a row to grade is read among go all's signs, with its command after it.
    if (row.startsWith('    ') && head === 'To grade') { assert.ok(all.includes(row.trim()), `under ${head}: ${row}\n\n${all}`); continue; }
    const own = IN_ITS_WORDS[head];
    // A count of what is folded even with no limit is not a row; what it stands for is asked for by name in the test.
    if (/^ {2}and \d+ more /.test(row) || row === 'To grade' || row === 'Hand out next') continue;
    // A command may carry more flags on go all, so it is looked for from its start.
    assert.match(all, own ? own(row) : new RegExp(`^${escaped(row)}`, 'm'), `under ${head}: ${row}\n\n${all}`);
  }
  return seen;
}

test('whatever the lead\'s screen folds or leaves out is read whole in go all, under every heading', (t) => {
  const { whole, lead, all } = both(everything(t));
  assert.match(lead, /and \d+ more/, 'the screen is over its room');
  assert.doesNotMatch(all, /Not shown|and \d+ more\n/, 'and go all holds the lot');
  const seen = allSaid(whole, all);
  // The lead's screen names three goals, waves of agents and budgets at most, however much room it has.
  for (const row of [/^ {2}G3 /m, /^Agents W1: /m, /^Budget W4: /m]) assert.match(all, row);
  for (const head of ['Goal', 'Wave', 'Needs the owner', 'Signs', 'Running', 'Stuck', 'Answered', 'To grade', 'Hand out next', 'Loose', 'Where we stopped', 'Running now', 'Spend', 'Next']) assert.ok(seen.has(head), `${head} is not filled\n${whole}`);
});

test('with nothing under way, go all has the lead\'s next step, the count of work in no wave and what the lead alone is told', (t) => {
  const p = project(t);
  const said = (more) => { const { whole, all } = both(p); const seen = allSaid(whole, all); for (const head of more) assert.ok(seen.has(head), `${head}\n${whole}`); };
  said(['Next step']);
  p.ok('module', 'on', 'patterns'); p.owner('release', 'v1.1', '--by', 'owner');
  p.task(); p.ok('start', 'T1', '--who', 'ana'); p.ok('done', 'T1', '--who', 'ana', '--tokens', '900', '--model', 'm1', ...EV); p.ok('verdict', 'T1', '--result', 'pass', '--who', 'ben', ...EV);
  said(['Work', 'Next step', 'Tokens for a passed task']);
});

test('a go all that is full keeps what is stuck and what needs the owner, and says where the rest is', (t) => {
  const p = project(t);
  for (let n = 1; n <= 60; n++) p.task(`Part ${n} of the splitting of every bill to the cent`);
  for (let n = 1; n <= 8; n++) { p.ok('start', `T${n}`, '--who', `agent-${n}`); p.ok('block', `T${n}`, ASK, '--type', n % 2 ? 'decision' : 'dependency', '--who', `agent-${n}`); }
  const { all } = both(p);
  assert.ok(tokens(all) <= LIMITS.planner, `${tokens(all)}\n${all}`);
  for (let n = 1; n <= 8; n++) assert.match(all, new RegExp(`^ {2}T${n} agent-${n} asks`, 'm'), all);
  assert.match(all, /^ {2}and \d+ more$[\s\S]*\nCut to fit, all of it: ldgr view$/m);
});

test('a full worker screen still names the work that asked: it is held as much as the work in hand', (t) => {
  const p = project(t);
  p.ok('goal', 'Every bill splits to the cent', '--measure', 'bills that do not add up', '--target', '0 of 200'); p.ok('standards', '--start', 'base');
  p.ok('task', 'Recon: money', '--recon', 'money', '--accept', 'a tool is proposed', '--step', 'look'); p.ok('start', 'T1', '--who', 'ana');
  p.ok('task', 'Show the split', '--accept', 'ok', '--step', 's'); p.ok('start', 'T2', '--who', 'ana'); p.ok('block', 'T2', ASK, '--type', 'decision', '--who', 'ana');
  p.ok('handoff', '--did', 'half of the split is drawn and tested by hand', '--next', 'prove it', '--who', 'ben');
  const out = p.ok('go', '--who', 'ana');
  assert.ok(tokens(out) <= LIMITS.worker, out);
  assert.match(out, /^ {2}and \d+ more$|^Not shown:/m, 'the screen is full');
  assert.match(out, /^ {2}T2 Show the split · waits for an answer/m, out);
  assert.match(out, /^ {2}When T2 is answered: ldgr start T2 /m, out);
});

test('a full worker screen holding two tasks still says how to take up the one that asked', (t) => {
  const p = project(t), ask = ASK.slice(0, 50);
  for (const id of ['T1', 'T2']) { p.ok('task', `${TITLE.slice(0, 44)} ${id}`, '--accept', 'ok', '--step', 'b', '--step', 'prove it'); p.ok('start', id, '--who', 'ana'); }
  p.ok('block', 'T2', ask, '--type', 'decision', '--who', 'ana');
  p.ok('handoff', '--did', ask, '--next', ask, '--who', 'ben');
  const out = p.call(['go', '--who', 'ana'], moved(45)).out;
  assert.ok(tokens(out) <= LIMITS.worker, out);
  assert.match(out, /^ {2}and \d+ more$|^Not shown:/m, 'the screen is full');
  assert.match(out, /^ {2}When T2 is answered: ldgr start T2 /m, out);
});
