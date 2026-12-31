// Order: a failed task is not started again until why it failed is written; nothing starts before what it needs has passed, and a dropped
// need holds nothing; a wave with work open is not closed; and whoever wrote a note on a task does not grade it. Only new lines are
// judged: an older ledger that did any of these reads as it did.
import assert from 'node:assert/strict';
import test from 'node:test';
import { hashOf, ready, replay, shown, waveStatus } from '../core/engine.mjs';
import { movesFor, nextFor } from '../core/flow.mjs';
import { MODULES } from '../core/store.mjs';
import { project } from './helpers.mjs';

const PROOF = ['--evidence', 'command:npm test'];
const WHY = ['--cause', 'skill', '--resolution', 'retry', ...PROOF, 'the edge was missed'];

const task = (p, id, ...more) => p.ok('task', `Task ${id}`, '--accept', 'it works', '--step', 'build it', '--who', 'pam', ...more);
const work = (p, id, who = 'ana') => { p.ok('start', id, '--who', who); p.ok('done', id, '--who', who, ...PROOF); };
const grade = (p, id, result, who = 'ben') => p.ok('verdict', id, '--result', result, '--who', who, ...PROOF);
/** A wave that starts at once: a project that does research holds a new wave until it is done. */
const wave = (p) => { p.ok('module', 'off', 'standards'); p.ok('wave', 'W1', '--title', 'Page', '--goal', 'It shows', '--who', 'pam'); };
/** A refusal that writes nothing. */
const refused = (p, args, say) => { const before = p.read(); const out = p.no(...args); assert.match(out, say, args.join(' ')); assert.equal(p.read(), before, 'nothing is written'); return out; };
/** The command a refusal or a screen printed, as words to type, with the blanks an agent fills in. */
const typed = (line, who = 'cy') => line.slice(line.indexOf('ldgr ') + 5).replaceAll('<you>', who).replace('<cause>', 'skill').replace('test:<file>', 'command:npm')
  .match(/(?:[^\s"']|"[^"]*"|'[^']*')+/g).map((w) => w.replace(/["']/g, ''));

test('a failed task is not started again until why it failed is written, and then anyone takes it', (t) => {
  const p = project(t);
  task(p, 'T1');
  work(p, 'T1');
  grade(p, 'T1', 'fail');
  for (const who of ['ana', 'cy', 'owner']) {
    const out = refused(p, ['start', 'T1', '--who', who], /^refused: unexplained: T1 failed, and why is not written\n {2}fix: write it first: ldgr postmortem T1 /);
    assert.doesNotMatch(out, /warned/);
  }
  // Nothing offers a start before the reason is written.
  assert.doesNotMatch(p.ok('go', '--who', 'cy'), /ldgr start T1/);
  assert.doesNotMatch(p.ok('brief', 'T1'), /ldgr start T1/);
  p.ok(...typed(p.no('start', 'T1', '--who', 'cy').match(/ldgr postmortem .*/)[0]));
  p.ok('start', 'T1', '--who', 'cy');
});

test('nothing starts before what it needs has passed', (t) => {
  const p = project(t);
  task(p, 'T1');
  task(p, 'T2', '--needs', 'T1');
  const out = refused(p, ['start', 'T2', '--who', 'ana'], /^refused: needs-unmet: T2 needs T1, which has not passed\n {2}fix: .*ldgr brief T1/);
  p.ok(...typed(out.match(/ldgr brief .*/)[0]));
  assert.doesNotMatch(p.ok('go', '--who', 'ana'), /ldgr (start|brief) T2/);
  assert.match(p.ok('brief', 'T2'), /next: Learn\. It waits for T1: ldgr go/);
  work(p, 'T1');
  refused(p, ['start', 'T2', '--who', 'ana'], /needs-unmet/);
  grade(p, 'T1', 'pass');
  p.ok('start', 'T2', '--who', 'ana');
});

test('a dropped need holds nothing: the work that named it is ready', (t) => {
  const p = project(t);
  task(p, 'T1');
  task(p, 'T2', '--needs', 'T1');
  p.ok('drop', 'T1', 'not wanted', '--who', 'pam');
  assert.match(p.ok('brief', 'T2'), /state +ready[\s\S]*T1 dropped/);
  assert.match(p.ok('ready'), /^T2 /m);
  assert.doesNotMatch(p.ok('go'), /nothing is open|1 waiting/);
  p.ok('start', 'T2', '--who', 'ana');
});

test('a wave with work open is not closed, however the work stands', (t) => {
  const p = project(t);
  wave(p);
  const close = ['ceremony', '--closes', 'W1', '--who', 'pam', 'learned nothing'];
  refused(p, close, /^refused: wave-not-complete: wave W1 has no work yet\n {2}fix: file some: ldgr task /);
  task(p, 'T1', '--wave', 'W1');
  const open = () => refused(p, close, /^refused: wave-not-complete: wave W1 still has T1 open\n {2}fix: /);
  assert.match(open(), /finish or drop it first: ldgr brief T1/);
  p.ok('start', 'T1', '--who', 'ana');
  open();
  p.ok('done', 'T1', '--who', 'ana', ...PROOF);
  open();
  grade(p, 'T1', 'fail');
  open();
  p.ok('postmortem', 'T1', ...WHY, '--who', 'ana');
  open();                                        // to be tried again is open
  work(p, 'T1');
  grade(p, 'T1', 'pass');
  p.ok(...close);
  refused(p, close, /^refused: wave-not-complete: wave W1 is closed already\n {2}fix: .*ldgr ready/);
});

test('a wave whose work was all dropped, or left with its reason written, may be closed', (t) => {
  const p = project(t);
  wave(p);
  task(p, 'T1', '--wave', 'W1');
  task(p, 'T2', '--wave', 'W1');
  p.ok('drop', 'T1', 'not wanted', '--who', 'pam');
  work(p, 'T2');
  grade(p, 'T2', 'fail');
  p.ok('postmortem', 'T2', '--cause', 'skill', '--resolution', 'pooled', ...PROOF, '--who', 'ben', 'left for later');
  assert.doesNotMatch(p.ok('ceremony', '--closes', 'W1', '--who', 'pam', 'learned nothing'), /warned/);
});

test('whoever wrote a note on a task while it was open does not grade it, and is not offered it', (t) => {
  const p = project(t);
  task(p, 'T1');
  p.ok('note', 'T1', 'the size is in the spec', '--who', 'pam');
  p.ok('start', 'T1', '--who', 'ana');
  p.ok('note', 'T1', 'try the small case first', '--who', 'Ben');
  p.ok('done', 'T1', '--who', 'ana', ...PROOF);
  p.ok('note', 'T1', 'I looked at it', '--who', 'dee');
  p.ok('handoff', 'T1', '--did', 'checked it', '--next', 'nothing', '--who', 'eve');
  // Noted after it was handed in: that is a grader's own note, and holds nobody back.
  for (const who of ['dee', 'eve']) assert.match(p.ok('go', '--who', who), /ldgr verdict T1/, who);
  for (const who of ['ben', 'pam']) {
    const out = refused(p, ['verdict', 'T1', '--result', 'pass', '--who', who, ...PROOF], /^refused: self-verdict: \w+ wrote a note on T1, so cannot grade it\n {2}fix: another agent grades it: ldgr brief T1/);
    p.ok(...typed(out.match(/ldgr brief .*/)[0]));
    assert.doesNotMatch(p.ok('go', '--who', who), /ldgr verdict T1/, who);
    assert.doesNotMatch(p.ok('brief', 'T1', '--who', who), /ldgr verdict T1/, who);
  }
  assert.match(p.ok('go', '--who', 'ben'), /T1 has your note on it: another agent grades it/);
  assert.match(p.ok('go', '--who', 'cy'), /ldgr verdict T1/);
  grade(p, 'T1', 'fail', 'dee');
  // A new try is judged on who had a hand in it: what was noted on the last one is behind it.
  p.ok('postmortem', 'T1', ...WHY, '--who', 'cy');
  work(p, 'T1');
  grade(p, 'T1', 'pass', 'ben');
});

/** A ledger as an older version wrote it: its lines chained, with no rule of today asked of them. */
function older(lines) {
  let prev = null;
  const raws = lines.map((l, i) => {
    const raw = JSON.stringify({ id: `L${i + 1}`, ts: new Date(Date.UTC(2026, 0, 1, 10, i)).toISOString(), text: `${l.kind} by ${l.who}`, ...l, prev });
    prev = hashOf(raw);
    return raw;
  });
  return replay(`${raws.join('\n')}\n`, { modules: MODULES, enabled: [] });
}

test('an older ledger that did what is now refused still reads, and its dropped need holds nothing', () => {
  const E = [{ type: 'test', ref: 'x' }], does = (task, who) => [{ kind: 'start', who, task }, { kind: 'done', who, task, evidence: E }];
  const filed = (id, more) => ({ kind: 'task', who: 'op', task: id, title: id, acceptance: ['it works'], steps: ['one'], wave: 'W1', ...more });
  const verdict = (task, who, result) => ({ kind: 'verdict', who, task, result, criteria: [{ criterion: 'it works', result }], evidence: E });
  const st = older([{ kind: 'wave', who: 'op', wave: 'W1', title: 'W', goal: 'g' }, filed('T1'), filed('T2', { needs: ['T1'] }), filed('T3'), filed('T4', { needs: ['T3'] }),
    // A start before what it needs, a note writer's grade, a new try with no reason, and a wave closed with work open.
    ...does('T2', 'ana'), { kind: 'note', who: 'ben', task: 'T2', text: 'a hint' }, verdict('T2', 'ben', 'fail'), ...does('T2', 'ana'),
    { kind: 'ceremony', who: 'op', ceremony: 'C1', closes: ['W1'] }, { kind: 'drop', who: 'op', task: 'T3' }]);
  assert.equal(st.tasks.T2.status, 'completed');
  assert.equal(st.tasks.T2.attempts, 2);
  assert.equal(waveStatus(st, 'W1'), 'closed');
  assert.equal(shown(st, st.tasks.T4), 'ready');
});

test('work an older ledger left to be tried again, with its need unmet, is not offered a start', () => {
  const st = older([{ kind: 'task', who: 'op', task: 'T1', title: 'one', acceptance: ['a'] }, { kind: 'task', who: 'op', task: 'T2', title: 'two', acceptance: ['a'], needs: ['T1'] },
    { kind: 'start', who: 'ana', task: 'T2' }, { kind: 'done', who: 'ana', task: 'T2', evidence: [{ type: 'test', ref: 'x' }] },
    { kind: 'verdict', who: 'ben', task: 'T2', result: 'fail', criteria: [{ criterion: 'a', result: 'fail' }], evidence: [{ type: 'test', ref: 'x' }] },
    { kind: 'postmortem', who: 'ben', task: 'T2', cause: 'skill', resolution: 'retry', evidence: [{ type: 'test', ref: 'x' }] }]);
  assert.deepEqual(ready(st).map((r) => r.task), ['T1']);
  assert.match(nextFor(st, 'T2', 'cy'), /It waits for T1/);
  assert.doesNotMatch(JSON.stringify(movesFor(st, st.tasks.T2, 'cy')), /You take T2/);
});
