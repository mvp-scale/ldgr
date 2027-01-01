// A recon that passed and left no goal is not answered with another recon: the line that fills the gap is typed, or the owner is asked
// (.ldgr/cards/no-end.md). Every line here is typed exactly as a screen printed it; only <you> is filled in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync } from 'node:fs';
import { join } from 'node:path';
import { printed as printed_ } from '../sim/random.mjs';
import { CLI, PASS, atTerminal, project, run, tmp } from './helpers.mjs';

const N = ['--evidence', 'file:n'];
const wave = (p, ...more) => p.ok('wave', 'W1', '--title', 'Split', '--goal', 'A bill is split', ...more, '--who', 'captain-1');
const recon = (p, areas = 'all', ...more) => p.ok('task', `Recon: ${areas}`, '--recon', areas, '--wave', 'W1', '--accept', 'one goal and at most 7 practices', '--step', 'ask', ...more);
const work = (p, id) => { p.ok('start', id, '--who', 'worker-1'); p.ok('done', id, '--who', 'worker-1', ...N); };
const grade = (p, id, result = 'pass') => p.ok('verdict', id, '--result', result, '--who', 'grader-1', ...N, ...(result === 'fail' ? ['no goal filed'] : []));
const RECON = /ldgr task "Recon/;
/** The first command on a screen that begins so, cut where the next sentence begins: exactly what a reader would copy. */
const printed = (out, start) => {
  const line = new RegExp(`(ldgr ${start}(?: (?:"[^"]*"|(?![;]|and )[^\\s";]*[^\\s";.?]))+)`).exec(out)?.[1];
  assert.ok(line, `no "ldgr ${start}" line on:\n${out}`);
  return line;
};
/** Typed in a shell as it stands, `ldgr` being the program under test. */
function type(p, line, who = 'captain-1', env = {}) {
  const r = spawnSync('bash', ['-c', `ldgr() { node "${CLI}" "$@"; }\n${line.replaceAll('<you>', who)}`], { cwd: p.dir, encoding: 'utf8', env: { ...process.env, LDGR_WHO: '', ...env } });
  assert.equal(r.status, 0, `${line}\n${r.stdout}${r.stderr}`);
  return r.stdout;
}
/** One wave, one task waiting, and the recon for it done and passed with nothing filed. */
function blind(t) {
  const p = project(t);
  wave(p); p.task('Split a bill', '--wave', 'W1'); recon(p);
  work(p, 'T2');
  return { p, said: grade(p, 'T2') };
}

test('1: after one recon that left no goal, the goal line comes first and says which recon to read; no second recon is offered', (t) => {
  const { p, said } = blind(t);
  const screens = { verdict: said, lead: p.ok('go'), worker: p.ok('go', '--who', 'worker-2'), refusal: p.no('start', 'T1', '--who', 'worker-2') };
  for (const [name, out] of Object.entries(screens)) {
    assert.doesNotMatch(out, RECON, name);
    assert.match(out, /ldgr brief T2/, name);
    assert.match(out, /ldgr goal "what must be true/, name);
  }
  assert.ok(screens.lead.split('\nNext\n')[1].split('\n')[0].includes('ldgr goal "'), screens.lead);
});

test('2: typed as printed, the goal is taken, the wave goes on and the work finishes', (t) => {
  const { p } = blind(t);
  const aim = type(p, printed(p.ok('go'), 'goal'));
  assert.match(aim, /G1 goal recorded|aim recorded|recorded/);
  const go = p.ok('go');
  assert.doesNotMatch(go, RECON, 'the recon looked for practices too, so they are not researched again');
  type(p, printed(go, 'standards --start'));
  assert.doesNotMatch(p.ok('go'), RECON);
  work(p, 'T1');
  grade(p, 'T1');
  assert.match(p.ok('go'), /2 of 2 passed|all 2|passed/);
});

test('3: nobody can name a goal: the line that puts it to the owner is printed, and works', (t) => {
  const { p, said } = blind(t);
  assert.match(said, /Nobody can name one\? Ask the owner: ldgr block T1 /);
  const asked = type(p, printed(p.ok('go'), 'block T1'));
  assert.match(asked, /T1 waits for the owner/);
  const go = p.ok('go');
  assert.match(go, /Needs the owner\n  T1 \S+ asks \(decision\): What must be true, and what number shows it\?/);
  assert.doesNotMatch(go, RECON);
  assert.doesNotMatch(go, /ldgr block T1 "/, 'asked once');
  p.key();
  const answer = /(ldgr|node \S+) answer T1 "your answer"[^\n]*/.exec(p.ok('brief', 'T1'))?.[0];
  assert.ok(answer, p.ok('brief', 'T1'));
  const reply = type(p, answer.replace(/^node \S+/, 'ldgr').replace('"your answer"', '"bills split to the cent, 0 of 200 wrong"'), 'owner', atTerminal([PASS]));
  const after = p.ok('go');
  assert.doesNotMatch(after, RECON);
  assert.doesNotMatch(after + p.ok('brief', 'T1') + reply, /ldgr start T1|null/, 'it still waits for the goal, so no start is offered that would be refused');
  type(p, printed(after, 'goal'));
  type(p, printed(p.ok('go'), 'standards --start'));
  work(p, 'T1');
  grade(p, 'T1');
});

test('4: a recon that failed its grade, or was dropped, is researched again', (t) => {
  for (const end of ['fail', 'drop']) {
    const p = project(t);
    wave(p); p.task('Split a bill', '--wave', 'W1'); recon(p);
    if (end === 'fail') {
      work(p, 'T2'); grade(p, 'T2', 'fail');
      p.ok('postmortem', 'T2', '--cause', 'spec', '--resolution', 'dropped', '--who', 'worker-1', ...N, 'nothing was filed');
    } else p.ok('drop', 'T2', 'not wanted', '--who', 'captain-1');
    assert.match(p.ok('go'), RECON, end);
  }
});

test('5: two areas, each its own gap, each get their own first recon', (t) => {
  const p = project(t);
  wave(p); p.task('Count', '--wave', 'W1', '--area', 'money'); p.task('Serve', '--wave', 'W1', '--area', 'api');
  recon(p, 'money'); work(p, 'T3'); grade(p, 'T3');
  const go = p.ok('go');
  assert.match(go, /ldgr task "Recon: api" --recon api /);
  assert.doesNotMatch(go, /--recon money/);
  assert.match(go, /W1 waits for research on api:/, 'only the area still to be looked at is named');
  assert.match(p.no('start', 'T1', '--who', 'worker-2'), /ldgr goal "/, 'money was looked at');
  type(p, printed(go, 'task "Recon: api"'));
  work(p, 'T4'); grade(p, 'T4');
  const after = p.ok('go');
  assert.doesNotMatch(after, RECON);
  assert.match(after, /T3 and T4 looked and filed none \(ldgr brief T4\)/);
});

test('6: the grader of a recon that left no goal is told it has not met its rule', (t) => {
  const p = project(t);
  wave(p); p.task('Split a bill', '--wave', 'W1'); recon(p);
  const unmet = /T2 filed no goal, and none is held: it has not\s+met its rule\./;
  assert.doesNotMatch(p.ok('brief', 'T2'), unmet, 'not before it is handed in');
  work(p, 'T2');
  assert.match(p.ok('brief', 'T2'), unmet);
  const q = project(t);
  wave(q); q.task('Split a bill', '--wave', 'W1'); recon(q);
  q.ok('start', 'T2', '--who', 'worker-1');
  q.ok('goal', 'Every bill splits', '--measure', 'wrong bills', '--target', '0 of 200', '--from', 'T2', '--who', 'worker-1');
  q.ok('done', 'T2', '--who', 'worker-1', ...N);
  assert.doesNotMatch(q.ok('brief', 'T2'), /filed no goal/);
});

test('7: with a goal already held, a recon that brought too little is answered as before', (t) => {
  const p = project(t);
  p.ok('goal', 'Every bill splits', '--measure', 'wrong bills', '--target', '0 of 200');
  wave(p); p.task('Split a bill', '--wave', 'W1'); recon(p);
  work(p, 'T2');
  assert.doesNotMatch(p.ok('brief', 'T2'), /filed no goal/);
  assert.match(grade(p, 'T2'), /T2 passed, but W1 is still paused: no practices for this work\. Another recon: ldgr task "Recon: the project"/);
  assert.doesNotMatch(p.ok('go'), /ldgr block T1/);
});

// ---------------------------------------------------------------- every state a waiting task can be in, against every line printed for it

const TYPED = new Set(['block', 'start', 'goal', 'standards', 'practice', 'decision', 'answer', 'exception', 'brief', 'task', 'ceremony']);
const BLANKS = [['<you>', 'walker-7'], ['<tool or none>', 'sqlite'], ['<tool>', 'sqlite'], ['<area>', 'money'], ['test:<file>', 'file:n'], ['file:<notes>', 'file:n'], ['type:ref', 'file:n'], ['<count>', '0 of 200'], ['your answer', 'to the cent'], ['the answer, max 15 words', 'to the cent']];
/** Each command a screen prints, blanks filled, but those that only wait, and the forms: a question for whoever holds
 *  the work, and new work to name. */
const lines = (out) => printed_(out).filter((x) => !x.more && TYPED.has(x.words[0].t) && !x.words.some((w) => w.t === '--wait' || w.t.startsWith('the exact question') || w.t.startsWith('title, ')))
  .map((x) => x.words.map((w) => BLANKS.reduce((s, [a, b]) => s.replace(a, b), w.t)));
/** Types every line on every screen about the project, each on a copy of it, and returns those refused. */
function refused(t, p) {
  const screens = [p.ok('go'), p.ok('go', '--who', 'walker-7')];
  const ids = [...new Set(p.lines().filter((l) => l.kind === 'task').map((l) => l.task))];
  for (const id of ids) screens.push(p.call(['brief', id]).out, p.call(['brief', id, '--who', 'walker-7']).out, onCopy(t, p, ['start', id, '--who', 'walker-7']).out);
  const seen = new Set(), out = [];
  for (const screen of screens) for (const a of lines(screen)) {
    const line = a.join(' ');
    if (seen.has(line)) continue;
    seen.add(line);
    const owner = a[0] === 'exception' || line.includes('--who owner');
    const r = onCopy(t, p, a, owner ? atTerminal([PASS]) : {});
    if (r.code !== 0) out.push(`ldgr ${line}\n    ${r.out.split('\n')[0]}`);
  }
  return out;
}
function onCopy(t, p, a, env = {}) {
  const dir = join(tmp(t), 'copy');
  cpSync(p.dir, dir, { recursive: true });
  return run(a, { cwd: dir, env });
}
const QUESTION = 'What must be true, and what number shows it?';
const ask = (p, id) => p.ok('block', id, QUESTION, '--type', 'decision', '--who', 'worker-1');
const answer = (p, id) => p.owner('answer', id, 'to the cent', '--who', 'owner');
const except = (p, id) => p.owner('exception', id, '--rule', 'wave-not-ready', ...N, 'go anyway');
const fill = (p) => { p.ok('goal', 'Every bill splits', '--measure', 'wrong bills', '--target', '0 of 200'); p.ok('standards', '--start', 'base'); };
/** What is done to the project after the recon: T2 waits for the wave, T3 for the wave and for T1. */
const STATES = {
  'held by its wave, and by a need': () => {},
  'excepted': (p) => except(p, 'T2'),
  'excepted, with a need': (p) => except(p, 'T3'),
  'both excepted': (p) => { except(p, 'T2'); except(p, 'T3'); },
  'asked': (p) => ask(p, 'T2'),
  'asked, with a need': (p) => ask(p, 'T3'),
  'answered': (p) => { ask(p, 'T2'); answer(p, 'T2'); },
  'answered, with a need': (p) => { ask(p, 'T3'); answer(p, 'T3'); },
  'answered, then excepted': (p) => { ask(p, 'T2'); answer(p, 'T2'); except(p, 'T2'); },
  'answered, goal filed': (p) => { ask(p, 'T2'); answer(p, 'T2'); fill(p); },
  'answered, goal filed, the need unmet': (p) => { ask(p, 'T3'); answer(p, 'T3'); fill(p); },
  'asked, goal filed unanswered': (p) => { ask(p, 'T3'); fill(p); },
  'the wave’s own task dropped': (p) => p.ok('drop', 'T2', 'not wanted'),
  'both dropped': (p) => { p.ok('drop', 'T2', 'not wanted'); p.ok('drop', 'T3', 'not wanted'); },
  'taken before, and failed': (p) => {
    except(p, 'T2'); work(p, 'T2'); grade(p, 'T2', 'fail');
    p.ok('postmortem', 'T2', '--cause', 'skill', '--resolution', 'retry', '--who', 'worker-1', ...N, 'one cent was lost');
  },
};

for (const [state, reach] of Object.entries(STATES)) {
  test(`states: ${state}: every line printed is taken`, (t) => {
    const p = project(t);
    p.key(); p.task('Base'); wave(p); p.task('Split', '--wave', 'W1'); p.task('Second', '--wave', 'W1', '--needs', 'T1'); recon(p);
    work(p, 'T4'); grade(p, 'T4');
    reach(p);
    assert.deepEqual(refused(t, p), []);
  });
}

test('states: a wave holding only its recon: go names it, and puts the goal to the owner', (t) => {
  const p = project(t);
  p.key(); wave(p); recon(p); work(p, 'T1'); grade(p, 'T1');
  const go = p.ok('go');
  assert.match(go, /W1 waits for a goal: T1 looked and filed none \(ldgr brief T1\): ldgr goal "/);
  assert.doesNotMatch(go, /The owner can say what number/, 'the goal line is printed once, with the recon to read');
  assert.deepEqual(refused(t, p), []);
  const filed = type(p, printed(go, 'task "The goal, as the owner names it"'), 'walker-7');
  const asked = type(p, printed(filed, 'block T2'), 'worker-1');
  assert.match(asked, /T2 waits for the owner/);
  assert.doesNotMatch(p.ok('go'), /ldgr task "The goal/, 'asked once');
  assert.deepEqual(refused(t, p), []);
});

test('states: a locked project always has a goal, and is offered no line that would change a rule', (t) => {
  const p = project(t);
  p.key(); wave(p); recon(p); work(p, 'T1'); grade(p, 'T1');
  assert.match(p.call(['decision', 'Lock it', '--lock', 'on', ...N, '--who', 'owner'], { env: atTerminal([PASS]) }).out, /not ready to lock: no goal yet/);
  p.ok('goal', 'Every bill splits', '--measure', 'wrong bills', '--target', '0 of 200');
  p.ok('goal', 'G1', '--now', '0 of 200', ...N);
  p.ok('standards', '--start', 'base');
  p.ok('decision', 'Cents are whole', '--pick', 'none', '--area', 'money', ...N);
  p.owner('foundation', 'yes');
  p.owner('decision', 'Lock it', '--lock', 'on', ...N, '--who', 'owner');
  p.ok('wave', 'W2', '--title', 'Pay', '--goal', 'A bill is paid', '--area', 'money', '--who', 'captain-1');
  p.task('Pay', '--wave', 'W2');
  assert.match(p.ok('go'), /ldgr task "Recon: money"/);
  assert.deepEqual(refused(t, p), []);
});
