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

/** Writes this into the next version's patterns and says what the draft check says of it. */
function drafted(p, file, text) {
  p.ok('draft');
  write(join(ledgerIn(p.dir), 'contract', 'v1.1', 'patterns', file), text);
  const r = p.call(['draft'], { timeout: 20000 });
  assert.equal(r.code, 0, r.out.slice(0, 300));
  return r.out;
}

test('the draft check and the release give a file that is too big the fault of one that is too long', (t) => {
  const p = project(t);
  assert.match(drafted(p, 'skills/fix.yaml', LONG_LINE), /patterns\/skills\/fix\.yaml line 31: over 30 lines/);
  p.key();
  assert.match(p.call(['release', 'v1.1', '--by', 'owner'], { env: atTerminal() }).out, /line 31: over 30 lines/);
});

test('a released file that is too big is passed over too', (t) => {
  const p = project(t);
  p.ok('module', 'off', 'patterns');
  release(p, { 'skills/fix.yaml': LONG_LINE });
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
  test(`a file with ${what} is a fault to the draft check, and passed over as a plugin`, (t) => {
    const p = project(t);
    assert.match(drafted(p, file, text), new RegExp(`patterns/${file.replace('.', '\\.')} line \\d+: `));
    put(p, file, text);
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

test('a plugin comes before a released pattern, and a released one before core', (t) => {
  const p = project(t);
  release(p, { 'skills/fix.yaml': FIX.replaceAll('our own', 'released'), 'tools/check.yaml': 'use_when: a test\n' });
  task(p, '--skill', 'fix');
  assert.match(p.ok('brief', 'T1'), /^proof {4}released proof$/m);
  put(p, 'skills/fix.yaml', `${FIX}tool: check\n`);   // it may name what the project released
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

test('no other line gains a field, and a released team records its version, not a print', (t) => {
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
  const released = project(t);
  release(released, { 'teams/captain.yaml': CAPTAIN });
  task(released);
  released.ok('start', 'T1', '--who', 'worker-1', '--team', 'captain');
  assert.deepEqual([lastStart(released).from, lastStart(released).contract, lastStart(released).print], ['yours', 'v1.1', undefined]);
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
