// Patterns: the files in a contract's patterns/ folder. Optional: off, or with no files, nothing is read or said. A bad file is told at
// `draft` with its file, its line and its fix, and is refused at `release`.
import { ledgerIn } from './folder.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { atTerminal, project } from './helpers.mjs';

const SHIPPED = ['skills/build.yaml', 'skills/fix.yaml', 'teams/captain.yaml', 'teams/pod.yaml', 'teams/solo.yaml', 'tools/check.yaml',
  'workers/claude-code.yaml', 'workflows/look-build-try.yaml'];
const at = (p, version, file = '') => join(ledgerIn(p.dir), 'contract', version, 'patterns', file);
const write = (path, text) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
const released = (p, version) => existsSync(join(ledgerIn(p.dir), 'contract', version, 'release.yaml'));
/** The owner releases at their own terminal. */
const release = (p, version) => { p.key(); return p.call(['release', version, '--by', 'owner'], { env: atTerminal() }); };
const filesUnder = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath ?? e.path, e.name).slice(dir.length)).sort();

/** A project with the module on and its own draft of the shipped files. */
function drafted(t) {
  const p = project(t);
  p.ok('module', 'on', 'patterns');
  return p;
}

test('off until asked for: init leaves it off, and a release is not looked at', (t) => {
  const p = project(t);
  assert.doesNotMatch(p.ok('module'), /^on {3}patterns$/m);
  p.ok('draft');
  assert.equal(existsSync(at(p, 'v1.1')), false);
  write(at(p, 'v1.1', 'teams/nonsense.yaml'), 'rolez: 1\n');   // readable YAML of no known shape: today's release takes it
  assert.equal(release(p, 'v1.1').code, 0);
  assert.doesNotMatch(p.ok('draft'), /patterns/);
});

test('an older project is told of it on upgrade, and not switched', (t) => {
  const p = project(t);
  assert.match(p.ok('upgrade'), /This version also has patterns, which is off here \(runs = agents\)\. To turn it on: ldgr module on patterns/);
  assert.doesNotMatch(p.ok('module'), /^on {3}patterns$/m);
});

test('switched on, the shipped files are put in a draft: short, clean and ready to release', (t) => {
  const p = drafted(t);
  assert.deepEqual(filesUnder(at(p, 'v1.1')).map((f) => f.replace(/^\//, '')), SHIPPED);
  for (const file of SHIPPED) assert.ok(readFileSync(at(p, 'v1.1', file), 'utf8').trimEnd().split('\n').length <= 20, `${file} is read in ten seconds`);
  assert.doesNotMatch(p.ok('draft'), /line \d|fix:/);
  const r = release(p, 'v1.1');
  assert.equal(r.code, 0, r.out);
});

test('with the module on and no pattern files, a release and a draft say nothing of patterns', (t) => {
  const p = drafted(t);
  rmSync(at(p, 'v1.1'), { recursive: true });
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
  ['a folder that is no kind', 'teem/x.yaml', TEAM, 'line 1: not a pattern file', 'name it teams|skills|workers|tools|workflows/<name>.yaml, in small letters'],
  ['a name that is no name', 'teams/My Team.yaml', TEAM, 'line 1: not a pattern file', 'name it teams|skills|workers|tools|workflows/<name>.yaml, in small letters'],
  ['a role nobody has', 'teams/x.yaml', TEAM.replace('- agent: do', '- agnet: do'), 'line 6: no role "agnet"', 'roles here: agent'],
  ['a word that is no step', 'teams/x.yaml', TEAM.replace('read task', 'reed task'), 'line 5: "reed task" is not a step', 'a step is: read wave, read task, share <role>, tell task, do task'],
  ['a role that does before it reads', 'teams/x.yaml', TEAM.replace('  - agent: read task\n', ''), 'line 5: agent is to do before reading, or being shared with', 'put - agent: read task first'],
  ['a flow that ends otherwise', 'teams/x.yaml', `${TEAM}  - agent: tell task\n`, 'line 7: the last step is not "do task"', 'end the flow with - <role>: do task'],
  ['a role with no step', 'teams/x.yaml', TEAM.replace('flow:', '  extra: {model: same}\nflow:'), 'line 4: role "extra" has no step', 'give extra a step, or take the role out'],
  ['a skill naming no tool', 'skills/x.yaml', `${SKILL}tool: nosuch\n`, 'line 5: no tool "nosuch"', 'tools here: check'],
  ['a workflow naming no skill', 'workflows/x.yaml', 'use_when: a test\ntasks:\n  - title: One\n    accept: it works\n    skill: nosuch\n  - title: Two\n    accept: it works\n', 'line 5: no skill "nosuch"', 'skills here: build, fix'],
];

for (const [name, file, text, why, fix] of BAD) {
  test(`a bad file is told at draft and refused at release: ${name}`, (t) => {
    const p = drafted(t);
    write(at(p, 'v1.1', file), text);
    const told = `patterns/${file} ${why}\n  fix: ${fix}`;
    assert.ok(p.ok('draft').includes(told), p.ok('draft'));
    const r = release(p, 'v1.1');
    assert.equal(r.code, 1, r.out);
    assert.ok(r.out.includes(told.replaceAll('\n', '\n  ')), r.out);
    assert.match(r.out, /^refused: not releasing v1\.1: 1 problem in its files/);
    assert.equal(released(p, 'v1.1'), false);
  });
}

test('a version released while the module was off may hold a bad file: once on, that file is passed over', (t) => {
  const p = project(t);
  p.ok('draft');
  write(at(p, 'v1.1', 'skills/fix.yaml'), SKILL);
  write(at(p, 'v1.1', 'skills/broken.yaml'), 'rolez: 1\n');
  assert.equal(release(p, 'v1.1').code, 0);
  p.ok('module', 'on', 'patterns');
  p.task('Do it', '--skill', 'fix');
  assert.match(p.ok('brief', 'T1'), /proof +a test/);
  assert.match(p.ok('task', 'Another', '--accept', 'it works', '--skill', 'broken'), /warned: unknown-skill/);
});
