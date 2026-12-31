// The kit as a whole: it needs nothing installed, holds nothing private, and
// the finished example and the written instructions are true.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { view } from '../core/view.mjs';
import { MODULES, openProject, verify } from '../core/store.mjs';
import { KIT, run, tmp } from './helpers.mjs';

test('the package and command are named ldgr', () => {
  const pkg = JSON.parse(readFileSync(join(KIT, 'package.json'), 'utf8'));
  assert.equal(pkg.name, 'ldgr');
  assert.deepEqual(pkg.bin, { ldgr: 'dist/ldgr.mjs' });
  assert.equal(pkg.dependencies, undefined, 'the built tool needs nothing installed');
});

test('the kit holds no credential, model price or absolute path', () => {
  // The words are put together here so this file does not match itself.
  const banned = [['/ho', 'me/'], ['/Us', 'ers/'], ['sk-', 'ant-'], ['vlt', '_[0-9A-Za-z]'], ['wrks', 'pc_'], ['ANTHROPIC', '_API_KEY'],
    ['claude-(haiku|sonnet', '|opus)-\\d'], ['USD per ', '1M']].map((p) => new RegExp(p.join(''), 'i'));
  // What git would publish: its own files and new ones, but not a person's ignored notes. Without git, everything.
  const git = spawnSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: KIT, encoding: 'utf8' });
  const files = (git.status === 0 && git.stdout ? git.stdout.split('\n').filter(Boolean) : readdirSync(KIT, { recursive: true }).map(String))
    .filter((f) => !/^(node_modules|\.git)(\/|$)/.test(f) && existsSync(join(KIT, f)) && statSync(join(KIT, f)).isFile());
  assert.ok(files.length > 30);
  const hits = [];
  for (const f of files) {
    if (f === '.env.example' || f === '.env') continue;                         // the next test reads the example; .env is never committed
    if (f.startsWith(join('test', 'console'))) continue;                        // the console's own tests name what they forbid
    const body = readFileSync(join(KIT, f), 'utf8');
    for (const re of banned) if (re.test(body)) hits.push(`${f}: ${re}`);
    if (body.includes(KIT)) hits.push(`${f}: the kit's own path`);
  }
  assert.deepEqual(hits, []);
});

test('the example environment names keys and holds no values, and a real one can never be committed', () => {
  const lines = readFileSync(join(KIT, '.env.example'), 'utf8').split('\n').filter((l) => l.trim() && !l.startsWith('#'));
  assert.ok(lines.length > 5);
  for (const l of lines) assert.match(l, /^[A-Z][A-Z0-9_]*=$/, `${l.split('=')[0]} must have no value`);
  const ignore = readFileSync(join(KIT, '.gitignore'), 'utf8').split('\n');
  for (const rule of ['.env', '.env.*', '!.env.example']) assert.ok(ignore.includes(rule), rule);
  assert.ok(!ignore.some((l) => /^\/?dist/.test(l)), 'dist/ is what projects install');
});

test('every module file is listed, and every one listed is a file', () => {
  const ids = readdirSync(join(KIT, 'modules')).filter((f) => f !== 'index.mjs').map((f) => f.replace('.mjs', ''));
  assert.deepEqual(MODULES.map((m) => m.id), ids.sort());
});

test('the finished example has every module on, with something in each, and its contract intact', () => {
  const p = openProject(join(KIT, 'examples', 'fixit'));
  const v = view(p);
  assert.equal(v.chain.ok, true, v.chain.error);
  assert.deepEqual(verify(p), []);
  assert.deepEqual(v.modules_on, MODULES.map((m) => m.id));
  const m = v.modules;
  assert.deepEqual(m.recheck.changed, ['T1']);
  assert.ok(m.spend.total > 0 && m.spend.reserved > 0 && m.spend.by_wave.length && m.spend.by_vendor.length > 1 && m.spend.series.length > 1);
  assert.ok(m.runs.running.length >= 2 && m.runs.recent.some((r) => r.state === 'failed'));
  assert.ok(m.knowledge.lessons.some((l) => l.superseded) && m.knowledge.assumptions.length > 1 && m.knowledge.patterns[0].count >= 3);
  assert.ok(m.sources.total >= 3);
  assert.ok(m.standards.goals.some((g) => g.now) && m.standards.goals.some((g) => !g.now) && m.standards.approach.unknown.length && m.standards.practices.some((p) => p.judged && p.first < p.judged) && m.standards.practices.some((p) => p.from));
  // What it is built on: a part of each state, an earlier pick, a yes, a pick with no yes, a principle, a broken practice, an exception.
  const s = m.standards, parts = s.parts;
  for (const state of ['chosen', 'none', 'open']) assert.ok(parts.some((x) => x.state === state), state);
  assert.ok(parts.some((x) => x.earlier.length) && parts.some((x) => x.approved) && parts.some((x) => x.state === 'chosen' && !x.approved) && parts.some((x) => x.from) && parts.some((x) => x.sources.length));
  assert.ok(s.approach.principles.length && s.goals.some((g) => g.evidence.length && g.by) && s.practices.some((x) => x.broken.length));
  assert.ok(v.failures.some((f) => f.broke.length && f.because) && v.exceptions.length && v.decisions.some((d) => d.approves.length) && v.decisions.some((d) => d.over.length));
  assert.ok(![...s.goals, ...s.practices, ...v.decisions].some((r) => r.proposed && !r.superseded), 'no proposal is left waiting, or standards could not be switched off');
  assert.equal(s.lock, null);
  // A small stack with everything joined to it: each tool has its practices and a saved source.
  assert.deepEqual(parts.map((x) => [x.area, x.state, x.pick, Boolean(x.approved)]), [['database', 'chosen', 'Postgres', true], ['maps', 'chosen', 'OpenStreetMap', true],
    ['money', 'chosen', 'Stripe', false], ['sms', 'open', null, false], ['ui', 'none', null, false]]);
  for (const x of parts.filter((y) => y.state === 'chosen')) assert.ok(x.practices.length && x.sources.includes(x.evidence[0].ref) && x.tasks.length && x.goals.length, `${x.area} is joined to its practices, source, work and goal`);
  assert.ok(v.waves.some((w) => w.gate === 'started') && v.tasks.some((x) => x.parts.some((y) => !y.current)) && v.tasks.some((x) => x.label === 'Failed, set aside'));
  assert.ok(m.sources.items.some((x) => x.note) && m.knowledge.lessons.some((l) => l.replaced_by));
  assert.ok(m.journey.stages.length === 4 && m.journey.people.personas.length);
  for (const status of ['passed', 'completed', 'blocked', 'in_progress', 'ready', 'waiting', 'retry', 'dropped']) assert.ok(v.tasks.some((x) => x.status === status), status);
  assert.ok(v.waves.some((w) => w.status === 'closed') && v.decisions.some((d) => d.superseded) && v.rules.warnings.some((w) => w.ready));
});

test('the example can be written again from its script', (t) => {
  const dir = join(tmp(t), 'fixit');
  cpSync(join(KIT, 'examples', 'fixit'), dir, { recursive: true });
  const r = spawnSync(process.execPath, [join(KIT, 'examples', 'fixit', 'make-ledger.mjs'), '--fresh', '--project', dir], { encoding: 'utf8' });
  assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
  const v = view(openProject(dir));
  assert.equal(v.chain.ok, true, v.chain.error);
  assert.deepEqual(v.modules.recheck.changed, ['T1']);
  assert.ok(v.modules.runs.running.some((x) => x.late) && v.modules.runs.running.some((x) => !x.late));
});

test('the view keeps the shape the console codes against', () => {
  const v = view(openProject(join(KIT, 'examples', 'fixit')));
  const same = (o, names, what) => assert.deepEqual(Object.keys(o).sort(), names.split(' ').sort(), what);
  same(v, 'name run built contract last chain north_star modules_on counts velocity attention next left focus tasks lanes waves decisions exceptions failures feed rules modules owner', 'view');
  same(v.owner, 'fingerprint since who unsigned', 'owner');
  same(v.chain, 'ok lines head error', 'chain');
  same(v.counts, 'passed live awaiting stuck needs_you waves goals ready total says', 'counts');
  same(v.tasks[0], 'id title why status lane tone label detail blocker who wave stage domain capability goal steps acceptance needs validator priority severity blast attempts notes evidence verdict used rerun claim claim_changed usd areas moves practices parts last history', 'task');
  same(v.tasks.find((x) => x.parts.length).parts[0], 'area id pick current', 'task.parts[]');
  same(v.tasks[0].history[0], 'ts kind who text evidence', 'history');
  same(v.waves[0], 'id title goal status tasks passed budget usd areas moves practices gate waits', 'wave');
  same(v.decisions[0], 'id ts who text evidence rule mode areas superseded pick over from proposed approves approved replaces replaced_by signed', 'decision');
  same(v.exceptions[0], 'id task rule text who ts evidence signed', 'exception');
  const explained = v.failures.find((f) => f.because);
  same(explained, 'id task ts who text unmet broke evidence because', 'failure');
  same(explained.because, 'id ts who text cause resolution', 'failure.because');
  same(v.feed[0], 'id ts kind who text task', 'feed');
  same(v.attention[0], 'type tone why href id you', 'attention');
  same(v.rules, 'five day_one ready_after enforced warnings', 'rules');
  same(v.rules.warnings[0], 'rule count tasks text fix ready cite', 'warning');
  const m = v.modules;
  same(m.recheck, 'total matched changed checked says', 'recheck');
  same(m.spend, 'total guard reserved left day tokens uncosted says uncosted_tasks by_wave by_model by_price by_task by_vendor series', 'spend');
  same(m.runs.running[0], 'id what where task started est_end late collect', 'running');
  same(m.runs.recent[0], 'id what task state started ended', 'recent');
  same(m.knowledge.lessons[0], 'id ts text pattern scope superseded replaced_by', 'lesson');
  same(m.knowledge.assumptions[0], 'id ts text scope superseded replaced_by', 'assumption');
  same(m.sources.items[0], 'ts url hash task note', 'source');
  same(m.standards, 'goals approach practices parts stage lock', 'standards');
  same(m.standards.goals[0], 'id text measure target now measured evidence by met superseded proposed replaces replaced_by', 'goal');
  same(m.standards.approach, 'text tests confidence unknown principles ts who', 'approach');
  same(m.standards.practices[0], 'id text check area basis from judged first broken superseded proposed replaces replaced_by', 'practice');
  same(m.standards.parts[0], 'area state id pick why over evidence who ts from approved proposed earlier goals practices tasks waves waits sources', 'part');
  same(m.journey.stages[0].domains[0].capabilities[0], 'id name definition tier entities goals tasks total passed active stories', 'capability');
  same(m.journey.people, 'personas outcomes moments', 'people');
  assert.ok(v.feed.length <= 200 && v.feed.every((x, i) => i === 0 || Date.parse(v.feed[i - 1].ts) >= Date.parse(x.ts)), 'newest first');
});

test('the commands written in README.md and AGENTS.md exist', () => {
  const help = run(['help', 'all', '--project', join(KIT, 'examples', 'fixit')]).out;
  const known = new Set([...help.matchAll(/^ {2}([a-z][a-z-]*)/gm)].map((m) => m[1]).concat(['help', 'add', 'readme', 'release', 'verify', 'versions']));
  for (const doc of ['README.md', 'AGENTS.md']) {
    const text = readFileSync(join(KIT, doc), 'utf8');
    const used = [...text.matchAll(/(?:^|`)(?:node bin\/ldgr\.mjs|ldgr) ([a-z][a-z-]*)/gm)].map((m) => m[1]);
    assert.ok(used.length > 3, doc);
    for (const verb of used) assert.ok(known.has(verb), `${doc}: ldgr ${verb}`);
  }
});
