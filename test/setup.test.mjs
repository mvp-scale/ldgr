// Setting up: the answer sets give exactly the mapped modules, nothing existing is overwritten, a shell with no terminal never hangs,
// the Claude settings are merged and not replaced, modules switch on and off, and the guard stops direct writes.
import { ledgerIn } from './folder.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { QUESTIONS, collect, modulesFor } from '../core/setup.mjs';
import { view } from '../core/view.mjs';
import { openProject } from '../core/store.mjs';
import { project, run, tmp, PASS, RUN, atTerminal } from './helpers.mjs';

const config = (dir) => readFileSync(join(ledgerIn(dir), 'config.yaml'), 'utf8');
const modulesOf = (dir) => view(openProject(dir)).modules_on;
const ALL = ['foundation', 'journey', 'knowledge', 'recheck', 'reports', 'runs', 'sessions', 'sources', 'spend', 'standards', 'watch'];

test('there are at most seven questions, each one plain line', () => {
  assert.ok(QUESTIONS.length <= 7);
  for (const q of QUESTIONS) assert.ok(q.ask && !q.ask.includes('\n'), q.id);
});

const SETS = [
  ['people only', ['--runs', 'people', '--recheck', 'no'], []],
  ['people with the default recheck', ['--runs', 'people'], ['recheck']],
  ['agents', ['--runs', 'agents', '--recheck', 'no'], ['foundation', 'knowledge', 'reports', 'sessions', 'standards', 'watch']],
  ['jobs and paid models', ['--runs', 'jobs,paid-models', '--recheck', 'no'], ['runs', 'spend']],
  ['everything', ['--runs', 'people,agents,jobs,paid-models', '--budget', '25', '--recheck', 'yes', '--research', 'yes', '--journey', 'yes'], ALL],
];
for (const [name, flags, want] of SETS) {
  test(`init for ${name} gives exactly the mapped modules, from flags and from an answers file`, (t) => {
    const base = tmp(t);
    const flagged = join(base, 'a');
    const r = run(['init', '--project', flagged, '--yes', ...flags]);
    assert.equal(r.code, 0, r.out);
    assert.deepEqual(modulesOf(flagged), want);
    for (const id of want) assert.match(r.out, new RegExp(`${id} +because \\w+ = [\\w-]+`));
    assert.match(r.out, new RegExp(`Next:\\n {2}cd [^\\n]+\\n( {2}${RUN} [^\\n]+\\n){3}`));

    const answers = join(base, 'answers.yaml');
    writeFileSync(answers, flags.reduce((out, x, i) => (x.startsWith('--') ? `${out}${x.slice(2)}: ${flags[i + 1]}\n` : out), ''));
    const filed = join(base, 'b');
    const again = run(['init', '--project', filed, '--answers', answers]);
    assert.equal(again.code, 0, again.out);
    assert.deepEqual(modulesOf(filed), want);
    assert.equal(run(['check', '--project', filed]).code, 0);
  });
}

test('the terminal questions: defaults on enter, the budget and Claude questions only when they apply, a bad answer asked again', async () => {
  const asked = [];
  const typed = (list) => async (q) => { asked.push(q); return list.shift() ?? ''; };
  const plain = await collect({}, { root: '/x/my-proj', hasClaude: false }, typed([]));
  assert.deepEqual(plain, { name: 'my-proj', runs: ['agents'], recheck: 'yes', research: 'no', journey: 'no' });
  assert.equal(asked.length, 5);
  assert.deepEqual(modulesFor(plain).map((m) => m.id), ['foundation', 'knowledge', 'recheck', 'reports', 'sessions', 'standards', 'watch']);

  asked.length = 0;
  const full = await collect({}, { root: '/x/y', hasClaude: true }, typed(['Named', 'robots', 'paid models', 'lots', '40', 'n', 'y', 'y', 'yes']));
  assert.deepEqual(full, { name: 'Named', runs: ['paid-models'], budget: 40, recheck: 'no', research: 'yes', journey: 'yes', claude: 'yes' });
  assert.equal(asked.length, 9, 'two answers were asked again');
  await assert.rejects(collect({ runs: 'robots' }, { root: '/x', hasClaude: false }), /not one of/);
  await assert.rejects(collect({ colour: 'red' }, { root: '/x', hasClaude: false }), /unknown answer/);
});

test('without a terminal and without answers, init stops with exit 2 and writes nothing', (t) => {
  const dir = join(tmp(t), 'p');
  for (const input of ['', undefined]) {
    const r = run(['init', '--project', dir], { input, timeout: 10000 });
    assert.equal(r.code, 2, r.out);
    assert.match(r.out, /not a terminal[\s\S]*--yes/);
  }
  assert.equal(run(['init', '--project', dir, '--runs', 'agents'], { timeout: 10000 }).code, 2);
  assert.ok(!existsSync(dir));
});

test('a bad answer stops init before anything is written', (t) => {
  const dir = join(tmp(t), 'p');
  for (const flags of [['--runs', 'robots'], ['--runs', 'paid-models', '--budget', '-3'], ['--recheck', 'perhaps'], ['--colour', 'red']]) {
    assert.equal(run(['init', '--project', dir, '--yes', ...flags]).code, 2, flags.join(' '));
  }
  assert.ok(!existsSync(dir));
});

test('--dry-run says what it would create and writes nothing', (t) => {
  const dir = join(tmp(t), 'p');
  const r = run(['init', '--project', dir, '--yes', '--dry-run', '--journey', 'yes']);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /Would create[\s\S]*\.ldgr\/config\.yaml[\s\S]*v1\.1/);
  assert.ok(!existsSync(dir));
});

test('an existing .ledger is never overwritten', (t) => {
  const p = project(t, { old: true });
  p.task();
  const before = [config(p.dir), p.read()];
  const r = run(['init', '--project', p.dir, '--yes', '--runs', 'jobs']);
  assert.equal(r.code, 1);
  assert.match(r.out, /already exists; nothing was changed/);
  assert.deepEqual([config(p.dir), p.read()], before);
});

test('without the journey the released contract holds only the rules; with it, placeholders wait unreleased', (t) => {
  const plain = project(t);
  assert.deepEqual(readdirSync(join(ledgerIn(plain.dir), 'contract')), ['v1.0']);
  assert.deepEqual(readdirSync(join(ledgerIn(plain.dir), 'contract', 'v1.0')).sort(), ['release.yaml', 'rules']);
  assert.deepEqual(readdirSync(join(ledgerIn(plain.dir), 'contract', 'v1.0', 'rules')), ['ledger.yaml']);
  const j = project(t, { journey: 'yes' });
  const draft = join(ledgerIn(j.dir), 'contract', 'v1.1');
  assert.ok(existsSync(join(draft, 'journey.yaml')) && existsSync(join(draft, 'capabilities', 'first-capability.yaml')));
  assert.ok(!existsSync(join(draft, 'release.yaml')));
  assert.ok(!existsSync(join(ledgerIn(j.dir), 'contract', 'v1.0', 'journey.yaml')));
});

const SETTINGS = {
  model: 'something', permissions: { allow: ['Bash(ls:*)'], deny: [] },
  hooks: { PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: './mine.sh' }] }], Stop: [{ hooks: [{ type: 'command', command: 'echo bye' }] }] },
};

function claudeDir(t, settings) {
  const dir = join(tmp(t), 'p');
  mkdirSync(join(dir, '.claude'), { recursive: true });
  if (settings !== undefined) writeFileSync(join(dir, '.claude', 'settings.json'), settings);
  return dir;
}
const settingsOf = (dir) => JSON.parse(readFileSync(join(dir, '.claude', 'settings.json'), 'utf8'));

test('the Claude answer writes a short skill and merges one guard, keeping every existing entry', (t) => {
  const dir = claudeDir(t, JSON.stringify(SETTINGS, null, 4));
  const r = run(['init', '--project', dir, '--yes', '--runs', 'agents', '--recheck', 'no', '--claude', 'yes']);
  assert.equal(r.code, 0, r.out);
  const after = settingsOf(dir);
  assert.deepEqual({ model: after.model, permissions: after.permissions, Stop: after.hooks.Stop[0] }, { model: SETTINGS.model, permissions: SETTINGS.permissions, Stop: SETTINGS.hooks.Stop[0] });
  assert.equal(after.hooks.Stop.length, 2, 'theirs, then the report hook');
  assert.match(after.hooks.Stop[1].hooks[0].command, /report claude-code/);
  assert.deepEqual(after.hooks.PreToolUse[0], SETTINGS.hooks.PreToolUse[0]);
  assert.equal(after.hooks.PreToolUse.length, 3);
  assert.match(after.hooks.PreToolUse[1].hooks[0].command, /report claude-code/);
  assert.equal(after.hooks.PreToolUse[2].hooks[0].command, 'node "$CLAUDE_PROJECT_DIR/.claude/skills/ldgr/guard.mjs"');
  assert.match(readFileSync(join(dir, '.claude', 'settings.json'), 'utf8'), /\n {4}"model"/, 'the file keeps its indentation');
  const skill = readFileSync(join(dir, '.claude', 'skills', 'ldgr', 'SKILL.md'), 'utf8');
  assert.match(skill, /^---\nname: ldgr\n/);
  for (const verb of ['ldgr go', 'handoff', 'lesson', 'assumption']) assert.ok(skill.includes(verb), verb);
  for (const verb of ['verify-all', 'cost --usd', 'has-source', 'run [id]', '--rerun', '--budget', '--capability']) assert.ok(!skill.includes(verb), verb);
  assert.ok(skill.split('\n').length < 60);
});

test('a settings file that is not valid JSON refuses the whole init; no settings file is written fresh', (t) => {
  for (const broken of ['{ "hooks": ', '{"hooks": []}', '[1]', '{"hooks": {"PreToolUse": {}}}']) {
    const dir = claudeDir(t, broken);
    const r = run(['init', '--project', dir, '--yes', '--claude', 'yes']);
    assert.equal(r.code, 1, `${broken}\n${r.out}`);
    assert.match(r.out, /nothing was written/);
    assert.ok(!existsSync(ledgerIn(dir)) && !existsSync(join(dir, '.claude', 'skills')), broken);
    assert.equal(readFileSync(join(dir, '.claude', 'settings.json'), 'utf8'), broken);
  }
  const fresh = claudeDir(t);
  assert.equal(run(['init', '--project', fresh, '--yes', '--claude', 'yes']).code, 0);
  assert.equal(settingsOf(fresh).hooks.PreToolUse.length, 2);
});

test('a skill file of your own is kept; without .claude the question is skipped', (t) => {
  const dir = claudeDir(t);
  mkdirSync(join(dir, '.claude', 'skills', 'ldgr'), { recursive: true });
  writeFileSync(join(dir, '.claude', 'skills', 'ldgr', 'SKILL.md'), 'mine\n');
  const r = run(['init', '--project', dir, '--yes', '--claude', 'yes']);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /kept your \.claude\/skills\/ldgr\/SKILL\.md/);
  assert.equal(readFileSync(join(dir, '.claude', 'skills', 'ldgr', 'SKILL.md'), 'utf8'), 'mine\n');
  const bare = join(tmp(t), 'q');
  const s = run(['init', '--project', bare, '--yes', '--claude', 'yes']);
  assert.match(s.out, /skipped/);
  assert.ok(!existsSync(join(bare, '.claude')));
});

test('module on and off is recorded as a decision, updates an untouched skill and keeps an edited one', (t) => {
  const dir = claudeDir(t);
  assert.equal(run(['init', '--project', dir, '--yes', '--runs', 'people', '--recheck', 'no', '--claude', 'yes']).code, 0);
  const file = join(ledgerIn(dir), 'config.yaml');
  writeFileSync(file, `${config(dir)}# my own comment\n`);
  const skill = join(dir, '.claude', 'skills', 'ldgr', 'SKILL.md');
  const on = run(['module', 'on', 'spend', '--budget', '12', '--project', dir]);
  assert.equal(on.code, 0, on.out);
  assert.match(on.out, /spend is on \(recorded as D1\)[\s\S]*updated/);
  assert.match(config(dir), /budget: 12[\s\S]*# my own comment|# my own comment[\s\S]*budget: 12/);
  assert.match(readFileSync(skill, 'utf8'), /`cost`/);
  assert.match(run(['module', 'on', 'spend', '--project', dir]).out, /already on/);
  writeFileSync(skill, `${readFileSync(skill, 'utf8')}\nmy note\n`);
  // A limit keeps the module on, so the owner takes it away first.
  for (const [words, ...args] of [[[PASS, PASS], 'key'], [[PASS], 'budget', 'none']]) assert.equal(run([...args, '--project', dir], { env: atTerminal(words) }).code, 0, args.join(' '));
  const off = run(['module', 'off', 'spend', '--project', dir]);
  assert.match(off.out, /kept your/);
  assert.match(readFileSync(skill, 'utf8'), /my note/);
  const v = view(openProject(dir));
  assert.deepEqual(v.decisions.map((d) => d.text), ['module spend off', 'spending guard removed', 'module spend on, budget 12']);
  assert.deepEqual(v.modules_on, []);
  assert.equal(run(['module', 'on', 'nonsense', '--project', dir]).code, 1);
  assert.equal(run(['module', 'on', 'spend', '--budget', '-1', '--project', dir]).code, 1);
  assert.match(run(['module', '--project', dir]).out, /off {2}spend/);
});

test('turning the journey on later puts placeholders in a new unreleased version', (t) => {
  const p = project(t);
  assert.match(p.ok('module', 'on', 'journey'), /fill in \.ldgr\/contract\/v1\.1\//);
  assert.ok(existsSync(join(ledgerIn(p.dir), 'contract', 'v1.1', 'journey.yaml')));
  assert.ok(existsSync(join(ledgerIn(p.dir), 'contract', 'v1.1', 'rules', 'ledger.yaml')));
  p.ok('module', 'off', 'journey');
  p.ok('module', 'on', 'journey');
  assert.deepEqual(readdirSync(join(ledgerIn(p.dir), 'contract')).sort(), ['v1.0', 'v1.1']);
});

test('the guard blocks hand edits of the ledger and released contracts, and lets reading and ldgr through', (t) => {
  const dir = claudeDir(t);
  assert.equal(run(['init', '--project', dir, '--yes', '--claude', 'yes', '--journey', 'yes']).code, 0);
  const guard = join(dir, '.claude', 'skills', 'ldgr', 'guard.mjs');
  const verdict = (tool_name, tool_input) => spawnSync(process.execPath, [guard], { input: JSON.stringify({ tool_name, tool_input, cwd: dir }), encoding: 'utf8' }).status;
  const blocked = [
    ['Edit', { file_path: join(ledgerIn(dir), 'ledger.jsonl') }], ['Write', { file_path: '.ledger/ledger.jsonl.head' }],
    ['Write', { file_path: join(ledgerIn(dir), 'contract', 'v1.0', 'rules', 'ledger.yaml') }],
    ['Bash', { command: 'echo x >> .ledger/ledger.jsonl' }], ['Bash', { command: 'rm -rf .ledger' }], ['Bash', { command: "sed -i 's/a/b/' .ledger/ledger.jsonl" }],
    ['Bash', { command: 'cd .ledger && truncate -s 0 ledger.jsonl' }], ['Bash', { command: 'cat x | tee .ledger/ledger.jsonl' }], ['Bash', { command: 'git checkout -- .ledger/ledger.jsonl' }],
  ];
  const allowed = [
    ['Edit', { file_path: join(dir, 'src', 'app.js') }], ['Edit', { file_path: join(ledgerIn(dir), 'config.yaml') }],
    ['Write', { file_path: join(ledgerIn(dir), 'contract', 'v1.1', 'journey.yaml') }],
    ['Bash', { command: 'ldgr note T1 "about ledger.jsonl"' }], ['Bash', { command: 'tail -3 .ledger/ledger.jsonl | wc -l' }], ['Bash', { command: 'git add .ledger && git commit -m x' }],
    ['Bash', { command: 'cp .ledger/ledger.jsonl /tmp/copy.jsonl' }], ['Bash', { command: 'rm build.log' }], ['Read', { file_path: join(ledgerIn(dir), 'ledger.jsonl') }],
  ];
  for (const [tool, input] of blocked) assert.equal(verdict(tool, input), 2, `${tool} ${JSON.stringify(input)}`);
  for (const [tool, input] of allowed) assert.equal(verdict(tool, input), 0, `${tool} ${JSON.stringify(input)}`);
  assert.equal(spawnSync(process.execPath, [guard], { input: 'not json', encoding: 'utf8' }).status, 2);
});
