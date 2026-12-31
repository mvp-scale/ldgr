// Defects an independent review reproduced, one test or more for each, and the breakages the earlier tests let through.
// Every command that could run away has its own end.
import { ledgerIn } from './folder.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { view } from '../core/view.mjs';
import { renderPage } from '../console/render.js';
import { WARN_RULES } from '../core/engine.mjs';
import { MODULES, append, openProject } from '../core/store.mjs';
import { CLI, KIT, RUN, faulty, fillDraft, installed, project, run, start, tmp, atTerminal, PASS } from './helpers.mjs';

const see = (p) => view(openProject(p.dir));
const file = (p, ...parts) => join(ledgerIn(p.dir), ...parts);
const config = (p) => readFileSync(file(p, 'config.yaml'), 'utf8');
const work = (p, id = 'T1', who = 'ana') => { p.ok('start', id, '--who', who); p.ok('step', id, '1', '--who', who); p.ok('step', id, '2', '--who', who); };
const noTrace = (out) => assert.doesNotMatch(out, /^\s+at .+:\d+:\d+|node:internal|file:\/\/\/.+\.mjs:\d+/m, out);
const nonRoot = process.getuid?.() !== 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const running = (pid) => { try { process.kill(pid, 0); return !/^State:\s+Z/m.test(readFileSync(`/proc/${pid}/status`, 'utf8')); } catch (e) { return e.code !== 'ESRCH' && e.code !== 'ENOENT'; } };

// ---------- 1. budgets cannot be walked around ----------

/** W1 has a budget of 5 and holds T1; W2 has plenty. */
function budgets(t, task = []) {
  const p = project(t, { runs: 'paid-models', flags: ['--budget', '100'] });
  p.ok('wave', '--title', 'tight', '--goal', 'g', '--budget', '5');
  p.ok('wave', '--title', 'roomy', '--goal', 'g', '--budget', '50');
  p.task('paid work', '--wave', 'W1', ...task);
  return p;
}

test('1: a task\'s money cannot be planned or spent against another wave', (t) => {
  const p = budgets(t);
  assert.match(p.no('plan', '--est', '6', '--task', 'T1'), /plan-over-wave/);
  assert.match(p.no('plan', '--est', '6', '--task', 'T1', '--wave', 'W2'), /wave-mismatch/);
  assert.match(p.no('cost', '--usd', '1', '--task', 'T1', '--wave', 'W2'), /wave-mismatch/);
  p.ok('plan', '--est', '1', '--wave', 'W2');
  assert.match(p.no('cost', '--usd', '1', '--plan', 'E1', '--task', 'T1'), /wave-mismatch/, 'a plan for another wave');
});

test('1: a cost that names only the plan still counts against its task and wave, and overspending warns and is shown', (t) => {
  const p = budgets(t, ['--budget', '5']);
  p.ok('plan', '--est', '5', '--task', 'T1');
  p.ok('cost', '--usd', '5', '--plan', 'E1');
  assert.deepEqual([see(p).tasks[0].usd, see(p).waves[0].usd], [5, 5]);
  assert.match(p.no('plan', '--est', '1', '--task', 'T1'), /plan-over-(task|wave)/);
  const out = p.ok('cost', '--usd', '5', '--plan', 'E1');
  assert.match(out, /warned: cost-over-task/);
  assert.match(out, /warned: cost-over-wave/);
  const v = see(p);
  assert.equal(v.modules.spend.total, 10, 'money that was spent is recorded');
  assert.ok(v.attention.some((a) => a.id === 'T1' && /over budget/.test(a.why)));
  assert.ok(v.attention.some((a) => a.id === 'W1' && /over budget/.test(a.why)));
});

test('1: a plan with only a wave hands that wave to the cost that settles it', (t) => {
  const p = budgets(t);
  p.ok('plan', '--est', '2', '--wave', 'W1');
  p.ok('cost', '--usd', '2', '--plan', 'E1');
  assert.equal(see(p).waves[0].usd, 2);
  assert.equal(p.lines().at(-1).wave, 'W1');
});

test('1: settling by run, and costing a run that belongs to a task, keep the task and wave', (t) => {
  const p = budgets(t);
  p.ok('plan', '--est', '2', '--task', 'T1', '--run', 'job');
  p.ok('cost', '--usd', '2', '--run', 'job');
  assert.deepEqual([see(p).tasks[0].usd, see(p).waves[0].usd, see(p).modules.spend.reserved], [2, 2, 0]);
  p.ok('run', '--what', 'batch', '--task', 'T1');
  p.ok('cost', '--usd', '1', '--run', 'R1');
  assert.deepEqual([see(p).tasks[0].usd, see(p).waves[0].usd], [3, 3]);
  p.task('other', '--wave', 'W2');
  assert.match(p.no('cost', '--usd', '1', '--run', 'R1', '--task', 'T2'), /bad-plan/);
  p.ok('plan', '--est', '1', '--task', 'T2', '--run', 'job2');
  assert.match(p.no('cost', '--usd', '1', '--run', 'job2', '--task', 'T1'), /bad-plan/);
});

test('1: a hand-edited guard is not believed: plans stop until ldgr budget records it', (t) => {
  const p = project(t, { runs: 'paid-models', flags: ['--budget', '10'] });
  assert.equal(p.lines().find((l) => l.kind === 'decision').guard, 10);
  writeFileSync(file(p, 'config.yaml'), config(p).replace(/^budget: 10$/m, 'budget: 10000'));
  assert.match(p.no('plan', '--est', '500'), /guard-unrecorded/);
  let v = see(p);
  assert.equal(v.modules.spend.guard, 10);
  assert.ok(v.attention.some((a) => a.tone === 'stop' && /not the recorded one/.test(a.why)));
  assert.match(p.owner('budget', '20', 'the owner raised it'), /spending guard set to \$20\.00/);
  assert.match(config(p), /^budget: 20$/m);
  assert.match(p.no('plan', '--est', '500'), /plan-over-guard/);
  p.ok('plan', '--est', '15');
  p.owner('budget', 'none');
  assert.doesNotMatch(config(p), /^budget:/m);
  v = see(p);
  assert.equal(v.modules.spend.guard, null);
  assert.deepEqual(v.decisions.map((d) => d.text).slice(0, 2), ['spending guard removed', 'spending guard set to $20.00: the owner raised it']);
  p.ok('plan', '--est', '500');
  assert.match(p.no('budget', 'lots'), /bad-amount/);
});

test('1: switching spend on records the guard the settings hold', (t) => {
  const p = project(t);
  p.ok('module', 'on', 'spend', '--budget', '7');
  assert.equal(p.lines().at(-1).guard, 7);
  p.ok('plan', '--est', '1');
  assert.match(p.no('module', 'off', 'spend', '--budget', '9'), /--budget goes with/);
});

// ---------- 3. rerun commands cannot outlive or restart ldgr ----------

function rerunning(t, script, settings = '') {
  const p = project(t, { recheck: 'yes' });
  if (settings) writeFileSync(file(p, 'config.yaml'), config(p) + settings);
  p.file('check.mjs', script);
  p.task('Checked', '--rerun', 'node check.mjs');
  work(p);
  return p;
}
const done = ['done', 'T1', '--who', 'ana', '--evidence', 'test:x'];

test('3: a child the command leaves behind is stopped even when the rerun succeeds', async (t) => {
  const p = rerunning(t, `import { spawn } from 'node:child_process';
spawn(process.execPath, ['-e', 'setTimeout(() => require("fs").writeFileSync("late.txt", "x"), 1500)'], { stdio: 'ignore' }).unref();
console.log('{"ok":true}');`);
  p.ok(...done);
  await sleep(2500);
  assert.ok(!existsSync(join(p.dir, 'late.txt')));
});

for (const [signal, number] of [['SIGINT', 2], ['SIGTERM', 15], ['SIGHUP', 1]]) {
  test(`3: ${signal} to ldgr stops the command it was running`, async (t) => {
    const p = rerunning(t, 'import { writeFileSync } from "node:fs"; writeFileSync("pid.txt", String(process.pid)); setTimeout(() => process.exit(1), 15000);');
    const child = spawn(process.execPath, [CLI, ...done, '--project', p.dir]);
    t.after(() => child.kill('SIGKILL'));
    const ended = new Promise((r) => child.on('close', (code, by) => r({ code, by })));
    const at = join(p.dir, 'pid.txt');
    for (let i = 0; i < 200 && !(existsSync(at) && readFileSync(at, 'utf8')); i++) await sleep(25);
    const pid = Number(readFileSync(at, 'utf8'));
    t.after(() => { try { process.kill(pid, 'SIGKILL'); } catch { /* gone, as it should be */ } });
    child.kill(signal);
    assert.deepEqual(await ended, { code: 128 + number, by: null });
    for (let i = 0; i < 80 && running(pid); i++) await sleep(25);
    assert.ok(!running(pid), 'the command is gone');
    assert.doesNotMatch(p.read(), /"kind":"done"/);
  });
}

test('3: done and verify-all are refused inside a rerun, so a rerun cannot recurse', (t) => {
  const p = rerunning(t, `import { spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
appendFileSync('runs.txt', 'x');
if (readFileSync('runs.txt', 'utf8').length > 3) process.exit(1);
const call = (...a) => spawnSync(process.execPath, [${JSON.stringify(CLI)}, ...a], { encoding: 'utf8', timeout: 10000 });
const d = call('done', 'T1', '--who', 'ana', '--evidence', 'test:x');
const v = call('verify-all');
console.log(JSON.stringify({ done: d.status, verify: v.status, said: [d.stdout, v.stdout].every((s) => s.includes('inside a rerun')) }));`);
  p.ok(...done);
  assert.equal(p.lines().at(-1).claim, '{"done":1,"said":true,"verify":1}');
  assert.equal(readFileSync(join(p.dir, 'runs.txt'), 'utf8'), 'x', 'the command ran once');
});

test('3: a done that will be refused for want of evidence does not run the command', (t) => {
  const p = rerunning(t, 'import { writeFileSync } from "node:fs"; writeFileSync("ran.txt", "x"); console.log("{}")');
  assert.match(p.no('done', 'T1', '--who', 'ana'), /no-evidence/);
  assert.ok(!existsSync(join(p.dir, 'ran.txt')));
});

test('a rerun that prints without end is stopped at the output limit', (t) => {
  const p = rerunning(t, 'process.stdout.write("x".repeat(3 * 1024 * 1024));');
  assert.match(p.no(...done), /printed more than 1048576 bytes/);
});

test('a character split between two writes stays whole, and a huge time limit does not fire at once', (t) => {
  const p = rerunning(t, `const b = Buffer.from('{"name":"é€"}\\n'); const cut = b.indexOf(Buffer.from('€')) + 1;
process.stdout.write(b.subarray(0, cut)); setTimeout(() => process.stdout.write(b.subarray(cut)), 200);`, 'rerun_timeout_s: 1000000000000\n');
  p.ok(...done);
  assert.equal(p.lines().at(-1).claim, '{"name":"é€"}');
});

// ---------- 4. switching modules at the same time ----------

test('4: six module switches at once all take effect', async (t) => {
  const p = project(t, { runs: 'people' });
  const ids = ['journey', 'knowledge', 'runs', 'sessions', 'sources', 'spend'];
  const results = await Promise.all(ids.map((id) => start(['module', 'on', id, '--project', p.dir])));
  for (const r of results) assert.equal(r.code, 0, r.out);
  assert.deepEqual(see(p).modules_on, ids);
  assert.equal(p.lines().filter((l) => l.kind === 'decision').length, 6);
  p.ok('check');
});

test('4: settings go back when their record cannot be written', (t) => {
  const p = project(t);
  const before = [config(p), p.read()];
  const r = p.call(['module', 'on', 'spend'], { env: faulty('full') });
  assert.equal(r.code, 1, r.out);
  noTrace(r.out);
  assert.deepEqual([config(p), p.read()], before);
  const s = p.call(['module', 'on', 'spend'], { env: faulty('full-config') });
  assert.equal(s.code, 1, s.out);
  noTrace(s.out);
  assert.deepEqual([config(p), p.read()], before);
});

// ---------- 5. settings files are changed in place ----------

const OWN = `{
  "cleanupPeriodDays": 12345678901234567890,
  "ratio": 1.50,
  "permissions": { "allow": ["Bash(ls:*)"] },
  "hooks": {
    "Stop": [ { "hooks": [ { "type": "command", "command": "echo bye" } ] } ]
  }
}
`;

function linked(t) {
  const base = tmp(t);
  const dir = join(base, 'proj');
  mkdirSync(join(dir, '.claude'), { recursive: true });
  const real = join(base, 'my-settings.json');
  writeFileSync(real, OWN, { mode: 0o600 });
  chmodSync(real, 0o600);
  symlinkSync(real, join(dir, '.claude', 'settings.json'));
  return { dir, real };
}

test('5: settings.json keeps its mode, its link, its large numbers and every other byte', (t) => {
  const { dir, real } = linked(t);
  const r = run(['init', '--project', dir, '--yes', '--claude', 'yes']);
  assert.equal(r.code, 0, r.out);
  assert.ok(lstatSync(join(dir, '.claude', 'settings.json')).isSymbolicLink(), 'still a link');
  assert.equal(statSync(real).mode & 0o777, 0o600);
  const after = readFileSync(real, 'utf8');
  for (const line of OWN.split('\n').filter((l) => /cleanup|ratio|permissions/.test(l))) assert.ok(after.includes(line), line);
  // A report hook joins the list the owner already has: their entry stays as they wrote it.
  assert.ok(after.includes('{ "hooks": [ { "type": "command", "command": "echo bye" } ] }'), after);
  // The guard, and since agents run here the one report hook that goes before a command.
  assert.equal(JSON.parse(after).hooks.PreToolUse.length, 2);
});

test('5: a linked config.yaml stays a link and keeps its mode through a module switch', (t) => {
  const p = project(t);
  const real = join(tmp(t), 'config.yaml');
  cpSync(file(p, 'config.yaml'), real);
  rmSync(file(p, 'config.yaml'));
  symlinkSync(real, file(p, 'config.yaml'));
  chmodSync(real, 0o600);
  writeFileSync(real, `${readFileSync(real, 'utf8')}mine: 12345678901234567890\n`);
  p.ok('module', 'on', 'runs');
  assert.ok(lstatSync(file(p, 'config.yaml')).isSymbolicLink());
  assert.equal(statSync(real).mode & 0o777, 0o600);
  assert.match(readFileSync(real, 'utf8'), /mine: 12345678901234567890\n/);
  assert.match(readFileSync(real, 'utf8'), /- runs/);
});

test('5: a place that cannot be written stops init before anything is created', (t) => {
  const dir = join(tmp(t), 'proj');
  mkdirSync(join(dir, '.claude'), { recursive: true });
  writeFileSync(join(dir, '.claude', 'skills'), 'a file where a folder is needed');
  const r = run(['init', '--project', dir, '--yes', '--claude', 'yes']);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /nothing was written/);
  noTrace(r.out);
  assert.ok(!existsSync(ledgerIn(dir)) && !existsSync(join(dir, 'AGENTS.md')));
  rmSync(join(dir, '.claude', 'skills'));
  if (nonRoot) {
    chmodSync(join(dir, '.claude'), 0o500);
    const s = run(['init', '--project', dir, '--yes', '--claude', 'yes']);
    chmodSync(join(dir, '.claude'), 0o700);
    assert.equal(s.code, 1, s.out);
    assert.ok(!existsSync(ledgerIn(dir)));
  }
  assert.equal(run(['init', '--project', dir, '--yes', '--claude', 'yes']).code, 0, 'and it can be run again');
});

test('5: claude on adds the skill and guard later, updates its own copies and keeps edited ones', (t) => {
  const p = project(t);
  assert.match(p.ok('claude', 'on'), /wrote \.claude\/skills\/ldgr\/guard\.mjs/);
  const guard = join(p.dir, '.claude', 'skills', 'ldgr', 'guard.mjs');
  assert.match(p.ok('claude', 'on'), /already in place/);
  // An older copy the kit wrote: its fingerprint is on record, so it is brought up to date.
  writeFileSync(guard, 'old guard\n');
  writeFileSync(file(p, 'config.yaml'), config(p).replace(/guard: \w{64}/, `guard: ${createHash('sha256').update('old guard\n').digest('hex')}`));
  assert.match(p.ok('claude', 'on'), /updated \.claude\/skills\/ldgr\/guard\.mjs/);
  writeFileSync(guard, 'my own guard\n');
  assert.match(p.ok('claude', 'on'), /kept your/);
  assert.equal(readFileSync(guard, 'utf8'), 'my own guard\n');
});

test('5: claude on also replaces the guard the first kit shipped, which recorded no fingerprint', (t) => {
  const p = project(t);
  const at = join(p.dir, '.claude', 'skills', 'ldgr');
  mkdirSync(at, { recursive: true });
  cpSync(join(KIT, 'test', 'first-guard.txt'), join(at, 'guard.mjs'));
  assert.match(p.ok('claude', 'on'), /updated \.claude\/skills\/ldgr\/guard\.mjs/);
  assert.equal(readFileSync(join(at, 'guard.mjs'), 'utf8'), readFileSync(join(KIT, 'template', 'claude', 'guard.mjs'), 'utf8'));
});

test('6: every warn rule the code raises is one a decision can name', () => {
  const named = new Set([...WARN_RULES, ...MODULES.flatMap((m) => m.rules ?? [])]);
  const files = ['core/engine.mjs', ...MODULES.map((m) => `modules/${m.id}.mjs`)];
  const raised = files.flatMap((f) => [...readFileSync(join(KIT, f), 'utf8').matchAll(/(?:soft|over)\('([a-z-]+)'/g)].map((m) => m[1]));
  assert.ok(raised.length > 25);
  for (const rule of raised) assert.ok(named.has(rule), rule);
});

// ---------- 6. a rule is enforced only on proof, and a superseded decision lets go ----------

test('6: enforcing needs a real rule and its warnings from three tasks; superseding takes it back', (t) => {
  const p = project(t, { runs: 'people' });
  for (let i = 1; i <= 3; i++) p.ok('task', `No pass mark ${i}`);
  const warns = p.lines().filter((l) => l.kind === 'warning').map((l) => l.id);
  const enforce = (rule, ids) => ['decision', 'why', '--rule', rule, '--mode', 'enforce', ...ids.flatMap((id) => ['--evidence', `line:${id}`])];
  assert.match(p.no(...enforce('no-acceptance', ['L901', 'L902', 'L903'])), /unproven-rule.*L901/);
  assert.match(p.no(...enforce('title-to-long', warns)), /unknown-rule/);
  assert.match(p.no(...enforce('self-verdict', warns)), /unknown-rule/);
  assert.match(p.no(...enforce('no-acceptance', [warns[0], warns[1], warns[1]])), /unproven-rule/);
  assert.match(p.no(...enforce('no-acceptance', ['L2', warns[1], warns[2]])), /unproven-rule/, 'a task line is not a warning');
  // The command is the owner's: the Rules page gives it, and no agent is offered it by the command line.
  const printed = new RegExp(`<code class="copy">${RUN} (decision [^<]+)</code>`).exec(renderPage(see(p), 'rules', { now: Date.now(), folds: {} }))[1].replaceAll('&quot;', '"');
  p.key();
  const sh = spawnSync('sh', ['-c', `ldgr() { "${process.execPath}" "${CLI}" "$@"; }; ldgr ${printed} --project "${p.dir}"`], { encoding: 'utf8', env: { ...process.env, ...atTerminal() } });
  assert.equal(sh.status, 0, `${printed}\n${sh.stdout}${sh.stderr}`);
  assert.match(p.no('task', 'No pass mark'), /no-acceptance/);
  p.owner('decision', 'too strict after all', '--supersedes', 'D1', '--evidence', 'file:x');
  assert.match(p.ok('task', 'No pass mark'), /warned: no-acceptance/);
  assert.deepEqual(see(p).rules.enforced, []);
});

// ---------- 7. a released version stays released ----------

test('7: removing release.yaml, editing and releasing again is refused and shown', (t) => {
  const p = project(t);
  const rules = file(p, 'contract', 'v1.0', 'rules', 'ledger.yaml');
  rmSync(file(p, 'contract', 'v1.0', 'release.yaml'));
  writeFileSync(rules, `${readFileSync(rules, 'utf8')}more: x\n`);
  assert.match(p.no('release', 'v1.0', '--by', 'me'), /was released on .*never an edit/);
  const out = p.no('check');
  assert.match(out, /release\.yaml was removed/);
  assert.match(out, /rules\/ledger\.yaml changed after release/);
  assert.ok(see(p).attention.some((a) => /Contract altered/.test(a.why)));
});

test('7: deleting a released version, or the whole contract folder, is shown', (t) => {
  const p = project(t);
  rmSync(file(p, 'contract'), { recursive: true });
  assert.match(p.no('check'), /v1\.0 was released and its folder is gone/);
  assert.match(p.no('verify'), /folder is gone/);
});

test('7: a version marked released by hand is named until ldgr records it', (t) => {
  const p = project(t);
  p.ok('draft');
  writeFileSync(file(p, 'contract', 'v1.1', 'release.yaml'), 'version: "1.1"\nreleased_on: 2026-01-01\nreleased_by: me\nopen: []\nfiles: {}\n');
  assert.match(p.no('check'), /no record of it/);
  assert.match(p.no('release', 'v1.1', '--by', 'me'), /changed after release/);
  rmSync(file(p, 'contract', 'v1.1', 'release.yaml'));
  assert.match(p.owner('release', 'v1.1', '--by', 'me'), /released v1\.1/);
  assert.equal(p.lines().at(-1).kind, 'release');
  p.ok('check');
});

test('7: untouched placeholders are not released', (t) => {
  const p = project(t, { journey: 'yes' });
  assert.match(p.no('release', 'v1.1', '--by', 'me'), /still the untouched placeholder/);
  const journey = file(p, 'contract', 'v1.1', 'journey.yaml');
  writeFileSync(journey, `# a comment changes nothing\n${readFileSync(journey, 'utf8')}`);
  assert.match(p.no('release', 'v1.1', '--by', 'me'), /placeholder/);
  fillDraft(p.dir);
  p.owner('release', 'v1.1', '--by', 'me');
  p.ok('check');
});

// ---------- 8, 9. blank evidence, and ids that do not exist ----------

test('8: blank evidence completes nothing, typed or handed to the writer', (t) => {
  const p = project(t);
  p.task();
  work(p);
  for (const e of [' : ', 'test: ', ' :x', ':', 'test:\t']) assert.equal(p.call(['done', 'T1', '--who', 'ana', '--evidence', e]).code, 2, JSON.stringify(e));
  for (const evidence of [[{ type: ' ', ref: ' ' }], [{ type: 'test', ref: '  ' }]]) {
    assert.match(append(openProject(p.dir), { kind: 'done', who: 'ana', task: 'T1', text: 'x', evidence }).why, /^no-evidence/);
  }
  p.ok('done', 'T1', '--who', 'ana', '--evidence', ' test : a.test.js ');
  assert.deepEqual(p.lines().at(-1).evidence, [{ type: 'test', ref: 'a.test.js' }]);
});

test('9: a note names a real task, and words a language object inherits are only words', (t) => {
  const p = project(t);
  p.task();
  assert.match(p.no('note', 'T999', 'lost'), /unknown-task/);
  for (const name of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
    assert.match(p.no('task', 'x', '--accept', 'y', '--needs', name), /unknown-need/, name);
    for (const args of [['brief', name], ['start', name], ['note', name, 'x'], [name], ['module', 'on', name]]) {
      const out = p.no(...args);
      assert.match(out, /^refused:/, `${args.join(' ')}: ${out}`);
      noTrace(out);
      assert.doesNotMatch(out, /unexpected error/, `${args.join(' ')}: ${out}`);
    }
  }
  p.ok('brief', 'T1');
  p.ok('check');
});

test('whoever reported it done is one of those who did the work', (t) => {
  const p = project(t);
  p.task();
  work(p, 'T1', 'ana');
  assert.match(p.no('done', 'T1', '--who', 'bo', '--evidence', 'test:x'), /not-owner/);
  p.ok('handoff', 'T1', '--did', 'half of it', '--next', 'bo takes it', '--who', 'ana');
  p.ok('start', 'T1', '--who', 'bo');
  p.ok('done', 'T1', '--who', 'bo', '--evidence', 'test:x');
  assert.match(p.no('verdict', 'T1', '--result', 'pass', '--who', 'bo', '--evidence', 'test:x'), /self-verdict/);
});

test('a dead lock is left alone while another process is reclaiming it', (t) => {
  const p = project(t);
  p.task();
  const dead = spawnSync(process.execPath, ['-e', '']).pid;
  writeFileSync(`${p.ledger}.lock`, `${dead}\n`);
  writeFileSync(`${p.ledger}.lock.reclaim`, `${process.pid}\n`);      // a reclaimer that is still at work
  const r = p.call(['note', 'T1', 'x'], { env: { LDGR_LOCK_WAIT_MS: '400' } });
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /locked by process/);
  assert.equal(readFileSync(`${p.ledger}.lock`, 'utf8'), `${dead}\n`);
});

// ---------- minor: plain words for every failure ----------

test('a port in use, a read-only ledger and an absurd time are refused in plain words', async (t) => {
  const p = project(t, { runs: 'jobs' });
  const taken = createServer();
  await new Promise((r) => taken.listen(0, '127.0.0.1', r));
  t.after(() => taken.close());
  const s = p.call(['serve', '--port', String(taken.address().port)], { timeout: 20000 });
  assert.equal(s.code, 1, s.out);
  assert.match(s.out, /refused: port \d+ is in use\n {2}fix: /);
  noTrace(s.out);
  for (const eta of ['+999999999999999d', '+99999999d']) {
    const out = p.no('run', '--what', 'x', '--eta', eta);
    assert.match(out, /not a time/);
    noTrace(out);
  }
  if (!nonRoot) return;
  chmodSync(file(p), 0o500);
  const r = p.call(['run', '--what', 'x']);
  chmodSync(file(p), 0o700);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /refused: cannot \w+ .*EACCES/);
  noTrace(r.out);
});

test('a link to nothing or an empty entry in a contract is named, not a crash', (t) => {
  const p = project(t, { journey: 'yes' });
  fillDraft(p.dir);
  const draft = file(p, 'contract', 'v1.1');
  symlinkSync(join(p.dir, 'nowhere'), join(draft, 'gone.yaml'));
  let out = p.no('release', 'v1.1', '--by', 'me');
  assert.match(out, /gone\.yaml is a link to nothing/);
  noTrace(out);
  rmSync(join(draft, 'gone.yaml'));
  const journey = join(draft, 'journey.yaml');
  const good = readFileSync(journey, 'utf8');
  writeFileSync(journey, `${good.split('domains:')[0]}domains:\n  -\n`);
  out = p.no('release', 'v1.1', '--by', 'me');
  assert.match(out, /domains is a list, each entry with an id/);
  noTrace(out);
  writeFileSync(journey, good);
  p.owner('release', 'v1.1', '--by', 'me');
  // Released by an older kit or by hand: a reader copes, and check says what is wrong.
  writeFileSync(journey, `${good.split('domains:')[0]}domains:\n  -\n`);
  symlinkSync(join(p.dir, 'nowhere'), join(draft, 'gone.yaml'));
  for (const args of [['check'], ['view'], ['ready'], ['task', 'x', '--accept', 'y']]) noTrace(p.call(args).out);
  assert.equal(see(p).chain.ok, true);
  assert.match(p.no('check'), /gone\.yaml|changed after release/);
});

test('a tiny cost is never shown as zero, and control characters never reach the terminal', async (t) => {
  const p = project(t, { runs: 'paid-models,agents' });
  p.task('colour \u001b[31mred\u001b[0m and a bell \u0007');
  p.ok('cost', '--usd', '0.0000004', '--task', 'T1');
  assert.equal(see(p).modules.spend.total, 0.0000004);
  assert.match(p.ok('brief', 'T1'), /spend {4}\$4e-7/);
  for (const args of [['brief', 'T1'], ['ready'], ['go']]) assert.doesNotMatch(p.ok(...args), /[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/, args[0]);
  const { money } = await import('../console/lib.js');
  assert.equal(money(0.0000004), '$4e-7');
  assert.equal(money(0), '$0.00');
});

test('printed commands survive a folder name with spaces and quotes', (t) => {
  const dir = join(tmp(t), "it's my $HOME `true` project"), env = installed(t);
  const r = run(['init', '--project', dir, '--yes', '--runs', 'people'], { env });
  assert.equal(r.code, 0, r.out);
  const listed = [...r.out.matchAll(new RegExp(`^ {2}(cd .+|${RUN} .+)$`, 'gm'))].map((m) => m[1]).filter((c) => !c.endsWith(' serve'));
  const next = [/own terminal: (cd .+ key)$/.exec(r.out.trimEnd())[1], ...listed];
  assert.ok(next.length >= 3 && next[0].startsWith('cd '));
  // The first of them is the person's, so it is typed at a terminal: it sets the owner key.
  assert.match(next[0], /^cd .*ldgr\.mjs key$/);
  const sh = spawnSync('sh', ['-c', ['set -e', ...next].join('\n')], { encoding: 'utf8', env: { ...process.env, ...env, ...atTerminal([PASS, PASS]) } });
  assert.equal(sh.status, 0, `${next.join('\n')}\n${sh.stdout}${sh.stderr}`);
});

test('the command works through a link on the PATH, and add is in help', (t) => {
  const p = project(t);
  const bin = tmp(t);
  symlinkSync(CLI, join(bin, 'ldgr'));
  const r = spawnSync('ldgr', ['check', '--project', p.dir], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${join(process.execPath, '..')}:${process.env.PATH}` } });
  assert.equal(r.status, 0, `${r.stdout}${r.stderr}${r.error ?? ''}`);
  assert.match(r.stdout, /head pin holds/);
  assert.match(p.ok('help', 'all'), /^ {2}add /m);
});

test('12: the reference says what git does to a ledger', () => {
  const readme = readFileSync(join(KIT, 'docs', 'reference.md'), 'utf8');
  assert.match(readme, /git checkout.*git restore[\s\S]*roll the ledger back together with its pin/);
  assert.match(readme, /cannot be merged/);
  assert.doesNotMatch(readme, /^npm link/m);
});
