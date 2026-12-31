// The dry run, `ldgr try W1`: the real rules on the state in memory, stand-in agents, and nothing written. It shows a quiet agent being
// taken over, a planted fail and its retry, what each agent reads, and why anything could not be played.
import { ledgerIn } from './folder.mjs';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { skillText } from '../core/agents.mjs';
import { project } from './helpers.mjs';

/** Two tasks in one wave, the second waiting for the first, in a project with the dry run on. */
function wave(t, options, ...first) {
  const p = project(t, options);
  p.ok('module', 'on', 'tryout');
  p.ok('goal', 'Bills split to the cent', '--measure', 'bills that do not add up', '--target', '0 of 200', '--who', 'lead');
  p.ok('standards', '--start', 'base', '--who', 'lead');
  p.ok('wave', 'W1', '--title', 'Split', '--goal', 'A bill is split', '--who', 'lead');
  p.task('Split a bill', '--wave', 'W1', '--who', 'lead', ...first);
  p.task('Show each share', '--wave', 'W1', '--needs', 'T1', '--who', 'lead');
  return p;
}

/** Every file the project's ledger folder holds, byte for byte. */
const bytes = (dir) => Object.fromEntries(readdirSync(dir, { recursive: true }).map(String).sort()
  .filter((name) => statSync(join(dir, name)).isFile()).map((name) => [name, readFileSync(join(dir, name), 'base64')]));

test('a dry run writes nothing and ends in a pass', (t) => {
  const p = wave(t), before = bytes(ledgerIn(p.dir));
  const said = p.ok('try', 'W1');
  assert.deepEqual(bytes(ledgerIn(p.dir)), before);
  assert.match(said, /Nothing is written/);
  assert.match(said, /not what a model would do/);
  assert.match(said, /All 2 tasks of W1 passed under the rules\.\n$/);
});

test('it shows a quiet agent taken over, the refused starts, a planted fail and what each agent reads', (t) => {
  const said = wave(t).ok('try', 'W1');
  assert.match(said, /lead +reads +\d+ +ldgr go W1\n/);
  assert.match(said, /a1 +reads +\d+ +ldgr go --who a1\n +a1 +reads +\d+ +ldgr brief T1 --who a1\n +a1 +reads +\d+ +ldgr start T1 --who a1\n/);
  assert.match(said, /a1 goes quiet/);
  assert.match(said, /refused: not-owner: a1 has T1: it frees in \d+ min/);
  assert.match(said, /\n +31 minutes pass\n/);
  assert.match(said, /a2 +reads +\d+ +ldgr done T1 --who a2 --evidence command:dry-run/);
  assert.match(said, /grader +reads +\d+ +ldgr verdict T1 --result fail/);
  assert.match(said, /refused: unexplained: T1 failed/);
  assert.match(said, /ldgr postmortem T1 /);
  assert.match(said, /grader +reads +\d+ +ldgr verdict T1 --result pass/);
  assert.match(said, /ldgr start T2 /);
  assert.equal(said.match(/goes quiet/g).length, 1, 'only the first task is made hard');
  assert.match(said, /Read in all: lead \d+, a1 \d+, a2 \d+, grader \d+, a3 \d+, a4 \d+ tokens/);
});

test("a card's command is never run", (t) => {
  const p = wave(t, { recheck: 'yes' }, '--rerun', 'node ran.mjs');
  p.file('ran.mjs', "import { writeFileSync } from 'node:fs';\nwriteFileSync('ran.txt', 'run');\nconsole.log('{}');\n");
  const before = bytes(ledgerIn(p.dir));
  assert.match(p.ok('try', 'W1'), /All 2 tasks of W1 passed/);
  assert.equal(existsSync(join(p.dir, 'ran.txt')), false);
  assert.deepEqual(bytes(ledgerIn(p.dir)), before);
});

test('work that cannot be played is named with why, and work that waits for a grade is only graded', (t) => {
  const p = wave(t);
  p.ok('start', 'T1', '--who', 'ana');
  const held = p.ok('try', 'W1');
  assert.match(held, /Not passed: T1 is in hand by ana/);
  assert.match(held, /Not passed: T2 waits for T1/);
  assert.match(held, /0 of 2 tasks of W1 passed\./);

  p.ok('step', 'T1', '1', '--who', 'ana');
  p.ok('step', 'T1', '2', '--who', 'ana');
  p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a');
  const handed = p.ok('try', 'W1');
  assert.doesNotMatch(handed, /ldgr start T1 /);
  assert.match(handed, /grader +reads +\d+ +ldgr verdict T1 --result pass/);
  assert.match(handed, /All 2 tasks of W1 passed/);
});

test('no wave, or one that is not there, is refused with what to type', (t) => {
  const p = wave(t);
  for (const [args, why] of [[['try'], /try takes one wave/], [['try', 'W9'], /no wave "W9"/], [['try', 'W1', 'W2'], /try takes one wave/]]) {
    const r = p.call(args);
    assert.equal(r.code, 2, r.out);
    assert.match(r.out, why);
    assert.match(r.out, /fix: ldgr try W1/);
  }
});

test('switched off it says how to switch it on, and agents are not told of it', (t) => {
  const p = project(t);
  assert.match(p.no('try', 'W1'), /ldgr module on tryout/);
  p.ok('module', 'on', 'tryout');
  assert.doesNotMatch(p.ok('help'), /ldgr try\b/);
  assert.doesNotMatch(skillText(['sessions', 'tryout']), /`try`|ldgr try\b/);
});
