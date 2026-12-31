// What kind of problem it is: a block says what it is stuck on, and everything that wants attention says what it wants.
import { ledgerIn } from './folder.mjs';
import assert from 'node:assert/strict';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { renderDrawer, renderPage } from '../console/render.js';
import { ATTENTION_TYPES, NEEDS_YOU, attention, empty } from '../core/engine.mjs';
import { openProject } from '../core/store.mjs';
import { view } from '../core/view.mjs';
import { project } from './helpers.mjs';

const TYPES = ['decision', 'access', 'dependency', 'defect', 'unknown'], TYPED = `--type <${TYPES.join('|')}`;
const see = (p) => view(openProject(p.dir));
const plain = (html) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const page = (S, name) => renderPage(S, name, { now: Date.now(), folds: {} });
const panel = (S, id) => renderDrawer(S, { task: id }, { now: Date.now() });
const taken = (p, id = 'T1') => { p.task(); p.ok('start', id, '--who', 'ana'); };
const block = (p, id, ...more) => p.ok('block', id, 'which payment provider?', '--who', 'ana', ...more);

for (const type of TYPES) {
  test(`a block on ${type} says so in the brief, in go, on the Board, in the task panel and on the Overview`, (t) => {
    const p = project(t);
    taken(p);
    assert.doesNotMatch(block(p, 'T1', '--type', type), /warned/);
    assert.match(p.ok('brief', 'T1'), new RegExp(`^blocker  ${type}$`, 'm'));
    assert.match(p.ok('go'), new RegExp(`T1 ana asks \\(${type}\\): which payment provider\\?`));
    const S = see(p);
    assert.equal(S.tasks[0].blocker, type);
    for (const [where, html] of [['Board', page(S, 'board')], ['task panel', panel(S, 'T1')], ['Overview', page(S, 'overview')]]) {
      assert.match(plain(html), new RegExp(`(Blocked|blocked) \\(${type}\\)`), where);
    }
  });
}

test('a block that does not say is let through with a warning, and shows as unknown', (t) => {
  const p = project(t);
  taken(p);
  assert.match(block(p, 'T1'), /warned: no-block-type .*--type decision \| access \| dependency \| defect \| unknown/);
  assert.equal(p.lines().find((l) => l.kind === 'block').type, undefined, 'the line says only what was typed');
  assert.match(p.ok('brief', 'T1'), /^blocker  unknown$/m);
  assert.equal(see(p).tasks[0].blocker, 'unknown');
  p.ok('answer', 'T1', 'the first', '--who', 'ben');
  p.ok('start', 'T1', '--who', 'ana');
  assert.equal(see(p).tasks[0].blocker, null, 'a task that moves again is stuck on nothing');
  assert.doesNotMatch(p.ok('brief', 'T1'), /^blocker/m);
});

test('a word that is not a type is refused with the list, and nothing is written', (t) => {
  const p = project(t);
  taken(p);
  const before = p.read();
  const said = p.no('block', 'T1', 'which?', '--type', 'money', '--who', 'ana');
  assert.match(said, /bad-block-type: "money" is not a type of block/);
  assert.match(said, /fix: use one of: decision, access, dependency, defect, unknown/);
  assert.equal(p.read(), before);
});

test('the command agents are shown carries the type', (t) => {
  const p = project(t);
  p.task();
  const shown = (out, where) => assert.ok(out.includes(TYPED), `${where}:\n${out}`);
  shown(p.ok('start', 'T1', '--who', 'ana'), 'next after start');
  shown(p.ok('go', '--who', 'ana'), 'go');
  shown(p.ok('help'), 'help');
});

test('a project names one more type in its contract, with no change to the tool', (t) => {
  const p = project(t);
  p.ok('draft');
  appendFileSync(join(ledgerIn(p.dir), 'contract', 'v1.1', 'rules', 'ledger.yaml'), `\nblock_types: [${TYPES.join(', ')}, legal]\n`);
  p.owner('release', '--by', 'owner');
  taken(p);
  for (const out of [p.ok('go', '--who', 'ana'), p.ok('help'), p.ok('help', 'all')]) assert.ok(out.includes(`${TYPED}|legal`), out);
  assert.doesNotMatch(block(p, 'T1', '--type', 'legal'), /warned/);
  assert.match(p.ok('brief', 'T1'), /^blocker  legal$/m);
  assert.match(plain(page(see(p), 'board')), /Blocked \(legal\)/);
  p.ok('check');
});

// ---------- what wants attention says what it wants ----------

const HOUR = 36e5, ago = (hours) => new Date(Date.now() - hours * HOUR).toISOString();
/** Every item of a view has a known type, and the ones named are each there with theirs. A Note is the only kind that wants nobody. */
function typed(S, ...wanted) {
  for (const a of S.attention) {
    assert.ok(ATTENTION_TYPES.includes(a.type), `no type: ${a.why}`);
    assert.equal(Boolean(a.note), a.type === 'Note', `${a.type} is ${a.note ? '' : 'not '}a note: ${a.why}`);
  }
  for (const [why, type] of wanted) {
    const found = S.attention.filter((a) => why.test(a.why));
    assert.ok(found.length, `${why} is not listed in:\n${S.attention.map((a) => a.why).join('\n')}`);
    for (const a of found) assert.equal(a.type, type, a.why);
  }
  assert.equal(S.counts.needs_you, S.attention.filter((a) => a.you).length);
  for (const a of S.attention) assert.ok(!(a.you && a.note), a.why);
}
const later = (p, hours) => view(openProject(p.dir), { now: new Date(Date.now() + hours * HOUR).toISOString() });
const done = (p, id) => p.ok('done', id, '--who', 'ana', '--evidence', 'test:a');
const grade = (p, id, result) => p.ok('verdict', id, '--result', result, '--who', 'ben', '--evidence', 'test:b');

test('the types are the six agreed', () => assert.deepEqual(ATTENTION_TYPES, ['Blocked', 'Approve', 'Grade', 'Fix', 'Late', 'Note']));

test('work: blocked, waiting on a handoff, done, failed, with no update, a finished wave and a repeated lesson', (t) => {
  const p = project(t);
  p.ok('wave', '--title', 'First', '--goal', 'something');
  p.task('All passed', '--wave', 'W1'); p.owner('exception', 'T1', '--rule', 'wave-not-ready', '--evidence', 'file:n', 'a trial');
  p.ok('start', 'T1', '--who', 'ana'); done(p, 'T1'); grade(p, 'T1', 'pass');
  p.task('Asks'); p.ok('start', 'T2', '--who', 'ana'); block(p, 'T2', '--type', 'decision');
  p.task('Waits for a grade'); p.ok('start', 'T3', '--who', 'ana'); done(p, 'T3');
  p.task('Failed'); p.ok('start', 'T4', '--who', 'ana'); done(p, 'T4'); grade(p, 'T4', 'fail');
  p.task('In hand'); p.ok('start', 'T5', '--who', 'ana');
  for (const n of [1, 2, 3]) p.ok('lesson', `lesson number ${n}`, '--pattern', 'same', '--who', 'ana');
  p.ok('handoff', '--did', 'half', '--next', 'the rest', '--blocked', 'the key is missing', '--who', 'ana');
  typed(later(p, 72), [/^T2 is blocked/, 'Blocked'], [/^Waiting: the key/, 'Blocked'], [/T3 is done/, 'Grade'], [/T4 failed/, 'Fix'], [/T5 has had no update/, 'Late'],
    [/Wave W1 is complete/, 'Note'], [/lesson has repeated/, 'Note']);
});

test('a rule ready to enforce is for the owner to approve, and is counted', (t) => {
  const p = project(t);
  for (const n of [1, 2, 3]) { p.ok('task', `no steps ${n}`, '--accept', 'ok'); p.ok('start', `T${n}`, '--who', 'ana'); }
  typed(see(p), [/ready to enforce/, 'Approve']);
  assert.match(plain(page(see(p), 'overview')), /Needs you 1 .*! Approve no-steps has warned on 3 tasks: ready to enforce/);
});

test('runs and money: late, failed, near the limit, over it, over a budget and a limit changed by hand', (t) => {
  const p = project(t, { runs: 'agents,jobs,paid-models', flags: ['--budget', '10'] });
  p.ok('wave', '--title', 'First', '--goal', 'something', '--budget', '1');
  p.task('Cheap', '--wave', 'W1', '--budget', '1');
  p.ok('run', '--what', 'slow job', '--eta', '+1m');
  p.ok('run', 'R2', '--what', 'broken job'); p.ok('run', 'R2', '--state', 'failed');
  p.ok('cost', '--usd', '9.5', '--task', 'T1', '--wave', 'W1');
  typed(later(p, 1), [/Run R1 is late/, 'Late'], [/Run R2 failed/, 'Fix'], [/near the guard/, 'Approve'], [/Wave W1 is over budget/, 'Fix'], [/T1 is over budget/, 'Fix']);
  p.ok('cost', '--usd', '1', '--task', 'T1');
  const config = join(ledgerIn(p.dir), 'config.yaml');
  writeFileSync(config, readFileSync(config, 'utf8').replace(/budget: 10\b/, 'budget: 99'));
  typed(see(p), [/spending limit in config\.yaml/, 'Approve']);
  writeFileSync(config, readFileSync(config, 'utf8').replace(/budget: 99\b/, 'budget: 10'));
  typed(see(p), [/over the guard/, 'Fix']);
});

test('the stack and the goals: a yes, a replaced tool, research, a goal not measured', (t) => {
  const p = project(t), E = ['--evidence', 'url:https://example.org/page'];
  p.ok('goal', 'No wrong balance', '--measure', 'wrong balances', '--target', '0 of 200');
  p.ok('decision', 'Why', '--pick', 'PayPal', '--area', 'payments', ...E);
  p.task('Charge', '--area', 'payments'); p.ok('start', 'T1', '--who', 'ana');
  p.ok('decision', 'Why not', '--pick', 'Stripe', '--area', 'payments', '--supersedes', 'D1', ...E);
  p.ok('wave', '--title', 'Data', '--goal', 'g', '--area', 'database');
  typed(see(p), [/waits for the owner's yes/, 'Approve'], [/was started on PayPal/, 'Fix'], [/waits for research/, 'Note'], [/never been measured/, 'Note']);
});

test('what cannot be trusted is to be fixed: a changed claim, an altered contract, a ledger that does not replay', (t) => {
  const p = project(t, { recheck: 'yes' });
  p.file('check.mjs', "import { readFileSync } from 'node:fs';\nconsole.log(JSON.stringify({ n: readFileSync('n.txt', 'utf8') }));\n");
  p.file('n.txt', 'one');
  p.task('Keep it', '--rerun', 'node check.mjs'); p.ok('start', 'T1', '--who', 'ana'); done(p, 'T1');
  p.file('n.txt', 'two');
  p.call(['verify-all']);
  typed(see(p), [/claim no longer holds/, 'Fix']);
  appendFileSync(join(ledgerIn(p.dir), 'contract', 'v1.0', 'rules', 'ledger.yaml'), 'more: x\n');
  typed(see(p), [/^Contract altered/, 'Fix']);
  appendFileSync(p.ledger, 'not a line\n');
  typed(see(p), [/does not replay/, 'Fix']);
});

test('a journey with nothing released is a note', (t) => {
  const p = project(t, { journey: 'yes' });
  typed(see(p), [/journey is on/, 'Note']);
});

test('one more type needs no change in the core: a module sets it, says who it is for, and it is drawn', () => {
  const module = { id: 'extra', attention: () => [{ type: 'Sign', tone: 'warn', why: 'Something to sign', owner: true, href: '#/rules' }] };
  const st = empty({ modules: [module], enabled: ['extra'] });
  const items = attention(st);
  assert.deepEqual(items.map((a) => [a.type, NEEDS_YOU.of(a)]), [['Sign', true]]);
  assert.match(plain(page({ tasks: [], waves: [], attention: items.map((a) => ({ ...a, you: true })), counts: { needs_you: 1 } }, 'overview')), /! Sign Something to sign/);
});

// ---------- what needs the owner, and what the agents settle ----------

test('the Overview puts the owner first, then the agents, and leaves the notes to the pages they are about', (t) => {
  const p = project(t);
  p.ok('goal', 'No wrong balance', '--measure', 'wrong balances', '--target', '0 of 200');   // never measured: a note
  p.task('Stuck work'); p.ok('start', 'T1', '--who', 'ana'); block(p, 'T1', '--type', 'access');
  p.task('Done work'); p.ok('start', 'T2', '--who', 'ana'); done(p, 'T2');
  p.task('Waiting to be taken');
  const html = page(see(p), 'overview'), rows = (name) => html.split(/<(?:div|section) class="card(?: fold)?"/).find((c) => c.includes(`<h3>${name}`) || c.includes(`<span>${name}</span>`)).split('<tbody>')[1].split('</tbody>')[0].split('<tr').slice(1).map((r) => plain(`<tr${r}`));
  assert.match(rows('Needs you')[0], /Blocked T1 Stuck work .*\(access\)/); assert.equal(rows('Needs you').length, 1);
  assert.match(rows('Agents')[0], /Grade T2 Done work/); assert.equal(rows('Agents').length, 1);
  assert.match(plain(html), /1 task is ready to start/);
  assert.doesNotMatch(plain(html), /never been measured/);
  assert.match(plain(page(see(p), 'goals')), /not measured yet/, 'it is on Goals');
});

// ---------- who it needs ----------

test('what only a person can settle needs the owner; the rest is for the agents', (t) => {
  const p = project(t);
  for (const [i, type] of ['decision', 'access', 'unknown', 'dependency', 'defect'].entries()) { p.task(`Stuck ${type}`); p.ok('start', `T${i + 1}`, '--who', 'ana'); block(p, `T${i + 1}`, '--type', type); }
  p.task('Finished'); p.ok('start', 'T6', '--who', 'ana'); done(p, 'T6');
  const S = see(p), you = S.attention.filter((a) => a.you).map((a) => a.id).sort();
  assert.deepEqual(you, ['T1', 'T2', 'T3']);
  assert.equal(S.counts.needs_you, 3);
  assert.match(p.ok('go', '--who', 'ben'), /T5 ana asks/, 'an agent is still told of all of it');
  appendFileSync(join(ledgerIn(p.dir), 'contract', 'v1.0', 'rules', 'ledger.yaml'), 'more: x\n');
  assert.ok(see(p).attention.find((a) => /^Contract altered/.test(a.why)).you, 'a changed contract is for the owner to know');
});
