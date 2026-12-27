// The kit as a whole: it needs nothing installed, holds nothing private, and
// the finished example and the written instructions are true.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, readFileSync, readdirSync, statSync } from 'node:fs';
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
  const files = readdirSync(KIT, { recursive: true }).map(String).filter((f) => !/^(node_modules|\.git)(\/|$)/.test(f) && statSync(join(KIT, f)).isFile());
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
  assert.ok(m.sessions.handoff);
  assert.deepEqual(m.recheck.changed, ['T1']);
  assert.ok(m.spend.total > 0 && m.spend.reserved > 0 && m.spend.by_wave.length && m.spend.by_vendor.length > 1 && m.spend.series.length > 1);
  assert.ok(m.runs.running.length >= 2 && m.runs.recent.some((r) => r.state === 'failed') && m.runs.recent.some((r) => r.usd > 0));
  assert.ok(m.knowledge.lessons.some((l) => l.superseded) && m.knowledge.assumptions.length > 1 && m.knowledge.patterns[0].count >= 3);
  assert.ok(m.sources.total >= 3);
  assert.ok(m.standards.goals.some((g) => g.now) && m.standards.goals.some((g) => !g.now) && m.standards.approach.unknown.length && m.standards.practices.some((p) => p.judged && p.first < p.judged) && m.standards.practices.some((p) => p.from));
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
  same(v, 'name built contract last chain north_star modules_on counts velocity attention next focus tasks lanes waves decisions feed rules modules', 'view');
  same(v.chain, 'ok lines head error', 'chain');
  same(v.counts, 'passed live needs_you ready total', 'counts');
  same(v.tasks[0], 'id title why status lane tone label detail who wave stage domain capability goal steps acceptance needs validator priority severity blast attempts notes evidence verdict rerun claim usd last history', 'task');
  same(v.tasks[0].history[0], 'ts kind who text evidence', 'history');
  same(v.waves[0], 'id title goal status tasks passed budget usd', 'wave');
  same(v.decisions[0], 'id ts who text evidence rule mode areas superseded', 'decision');
  same(v.feed[0], 'id ts kind who text task', 'feed');
  same(v.attention[0], 'tone why href id', 'attention');
  same(v.rules, 'five day_one ready_after enforced warnings', 'rules');
  same(v.rules.warnings[0], 'rule count tasks text fix ready', 'warning');
  const m = v.modules;
  same(m.sessions.handoff, 'ts who task did next why blocked', 'handoff');
  same(m.recheck, 'total matched changed checked', 'recheck');
  same(m.spend, 'total guard reserved day by_wave by_vendor series', 'spend');
  same(m.runs.running[0], 'id what where task started est_end late collect', 'running');
  same(m.runs.recent[0], 'id what where task state started ended usd', 'recent');
  same(m.knowledge.lessons[0], 'id ts text pattern scope superseded', 'lesson');
  same(m.knowledge.assumptions[0], 'id ts text scope superseded', 'assumption');
  same(m.sources.items[0], 'ts url hash task', 'source');
  same(m.standards.goals[0], 'id text measure target now measured superseded proposed replaces', 'goal');
  same(m.standards.approach, 'text tests confidence unknown ts who', 'approach');
  same(m.standards.practices[0], 'id text check area basis from judged first superseded proposed replaces', 'practice');
  same(m.journey.stages[0].domains[0].capabilities[0], 'id name definition tier entities goals tasks passed active stories', 'capability');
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
