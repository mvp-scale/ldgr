// Patterns: core's, and a project's own in .ldgr/plugins/. Optional: off, nothing is read or said. `check` names a bad file with its line
// and its fix, and nothing is refused for it.
import { ledgerIn } from './folder.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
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
