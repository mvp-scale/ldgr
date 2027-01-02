// Patterns: core's, and a project's own in .ldgr/plugins/. Optional: off, nothing is read or said. `check` names a bad file with its line
// and its fix, and nothing is refused for it.
import { ledgerIn } from './folder.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { KIT, atTerminal, project, run, tmp } from './helpers.mjs';
import { append, openProject } from '../core/store.mjs';

const CORE = ['skills/build.yaml', 'skills/fix.yaml', 'skills/research.yaml', 'skills/review.yaml',
  'teams/captain.yaml', 'teams/pod.yaml', 'teams/scout.yaml', 'teams/solo.yaml',
  'tools/link-check.yaml', 'tools/page-render.yaml', 'tools/unit-tests.yaml', 'workers/claude-code.yaml',
  'workflows/batch-research.yaml', 'workflows/new-feature.yaml', 'workflows/release.yaml'];
const SHIPPED = join(KIT, 'template', 'patterns');
const at = (p, version, file = '') => join(ledgerIn(p.dir), 'contract', version, 'patterns', file);
const write = (path, text) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
/** The owner releases at their own terminal. */
const release = (p, version) => { p.key(); return p.call(['release', version, '--by', 'owner'], { env: atTerminal() }); };
const filesUnder = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath ?? e.path, e.name).slice(dir.length)).sort();

/** A project with the draft of its next version open. */
function drafted(t) {
  const p = project(t);
  p.ok('draft');
  return p;
}
/** A project with these files of its own. */
function own(p, files) {
  for (const [name, text] of Object.entries(files)) write(join(ledgerIn(p.dir), 'plugins', name), text);
}

test('switched off, nothing is read: a release is not looked at', (t) => {
  const p = project(t);
  p.ok('module', 'off', 'patterns');
  p.ok('draft');
  assert.equal(existsSync(at(p, 'v1.1')), false);
  write(at(p, 'v1.1', 'teams/nonsense.yaml'), 'rolez: 1\n');   // readable YAML of no known shape: today's release takes it
  assert.equal(release(p, 'v1.1').code, 0);
  assert.doesNotMatch(p.ok('draft'), /patterns/);
});

const config = (p) => readFileSync(join(ledgerIn(p.dir), 'config.yaml'), 'utf8');

test('core 15: a project whose config does not list patterns has them, with nothing typed and the file as it was', (t) => {
  for (const runs of ['agents', 'people']) {
    const p = project(t, { runs });
    const was = config(p);
    assert.doesNotMatch(was, /patterns/);
    p.task();
    assert.match(p.ok('brief', 'T1', '--team', 'pod'), /^team {5}pod \(core\)$/m);
    p.ok('start', 'T1', '--who', 'worker-1', '--team', 'pod');
    assert.equal(config(p), was);
  }
});

test('core 15: a project that switched patterns off itself keeps them off, through upgrade and other switches', (t) => {
  const p = project(t);
  p.ok('module', 'off', 'patterns');
  p.task();
  assert.match(p.no('brief', 'T1', '--team', 'pod'), /--team belongs to the patterns module, which is off|brief does not take --team/);
  assert.doesNotMatch(p.ok('upgrade'), /patterns/);
  p.ok('module', 'on', 'tryout');
  assert.match(p.ok('module'), /^off {2}patterns$/m);
  p.ok('module', 'on', 'patterns');
  p.ok('brief', 'T1', '--team', 'pod');
});

test('core 13: a tool file of a core name may hold only run:, and a task filed after its release is checked by it', (t) => {
  const p = project(t, { recheck: 'yes' });
  p.file('t.mjs', "console.log(JSON.stringify({ ok: false }));\nprocess.exit(1);\n");
  own(p, { 'tools/unit-tests.yaml': 'run: node t.mjs\n', 'skills/tested.yaml': `${SKILL}tool: unit-tests\n` });
  p.task('Do it', '--skill', 'tested');
  assert.equal(p.lines().findLast((l) => l.kind === 'task').rerun, 'node t.mjs');
});

test('core 14: an unknown skill, workflow or tool is refused with the names there are and when to use each', (t) => {
  const p = project(t);
  for (const typed of [['task', 'Typo', '--accept', 'it works', '--skill', 'biuld'], ['wave', 'W1', '--title', 'One', '--goal', 'one', '--skill', 'biuld']]) {
    const said = p.no(...typed);
    assert.match(said, /unknown-skill: no skill "biuld"; skills here: build, fix, research, review/);
    assert.match(said, /^ +build: something new is wanted$/m);
  }
  assert.match(p.no('task', 'x', '--workflow', 'nosuch'), /^ +release: finished work goes out to people$/m);
  own(p, { 'skills/x.yaml': `${SKILL}tool: nosuch\n` });
  assert.match(p.ok('check'), /^ +link-check: pages or documents link to each other$/m);
});

test('core 14: a ledger that already holds an unknown skill replays as before', (t) => {
  const p = project(t);
  p.ok('module', 'off', 'patterns');
  p.task('Old', '--skill', 'frontend');
  p.ok('module', 'on', 'patterns');
  assert.doesNotMatch(p.ok('check'), /warned|unknown/);
  p.ok('start', 'T1', '--who', 'worker-1');
});

test('core 1: a new project has every core pattern at once, nothing drafted and nothing switched on', (t) => {
  const p = project(t);
  p.task('Do it');
  assert.match(p.ok('brief', 'T1', '--team', 'scout'), /^team {5}scout \(core\)$/m);
  assert.match(p.ok('task', 'Fix it', '--accept', 'it works', '--skill', 'fix'), /^T2 task recorded/m);
  assert.match(p.ok('brief', 'T2'), /^proof /m);
  assert.match(p.ok('task', 'Version two', '--workflow', 'release'), /^T3, T4, T5 task recorded/m);
  p.ok('start', 'T1', '--who', 'worker-1', '--team', 'pod');
});

test('core 2: the core set is in template/patterns, named as docs/patterns.md names them, and passes its own check', (t) => {
  assert.deepEqual(filesUnder(SHIPPED).map((f) => f.replace(/^\//, '')), CORE);
  const p = project(t);
  for (const file of CORE) {
    const text = readFileSync(join(SHIPPED, file), 'utf8');
    assert.ok(text.trimEnd().split('\n').length <= 20, `${file} is read in ten seconds`);
    assert.doesNotMatch(text, /\b(crew|agent):/, file);
    if (file.startsWith('tools/')) assert.doesNotMatch(text, /^run:/m, `${file}: the command is the project's`);
    own(p, { [file]: text });
  }
  assert.doesNotMatch(p.ok('check'), /line \d|fix:/);
});

test('core 3 and 4: a project\'s own file wins by name, and one of another name is added', (t) => {
  const p = project(t);
  own(p, { 'teams/captain.yaml': TEAM, 'teams/twins.yaml': TEAM });
  p.task();
  assert.match(p.ok('brief', 'T1', '--team', 'captain'), /^team {5}captain \(yours\)\n +agent /m);
  assert.match(p.ok('brief', 'T1', '--team', 'twins'), /^team {5}twins \(yours\)$/m);
  assert.match(p.ok('brief', 'T1', '--team', 'pod'), /^team {5}pod \(core\)$/m);
});

test('core 5: a released contract that holds the old example files reads as before', (t) => {
  const p = project(t);
  own(p, {
    'teams/captain.yaml': 'use_when: old\nroles:\n  captain: {model: strong}\n  crew: {model: same}\nflow:\n  - captain: read wave\n  - captain: share crew\n  - crew: do task\n',
    'teams/solo.yaml': TEAM,
    'tools/check.yaml': 'use_when: old\nrun: node check.mjs\n',
    'skills/build.yaml': `${SKILL}tool: check\n`,
    'workflows/look-build-try.yaml': 'use_when: old\ntasks:\n  - title: Look first\n    accept: written\n  - title: Build it\n    accept: works\n    skill: build\n',
  });
  assert.match(p.ok('task', 'Share', '--workflow', 'look-build-try'), /^T1, T2 task recorded/m);
  assert.match(p.ok('brief', 'T1', '--team', 'captain'), /crew {5}same model/);
  p.ok('start', 'T1', '--who', 'worker-1', '--team', 'solo');
  p.ok('check');
});

test('core 6: a start records the name, whose it is, and the version or the print; an old line with a contract version still reads', (t) => {
  const p = project(t);
  own(p, { 'teams/twins.yaml': TEAM });
  p.task('One');
  p.task('Two');
  p.ok('start', 'T1', '--who', 'worker-1', '--team', 'captain');
  p.ok('start', 'T2', '--who', 'worker-2', '--team', 'twins');
  const [core, yours] = p.lines().filter((l) => l.kind === 'start');
  assert.deepEqual([core.team, core.from, core.ldgr], ['captain', 'core', JSON.parse(readFileSync(join(KIT, 'package.json'), 'utf8')).version]);
  const print = createHash('sha256').update(TEAM).digest('hex').slice(0, 12);
  assert.deepEqual([yours.team, yours.from, yours.print, yours.contract, yours.ldgr], ['twins', 'yours', print, undefined, undefined]);
  // As written when a team came from a released contract; the file has since gone.
  p.task('Three');
  assert.equal(append(openProject(p.dir), { kind: 'start', task: 'T3', who: 'worker-3', team: 'twins', from: 'yours', contract: 'v1.1', text: 'T3 started' }).ok, true);
  rmSync(join(ledgerIn(p.dir), 'plugins', 'teams', 'twins.yaml'));
  p.ok('check');
  p.ok('brief', 'T3');
  assert.equal(p.lines().findLast((l) => l.kind === 'start').contract, 'v1.1');
});

test('core 7: who uses no pattern is told nothing of them', (t) => {
  const p = project(t);
  const made = run(['init', '--project', join(tmp(t), 'new'), '--yes', '--runs', 'agents', '--recheck', 'no', '--research', 'no', '--journey', 'no']).out;
  const said = [made, p.ok('task', 'Do it', '--accept', 'it works'), p.ok('go'), p.ok('ready'), p.ok('brief', 'T1'),
    p.ok('start', 'T1', '--who', 'worker-1'), p.ok('done', 'T1', '--who', 'worker-1', '--evidence', 'test:a', '--tokens', '900'),
    p.ok('verdict', 'T1', '--result', 'pass', '--who', 'grader-1', '--evidence', 'test:a'), p.ok('go'), p.ok('draft')];
  assert.doesNotMatch(said.join('\n'), /patterns\b|\bsolo\b|captain|unknown-skill|Tokens for a passed task/);
});

test('core 8: a name that is not there is refused, with each one there is and when to use it', (t) => {
  const p = project(t);
  p.task();
  const said = p.no('start', 'T1', '--who', 'worker-1', '--team', 'crew');
  assert.match(said, /unknown-team: no team "crew"; teams here: captain, pod, scout, solo/);
  for (const name of ['captain', 'pod', 'scout', 'solo']) assert.match(said, new RegExp(`^ +${name}: \\S`, 'm'));
  assert.match(p.no('task', 'x', '--workflow', 'nosuch'), /release: finished work goes out to people/);
});

test('core 9: a tool with no command of the project\'s says what to fill in, whole, and puts no check on the card', (t) => {
  for (const recheck of ['yes', 'no']) for (const tool of ['unit-tests', 'page-render', 'link-check']) {
    const p = project(t, { recheck });
    own(p, { 'skills/tested.yaml': `${SKILL}tool: ${tool}\n` });
    p.task('Do it', '--skill', 'tested');
    assert.equal(p.lines().find((l) => l.kind === 'task').rerun, undefined);
    const said = p.ok('brief', 'T1').replace(/\n {9}/g, ' ');
    assert.match(said, new RegExp(`^check +${tool} has no command\\. write run: in \\.ldgr/plugins/tools/${tool}\\.yaml.*one line of JSON.*${recheck === 'no' ? '; ldgr module on recheck' : ''}; new tasks run it$`, 'm'));
  }
});

test('core 10: draft copies no core file', (t) => {
  const p = project(t);
  p.ok('module', 'off', 'patterns');
  p.ok('module', 'on', 'patterns');
  p.ok('draft');
  assert.equal(existsSync(at(p, 'v1.1')), false);
});

test('core 11: the code names no core pattern but solo, and that in one place', () => {
  const code = readFileSync(join(KIT, 'modules', 'patterns.mjs'), 'utf8');
  assert.equal(code.match(/['"`]solo['"`]/g)?.length, 1);
  const names = CORE.map((f) => f.split('/')[1].slice(0, -5)).filter((n) => n !== 'solo');
  assert.doesNotMatch(code, new RegExp(`['"\`](${names.join('|')})['"\`]`));
});

test('core 12: no file changes that nobody grades their own work and that done needs proof', (t) => {
  const p = project(t);
  own(p, { 'teams/solo.yaml': TEAM });
  p.task();
  p.ok('start', 'T1', '--who', 'worker-1', '--team', 'solo');
  assert.match(p.no('done', 'T1', '--who', 'worker-1'), /evidence/);
  p.ok('done', 'T1', '--who', 'worker-1', '--evidence', 'test:a');
  assert.match(p.no('verdict', 'T1', '--result', 'pass', '--who', 'worker-1', '--evidence', 'test:a'), /self-verdict/);
});

test('with no pattern files of its own, a release and a draft say nothing of patterns', (t) => {
  const p = drafted(t);
  assert.equal(release(p, 'v1.1').code, 0);
  assert.doesNotMatch(p.ok('draft'), /line \d|fix:/);
});

const TEAM = 'use_when: a test\nroles:\n  agent: {model: standard}\nflow:\n  - agent: read task\n  - agent: do task\n';
const SKILL = 'use_when: a test\nsteps:\n  - one\nproof: a test\n';

/** A bad file: its name, what it holds, and the two lines told of it. */
const BAD = [
  ['an unknown field', 'teams/captain.yaml', 'use_when: a test\nnot_when: never\nroles:\n  agent: {model: top}\nrolez: 1\nflow:\n  - agent: do task\n  - agent: read task\n',
    'line 5: unknown field "rolez"', 'a team has: use_when, not_when, roles, flow'],
  ['a field that is not there', 'skills/x.yaml', 'use_when: a test\nsteps:\n  - one\n', 'line 1: a skill has no proof', 'add proof:'],
  ['a value not in the list', 'teams/x.yaml', TEAM.replace('standard', 'huge'), 'line 3: wrong model', 'model is one of: light, standard, strong, top, same'],
  ['a sentence too long', 'skills/x.yaml', SKILL.replace('a test', 'a'.repeat(91)), 'line 1: wrong use_when', 'use_when is one line of words, at most 90 characters'],
  ['too many steps', 'skills/x.yaml', 'use_when: a test\nsteps:\n  - a\n  - b\n  - c\n  - d\n  - e\nproof: a test\n', 'line 2: wrong steps', 'steps is a list of 1 to 4'],
  ['a step too long', 'skills/x.yaml', SKILL.replace('- one', `- ${'a'.repeat(61)}`), 'line 3: wrong step 1', 'step 1 is one line of words, at most 60 characters'],
  ['YAML that cannot be read', 'tools/x.yaml', 'use_when: a test\nrun: "node\n', 'line 3: not readable YAML', 'correct the YAML on that line'],
  ['not a map', 'tools/x.yaml', '- one\n', 'line 1: not a tool', 'a tool has: use_when, run'],
  ['more than 30 lines', 'skills/x.yaml', `${SKILL}${'# more\n'.repeat(27)}`, 'line 31: over 30 lines', 'cut it: a pattern is read in ten seconds'],
  ['a folder that is no kind', 'teem/x.yaml', TEAM, ': not read here', 'move it into one of teams, skills, workers, tools, workflows in .ldgr/plugins/'],
  ['a name that is no name', 'teams/My Team.yaml', TEAM, ': not a plugin file', 'name it teams/<name>.yaml, in small letters'],
  ['a role nobody has', 'teams/x.yaml', TEAM.replace('- agent: do', '- agnet: do'), 'line 6: no role "agnet"', 'roles here: agent'],
  ['a word that is no step', 'teams/x.yaml', TEAM.replace('read task', 'reed task'), 'line 5: "reed task" is not a step', 'a step is: read wave, read task, share <role>, tell task, do task'],
  ['a role that does before it reads', 'teams/x.yaml', TEAM.replace('  - agent: read task\n', ''), 'line 5: agent is to do before reading, or being shared with', 'put - agent: read task first'],
  ['a flow that ends otherwise', 'teams/x.yaml', `${TEAM}  - agent: tell task\n`, 'line 7: the last step is not "do task"', 'end the flow with - <role>: do task'],
  ['a role with no step', 'teams/x.yaml', TEAM.replace('flow:', '  extra: {model: same}\nflow:'), 'line 4: role "extra" has no step', 'give extra a step, or take the role out'],
  ['a skill naming no tool', 'skills/x.yaml', `${SKILL}tool: nosuch\n`, 'line 5: no tool "nosuch"', 'tools here: link-check, page-render, unit-tests'],
  ['a workflow naming no skill', 'workflows/x.yaml', 'use_when: a test\ntasks:\n  - title: One\n    accept: it works\n    skill: nosuch\n  - title: Two\n    accept: it works\n', 'line 5: no skill "nosuch"', 'skills here: build, fix, research, review'],
];

for (const [name, file, text, why, fix] of BAD) {
  test(`a bad file is named by check, and nothing is refused: ${name}`, (t) => {
    const p = project(t);
    own(p, { [file]: text });
    const said = p.ok('check');
    assert.ok(said.includes(`plugins/${file}${why.startsWith(':') ? '' : ' '}${why}`), said);
    assert.ok(said.includes(`\n  fix: ${fix}`), said);
    assert.equal(said.match(/^warned:/gm).length, 1, said);
    p.task();
  });
}

test('a version released while the module was off may hold a bad file: once on, that file is passed over', (t) => {
  const p = project(t);
  p.ok('module', 'off', 'patterns');
  own(p, { 'skills/fix.yaml': SKILL, 'skills/broken.yaml': 'rolez: 1\n' });
  p.ok('module', 'on', 'patterns');
  p.task('Do it', '--skill', 'fix');
  assert.match(p.ok('brief', 'T1'), /proof +a test/);
  assert.match(p.no('task', 'Another', '--accept', 'it works', '--skill', 'broken'), /unknown-skill: no skill "broken"/);
});

// ---------- a file that is there and not in force: 3.0.0 read these from the contract, and its users released them there ----------

const OWN_SKILL = 'use_when: words are wanted\nsteps:\n  - say who reads it\nproof: the page, read\ntool: links\n';
const LINKS_TOOL = 'use_when: pages link\nrun: node links.mjs\n';
const PAIR = 'use_when: two work\nroles:\n  a: {model: strong}\n  b: {model: light}\nflow:\n  - a: read task\n  - a: share b\n  - b: do task\n';
const SHIP = 'use_when: ours\ntasks:\n  - title: Draft\n    accept: drafted\n    skill: write\n  - title: Cut\n    accept: cut\n';
const RELEASED = { 'skills/write.yaml': OWN_SKILL, 'tools/links.yaml': LINKS_TOOL };

/** A released version holding these files, as 3.0.0 left one behind. */
function released(p, files) {
  p.ok('draft');
  for (const [name, text] of Object.entries(files)) write(at(p, 'v1.1', name), text);
  assert.equal(release(p, 'v1.1').code, 0);
}
/** A task with this skill on record, filed while nothing judged the word. */
function usedBefore(p, skill) {
  p.ok('module', 'off', 'patterns');
  p.ok('task', 'Old', '--accept', 'it works', '--skill', skill);
  p.ok('module', 'on', 'patterns');
}
/** Every file the refusal's fix names, copied where it says. */
function obey(p, said) {
  const fix = /^ {2}fix: (.*)$/m.exec(said)[1], first = /\.ldgr\/contract\/\S+?\.yaml/.exec(said)[0];
  const copies = [...fix.matchAll(/copy (\S+) to (\.ldgr\/plugins\/\S*?\/)/g)];
  assert.ok(copies.length, fix);
  for (const [, from, to] of copies) {
    const file = from === 'it' ? first : from;
    write(join(p.dir, to, file.split('/').at(-1)), readFileSync(join(p.dir, file), 'utf8'));
  }
}
const add = (p, ...rest) => ['task', 'New', '--accept', 'it works', ...rest];
const ledger = (p) => readFileSync(join(ledgerIn(p.dir), 'ledger.jsonl'), 'utf8');

for (const before of [true, false]) {
  test(`a released skill not copied: task is refused with the fix, and taken once it is done (name used before: ${before})`, (t) => {
    const p = project(t);
    released(p, RELEASED);
    if (before) usedBefore(p, 'write');
    const was = ledger(p), said = p.no(...add(p, '--skill', 'write'));
    assert.equal(ledger(p), was);
    assert.match(said, /unknown-skill: no skill "write"; skills here: .*contract\/v1\.1\/patterns\/skills\/write\.yaml: not read here/);
    assert.match(said, /^ {2}fix: copy it to \.ldgr\/plugins\/skills\/ \(mkdir -p\), and copy \.ldgr\/contract\/v1\.1\/patterns\/tools\/links\.yaml to \.ldgr\/plugins\/tools\/ \(mkdir -p\)$/m);
    assert.match(p.no('wave', 'W1', '--title', 'One', '--goal', 'one', '--skill', 'write'), /skills\/write\.yaml/);
    obey(p, said);
    p.ok(...add(p, '--skill', 'write'));
    assert.deepEqual(p.lines().findLast((l) => l.kind === 'task').steps, ['say who reads it']);
  });
}

test('a task filed with such a skill starts with a warning, is not done until it is copied, and a pass is only warned', (t) => {
  const p = project(t);
  released(p, RELEASED);
  usedBefore(p, 'write');
  const start = p.ok('start', 'T1', '--who', 'dee');
  assert.match(start, /warned: skill-left-out .*skill "write".*steps and check are not in force.*fix: copy it to \.ldgr\/plugins\/skills\/ \(mkdir -p\)/);
  const said = p.no('done', 'T1', '--who', 'dee', '--evidence', 'test:a');
  assert.match(said, /not-in-force: T1 takes skill "write"/);
  obey(p, said);
  assert.match(p.ok('brief', 'T1'), /^proof {4}the page, read$/m);
  p.ok('done', 'T1', '--who', 'dee', '--evidence', 'test:a');
  assert.doesNotMatch(p.ok('verdict', 'T1', '--result', 'pass', '--who', 'gil', '--evidence', 'test:a'), /skill-left-out/);

  const q = project(t);
  q.ok('module', 'off', 'patterns');
  q.ok('task', 'Old', '--accept', 'it works', '--skill', 'write');
  q.ok('start', 'T1', '--who', 'dee');
  q.ok('done', 'T1', '--who', 'dee', '--evidence', 'test:a');
  q.ok('module', 'on', 'patterns');
  released(q, RELEASED);
  assert.match(q.ok('verdict', 'T1', '--result', 'pass', '--who', 'gil', '--evidence', 'test:a'), /warned: skill-left-out .*skill "write"/);
  q.ok('check');
});

test('a wave\'s skill holds the same at done', (t) => {
  const p = project(t);
  p.ok('module', 'off', 'patterns');
  p.ok('wave', 'W1', '--title', 'One', '--goal', 'one', '--skill', 'write');
  p.ok('task', 'Old', '--accept', 'it works', '--wave', 'W1');
  p.key();
  assert.equal(p.call(['exception', 'T1', '--rule', 'wave-not-ready', '--evidence', 'test:a', 'go anyway', '--who', 'owner'], { env: atTerminal() }).code, 0);
  p.ok('start', 'T1', '--who', 'dee');
  p.ok('module', 'on', 'patterns');
  released(p, RELEASED);
  assert.match(p.no('done', 'T1', '--who', 'dee', '--evidence', 'test:a'), /not-in-force: T1 takes skill "write"/);
});

test('teams and workflows of the project\'s own go through the same check, and brief stays open for a core name', (t) => {
  const p = project(t);
  released(p, { ...RELEASED, 'teams/pair.yaml': PAIR, 'teams/captain.yaml': TEAM, 'workflows/ship.yaml': SHIP, 'workflows/release.yaml': SHIP,
    'workers/codex.yaml': 'models: {light: lil, standard: mid, strong: big, top: huge}\n' });
  p.task();
  const teams = /fix: copy it to \.ldgr\/plugins\/teams\/ \(mkdir -p\)$/m;
  assert.match(p.no('start', 'T1', '--who', 'ana', '--team', 'pair'), /unknown-team: no team "pair"[^]*teams\/pair\.yaml/);
  assert.match(p.no('start', 'T1', '--who', 'ana', '--team', 'pair'), teams);
  assert.match(p.no('brief', 'T1', '--team', 'pair'), teams);
  assert.match(p.no('start', 'T1', '--who', 'ana', '--team', 'captain'), /not-in-force: your team "captain"[^]*core captain would stand in[^]*fix: copy it to \.ldgr\/plugins\/teams\/ \(mkdir -p\)/);
  const shown = p.ok('brief', 'T1', '--team', 'captain');
  assert.match(shown, /^team {5}captain \(core\)$/m);
  assert.match(shown, /warned: \.ldgr\/contract\/v1\.1\/patterns\/teams\/captain\.yaml: not read here\n +fix: copy it to \.ldgr\/plugins\/teams\/ \(mkdir -p\)/);
  assert.match(shown, /warned: \.ldgr\/contract\/v1\.1\/patterns\/workers\/codex\.yaml: not read here/);
  // The core name first: its file leads to a skill, and that to a tool, and the one fix names all three.
  const first = p.no('task', 'Go', '--accept', 'it works', '--workflow', 'release');
  assert.match(first, /workflows\/release\.yaml/);
  assert.match(first, /fix: copy it to \.ldgr\/plugins\/workflows\/ \(mkdir -p\), and copy \S*skills\/write\.yaml to \.ldgr\/plugins\/skills\/ \(mkdir -p\), and copy \S*tools\/links\.yaml to \.ldgr\/plugins\/tools\/ \(mkdir -p\)$/m);
  obey(p, first);
  const second = p.no('task', 'Go', '--accept', 'it works', '--workflow', 'ship');
  assert.match(second, /unknown-workflow: no workflow "ship"[^]*\n {2}fix: copy it to \.ldgr\/plugins\/workflows\/ \(mkdir -p\)$/m);
  obey(p, second);
  p.ok('task', 'Go', '--accept', 'it works', '--workflow', 'ship');
});

test('a tool of the project\'s own under a core name: a skill that names it is refused until it is copied', (t) => {
  const p = project(t, { recheck: 'yes' });
  released(p, { 'tools/unit-tests.yaml': 'use_when: ours\nrun: node t.mjs\n' });
  own(p, { 'skills/tested.yaml': `${SKILL}tool: unit-tests\n` });
  const said = p.no(...add(p, '--skill', 'tested'));
  assert.match(said, /not-in-force: your skill "tested"[^]*tools\/unit-tests\.yaml/);
  obey(p, said);
  p.ok(...add(p, '--skill', 'tested'));
  assert.equal(p.lines().findLast((l) => l.kind === 'task').rerun, 'node t.mjs');
});

test('a core name: the project\'s own released file is not passed over, and what 3.0.0 itself wrote there is', (t) => {
  const p = project(t);
  const seeded = (kind, name) => readFileSync(join(SHIPPED, kind, `${name}.yaml`), 'utf8');
  // Core's solo as 3.0.0 wrote it into a contract: the role had another name.
  released(p, { 'skills/build.yaml': seeded('skills', 'build'), 'teams/solo.yaml': seeded('teams', 'solo').replaceAll('worker', 'agent'), 'skills/fix.yaml': SKILL });
  p.task('Do it', '--skill', 'build');
  p.ok('start', 'T1', '--who', 'ana', '--team', 'solo');
  assert.doesNotMatch(p.ok('brief', 'T1', '--team', 'solo'), /warned:/);
  p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a');
  assert.match(p.no(...add(p, '--skill', 'fix')), /not-in-force: your skill "fix"[^]*core fix would stand in/);
});

const NOT_READ = [
  ['a damaged file', 'skills/write.yaml', 'use_when: a test\n', /skills\/write\.yaml line 1: a skill has no steps/],
  ['a file ending .yml', 'skills/write.yml', SKILL, /skills\/write\.yml: not a plugin file/],
  ['a file in no kind\'s folder', 'write.yaml', SKILL, /plugins\/write\.yaml: not read here/],
];
for (const [what, file, text, why] of NOT_READ) {
  test(`${what} is never a free word: task and done are refused, start is not`, (t) => {
    const p = project(t);
    usedBefore(p, 'write');
    own(p, { [file]: text });
    const was = ledger(p);
    assert.match(p.no(...add(p, '--skill', 'write')), why);
    assert.equal(ledger(p), was);
    assert.match(p.ok('start', 'T1', '--who', 'dee'), /warned: skill-left-out /);
    p.ok('go');
    p.ok('brief', 'T1');
    p.ok('note', 'T1', 'half way', '--who', 'dee');
    assert.match(p.no('done', 'T1', '--who', 'dee', '--evidence', 'test:a'), why);
    p.ok('block', 'T1', 'which one?', '--who', 'dee', '--type', 'decision');
  });
}

const CORE_NOT_READ = [
  ['a damaged file', 'skills/fix.yaml', 'use_when: a test\n', /skills\/fix\.yaml line 1: a skill has no steps/],
  ['a file ending .yml', 'skills/fix.yml', SKILL, /skills\/fix\.yml: not a plugin file/],
  ['a file in no kind\'s folder', 'fix.yaml', SKILL, /plugins\/fix\.yaml: not read here/],
];
for (const [what, file, text, why] of CORE_NOT_READ) {
  test(`${what} of a core name: core stands in, and task, start and done say so in one line`, (t) => {
    const p = project(t);
    own(p, { [file]: text });
    for (const said of [p.ok(...add(p, '--skill', 'fix')), p.ok('start', 'T1', '--who', 'dee'), p.ok('done', 'T1', '--who', 'dee', '--evidence', 'test:a')]) {
      const rows = said.split('\n').filter((row) => row.startsWith('warned: core-used '));
      assert.equal(rows.length, 1, said);
      assert.match(rows[0], /core fix is used, not yours: .*; fix: /);
      assert.match(rows[0], why);
    }
    assert.doesNotMatch(p.ok('verdict', 'T1', '--result', 'pass', '--who', 'gil', '--evidence', 'test:a'), /core-used/);
  });
}

test('a damaged file of a core team or workflow: core stands in, and the skill its own file names holds nothing back', (t) => {
  const p = project(t);
  own(p, { 'teams/captain.yaml': 'use_when: a test\n', 'skills/write.yaml': 'use_when: a test\n',
    'workflows/release.yaml': SHIP });
  const filed = p.ok('task', 'Go', '--accept', 'it works', '--workflow', 'release');
  assert.match(filed, /warned: core-used .*core release is used, not yours/);
  assert.equal(filed.match(/^warned: core-used /gm).length, 1, filed);
  assert.match(p.ok('start', 'T1', '--who', 'ana', '--team', 'captain'), /warned: core-used .*core captain is used, not yours/);
});

test('a core name in a draft is no release: 3.0.0 never held work to it, so it is warned and not refused', (t) => {
  const p = project(t);
  p.ok('draft');
  write(at(p, 'v1.1', 'skills/fix.yaml'), SKILL);
  assert.match(p.ok(...add(p, '--skill', 'fix')), /warned: core-used /);
});

test('a word with no file anywhere stays free, and with the module off no file is looked at', (t) => {
  const p = project(t);
  released(p, RELEASED);
  usedBefore(p, 'typing');
  assert.doesNotMatch(p.ok(...add(p, '--skill', 'typing')), /warned: skill/);
  p.ok('start', 'T1', '--who', 'dee');
  p.ok('done', 'T1', '--who', 'dee', '--evidence', 'test:a');
  p.ok('module', 'off', 'patterns');
  p.ok(...add(p, '--skill', 'write'));
});

// ---------- every kind, every state of the copy, every way the release folder can be: never accepted in silence ----------

const TESTED = (tool) => `${SKILL}tool: ${tool}\n`;
const SHIPS = (skill) => `use_when: ours\ntasks:\n  - title: Draft\n    accept: drafted\n    skill: ${skill}\n  - title: Cut\n    accept: cut\n`;
const WORKS = 'models: {light: lil, standard: mid, strong: big, top: huge}\n';
const BROKEN = 'runn: half\n';
const CAST = {
  own: { skill: 'write', tool: 'pages', team: 'pair', workflow: 'ship', worker: 'codex' },
  core: { skill: 'build', tool: 'unit-tests', team: 'captain', workflow: 'release', worker: 'claude-code' },
};
/** What the release holds, and the skill of the project's own that names the released tool. */
const heldFiles = (n) => ({
  [`skills/${n.skill}.yaml`]: TESTED('links'), 'tools/links.yaml': LINKS_TOOL, [`tools/${n.tool}.yaml`]: 'use_when: ours\nrun: node t.mjs\n',
  [`teams/${n.team}.yaml`]: PAIR, [`workflows/${n.workflow}.yaml`]: SHIPS(n.skill), [`workers/${n.worker}.yaml`]: WORKS,
});

/** A project as 3.0.0 left it, with work on record under its names; the folders of the release are plain, or links. */
function oldProject(t, naming, linked) {
  const n = CAST[naming], p = project(t);
  p.ok('module', 'off', 'patterns');
  p.ok('task', 'Old', '--accept', 'it works', '--skill', n.skill);
  p.ok('module', 'on', 'patterns');
  own(p, { [`teams/${n.team}.yaml`]: PAIR });
  p.ok('task', 'Teamed', '--accept', 'it works');
  p.ok('start', 'T2', '--who', 'bo', '--team', n.team);
  rmSync(join(ledgerIn(p.dir), 'plugins'), { recursive: true });
  p.ok('draft');
  for (const [name, text] of Object.entries(heldFiles(n))) write(at(p, 'v1.1', name), text);
  const root = at(p, 'v1.1'), folders = linked === 'plain' ? [] : linked === 'patterns' ? [root] : ['skills', 'tools', 'teams', 'workflows', 'workers'].map((kind) => join(root, kind));
  for (const [i, folder] of folders.entries()) {
    renameSync(folder, join(p.dir, `kept${i}`));
    symlinkSync(join('..', '..', '..', ...(linked === 'patterns' ? [] : ['..']), `kept${i}`), folder);
  }
  assert.equal(release(p, 'v1.1').code, 0);
  return p;
}
/** The same project again, elsewhere. */
function copied(t, p) {
  const dir = join(tmp(t), 'proj');
  cpSync(p.dir, dir, { recursive: true, verbatimSymlinks: true });
  const call = (args, opts) => run([...args, '--project', dir], opts);
  const answer = (codes) => (...args) => { const r = call(args); assert.ok(codes.includes(r.code), `ldgr ${args.join(' ')}: ${r.code}\n${r.out}`); return r.out; };
  return { dir, ok: answer([0]), no: answer([1]) };
}
/** Nothing copied; half: a skill without its tool, a workflow without its skill, and of the rest a copy that is not sound; all. */
function copyInto(p, n, state) {
  if (state === 'nothing') return;
  const all = heldFiles(n);
  own(p, { [`skills/tested.yaml`]: TESTED(n.tool) });
  if (state === 'all') return own(p, all);
  own(p, { [`skills/${n.skill}.yaml`]: all[`skills/${n.skill}.yaml`], [`workflows/${n.workflow}.yaml`]: all[`workflows/${n.workflow}.yaml`],
    [`tools/${n.tool}.yaml`]: BROKEN, [`teams/${n.team}.yaml`]: BROKEN, [`workers/${n.worker}.yaml`]: BROKEN });
}

for (const naming of ['own', 'core']) {
  for (const linked of ['plain', 'kind', 'patterns']) {
    test(`${naming} names, ${linked} release folders: no file that is not in force is passed over`, (t) => {
      const n = CAST[naming], base = oldProject(t, naming, linked);
      const named = (kind, name) => new RegExp(linked === 'plain' ? `${kind}s/${name}\\.yaml` : linked === 'kind' ? `patterns/${kind}s: |${kind}s/${name}\\.yaml` : `v1\\.1/patterns: |${kind}s/${name}\\.yaml`);
      for (const state of ['nothing', 'half', 'all']) {
        const p = copied(t, base), cell = `${naming} ${linked} ${state}`;
        copyInto(p, n, state);
        if (state === 'nothing') own(p, { 'skills/tested.yaml': TESTED(n.tool) });
        const checked = p.ok('check'), gone = p.ok('go');
        const files = { skill: n.skill, tool: n.tool, team: n.team, workflow: n.workflow, worker: n.worker };
        if (state === 'all') {
          assert.doesNotMatch(`${checked}${gone}`, /^warned: /m, cell);
          for (const args of [['--skill', n.skill], ['--skill', 'tested'], ['--workflow', n.workflow]]) p.ok(...add(p, ...args));
          p.ok('start', 'T1', '--who', 'ana');
          assert.doesNotMatch(p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a'), /left-out|core-used/, cell);
          assert.doesNotMatch(p.ok('done', 'T2', '--who', 'bo', '--evidence', 'test:a'), /left-out|core-used/, cell);
          continue;
        }
        assert.match(gone, /^warned: /m, cell);
        // Half copied, a skill and a workflow are in plugins/ and sound only with what they name, so check names that instead.
        for (const [kind, name] of Object.entries(files)) {
          const what = state === 'half' && kind === 'skill' ? named('tool', 'links') : state === 'half' && kind === 'workflow' ? named('skill', n.skill) : named(kind, name);
          assert.match(checked, what, `${cell} ${kind}\n${checked}`);
        }
        for (const args of [['--skill', n.skill], ['--skill', 'tested'], ['--workflow', n.workflow]]) {
          assert.match(p.no(...add(p, ...args)), /refused: (not-in-force|unknown-)[^]*\n {2}fix: /, `${cell} task ${args}`);
        }
        assert.match(p.no('task', 'New', '--accept', 'it works', '--skill', n.skill), /tools\/links\.yaml/, cell);
        assert.match(p.ok('start', 'T1', '--who', 'ana'), /warned: skill-left-out /, cell);
        assert.match(p.no('done', 'T1', '--who', 'ana', '--evidence', 'test:a'), /refused: not-in-force: /, cell);
        assert.match(p.no('start', 'T3', '--who', 'cy', '--team', n.team), /refused: /, cell);
        assert.match(p.ok('done', 'T2', '--who', 'bo', '--evidence', 'test:a'), /warned: team-left-out /, cell);
        assert.match(p.ok('brief', 'T1', '--team', 'pod'), new RegExp(`warned: .*(workers/${n.worker})\\.yaml`), cell);
      }
    });
  }
}

test('a linked folder behind a release that leads nowhere, round or to much is passed over, and hangs nothing', (t) => {
  const p = project(t);
  p.ok('draft');
  const root = at(p, 'v1.1');
  for (const kind of ['skills', 'tools', 'teams']) rmSync(join(root, kind), { recursive: true, force: true });
  mkdirSync(root, { recursive: true });
  write(join(p.dir, 'much', 'deep', 'er', 'write.yaml'), SKILL);
  symlinkSync('nowhere', join(root, 'skills'));
  symlinkSync('tools', join(root, 'tools'));
  symlinkSync(p.dir, join(root, 'teams'));
  assert.equal(release(p, 'v1.1').code, 0);
  for (const args of [['go'], ['check'], [...add(p, '--skill', 'fix')], ['start', 'T1', '--who', 'ana'], ['done', 'T1', '--who', 'ana', '--evidence', 'test:a']]) {
    const r = p.call(args, { timeout: 20000 });
    assert.equal(r.code, 0, `${args.join(' ')}: ${r.out}`);
  }
});

test('a workflow says what core stands in for once, and no decision or exception opens the refusal', (t) => {
  const p = project(t);
  own(p, { 'skills/build.yaml': 'use_when: a test\n' });
  const said = p.ok('task', 'Go', '--accept', 'it works', '--workflow', 'new-feature');
  assert.equal(said.match(/^warned: core-used .*core build is used/gm).length, 1, said);
  released(p, { 'skills/fix.yaml': SKILL });
  assert.match(p.no('decision', 'let it pass', '--rule', 'not-in-force', '--mode', 'warn', '--evidence', 'test:a', '--who', 'owner'), /always enforced|unknown-rule/);
  assert.match(p.no('decision', 'enforce it', '--rule', 'skill-left-out', '--mode', 'enforce', '--evidence', 'test:a', '--who', 'owner'), /only warns/);
  p.ok('task', 'Mine', '--accept', 'it works', '--step', 'one');
  p.ok('module', 'off', 'patterns'); p.ok('task', 'Old', '--accept', 'it works', '--skill', 'fix'); p.ok('module', 'on', 'patterns');
  const old = p.lines().findLast((l) => l.kind === 'task' && l.title === 'Old').task;
  p.ok('start', old, '--who', 'ana');
  p.owner('exception', old, '--rule', 'not-in-force', '--evidence', 'test:a', 'let it pass', '--who', 'owner');
  assert.match(p.no('done', old, '--who', 'ana', '--evidence', 'test:a'), /refused: not-in-force/);
});
