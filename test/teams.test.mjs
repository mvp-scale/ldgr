// Workflows and teams. A workflow files its tasks in a fixed order held by --needs, which is a refusal, so nothing skips a step. A start
// may name a team: it is kept with the contract version in force, and a team that is not there is refused by name, on new lines only.
import { ledgerIn } from './folder.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { project } from './helpers.mjs';

/** A project with the shipped patterns released. */
function ready(t) {
  const p = project(t);
  p.ok('module', 'on', 'patterns');
  p.owner('release', 'v1.1', '--by', 'owner');
  return p;
}
/** The next version, changed and released. */
function next(p, version, change) {
  p.ok('draft');
  change((name, text) => { const path = join(ledgerIn(p.dir), 'contract', version, 'patterns', name); mkdirSync(dirname(path), { recursive: true }); if (text === null) rmSync(path); else writeFileSync(path, text); });
  p.owner('release', version, '--by', 'owner');
}
const tasks = (p) => p.lines().filter((l) => l.kind === 'task');
const starts = (p) => p.lines().filter((l) => l.kind === 'start');
const pass = (p, id) => {
  const card = tasks(p).find((l) => l.task === id);
  p.ok('start', id, '--who', 'ana');
  for (const n of (card.steps ?? []).keys()) p.ok('step', id, String(n + 1), '--who', 'ana');
  p.ok('done', id, '--who', 'ana', '--evidence', 'test:a');
  p.ok('verdict', id, '--result', 'pass', '--who', 'ben', '--evidence', 'test:a');
};

test('a workflow files its tasks in order, and a later one does not start before the one before has passed', (t) => {
  const p = ready(t);
  const said = p.ok('task', 'Share by link', '--accept', 'a link opens the bill', '--workflow', 'look-build-try', '--who', 'lead');
  assert.match(said, /^T1, T2, T3 task recorded/m);
  const filed = tasks(p);
  assert.deepEqual(filed.map((l) => [l.task, l.title, l.needs]), [['T1', 'Look first: Share by link', undefined], ['T2', 'Build it: Share by link', ['T1']], ['T3', 'Try it: Share by link', ['T2']]]);
  assert.deepEqual(filed[1].skills, ['build']);
  assert.deepEqual(filed[1].steps.length, 3, "the step's skill gives the card its steps");
  assert.equal(filed[0].steps.length, 2);
  assert.deepEqual(filed[2].acceptance, ['used as a person would use it, with no fault', 'a link opens the bill']);
  assert.match(p.no('start', 'T2', '--who', 'ana'), /needs-unmet: T2 needs T1/);
  assert.match(p.no('start', 'T3', '--who', 'ana'), /needs-unmet: T3 needs T2/);
  pass(p, 'T1');
  p.ok('start', 'T2', '--who', 'ana');
});

test('a workflow typed again is on record already, and an unknown one is refused by name', (t) => {
  const p = ready(t);
  const type = ['task', 'Share by link', '--workflow', 'look-build-try', '--who', 'lead'];
  p.ok(...type);
  assert.match(p.ok(...type), /^already recorded as T1$/m);
  assert.equal(tasks(p).length, 3);
  assert.match(p.no('task', 'More', '--workflow', 'nosuch'), /unknown-workflow: no workflow "nosuch" in contract v1\.1; workflows here: look-build-try/);
});

test('a start that names a team keeps it with the contract version, and the brief says it as calls', (t) => {
  const p = ready(t);
  // A wave waits for a goal and practices, which are not what is tried here.
  p.ok('goal', 'it works', '--measure', 'faults', '--target', '0 of 200');
  p.ok('standards', '--start', 'base', '--who', 'lead');
  p.ok('wave', 'W1', '--title', 'One', '--goal', 'one');
  p.task('Do it', '--wave', 'W1');
  const brief = p.ok('brief', 'T1', '--team', 'captain');
  assert.match(brief, /^team {5}captain \(v1\.1\)$/m);
  assert.match(brief, /captain {2}opus, high effort/);
  assert.match(brief, /crew {5}same model, same effort, 2-5 of them/);
  assert.match(brief, /1\. captain {2}ldgr go W1\n +2\. captain {2}start crew as forks of this session, within 5 min\n +3\. crew {5}ldgr brief T1\n +4\. crew {5}ldgr start T1 --who <you> --team captain\n +ldgr done T1 --who <you> --evidence test:<file>/);
  assert.doesNotMatch(p.ok('brief', 'T1'), /^team/m);
  p.ok('start', 'T1', '--who', 'ana', '--team', 'captain');
  assert.deepEqual([starts(p)[0].team, starts(p)[0].contract], ['captain', 'v1.1']);
});

test('a team that is not there is refused, naming the teams here; a retired one the same way', (t) => {
  const p = ready(t);
  p.task();
  assert.match(p.no('start', 'T1', '--who', 'ana', '--team', 'skippers'), /unknown-team: no team "skippers" in contract v1\.1; teams here: captain, pod, solo/);
  assert.match(p.no('brief', 'T1', '--team', 'skippers'), /no team "skippers"/);
  p.ok('start', 'T1', '--who', 'ana', '--team', 'captain');
  next(p, 'v1.2', (put) => put('teams/captain.yaml', null));
  p.task('Another');
  assert.match(p.no('start', 'T2', '--who', 'ana', '--team', 'captain'), /no team "captain" in contract v1\.2; teams here: pod, solo/);
  // The line written before still reads, and its work goes on.
  p.ok('check');
  p.ok('step', 'T1', '1', '--who', 'ana');
});

test('a team is scored at a task\'s first grade, beside solo', (t) => {
  const p = ready(t);
  p.task('One');
  p.ok('start', 'T1', '--who', 'ana', '--team', 'pod');
  p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a');
  p.ok('verdict', 'T1', '--result', 'pass', '--who', 'ben', '--evidence', 'test:a');
  p.task('Two');
  pass(p, 'T2');
  p.task('Three');
  assert.match(p.ok('brief', 'T3', '--team', 'pod'), /^team {5}pod \(v1\.1\): 1 of 1 passed first time \(solo 1 of 1\)$/m);
});

test('a project with no patterns refuses a team by name, and takes a start without one', (t) => {
  const p = project(t);
  p.ok('module', 'on', 'patterns');
  p.task();
  assert.match(p.no('start', 'T1', '--who', 'ana', '--team', 'captain'), /unknown-team: no team "captain": no team is released here/);
  p.ok('start', 'T1', '--who', 'ana');
});

test('with the module off, --team and --workflow say which module they belong to', (t) => {
  const p = project(t);
  p.task();
  assert.match(p.no('start', 'T1', '--team', 'captain'), /--team belongs to the patterns module, which is off/);
  assert.match(p.no('brief', 'T1', '--team', 'captain'), /--team belongs to the patterns module, which is off|brief does not take --team/);
  assert.match(p.no('task', 'x', '--workflow', 'y'), /--workflow belongs to the patterns module, which is off/);
});
