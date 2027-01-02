// Plugins: a file a project puts in .ldgr/plugins/<kind>/<name>.yaml is in force on the next command, with nothing else typed. A core
// name takes that one's place, a new name stands beside the core ones, a file that is not sound is passed over, and LDGR writes nothing there.
import { ledgerIn } from './folder.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { KIT, atTerminal, project, tmp } from './helpers.mjs';

const FIX = 'use_when: it broke\nsteps:\n  - our own first step\n  - our own second step\nproof: our own proof\n';
const WRITE = 'use_when: words are wanted\nsteps:\n  - draft it\n  - cut it in half\nproof: the page, read aloud\n';
const CAPTAIN = 'use_when: our way\nroles:\n  skipper: {model: strong}\n  deckhand: {model: light}\nflow:\n  - skipper: read wave\n  - skipper: share deckhand\n  - deckhand: do task\n';

const plugin = (p, file = '') => join(ledgerIn(p.dir), 'plugins', file);
const write = (path, text) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
const put = (p, file, text) => write(plugin(p, file), text);
const card = (p, id) => p.lines().find((l) => l.kind === 'task' && l.task === id);
const task = (p, ...rest) => p.ok('task', ...(rest.includes('--workflow') ? [] : ['Do it']), '--accept', 'it works', ...rest);

/** A released version holding these pattern files. */
function release(p, files) {
  p.ok('draft');
  for (const [name, text] of Object.entries(files)) write(join(ledgerIn(p.dir), 'contract', 'v1.1', 'patterns', name), text);
  p.key();
  assert.equal(p.call(['release', 'v1.1', '--by', 'owner'], { env: atTerminal() }).code, 0);
}

test('a sound skill file by a core name gives the task its steps and proof, and brief says it is yours', (t) => {
  const p = project(t);
  put(p, 'skills/fix.yaml', FIX);
  task(p, '--skill', 'fix');
  assert.deepEqual(card(p, 'T1').steps, ['our own first step', 'our own second step']);
  const said = p.ok('brief', 'T1');
  assert.match(said, /^skills {3}fix \(yours\)$/m);
  assert.match(said, /^proof {4}our own proof$/m);
});

test('a skill file by a new name stands beside the core ones', (t) => {
  const p = project(t);
  put(p, 'skills/write.yaml', WRITE);
  task(p, '--skill', 'write');
  assert.deepEqual(card(p, 'T1').steps, ['draft it', 'cut it in half']);
  task(p, '--skill', 'build');
  assert.match(p.ok('brief', 'T1'), /^skills {3}write \(yours\)$/m);
  assert.match(p.ok('brief', 'T2'), /^skills {3}build \(core\)$/m);
  assert.match(p.no('task', 'Typo', '--accept', 'it works', '--skill', 'biuld'), /skills here: build, fix, research, review, write\b/);
  assert.match(p.ok('ready'), /T1 .* · write/);
});

test('a team file by a core name: brief says yours and shows its roles, and the start records it as yours', (t) => {
  const p = project(t);
  task(p);
  assert.match(p.ok('brief', 'T1', '--team', 'captain'), /^team {5}captain \(core\)$/m);
  put(p, 'teams/captain.yaml', CAPTAIN);
  const said = p.ok('brief', 'T1', '--team', 'captain');
  assert.match(said, /^team {5}captain \(yours\)$/m);
  assert.match(said, /^ +skipper +opus/m);
  assert.match(said, /^ +deckhand +haiku/m);
  p.ok('start', 'T1', '--who', 'deckhand-1', '--team', 'captain');
  const line = p.lines().findLast((l) => l.kind === 'start');
  assert.deepEqual([line.team, line.from, line.ldgr], ['captain', 'yours', undefined]);
  assert.equal(line.contract, undefined, 'the file is no part of a contract');
});

test('a tool file of a core name that holds only run: gives core\'s words with this command', (t) => {
  const p = project(t, { recheck: 'yes' });
  p.file('t.mjs', "console.log(JSON.stringify({ ok: false }));\nprocess.exit(1);\n");
  put(p, 'tools/unit-tests.yaml', 'run: node t.mjs\n');
  put(p, 'skills/tested.yaml', 'use_when: a test\nsteps:\n  - one\nproof: a test\ntool: unit-tests\n');
  task(p, '--skill', 'tested');
  assert.equal(card(p, 'T1').rerun, 'node t.mjs');
  assert.doesNotMatch(p.ok('brief', 'T1'), /has no command/);
});

test('workflows and workers are read from the folder too', (t) => {
  const p = project(t);
  put(p, 'skills/write.yaml', WRITE);
  put(p, 'workflows/two-pages.yaml', 'use_when: two pages\ntasks:\n  - title: First page\n    accept: it reads\n    skill: write\n  - title: Second page\n    accept: it reads\n');
  put(p, 'workers/claude-code.yaml', 'share: none\nmodels:\n  light: tiny\n  standard: middle\n  strong: big\n  top: biggest\n');
  task(p, '--workflow', 'two-pages');
  assert.deepEqual([card(p, 'T1').title, card(p, 'T2').title], ['First page', 'Second page']);
  assert.deepEqual(card(p, 'T1').steps, ['draft it', 'cut it in half']);
  assert.match(p.ok('brief', 'T1', '--team', 'captain'), /big[^]*tell worker what you read/);
});

test('the file is used on the next command, and core again once it is removed', (t) => {
  const p = project(t);
  task(p, '--skill', 'fix');
  assert.match(p.ok('brief', 'T1'), /^skills {3}fix$/m, 'no folder, nothing marked');
  put(p, 'skills/fix.yaml', FIX);
  assert.match(p.ok('brief', 'T1'), /^proof {4}our own proof$/m);
  rmSync(plugin(p, 'skills/fix.yaml'));
  const said = p.ok('brief', 'T1');
  assert.match(said, /^skills {3}fix \(core\)$/m);
  assert.doesNotMatch(said, /our own proof/);
});

const UNSOUND = {
  'a wrong field': `${FIX}colour: red\n`,
  'a field that is not there': 'use_when: a test\nsteps:\n  - one\n',
  'no YAML': 'steps: [\n',
  'an alias to nothing': 'use_when: *nowhere\n',
  'nothing at all': '',
  'over 30 lines': `${FIX}${'# more\n'.repeat(27)}`,
  'a tool that is not there': `${FIX}tool: nosuch\n`,
};

for (const [what, text] of Object.entries(UNSOUND)) {
  test(`a file with ${what} is passed over: core is used, and nothing is refused`, (t) => {
    const p = project(t);
    put(p, 'skills/fix.yaml', text);
    task(p, '--skill', 'fix');
    assert.equal(card(p, 'T1').steps[0], 'a check that fails because of the fault');
    assert.match(p.ok('brief', 'T1'), /^skills {3}fix \(core\)$/m);
    p.ok('go');
    p.ok('view');
    p.ok('start', 'T1', '--who', 'worker-1');
    assert.equal(readFileSync(plugin(p, 'skills/fix.yaml'), 'utf8'), text);
  });
}

test('what cannot be read as a file is passed over too', (t) => {
  const p = project(t);
  mkdirSync(plugin(p, 'skills/fix.yaml'), { recursive: true });
  write(plugin(p, 'teams'), 'a file where a folder belongs\n');
  put(p, 'skills/build.yaml', FIX);
  chmodSync(plugin(p, 'skills/build.yaml'), 0);
  symlinkSync('nowhere.yaml', plugin(p, 'skills/review.yaml'));
  task(p, '--skill', 'fix');
  p.ok('brief', 'T1', '--team', 'captain');
  p.ok('go');
});

// A file is judged by its size before it is read, then by its lines before YAML sees it: what is far too big costs no command anything.
const LONG_LINE = `${FIX}# ${'x'.repeat(20000)}\n`;
const HUGE = {
  'one line of 20000 characters': () => LONG_LINE,
  '100000 keys': () => Array.from({ length: 100000 }, (_, i) => `k${i}: v\n`).join(''),
  'a list of 32 MB': () => '- a\n'.repeat(8000000),
};
for (const [what, text] of Object.entries(HUGE)) {
  test(`a plugin of ${what} is passed over, and no command waits for it`, (t) => {
    const p = project(t);
    task(p, '--skill', 'fix');
    put(p, 'skills/fix.yaml', text());
    for (const args of [['go'], ['ready'], ['brief', 'T1']]) {
      const r = p.call(args, { timeout: 20000 });
      assert.equal(r.code, 0, `${args.join(' ')}: ${r.code} ${r.out.slice(0, 300)}`);
      if (args[0] === 'brief') assert.match(r.out, /^skills {3}fix \(core\)$/m);
    }
  });
}

/** Writes this plugin and gives back what check says of it: nothing is refused. */
function checked(p, file, text) {
  put(p, file, text);
  const r = p.call(['check'], { timeout: 20000 });
  assert.equal(r.code, 0, r.out.slice(0, 300));
  return r.out;
}

test('check gives a file that is too big the fault of one that is too long, and nothing is refused', (t) => {
  const p = project(t);
  assert.match(checked(p, 'skills/fix.yaml', LONG_LINE), /plugins\/skills\/fix\.yaml line 1: over 8192 bytes/);
  task(p, '--skill', 'fix');
});

test('a file that is too big, written while the module was off, is passed over once on', (t) => {
  const p = project(t);
  p.ok('module', 'off', 'patterns');
  put(p, 'skills/fix.yaml', LONG_LINE);
  p.ok('module', 'on', 'patterns');
  task(p, '--skill', 'fix');
  assert.equal(card(p, 'T1').steps[0], 'a check that fails because of the fault');
});

// Thirty short lines can still be built to blow up: they are a fault like any other, never a crash.
const BOMBS = {
  'aliases of aliases': ['skills/fix.yaml', `a: &a [${'x,'.repeat(9)}]\nb: &b [${'*a,'.repeat(9)}]\nc: &c [${'*b,'.repeat(9)}]\nd: [${'*c,'.repeat(9)}]\n`],
  'a value that cannot be said as words': ['teams/captain.yaml', CAPTAIN.replace('{model: light}', '{model: light, count: {toString: 1}}')],
  'brackets thousands deep': ['skills/fix.yaml', '['.repeat(8000)],
};
for (const [what, [file, text]] of Object.entries(BOMBS)) {
  test(`a file with ${what} is a fault to check, and passed over`, (t) => {
    const p = project(t);
    assert.match(checked(p, file, text), new RegExp(`plugins/${file.replace('.', '\\.')} line \\d+: `));
    task(p, '--skill', 'fix');
    p.ok('brief', 'T1', '--team', 'captain');
  });
}

test('a key that is a collection prints no warning', (t) => {
  const p = project(t);
  task(p, '--skill', 'fix');
  put(p, 'skills/fix.yaml', `? [a, b]\n: c\n`);
  assert.doesNotMatch(p.ok('brief', 'T1'), /Warning|collection/i);
});

test('a workflow that names a skill whose own file is not sound is passed over with it', (t) => {
  const p = project(t);
  put(p, 'skills/write.yaml', 'use_when: a test\n');
  put(p, 'workflows/release.yaml', 'use_when: ours\ntasks:\n  - title: One\n    accept: it works\n    skill: write\n  - title: Two\n    accept: it works\n');
  task(p, '--workflow', 'release');
  assert.notEqual(card(p, 'T1').title, 'One');
});

test('a released pattern no longer beats core: go names it, core is used, and a plugin comes before core', (t) => {
  const p = project(t);
  task(p, '--skill', 'fix');
  release(p, { 'skills/fix.yaml': FIX.replaceAll('our own', 'released'), 'tools/check.yaml': 'use_when: a test\n' });
  assert.equal(card(p, 'T1').steps[0], 'a check that fails because of the fault');
  assert.match(p.no('task', 'Again', '--accept', 'it works', '--skill', 'fix'), /core fix would stand in\n {2}fix: copy it to \.ldgr\/plugins\/skills\/ \(mkdir -p\)$/m);
  assert.doesNotMatch(p.ok('brief', 'T1'), /released proof/);
  assert.deepEqual(warnedBy(p).map(([why]) => why), ['skills/fix', 'tools/check'].map((name) => `.ldgr/contract/v1.1/patterns/${name}.yaml: not read here`));
  put(p, 'tools/check.yaml', 'use_when: a test\n');
  put(p, 'skills/fix.yaml', `${FIX}tool: check\n`);
  assert.match(p.ok('brief', 'T1').replace(/\n {9}/g, ' '), /^proof {4}our own proof$[^]*check has no command/m);
  put(p, 'teams/captain.yaml', CAPTAIN);
  assert.match(p.ok('brief', 'T1', '--team', 'captain'), /^team {5}captain \(yours\)$/m);
});

test('with the patterns module off, nothing is read', (t) => {
  const p = project(t);
  p.ok('module', 'off', 'patterns');
  put(p, 'skills/fix.yaml', FIX);
  task(p, '--skill', 'fix');
  assert.deepEqual(card(p, 'T1').steps ?? [], []);
  const said = p.ok('brief', 'T1');
  assert.match(said, /^skills {3}fix$/m);
  assert.doesNotMatch(said, /our own/);
});

test('a link that leads out of the folder is not followed', (t) => {
  const away = tmp(t);
  write(join(away, 'skills/fix.yaml'), FIX);
  for (const link of [
    (p) => { mkdirSync(plugin(p, 'skills'), { recursive: true }); symlinkSync(join(away, 'skills/fix.yaml'), plugin(p, 'skills/fix.yaml')); },
    (p) => { mkdirSync(plugin(p), { recursive: true }); symlinkSync(join(away, 'skills'), plugin(p, 'skills')); },
    (p) => symlinkSync(away, plugin(p)),
  ]) {
    const p = project(t);
    link(p);
    task(p, '--skill', 'fix');
    assert.notEqual(card(p, 'T1').steps[0], 'our own first step');
    assert.match(p.ok('brief', 'T1'), /^skills {3}fix \(core\)$/m);
  }
});

test('a plugins folder in the home is not read', (t) => {
  const p = project(t), home = tmp(t);
  write(join(home, 'plugins/skills/fix.yaml'), FIX);
  const env = { LDGR_HOME: home };
  assert.equal(p.call(['task', 'Do it', '--accept', 'it works', '--skill', 'fix'], { env }).code, 0);
  assert.notEqual(card(p, 'T1').steps[0], 'our own first step');
});

test('LDGR writes, moves and removes nothing under plugins/, and makes no such folder', (t) => {
  const p = project(t);
  task(p, '--skill', 'fix');
  p.ok('go');
  p.ok('upgrade');
  assert.equal(existsSync(plugin(p)), false);
  put(p, 'skills/fix.yaml', FIX);
  put(p, 'skills/broken.yaml', 'rolez: 1\n');
  put(p, 'notes.txt', 'mine\n');
  const all = () => readdirSync(plugin(p), { recursive: true }).map(String).sort()
    .map((n) => { const s = lstatSync(plugin(p, n)); return [n, s.mtimeMs, s.isFile() ? readFileSync(plugin(p, n), 'utf8') : '']; });
  const was = all();
  task(p, '--skill', 'fix');
  for (const args of [['go'], ['ready'], ['brief', 'T2', '--team', 'pod'], ['view'], ['check'], ['upgrade'], ['draft'], ['module', 'off', 'patterns'], ['module', 'on', 'patterns']]) p.ok(...args);
  assert.deepEqual(all(), was);
});

test('with no plugins folder nothing is marked and nothing more is said', (t) => {
  const p = project(t);
  task(p, '--skill', 'fix');
  const said = [p.ok('brief', 'T1'), p.ok('go'), p.ok('view')].join('\n');
  assert.match(said, /^skills {3}fix$/m);
  assert.doesNotMatch(said, /\(yours\)|plugins/);
});

// ---------- the line tells what was used, so a ledger reads the same after a file changes ----------

const OURS = CAPTAIN.replace('our way', 'our other way');
const VERSION = JSON.parse(readFileSync(join(KIT, 'package.json'), 'utf8')).version;
const printOf = (p, file) => createHash('sha256').update(readFileSync(plugin(p, file))).digest('hex').slice(0, 12);
const lastStart = (p) => p.lines().findLast((l) => l.kind === 'start');
const fields = (line) => Object.keys(line).sort();
const PLAIN = ['id', 'kind', 'prev', 'task', 'team', 'text', 'ts', 'who'];
/** `view` with the time it was drawn left out, and the clock stood still, so only what the ledger and the files say can differ. */
const seen = (p) => {
  const stop = "const Real = Date, at = Date.parse('2027-01-02T00:00:00Z'); globalThis.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [at])); } static now() { return at; } };";
  const r = p.call(['view'], { env: { NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(stop)}` } });
  assert.equal(r.code, 0, r.out);
  return JSON.parse(r.stdout);
};

test('a start with your own team records from: yours and the print of its file', (t) => {
  const p = project(t);
  put(p, 'teams/captain.yaml', CAPTAIN);
  put(p, 'teams/ours.yaml', OURS);
  task(p);
  task(p, '--skill', 'fix');
  p.ok('start', 'T1', '--who', 'worker-1', '--team', 'captain');
  assert.deepEqual([lastStart(p).from, lastStart(p).print], ['yours', printOf(p, 'teams/captain.yaml')]);
  assert.match(lastStart(p).print, /^[0-9a-f]{12}$/);
  assert.deepEqual(fields(lastStart(p)), [...PLAIN, 'from', 'print'].sort(), 'no version: a file has none');
  p.ok('start', 'T2', '--who', 'worker-2', '--team', 'ours');
  assert.equal(lastStart(p).print, printOf(p, 'teams/ours.yaml'));
});

test('a start with a core team records what it did: its version, and no print', (t) => {
  const p = project(t);
  put(p, 'teams/ours.yaml', OURS);   // a folder with other files in it changes nothing
  task(p);
  p.ok('start', 'T1', '--who', 'worker-1', '--team', 'captain');
  assert.deepEqual([lastStart(p).from, lastStart(p).ldgr], ['core', VERSION]);
  assert.deepEqual(fields(lastStart(p)), [...PLAIN, 'contract', 'from', 'ldgr'].sort(), 'what it recorded before: nothing new');
});

test('no other line gains a field, and a team of yours records its print, not a version', (t) => {
  const written = (p) => {
    task(p, '--skill', 'fix');
    p.ok('task', '--workflow', 'two-pages', '--accept', 'it works');
    p.ok('start', 'T1', '--who', 'worker-1', '--team', 'captain');
    p.ok('done', 'T1', '--who', 'worker-1', '--evidence', 'test:a');
    p.ok('verdict', 'T1', '--result', 'pass', '--who', 'grader-1', '--evidence', 'test:a');
    return p.lines().map((l) => `${l.kind}: ${fields(l).join(' ')}`);
  };
  const flow = 'use_when: two pages\ntasks:\n  - title: First page\n    accept: it reads\n  - title: Second page\n    accept: it reads\n';
  const bare = project(t), ours = project(t);
  put(bare, 'workflows/two-pages.yaml', flow);
  put(ours, 'workflows/two-pages.yaml', flow);
  put(ours, 'skills/fix.yaml', FIX);
  put(ours, 'teams/captain.yaml', CAPTAIN);
  const [was, now] = [written(bare), written(ours)];
  const other = (rows) => rows.filter((r) => !r.startsWith('start:'));
  // A skill with other steps fills the same field with other words.
  assert.deepEqual(other(now), other(was));
  const print = createHash('sha256').update(CAPTAIN).digest('hex').slice(0, 12);
  assert.deepEqual([lastStart(ours).from, lastStart(ours).contract, lastStart(ours).print], ['yours', undefined, print]);
});

test('a task filed with your skill reads the same once the file is removed, and brief shows the steps from the line', (t) => {
  const p = project(t);
  put(p, 'skills/write.yaml', WRITE);
  task(p, '--skill', 'write');
  const was = seen(p);
  rmSync(plugin(p, 'skills/write.yaml'));
  assert.deepEqual(seen(p), was);
  assert.match(p.ok('brief', 'T1'), /draft it[^]*cut it in half/);
  assert.doesNotMatch(p.read(), /words are wanted|read aloud/, 'only the steps are on the line, not the file\'s words');
});

test('a start typed again in the same team after its file changed is answered as on record', (t) => {
  const p = project(t);
  put(p, 'teams/ours.yaml', OURS);
  task(p);
  const again = () => p.ok('start', 'T1', '--who', 'worker-1', '--team', 'ours');
  again();
  const said = again(), held = p.read();
  assert.match(said, /^already recorded as T1$/m);
  for (const change of [() => put(p, 'teams/ours.yaml', CAPTAIN), () => put(p, 'teams/ours.yaml', 'rolez: 1\n'), () => rmSync(plugin(p, 'teams/ours.yaml'))]) {
    change();
    assert.equal(again(), said);
    assert.equal(p.read(), held);
  }
});

test('a ledger written with plugins gives the same view after each plugin is changed, broken and removed', (t) => {
  const p = project(t, { recheck: 'yes' });
  p.file('t.mjs', 'console.log(JSON.stringify({ ok: true }));\n');
  const files = {
    'tools/unit-tests.yaml': 'run: node t.mjs\n',
    'skills/write.yaml': WRITE,
    'skills/fix.yaml': `${FIX}tool: unit-tests\n`,
    'teams/captain.yaml': CAPTAIN,
    'teams/ours.yaml': OURS,
    'workflows/two-pages.yaml': 'use_when: two pages\ntasks:\n  - title: First page\n    accept: it reads\n    skill: write\n  - title: Second page\n    accept: it reads\n',
    'workers/claude-code.yaml': 'share: none\nmodels:\n  light: tiny\n  standard: middle\n  strong: big\n  top: biggest\n',
  };
  for (const [file, text] of Object.entries(files)) put(p, file, text);
  task(p, '--skill', 'fix');
  p.ok('task', '--workflow', 'two-pages', '--accept', 'it works');
  task(p, '--skill', 'write');
  p.ok('start', 'T1', '--who', 'worker-1', '--team', 'captain');
  p.ok('done', 'T1', '--who', 'worker-1', '--evidence', 'test:a');
  p.ok('verdict', 'T1', '--result', 'pass', '--who', 'grader-1', '--evidence', 'test:a');
  p.ok('start', 'T2', '--who', 'worker-2', '--team', 'ours');
  const was = seen(p), held = p.read();
  const same = (what) => { assert.deepEqual(seen(p), was, what); p.ok('check'); };
  for (const [file, text] of Object.entries(files)) {
    put(p, file, text.replace(/use_when: .*|run: .*|share: none/, (row) => (row === 'share: none' ? 'share: fork' : `${row} --changed`)));
    same(`${file} changed`);
    put(p, file, 'rolez: 1\n');
    same(`${file} broken`);
    rmSync(plugin(p, file));
    same(`${file} removed`);
  }
  assert.equal(p.read(), held, 'reading writes nothing');
});

// ---------- go says what is wrong with a plugin, and carries on ----------

/** What go says of plugins not taken as written: each warned line with the fix under it. */
const faultsOf = (said) => [...said.matchAll(/^warned: (.*)\n {2}fix: (.*)$/gm)].map(([, why, fix]) => [why, fix]);
const warnedBy = (p, ...args) => faultsOf(p.ok('go', ...args));
const NAMES = 'teams|skills|workers|tools|workflows';

const FAULTS = [
  ['is not YAML', 'skills/fix.yaml', 'use_when: it broke\nsteps:\n\t- one\n', /^\.ldgr\/plugins\/skills\/fix\.yaml line 3: not readable YAML; core fix is used$/, /correct the YAML/],
  ['has a wrong shape and a new name', 'skills/mine.yaml', 'use_when: a test\nproof: a test\n', /^\.ldgr\/plugins\/skills\/mine\.yaml line 1: a skill has no steps; it is not used$/, /add steps:/],
  ['names a tool that is not there', 'skills/fix.yaml', `${FIX}tool: nosuch\n`, /^\.ldgr\/plugins\/skills\/fix\.yaml line 6: no tool "nosuch"; core fix is used$/, /tools here: /],
  ['is 31 lines', 'skills/fix.yaml', `${FIX}${'# more\n'.repeat(26)}`, /^\.ldgr\/plugins\/skills\/fix\.yaml line 31: over 30 lines; core fix is used$/, /cut it/],
  ['is 8193 bytes of 5 lines', 'skills/fix.yaml', `a: 1\nb: 1\nc: 1\nd: 1\n#${'x'.repeat(8171)}\n`, /^\.ldgr\/plugins\/skills\/fix\.yaml line 1: over 8192 bytes; core fix is used$/, /cut it/],
  ['has a capital in its name', 'skills/Fix.yaml', FIX, /^\.ldgr\/plugins\/skills\/Fix\.yaml: not a plugin file$/, /^name it skills\/<name>\.yaml, in small letters$/],
  ['ends .yml', 'skills/fix.yml', FIX, /^\.ldgr\/plugins\/skills\/fix\.yml: not a plugin file$/, /^name it skills\/<name>\.yaml, in small letters$/],
  ['ends .yaml.txt', 'skills/fix.yaml.txt', FIX, /^\.ldgr\/plugins\/skills\/fix\.yaml\.txt: not a plugin file$/, /^name it skills\/<name>\.yaml, in small letters$/],
  ['is outside a kind folder', 'fix.yaml', FIX, /^\.ldgr\/plugins\/fix\.yaml: not read here$/, /^move it to \.ldgr\/plugins\/skills\/ \(mkdir -p\)$/],
  ['is a folder too deep', 'patterns/skills/fix.yaml', FIX, /^\.ldgr\/plugins\/patterns\/skills\/fix\.yaml: not read here$/, /^move it to \.ldgr\/plugins\/skills\/ \(mkdir -p\)$/],
  ['is a program', 'modules/x.mjs', 'export default 1;\n', /^\.ldgr\/plugins\/modules\/x\.mjs: a plugin is words: code is not read$/, /.+/],
  ['stands where a folder belongs', 'teams', 'words\n', /^\.ldgr\/plugins\/teams: a file where a folder belongs$/, /.+/],
];

for (const [what, file, text, why, fix] of FAULTS) {
  test(`go names a plugin that ${what}, at every level, and refuses nothing`, (t) => {
    const p = project(t);
    task(p, '--skill', 'fix');
    put(p, file, text);
    for (const args of [[], ['all'], ['--who', 'worker-1']]) {
      const said = warnedBy(p, ...args);
      assert.equal(said.length, 1, `${args}: ${p.ok('go', ...args)}`);
      assert.match(said[0][0], why);
      assert.match(said[0][1], fix);
    }
    p.ok('start', 'T1', '--who', 'worker-1');
    assert.equal(warnedBy(p, '--who', 'worker-1').length, 1);
    assert.equal(faultsOf(p.ok('check')).length, 1);
    assert.equal(readFileSync(plugin(p, file), 'utf8'), text);
  });
}

test('an unknown name whose own file is not sound is refused as before, with the fault and its line', (t) => {
  const p = project(t);
  put(p, 'skills/mine.yaml', 'use_when: a test\nproof: a test\n');
  put(p, 'teams/ours.yaml', 'use_when: a test\n');
  const fault = /\.ldgr\/plugins\/skills\/mine\.yaml line 1: a skill has no steps/;
  const said = p.no('task', 'Do it', '--accept', 'it works', '--skill', 'mine');
  assert.match(said, /unknown-skill: no skill "mine"; skills here: /);
  assert.match(said, fault);
  task(p);
  assert.match(p.no('brief', 'T1', '--team', 'ours'), /no team "ours"[^]*\.ldgr\/plugins\/teams\/ours\.yaml line 1: /);
  assert.doesNotMatch(p.no('brief', 'T1', '--team', 'nosuch'), /plugins/);
});

test('a file in a place LDGR does not read is named, with the folder it belongs in', (t) => {
  const p = project(t);
  for (const [file, to] of [['skills/fix.yaml', 'skills/'], ['patterns/teams/captain.yaml', 'teams/'], ['plugin/tools/check.yaml', 'tools/']]) {
    write(join(ledgerIn(p.dir), file), FIX);
    assert.deepEqual(warnedBy(p), [[`.ldgr/${file}: not read here`, `move it to .ldgr/plugins/${to} (mkdir -p)`]], file);
    rmSync(join(ledgerIn(p.dir), file));
    assert.deepEqual(warnedBy(p), [], 'an empty folder says nothing');
  }
  assert.equal(existsSync(plugin(p)), false);
});

test('a plugin in the home is named: the home is core and holds none', (t) => {
  const p = project(t), home = tmp(t), env = { LDGR_HOME: home };
  assert.deepEqual(faultsOf(p.call(['go'], { env }).out), []);
  write(join(home, 'plugins/skills/fix.yaml'), FIX);
  const [[why, fix], ...more] = faultsOf(p.call(['go'], { env }).out);
  assert.equal(why, `${home}/plugins/skills/fix.yaml: the home is core and holds no plugins`);
  assert.equal(fix, "put it in this project's .ldgr/plugins/");
  assert.equal(more.length, 0);
});

test('a link that leads out of the folder is named, and not followed', (t) => {
  const away = tmp(t);
  write(join(away, 'skills/fix.yaml'), FIX);
  write(join(away, 'skills/secret.txt'), 'x\n');
  for (const [named, link] of [
    ['skills/fix.yaml', (p) => { mkdirSync(plugin(p, 'skills'), { recursive: true }); symlinkSync(join(away, 'skills/fix.yaml'), plugin(p, 'skills/fix.yaml')); }],
    ['skills', (p) => { mkdirSync(plugin(p), { recursive: true }); symlinkSync(join(away, 'skills'), plugin(p, 'skills')); }],
    ['', (p) => symlinkSync(away, plugin(p))],
  ]) {
    const p = project(t);
    link(p);
    const said = p.ok('go');
    assert.deepEqual(faultsOf(said).map(([why]) => why), [`.ldgr/plugins${named && `/${named}`}: a link that leads out of the folder is not followed${named.endsWith('.yaml') ? '; core fix is used' : ''}`]);
    assert.doesNotMatch(said, /secret/);
  }
});

test('what an editor or the system leaves behind is not spoken of', (t) => {
  const p = project(t);
  for (const file of ['.DS_Store', 'skills/.fix.yaml.swp', 'skills/.#fix.yaml', 'skills/fix.yaml~', 'skills/fix.yaml.lock', 'Thumbs.db']) put(p, file, 'x\n');
  write(join(ledgerIn(p.dir), 'skills/.DS_Store'), 'x\n');
  assert.doesNotMatch(p.ok('go'), /^warned:|^plugins/m);
});

test('of forty faults go shows three and how many more, and check lists them all', (t) => {
  const p = project(t);
  for (let i = 10; i < 48; i++) put(p, `skills/s${i}.yaml`, 'use_when: a test\n');
  put(p, 'rules.yaml', 'limits: 1\nhold: {free_minutes: 2}\n');
  const said = p.ok('go');
  assert.equal(faultsOf(said).length, 3, said);
  assert.match(said, /; and \d+ more: ldgr check$/m);
  const shown = faultsOf(said).length, all = faultsOf(p.ok('check'));
  assert.equal(all.length, 38 + 2, 'one line a skill, and the two of rules.yaml');
  assert.match(said, new RegExp(`; and ${all.length - shown} more: ldgr check$`, 'm'));
});

test('forty files with a fault each: three, and 37 more', (t) => {
  const p = project(t);
  for (let i = 10; i < 50; i++) put(p, `skills/s${i}.yml`, FIX);
  assert.match(p.ok('go'), /; and 37 more: ldgr check$/m);
  assert.equal(faultsOf(p.ok('check')).length, 40);
});

test('go shows a fault in a file the reader\'s own task uses, however many others there are', (t) => {
  const p = project(t);
  task(p, '--skill', 'review');
  p.ok('start', 'T1', '--who', 'worker-1');
  for (const name of ['a', 'b', 'c', 'd']) put(p, `skills/${name}.yaml`, 'use_when: a test\n');
  put(p, 'skills/review.yaml', 'use_when: a test\n');
  // With room, that file's fault is among the three; on a full screen the one line names it.
  for (const args of [[], ['all'], ['--who', 'worker-1']]) assert.match(p.ok('go', ...args), /^warned: (\.ldgr\/plugins\/skills\/review\.yaml line 1: |5 plugin faults, one in skills\/review: ldgr check$)/m, args.join(' '));
});

test('with no fault, the lead is told in one line what is yours', (t) => {
  const p = project(t);
  task(p);
  put(p, 'teams/captain.yaml', CAPTAIN);
  put(p, 'skills/fix.yaml', FIX);
  assert.match(p.ok('go'), /^plugins {2}yours: skills\/fix, teams\/captain$/m);
  assert.match(p.ok('go', 'all'), /^plugins {2}yours: skills\/fix, teams\/captain$/m);
  assert.doesNotMatch(p.ok('go', '--who', 'worker-1'), /^plugins/m);
  put(p, 'rules.yaml', 'hold: {free_minutes: 45}\n');
  assert.match(p.ok('go'), /^plugins {2}yours: skills\/fix, teams\/captain · rules\.yaml: hold\.free_minutes 45$/m);
  assert.doesNotMatch(p.ok('go'), /^Yours, from/m, 'said once');
  assert.match(p.ok('go', '--who', 'worker-1'), /^Yours, from plugins\/rules\.yaml: hold\.free_minutes 45$/m);
  put(p, 'skills/broken.yaml', 'use_when: a test\n');
  assert.doesNotMatch(p.ok('go'), /^plugins {2}yours/m);
});

test('with the patterns module off, no plugin file is spoken of', (t) => {
  const p = project(t);
  p.ok('module', 'off', 'patterns');
  put(p, 'skills/fix.yml', FIX);
  write(join(ledgerIn(p.dir), 'skills/fix.yaml'), FIX);
  assert.doesNotMatch(p.ok('go'), /^warned:|^plugins/m);
  assert.doesNotMatch(p.ok('check'), /^warned:/m);
});

// ---------- a full screen: plugins take one line from the work at most ----------

/** A project whose screens are full: fourteen tasks in hand, five of them handed in, and six more ready, all in one wave. */
function busy(t) {
  const p = project(t);
  p.ok('goal', 'Every button exports', '--measure', 'buttons that fail', '--target', '0 of 20');
  p.ok('standards', '--start', 'base');
  p.ok('wave', 'open', '--title', 'Buttons');
  for (let i = 1; i <= 14; i++) p.ok('task', `Export button number ${i}`, '--accept', 'it works', '--wave', 'W1');
  for (let i = 1; i <= 14; i++) p.ok('start', `T${i}`, '--who', `worker-${i}`);
  p.file('proof.txt', 'x\n');
  for (let i = 1; i <= 5; i++) p.ok('done', `T${i}`, '--who', `worker-${i}`, '--evidence', 'test:proof.txt');
  for (let i = 15; i <= 20; i++) p.ok('task', `Another button job ${i}`, '--accept', 'it works', '--wave', 'W1');
  return p;
}
const LEVELS = [[], ['all'], ['W1'], ['--who', 'worker-6'], ['--who', 'grader-1']];
const taskRows = (said) => (said.match(/^ {2}T\d+ /gm) ?? []).length;
const screens = (p) => LEVELS.map((args) => p.ok('go', ...args));

test('on a full screen every fault folds to one line that says where to read them', (t) => {
  const p = busy(t), before = screens(p);
  for (const name of ['alpha', 'bravo', 'charlie']) put(p, `skills/${name}.yaml`, 'use_when: a test\nproof: a test\n');
  put(p, 'rules.yaml', 'hold: {free_minutes: 45, rule: mine}\n');
  const folded = screens(p).map((said, i) => {
    const level = LEVELS[i].join(' ') || 'lead', warned = said.match(/^warned:.*$/gm) ?? [];
    assert.ok(taskRows(said) >= taskRows(before[i]) - 1, `${level}: ${taskRows(before[i])} task rows, then ${taskRows(said)}\n${said}`);
    // Where there is room, as ever: each fault with its fix, and no row of the work gone.
    if (faultsOf(said).length) { assert.equal(faultsOf(said).length, warned.length, level); assert.equal(taskRows(said), taskRows(before[i]), level); return false; }
    assert.deepEqual(warned, ['warned: 4 plugin faults, passed over: ldgr check'], `${level}\n${said}`);
    assert.doesNotMatch(said, /^ {2}fix: |^Yours, from|^plugins/m, level);
    return true;
  });
  assert.deepEqual([folded[0], folded[4]], [true, true], 'the lead\'s screen and the grader\'s are full');
  assert.equal(faultsOf(p.ok('check')).length, 4);
});

test('a folded line names a file the reader\'s own task uses', (t) => {
  const p = busy(t);
  p.ok('task', 'Look at it', '--accept', 'it works', '--skill', 'review', '--wave', 'W1');
  p.ok('start', 'T21', '--who', 'reviewer-1');
  for (const name of ['a', 'b', 'review']) put(p, `skills/${name}.yaml`, 'use_when: a test\n');
  for (const args of LEVELS.slice(0, 3)) assert.match(p.ok('go', ...args), /^warned: (3 plugin faults, one in skills\/review: ldgr check|\.ldgr\/plugins\/skills\/review\.yaml)/m, args.join(' '));
});

test('on a full screen what is yours takes only the room the work leaves', (t) => {
  const p = busy(t), before = screens(p);
  put(p, 'skills/fix.yaml', FIX);
  put(p, 'rules.yaml', 'hold: {free_minutes: 45}\n');
  screens(p).forEach((said, i) => assert.ok(taskRows(said) >= taskRows(before[i]), `${LEVELS[i].join(' ')}\n${said}`));
});

// ---------- what is read is never named as not read ----------

test('a kind folder or a file linked inside plugins/ is read, and neither end of the link is named', (t) => {
  for (const link of [
    (p) => { put(p, 's2/fix.yaml', FIX); symlinkSync('s2', plugin(p, 'skills')); },
    (p) => { put(p, 'store/fix.yaml', FIX); mkdirSync(plugin(p, 'skills')); symlinkSync('../store/fix.yaml', plugin(p, 'skills/fix.yaml')); },
    (p) => { put(p, 'skills/fix.yaml', FIX); symlinkSync('plugins/skills', join(ledgerIn(p.dir), 'skills')); },
  ]) {
    const p = project(t);
    link(p);
    assert.deepEqual(warnedBy(p), []);
    task(p, '--skill', 'fix');
    assert.match(p.ok('brief', 'T1'), /^skills {3}fix \(yours\)$/m);
  }
});

test('a bad file in a linked kind folder is named once', (t) => {
  const p = project(t);
  put(p, 's2/Fix.yaml', FIX);
  symlinkSync('s2', plugin(p, 'skills'));
  assert.deepEqual(warnedBy(p), [['.ldgr/plugins/skills/Fix.yaml: not a plugin file', 'name it skills/<name>.yaml, in small letters']]);
});

test('a file that is not yaml is told no folder to move to, and a name of no kind is told the five', (t) => {
  const p = project(t);
  write(join(ledgerIn(p.dir), 'tools/check.sh'), '#!/bin/sh\n');
  const [[why, fix]] = warnedBy(p);
  assert.equal(why, '.ldgr/tools/check.sh: a plugin is words: code is not read');
  assert.doesNotMatch(fix, /move|</);
  rmSync(join(ledgerIn(p.dir), 'tools'), { recursive: true });
  for (const [file, to] of [['patterns/mine.yaml', '.ldgr/plugins/'], ['plugins/mine.yaml', '.ldgr/plugins/']]) {
    write(join(ledgerIn(p.dir), file), FIX);
    assert.deepEqual(warnedBy(p), [[`.ldgr/${file}: not read here`, `move it into one of teams, skills, workers, tools, workflows in ${to}`]]);
    rmSync(join(ledgerIn(p.dir), file));
  }
});

// ---------- the contract holds no patterns ----------

const held = (p, version, file) => join(ledgerIn(p.dir), 'contract', version, 'patterns', file);
const OWNED = 'copy it to .ldgr/plugins/';

test('a released contract\'s pattern is not read: go names its folder and where to copy it, until the project has its own', (t) => {
  const p = project(t);
  task(p, '--skill', 'fix');
  release(p, { 'skills/fix.yaml': FIX });
  assert.equal(card(p, 'T1').steps[0], 'a check that fails because of the fault');
  assert.doesNotMatch(p.ok('brief', 'T1'), /our own proof/);
  assert.match(p.no('task', 'Again', '--accept', 'it works', '--skill', 'fix'), /not-in-force: /);
  assert.deepEqual(warnedBy(p), [['.ldgr/contract/v1.1/patterns/skills/fix.yaml: not read here', `${OWNED}skills/ (mkdir -p)`]]);
  // A draft made from the release holds the same file: it is said once. Nothing released is touched by doing as told.
  p.ok('draft');
  assert.equal(warnedBy(p).length, 1);
  put(p, 'skills/fix.yaml', readFileSync(held(p, 'v1.1', 'skills/fix.yaml'), 'utf8'));
  assert.deepEqual(warnedBy(p), []);
  p.ok('check');
  task(p, '--skill', 'fix', '--step', 'again');
});

test('a pattern written into a draft is named with where to move it, and draft and release say nothing of it', (t) => {
  const p = project(t);
  p.ok('draft');
  write(held(p, 'v1.1', 'skills/mine.yaml'), 'rolez: 1\n');
  assert.deepEqual(warnedBy(p), [['.ldgr/contract/v1.1/patterns/skills/mine.yaml: not read here', 'move it to .ldgr/plugins/skills/ (mkdir -p)']]);
  assert.doesNotMatch(p.ok('draft'), /patterns|fix:/);
  p.key();
  assert.equal(p.call(['release', 'v1.1', '--by', 'owner'], { env: atTerminal() }).code, 0);
  assert.deepEqual(warnedBy(p), [['.ldgr/contract/v1.1/patterns/skills/mine.yaml: not read here', `${OWNED}skills/ (mkdir -p)`]]);
});

test('the brief of a tool with no command names the file to write in plugins, and no draft', (t) => {
  const p = project(t, { recheck: 'yes' });
  put(p, 'skills/tested.yaml', `${FIX}tool: unit-tests\n`);
  task(p, '--skill', 'tested');
  const said = p.ok('brief', 'T1').replace(/\n {9}/g, ' ');
  assert.match(said, /^check +unit-tests has no command\. write run: in \.ldgr\/plugins\/tools\/unit-tests\.yaml, a command that prints one line of JSON, 0 when right; new tasks run it$/m);
  assert.doesNotMatch(said, /ldgr draft|releases/);
});

test('release looks at nothing under patterns/: a broken file, and a link to nothing, stop no release', (t) => {
  const p = project(t);
  p.ok('draft');
  write(held(p, 'v1.1', 'skills/oops.yaml'), 'use_when: a test\nrun: "node\n');
  symlinkSync('nowhere', held(p, 'v1.1', 'skills/gone.yaml'));
  p.key();
  const r = p.call(['release', 'v1.1', '--by', 'owner'], { env: atTerminal() });
  assert.equal(r.code, 0, r.out);
});

test('nothing in a released version is told to be taken out or moved: what is no .yaml there is passed over in silence', (t) => {
  const p = project(t);
  release(p, { 'README.md': 'notes\n', 'skills/notes.txt': 'notes\n' });
  assert.deepEqual(warnedBy(p), []);
  assert.deepEqual(faultsOf(p.ok('check')), []);
  // A draft's may be: nothing released is lost by doing it.
  p.ok('draft');
  assert.ok(warnedBy(p).length);
  assert.ok(warnedBy(p).every(([why]) => why.startsWith('.ldgr/contract/v1.2/')), p.ok('go'));
});

test('a linked folder in a released contract is named, with where to copy what is in it, until the project has its own', (t) => {
  for (const [link, to] of [['patterns/skills', 'skills/'], ['patterns', '']]) {
    const p = project(t), kept = join(p.dir, 'kept'), under = link === 'patterns' ? 'skills/fix.yaml' : 'fix.yaml';
    write(join(kept, under), FIX);
    p.ok('draft');
    const at = join(ledgerIn(p.dir), 'contract/v1.1', link);
    mkdirSync(dirname(at), { recursive: true });
    symlinkSync(kept, at);
    p.key();
    assert.equal(p.call(['release', 'v1.1', '--by', 'owner'], { env: atTerminal() }).code, 0);
    assert.deepEqual(warnedBy(p), [[`.ldgr/contract/v1.1/${link}: not read here`, `copy what is in it to .ldgr/plugins/${to} (mkdir -p)`]]);
    put(p, 'skills/fix.yaml', FIX);
    assert.deepEqual(warnedBy(p), []);
    p.ok('check');
  }
});

test('a plugins folder that is a link leading nowhere is named by go, with its fix; no plugins folder says nothing', (t) => {
  const p = project(t);
  assert.deepEqual(warnedBy(p), []);
  symlinkSync(join(p.dir, 'gone'), plugin(p));
  assert.deepEqual(warnedBy(p), [['.ldgr/plugins: a link that leads nowhere', 'put the folder back, or a person takes the link out']]);
  assert.match(p.ok('check'), /^warned: \.ldgr\/plugins: a link that leads nowhere\n {2}fix: put the folder back, or a person takes the link out$/m);
});

// ---------- every fix that has an agent write into plugins/ asks for the new guard first, while the one in place refuses that ----------

const GUARDS = {
  'no guard': [null, ''],
  'the newest': [readFileSync(join(KIT, 'template', 'claude', 'guard.mjs'), 'utf8'), ''],
  "3.0.0's": [readFileSync(join(KIT, 'test', 'guard-3.0.0.txt'), 'utf8'), 'ldgr claude on, as your guard is old, then '],
  'an edited old one': [`${readFileSync(join(KIT, 'test', 'guard-3.0.0.txt'), 'utf8')}// mine\n`, 'a person moves .claude/skills/ldgr/guard.mjs aside and runs ldgr claude on, as your edited guard is old, then '],
};
const DAMAGED = 'use_when: x\nsteps:\n  - a\n';      // no proof
const linkAt = (p, file, to) => { mkdirSync(dirname(plugin(p, file)), { recursive: true }); symlinkSync(to, plugin(p, file)); };
const inLedger = (p, file, text) => write(join(ledgerIn(p.dir), file), text);
const saidBy = (command) => (p) => p.call(command).out;

/** Each kind of fix: what brings it about, the screen that says it, and how it begins. */
const FIXES = {
  'a damaged plugin to mend': [(p) => put(p, 'skills/write.yaml', DAMAGED), saidBy(['check']), 'add proof'],
  'a task refused': [(p) => put(p, 'skills/write.yaml', DAMAGED), saidBy(['task', 'New', '--accept', 'it works', '--skill', 'write']), 'add proof'],
  'core used in its place': [(p) => put(p, 'skills/fix.yaml', DAMAGED), (p) => p.ok('task', `New ${p.lines().length}`, '--accept', 'it works', '--skill', 'fix'), 'add proof'],
  'a rename': [(p) => put(p, 'skills/Write.yml', WRITE), saidBy(['check']), 'name it skills/<name>.yaml'],
  'rules.yaml by another name': [(p) => put(p, 'Rules.yaml', 'x: 1\n'), saidBy(['check']), 'name it rules.yaml'],
  'a stray folder': [(p) => inLedger(p, 'skills/write.yaml', WRITE), saidBy(['check']), 'move it to .ldgr/plugins/skills/'],
  'an open draft': [(p) => { p.ok('draft'); inLedger(p, 'contract/v1.1/patterns/skills/write.yaml', WRITE); }, saidBy(['go']), 'move it to .ldgr/plugins/skills/'],
  'a released file': [(p) => release(p, { 'skills/write.yaml': WRITE }), saidBy(['check']), 'copy it to .ldgr/plugins/skills/'],
  'a folder where a file belongs': [(p) => mkdirSync(plugin(p, 'skills/write.yaml'), { recursive: true }), saidBy(['check']), 'put the file itself there'],
  'a link that leads out': [(p) => { p.file('out.yaml', WRITE); linkAt(p, 'skills/write.yaml', join(p.dir, 'out.yaml')); }, saidBy(['check']), 'put the file itself there'],
  'a link to nothing': [(p) => linkAt(p, 'skills/write.yaml', 'gone.yaml'), saidBy(['check']), 'make it a readable file'],
  'plugins/ a link to nowhere': [(p) => symlinkSync(join(p.dir, 'gone'), plugin(p)), saidBy(['check']), 'put the folder back'],
  'a file where a folder belongs': [(p) => put(p, 'skills', 'x\n'), saidBy(['check']), 'make skills/ a folder'],
  'a number in rules.yaml': [(p) => put(p, 'rules.yaml', 'hold:\n  free_minutes: -1\n'), saidBy(['check']), 'under hold: write free_minutes'],
  'a rules.yaml that is not YAML': [(p) => put(p, 'rules.yaml', 'a: [\n'), saidBy(['go']), 'correct the YAML'],
  'a tool with no command': [(p) => { put(p, 'skills/write.yaml', `${WRITE}tool: links\n`); put(p, 'tools/links.yaml', 'use_when: pages link\n'); task(p, '--skill', 'write'); }, saidBy(['brief', 'T1']), 'write run: in .ldgr/plugins/tools/links.yaml'],
};

for (const [kind, [make, screen, begins]] of Object.entries(FIXES)) {
  test(`the fix for ${kind} leads with the new guard only while an old one is in place`, (t) => {
    const p = project(t), guard = join(p.dir, '.claude', 'skills', 'ldgr', 'guard.mjs');
    make(p);
    for (const [which, [text, first]] of Object.entries(GUARDS)) {
      rmSync(guard, { force: true });
      if (text) write(guard, text);
      const said = screen(p).replace(/\s+/g, ' ');
      assert.ok(said.includes(`${first}${begins}`), `${which}: ${said}`);
      if (!first) assert.doesNotMatch(said, /guard is old/, which);
    }
  });
}

test('what only a person does asks for no new guard', (t) => {
  const p = project(t);
  put(p, 'skills/run.sh', 'x\n');
  write(join(p.dir, '.claude', 'skills', 'ldgr', 'guard.mjs'), GUARDS["3.0.0's"][0]);
  assert.match(p.ok('check'), /^ {2}fix: a person takes it out; a plugin is a \.yaml file$/m);
});
