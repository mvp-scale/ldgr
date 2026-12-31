// Each module on its own, the bad inputs it must refuse, and what stays true when a module is switched off with its lines in the file.
import { ledgerIn } from './folder.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { view } from '../core/view.mjs';
import { append, openProject } from '../core/store.mjs';
import { KIT, fillDraft, project, run, tmp, atTerminal } from './helpers.mjs';

const see = (p, opts) => view(openProject(p.dir), opts);
const started = (p, who = 'ana') => { p.ok('start', 'T1', '--who', who); p.ok('step', 'T1', '1', '--who', who); p.ok('step', 'T1', '2', '--who', who); };
const finish = (p, who = 'ana') => p.ok('done', 'T1', '--who', who, '--evidence', 'test:x');

// ---------- recheck ----------

function rechecked(t, script, config = '') {
  const p = project(t, { recheck: 'yes' });
  if (config) writeFileSync(join(ledgerIn(p.dir), 'config.yaml'), readFileSync(join(ledgerIn(p.dir), 'config.yaml'), 'utf8') + config);
  p.file('check.mjs', script);
  p.task('Checked work', '--rerun', 'node check.mjs');
  started(p);
  return p;
}

for (const [name, script, why] of [
  ['prints nothing', '', /printed 0 lines/],
  ['prints two lines', 'console.log("{\\"a\\":1}");console.log("{\\"a\\":1}")', /printed 2 lines/],
  ['prints something that is not JSON', 'console.log("all good")', /not a JSON object/],
  ['prints a bare value', 'console.log("7")', /not a JSON object/],
  ['exits non-zero', 'console.log("{\\"a\\":1}");console.error("boom");process.exit(3)', /exited 3: boom/],
]) {
  test(`a rerun that ${name} refuses the done, and nothing is written`, (t) => {
    const p = rechecked(t, script);
    const before = p.read();
    assert.match(p.no('done', 'T1', '--who', 'ana', '--evidence', 'test:x'), why);
    assert.equal(p.read(), before);
  });
}

test('a rerun that hangs is stopped at the time limit, with its children', async (t) => {
  const p = rechecked(t, `import { spawn } from 'node:child_process';
spawn(process.execPath, ['-e', 'setTimeout(() => require("fs").writeFileSync("late.txt", "x"), 2500)'], { stdio: 'inherit' });
setTimeout(() => {}, 60000);`, 'rerun_timeout_s: 1\n');
  const before = p.read();
  const began = Date.now();
  assert.match(p.no('done', 'T1', '--who', 'ana', '--evidence', 'test:x'), /did not finish within 1 s/);
  assert.ok(Date.now() - began < 20000);
  assert.equal(p.read(), before);
  await new Promise((r) => setTimeout(r, 3000));
  assert.ok(!existsSync(join(p.dir, 'late.txt')), 'the command\'s own child was stopped too');
});

test('a command that cannot run, or an unclosed quote, is refused', (t) => {
  const p = project(t, { recheck: 'yes' });
  p.task('A', '--rerun', 'no-such-program-here --x');
  started(p);
  assert.match(p.no('done', 'T1', '--who', 'ana', '--evidence', 'test:x'), /could not run/);
  assert.match(p.no('task', 'B', '--accept', 'x', '--rerun', 'node -e "unclosed'), /unclosed quote/);
  for (const empty of ['""', "''", 'A=1', '   ']) {
    const out = p.no('task', 'B', '--accept', 'x', '--rerun', empty);
    assert.match(out, /names no program|rerun is a command/, empty);
    assert.doesNotMatch(out, /at .*\.mjs:\d+/);
  }
});

test('done keeps the claim; verify-all lists what changed and records the result', (t) => {
  const p = project(t, { recheck: 'yes' });
  p.file('count.txt', '3');
  p.file('check.mjs', 'import { readFileSync } from "node:fs"; console.log(JSON.stringify({ b: process.env.MARK ?? "", n: Number(readFileSync("count.txt", "utf8")) }))');
  p.task('Counted', '--rerun', 'MARK="two words" node check.mjs');
  started(p);
  assert.match(p.no('done', 'T1', '--who', 'ana'), /no-evidence/);
  finish(p);
  assert.equal(p.lines().at(-1).claim, '{"b":"two words","n":3}');
  assert.match(p.ok('brief', 'T1'), /rerun {4}MARK/);
  assert.deepEqual({ ...see(p).modules.recheck, says: '' }, { total: 0, matched: 0, changed: [], checked: null, says: '' });
  assert.match(p.ok('verify-all'), /"total":1,"matched":1,"changed":\[\]/);
  assert.equal(see(p).modules.recheck.matched, 1);
  p.file('count.txt', '4');
  const r = p.call(['verify-all']);
  assert.equal(r.code, 1);
  assert.match(r.out, /changed: T1/);
  const v = see(p);
  assert.deepEqual(v.modules.recheck.changed, ['T1']);
  assert.ok(v.modules.recheck.checked);
  assert.equal(v.tasks[0].claim, '{"b":"two words","n":3}');
  assert.ok(v.attention.some((a) => a.tone === 'stop' && /claim no longer holds/.test(a.why)));
  p.ok('check');
});

test('a claim that changed marks its task until it is done again', (t) => {
  const p = project(t, { recheck: 'yes' }), changed = () => see(p).tasks.map((x) => x.claim_changed);
  p.file('count.txt', '3');
  p.file('check.mjs', 'import { readFileSync } from "node:fs"; console.log(JSON.stringify({ n: Number(readFileSync("count.txt", "utf8")) }))');
  p.task('Counted', '--rerun', 'node check.mjs'); p.task('Plain');
  started(p); finish(p);
  assert.deepEqual(changed(), [false, false]);
  p.ok('verify-all');
  assert.deepEqual(changed(), [false, false], 'a claim that holds marks nothing');
  p.file('count.txt', '4');
  assert.equal(p.call(['verify-all']).code, 1);
  assert.deepEqual(changed(), [true, false]);
  p.ok('verdict', 'T1', '--result', 'fail', '--who', 'ben', '--evidence', 'test:x');
  p.ok('postmortem', 'T1', '--cause', 'skill', '--resolution', 'retry', '--who', 'ben', '--evidence', 'test:x', 'the count changed');
  p.ok('start', 'T1', '--who', 'ana');
  assert.deepEqual(changed(), [true, false], 'still so while it is worked on');
  finish(p);
  assert.deepEqual(changed(), [false, false], 'done again, with a new claim');
});

test('a command is never run by filing, reading or viewing', (t) => {
  const p = project(t, { recheck: 'yes' });
  p.file('mark.mjs', 'import { writeFileSync } from "node:fs"; writeFileSync("ran.txt", "x"); console.log("{}")');
  p.task('Marked', '--rerun', 'node mark.mjs');
  p.ok('start', 'T1');
  for (const cmd of [['check'], ['ready'], ['brief', 'T1'], ['view'], ['rules']]) p.ok(...cmd);
  see(p);
  assert.ok(!existsSync(join(p.dir, 'ran.txt')));
});

test('a done that carries no claim for a rerun task is refused however it is written', (t) => {
  const p = project(t, { recheck: 'yes' });
  p.task('A', '--rerun', 'node x.mjs');
  p.ok('start', 'T1', '--who', 'a');
  const r = append(openProject(p.dir), { kind: 'done', who: 'a', task: 'T1', text: 'done', evidence: [{ type: 'test', ref: 'x' }] });
  assert.match(r.why, /^no-claim/);
});

// ---------- spend ----------

const spending = (t, budget = '10') => project(t, { runs: 'paid-models', flags: ['--budget', budget] });

test('an amount that is negative, not a number or missing is refused and never written', (t) => {
  const p = spending(t);
  p.task();
  const before = p.read();
  for (const x of ['-5', 'NaN', 'abc', 'Infinity', '1e3', '', ' ', '9'.repeat(400), '-0.01', '$5']) {
    for (const args of [['cost', '--usd', x], ['plan', '--est', x]]) assert.match(p.no(...args), /bad-amount/, `${args.join(' ')}`);
    assert.match(p.no('task', 'x', '--accept', 'y', '--budget', x), /bad-amount/, `task --budget ${x}`);
    assert.match(p.no('wave', '--title', 't', '--goal', 'g', '--budget', x), /bad-amount/, `wave --budget ${x}`);
  }
  assert.match(p.no('cost', 'no figure'), /bad-amount/);
  assert.match(p.no('plan', 'no figure'), /bad-amount/);
  assert.match(p.no('plan', '--est', '0'), /more than zero/);
  assert.match(p.no('cost', '--usd', '1', '--tokens', '2.5'), /bad-tokens/);
  assert.equal(p.read(), before);
});

test('a string, NaN or negative amount handed to the writer directly is refused too', (t) => {
  const p = spending(t);
  const before = p.read();
  for (const usd of ['5', NaN, -1, Infinity, null, true, [1]]) {
    for (const line of [{ kind: 'cost', usd }, { kind: 'plan', est_usd: usd }, { kind: 'note', usd }]) {
      const r = append(openProject(p.dir), { who: 'a', text: 'x', ...line });
      assert.equal(r.ok, false, `${line.kind} ${String(usd)}`);
      assert.match(r.why, /^(bad-amount|unknown-task)/);
    }
  }
  assert.equal(p.read(), before);
});

test('a budget in config.yaml that is not an amount is refused', (t) => {
  const p = spending(t);
  const file = join(ledgerIn(p.dir), 'config.yaml');
  const text = readFileSync(file, 'utf8');
  for (const bad of ['"100"', '-1', '.nan', 'lots']) {
    writeFileSync(file, text.replace(/^budget: .*$/m, `budget: ${bad}`));
    assert.match(p.no('check'), /budget must be a number/, bad);
  }
});

test('a plan reserves and is refused over the guard, the wave or the task; a cost settles it and is never refused', (t) => {
  const p = spending(t, '10');
  p.ok('wave', '--title', 'w', '--goal', 'g', '--budget', '6');
  p.task('paid work', '--wave', 'W1', '--budget', '4');
  assert.match(p.ok('plan', '--est', '3', '--task', 'T1'), /^E1 plan recorded/);
  assert.match(p.no('plan', '--est', '1.5', '--task', 'T1'), /plan-over-task/);
  assert.match(p.no('plan', '--est', '3.5', '--wave', 'W1'), /plan-over-wave/);
  assert.match(p.no('plan', '--est', '8'), /plan-over-guard/);
  assert.equal(see(p).modules.spend.reserved, 3);
  p.ok('cost', '--usd', '2.5', '--plan', 'E1', '--task', 'T1', '--vendor', 'alpha', '--tokens', '100');
  assert.equal(see(p).modules.spend.reserved, 0);
  p.ok('plan', '--est', '1', '--run', 'job-7');
  p.ok('cost', '--usd', '0', '--run', 'job-7');
  assert.equal(see(p).modules.spend.reserved, 0);
  assert.match(p.no('cost', '--usd', '1', '--plan', 'E9'), /no plan "E9"/);
  assert.match(p.no('cost', '--usd', '1', '--task', 'T9'), /unknown-task/);
  assert.match(p.no('cost', '--usd', '1', '--wave', 'W9'), /unknown-wave/);
  assert.match(p.ok('cost', '--usd', '9', '--vendor', 'beta'), /warned: cost-over-guard/);

  const v = see(p);
  assert.equal(v.modules.spend.total, 11.5);
  assert.equal(v.modules.spend.guard, 10);
  assert.equal(v.modules.spend.day, 11.5);
  assert.deepEqual(v.modules.spend.by_wave, [{ wave: 'W1', usd: 2.5, budget: 6, used: 42, over: false }, { wave: 'no wave', usd: 9, budget: null, used: null, over: false }]);
  assert.deepEqual(v.modules.spend.by_vendor, [{ vendor: 'beta', usd: 9 }, { vendor: 'alpha', usd: 2.5 }, { vendor: 'unspecified', usd: 0 }]);
  assert.deepEqual(v.modules.spend.series.map((s) => [s.usd, s.cum]), [[11.5, 11.5]]);
  assert.equal(v.tasks[0].usd, 2.5);
  assert.deepEqual([v.waves[0].usd, v.waves[0].budget], [2.5, 6]);
  assert.ok(v.attention.some((a) => a.tone === 'stop' && /over the guard/.test(a.why)));
});

test('the note on a cost, a plan or a source is kept word for word', (t) => {
  const p = project(t, { runs: 'paid-models', research: 'yes' });
  p.ok('cost', '--usd', '1', 'translation of the help pages');
  p.ok('plan', '--est', '1', 'two', 'loose', 'words');
  p.ok('source', '--url', 'https://example.org/a', '--hash', 'h1', 'the pricing page');
  assert.deepEqual(p.lines().filter((l) => ['cost', 'plan', 'source'].includes(l.kind)).map((l) => l.text), ['translation of the help pages', 'two loose words', 'the pricing page']);
});

test('a task that spent its budget is held from ready and warns on start', (t) => {
  const p = spending(t, '100');
  p.task('paid work', '--budget', '2');
  p.ok('cost', '--usd', '2', '--task', 'T1');
  assert.match(p.ok('ready'), /nothing is ready/);
  assert.match(p.ok('start', 'T1'), /warned: budget-exhausted/);
});

// ---------- runs ----------

test('a run is recorded, shown as running or late, ended once, and its command is never run', (t) => {
  const p = project(t, { runs: 'jobs' });
  assert.match(p.ok('run', '--what', 'nightly import', '--where', 'box', '--eta', '+2h', '--collect', 'node -e "process.exit(1)"'), /^R1 run recorded/);
  p.ok('run', 'crawl-7', '--what', 'crawl', '--eta', '2020-01-01T00:00:00Z');
  assert.match(p.no('run', 'x'), /says what runs/);
  assert.match(p.no('run', 'R9', '--what', 'y', '--state', 'paused'), /run state/);
  assert.match(p.no('run', 'R9', '--what', 'y', '--eta', 'soonish'), /not a time/);
  let v = see(p);
  assert.deepEqual(v.modules.runs.running.map((r) => [r.id, r.late]), [['R1', false], ['crawl-7', true]]);
  assert.ok(v.attention.some((a) => /crawl-7 is late/.test(a.why)));
  assert.match(p.ok('runs'), /crawl-7 {2}LATE/);
  p.ok('run', 'crawl-7', '--state', 'failed');
  p.ok('run', 'R1', '--state', 'done');
  assert.match(p.no('run', 'R1', '--state', 'running'), /already ended/);
  v = see(p);
  assert.deepEqual(v.modules.runs.running, []);
  assert.deepEqual(v.modules.runs.recent.map((r) => [r.id, r.state]).sort(), [['R1', 'done'], ['crawl-7', 'failed']]);
  assert.ok(v.modules.runs.recent.every((r) => r.started && r.ended));
});

// ---------- knowledge and sources ----------

test('lessons and assumptions are superseded, never rewritten; repeated patterns are counted', (t) => {
  const p = project(t);
  for (const text of ['one', 'two', 'three']) p.ok('lesson', text, '--pattern', 'retry');
  p.ok('lesson', 'better one', '--pattern', 'retry', '--supersedes', 'K1');
  assert.match(p.ok('lesson', 'untagged'), /warned: no-pattern/);
  p.ok('assumption', 'users have phones', '--scope', 'ui');
  p.ok('assumption', 'users have small phones', '--supersedes', 'A1');
  assert.match(p.no('lesson', 'x', '--pattern', 'y', '--supersedes', 'K99'), /no lesson "K99"/);
  assert.match(p.no('assumption', 'x', '--supersedes', 'K1'), /no assumption "K1"/);
  const k = see(p).modules.knowledge;
  assert.deepEqual(k.patterns, [{ pattern: 'retry', count: 3 }]);
  assert.equal(k.lessons.find((l) => l.id === 'K1').superseded, true);
  assert.deepEqual(k.assumptions.map((a) => [a.id, a.superseded, a.scope]), [['A2', false, 'project'], ['A1', true, 'ui']]);
});

test('a source is recorded once by its content, and has-source answers', (t) => {
  const p = project(t, { research: 'yes' });
  p.file('page.html', '<p>hello</p>');
  p.ok('source', '--url', 'https://example.org/a', '--hash', 'ABC123');
  p.ok('source', '--url', 'https://example.org/b', '--file', join(p.dir, 'page.html'));
  assert.match(p.no('source', '--url', 'https://example.org/c', '--hash', ' abc123 '), /duplicate-source/);
  assert.match(p.no('source', '--url', 'https://example.org/c'), /hash/);
  assert.match(p.no('source', '--hash', 'zz'), /address/);
  assert.equal(p.call(['has-source', 'abc123']).code, 0);
  assert.equal(p.call(['has-source', 'https://example.org/b']).code, 0);
  assert.equal(p.call(['has-source', 'https://example.org/c']).code, 1);
  const s = see(p).modules.sources;
  assert.equal(s.total, 2);
  assert.equal(s.items[0].url, 'https://example.org/b');
});

test('a source keeps its note', (t) => {
  const p = project(t, { research: 'yes' });
  p.ok('source', '--url', 'https://example.org/a', '--hash', 'h1', 'What shops said about lunch hours');
  p.ok('source', '--url', 'https://example.org/b', '--hash', 'h2');
  assert.deepEqual(see(p).modules.sources.items.map((s) => [s.url, s.note]), [['https://example.org/b', ''], ['https://example.org/a', 'What shops said about lunch hours']]);
});

// ---------- sessions ----------

test('go is one screen: next step, blocked, where we stopped, open tasks, decisions', (t) => {
  const p = project(t);
  assert.match(p.ok('go'), /Next step\n {2}nothing is open/);
  p.task('Build the thing');
  p.task('Then the other');
  p.ok('decision', 'ship on Fridays never', '--evidence', 'file:notes');
  p.ok('start', 'T1', '--who', 'ana');
  p.ok('step', 'T1', '1', '--who', 'ana');
  p.ok('handoff', 'T1', '--did', 'the skeleton', '--next', 'wire the button', '--why', 'demo', '--blocked', 'need the api key owner');
  const out = p.ok('go');
  for (const re of [/^Needs the owner\n {2}Waiting: need the api key owner$/m, /handoff by agent.*did the skeleton; next wire the button/, /^Hand out next\n {2}T2 Then the other: ldgr brief T2$/m]) assert.match(out, re);
  assert.match(p.ok('go', 'all'), /D1 ship on Fridays never/);
  assert.ok(out.split('\n').length <= 45);
  p.ok('step', 'T1', '2', '--who', 'ana');
  const later = p.ok('go');
  assert.doesNotMatch(later, /Waiting: need/, 'work moved past the handoff');
  assert.match(later, /^ {2}ana {2}T1 Build the thing · step 2 of 2/m);
  assert.match(p.no('handoff', '--did', 'x'), /"next" is missing/);
});

// ---------- journey ----------

test('journey: ids the released contract does not hold are refused; with the module off nothing is checked', (t) => {
  const p = project(t, { journey: 'yes' });
  assert.ok(see(p).attention.some((a) => /journey is on/i.test(a.why)));
  assert.deepEqual(see(p).modules.journey.stages, []);
  p.task('Before release', '--capability', 'anything-goes');          // nothing released yet to check against
  fillDraft(p.dir);
  p.owner('release', 'v1.1', '--by', 'owner');
  p.task('Named', '--stage', 'first-stage', '--domain', 'D01', '--capability', 'first-capability', '--goal', 'first-capability.first-goal');
  assert.match(p.no('task', 'x', '--accept', 'y', '--capability', 'nowhere'), /unknown-space/);
  assert.match(p.no('focus', '--order', 'nowhere', '--evidence', 'a:b', 'why'), /unknown-space/);
  p.ok('focus', '--order', 'first-capability', '--evidence', 'a:b', 'first');
  const v = see(p);
  const cap = v.modules.journey.stages[0].domains[0].capabilities[0];
  assert.deepEqual(cap.tasks, ['T2']);
  assert.deepEqual(cap.goals[0].tasks, ['T2']);
  assert.ok(v.modules.journey.people.personas.length);
  assert.deepEqual(v.next, ['T2', 'T1']);
  p.ok('module', 'off', 'journey');
  p.ok('check');                                                     // the history with ids still replays
  assert.match(p.no('task', 'x', '--accept', 'y', '--capability', 'nowhere'), /journey module, which is off/);
  const off = see(p);
  assert.equal(off.modules.journey, undefined);
  assert.equal(off.tasks.length, 2);
  p.ok('module', 'on', 'journey');
  p.ok('check');
});

// ---------- switching modules off with their lines still in the file ----------

test('every module off with its lines in the file: history replays and nothing of it is left behind', (t) => {
  const dir = join(tmp(t), 'fixit');
  cpSync(join(KIT, 'examples', 'fixit'), dir, { recursive: true });
  const ask = (...a) => run([...a, '--project', dir]);
  const full = view(openProject(dir));
  assert.equal(full.chain.ok, true, full.chain.error);
  // What the owner signed keeps its module on, so the owner of this example takes the limit and every yes back first.
  const owner = (...a) => run([...a, '--project', dir], { env: atTerminal(['fixit demo passphrase only']) });
  for (const args of [['budget', 'none'], ...full.decisions.filter((d) => d.approves.length && !d.superseded).map((d) => ['decision', 'taken back', '--supersedes', d.id, '--evidence', 'file:notes', '--who', 'owner'])]) {
    const r = owner(...args);
    assert.equal(r.code, 0, `${args.join(' ')}\n${r.out}`);
  }
  // Work that waits for research keeps standards on, so that work is dropped first.
  const now = view(openProject(dir));
  for (const t of now.tasks.filter((x) => x.status !== 'dropped' && now.waves.some((w) => w.gate === 'waiting' && w.tasks.includes(x.id)))) assert.equal(ask('drop', t.id, 'not now', '--who', 'owner').code, 0, t.id);
  // A job that still runs keeps runs on, so each is ended first.
  for (const r of full.modules.runs.running) assert.equal(ask('run', r.id, '--state', 'done', '--who', 'owner').code, 0, r.id);
  for (const id of full.modules_on) assert.equal(ask('module', 'off', id).code, 0, id);
  assert.match(ask('check').out, /head pin holds/);
  const bare = view(openProject(dir));
  assert.deepEqual([bare.modules_on, bare.modules], [[], {}]);
  assert.equal(bare.tasks.length, full.tasks.length);
  assert.ok(bare.tasks.every((x) => x.rerun === null && x.claim === null && x.usd === null));
  assert.ok(bare.waves.every((w) => w.budget === null && w.usd === null));
  for (const rule of ['unknown-space', 'plan-over-guard', 'no-claim', 'duplicate-source', 'bad-handoff', 'bad-run', 'bad-entry']) assert.ok(!bare.rules.day_one.includes(rule), rule);
  assert.ok(!bare.attention.some((a) => /claim|Run R|guard|journey|lesson|Waiting:/i.test(a.why)), JSON.stringify(bare.attention));
  for (const verb of ['go', 'handoff', 'cost', 'plan', 'run', 'runs', 'lesson', 'assumption', 'source', 'has-source', 'verify-all']) {
    const r = ask(verb);
    assert.equal(r.code, 2, verb);
    assert.match(r.out, /module, which is off/, verb);
  }
  const help = ask('help', 'all').out + ask('help').out;
  for (const verb of ['handoff', 'verify-all', 'cost ', 'has-source', '--budget', '--rerun', '--capability']) assert.ok(!help.includes(verb), verb);
  assert.doesNotMatch(ask('brief', 'B1').out, /rerun|spend|lesson|running/);
  assert.equal(ask('note', 'B1', 'still writable').code, 0);
  for (const id of full.modules_on) assert.equal(ask('module', 'on', id).code, 0, id);
  const back = view(openProject(dir));
  assert.deepEqual(back.modules.knowledge, full.modules.knowledge);
  assert.deepEqual(back.modules.sources, full.modules.sources);
  assert.equal(back.modules.spend.total, full.modules.spend.total);
  assert.deepEqual(back.tasks.map((x) => x.claim), full.tasks.map((x) => x.claim));
});

test('the writer refuses a line of a module that is off', (t) => {
  const p = project(t, { runs: 'people' });
  const r = append(openProject(p.dir), { kind: 'cost', who: 'a', text: 'x', usd: 1 });
  assert.match(r.why, /^module-off/);
});
