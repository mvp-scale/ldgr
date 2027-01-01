// fixtures/old is a project written by the tool as it stood before any rule was tightened. A new rule judges new lines only, so this
// ledger must still check, and read exactly as view.json saved it. Neither file is edited by hand. The moves in it, by task:
// taken over (T1), stepped and finished by another (T2), dropped by another (T3 in hand, T4 before its grade), dropped after failing
// by its own worker (T5), tried again with no reason (T6), started before its need passed (T8), a wave closed with work open (W1),
// graded by whoever noted it (T10), started while its question waits (T11), a question an agent answered (T12), proof naming files
// that are not there (T14), work in an area nobody researched in a wave under way (T16), and a task, wave, decision, lesson,
// handoff and goal each filed twice. Then a question by one who does not hold the task, a drop while its question waits, a start by another
// once it was answered, and a step typed twice. `fixtures/make-old.sh` writes it all again.
import assert from 'node:assert/strict';
import { cpSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { KIT, TYPED, run, tmp } from './helpers.mjs';

const OLD = join(KIT, 'test', 'fixtures', 'old');

/** The child's clock stood still at one moment. What is late or recent is read against the clock, so nothing is left out of the match. */
const stoodAt = (iso) => {
  const ms = Date.parse(iso);
  const stop = `const Real = Date; globalThis.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [${ms}])); } static now() { return ${ms}; } };`;
  return { NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(stop)}` };
};

/** The words the tool has shown for a state since, each beside the one saved. Only these may differ: what the ledger holds is the same. */
const RENAMED = [['"label":"Awaiting verdict"', '"label":"To grade"'], ['"title":"Awaiting verdict"', '"title":"To grade"'], ['"detail":"done, not yet judged"', '"detail":"done, not graded yet"'], ['"label":"Failed, retrying"', '"label":"Failed, try again"'],
  ['"label":"Stalled","detail":"no update since ', '"label":"No update","detail":"since '], [' is stalled: no update since ', ' has had no update since '], [' is stalled, ', ', ']];
const renamed = (saved) => JSON.parse(RENAMED.reduce((text, [was, now]) => text.replaceAll(was, now), JSON.stringify(saved)));

test('a ledger written before the rules changed still checks, and reads as it did', (t) => {
  const dir = join(tmp(t), 'old');
  cpSync(OLD, dir, { recursive: true });                                       // the tool is never pointed at the kept files
  const saved = JSON.parse(readFileSync(join(dir, 'view.json'), 'utf8'));
  const checked = run(['check', '--project', dir]);
  assert.equal(checked.code, 0, checked.out);
  const seen = run(['view', '--project', dir], { env: stoodAt(saved.built) });
  assert.equal(seen.code, 0, seen.out);
  // The view since says how the program is typed, which work in hand nobody is heard on, and each one's time: those lists are new, and all
  // else is as it was.
  const now = JSON.parse(seen.stdout), { quiet, times, ...reports } = now.modules.reports;
  const held = now.tasks.filter((x) => x.lane === 'in_progress').map((x) => x.id);
  assert.deepEqual([quiet.map((q) => q.task), times.map((a) => a.task)], [held, held]);
  assert.deepEqual({ ...now, modules: { ...now.modules, reports } }, { ...renamed(saved), run: TYPED });
});
