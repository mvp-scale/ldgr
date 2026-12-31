// A budget can move: a wave's by the owner's signature, a task's by whoever leads and only into what its wave has left. Work whose budget
// is spent is offered to nobody until it does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { KIT, PASS, atTerminal, project } from './helpers.mjs';
import { moved } from './clock.mjs';
import { load, openProject } from '../core/store.mjs';
import { hashOf, serialise } from '../core/engine.mjs';

/** W1 with $1 for T1 ($0.30) and T2 (none of its own). */
function made(t, { key = true } = {}) {
  const p = project(t, { runs: 'agents,paid-models', flags: ['--budget', '20'] });
  p.ok('module', 'off', 'standards'); if (key) p.key();
  p.ok('wave', 'W1', '--title', 'One', '--goal', 'it works', '--budget', '1');
  p.ok('task', 'T1', 'Pay', '--accept', 'ok', '--step', 'a', '--wave', 'W1', '--budget', '0.30');
  p.ok('task', 'T2', 'Thank', '--accept', 'ok', '--step', 'a', '--wave', 'W1');
  const see = () => JSON.parse(p.ok('view'));
  return Object.assign(p, { spend: (usd, id = 'T1') => p.ok('cost', '--usd', String(usd), '--task', id), seen: see, wave: () => see().waves.find((w) => w.id === 'W1'), task: (id = 'T1') => ({ budget: Number(/^spend .* of \$([\d.]+)$/m.exec(p.ok('brief', id))?.[1]) }),
    owner: (...a) => p.call(a, { env: atTerminal([PASS]) }) });
}

test('a wave: only the owner raises it, an agent may lower it, and without a key nobody raises it', (t) => {
  const p = made(t);
  assert.match(p.no('budget', 'W1', '2', 'more tries', '--who', 'cap'), /this needs the owner: raise the budget of wave W1 from \$1\.00 to \$2\.00[\s\S]*fix: [^\n]*budget W1 2 'more tries'/);
  assert.equal(p.wave().budget, 1);
  const yes = p.owner('budget', 'W1', '2', 'more tries', '--who', 'owner'); assert.equal(yes.code, 0, yes.out);
  assert.equal(p.wave().budget, 2);
  p.ok('budget', 'W1', '1.5', 'less is enough', '--who', 'cap'); assert.equal(p.wave().budget, 1.5);
  assert.match(p.no('budget', 'W1', '2', 'back again', '--who', 'cap'), /needs the owner/, 'back up again is a raise');
  assert.match(p.ok('check'), /ledger replays/);
  const q = made(t, { key: false }); assert.match(q.no('budget', 'W1', '2', 'more', '--who', 'cap'), /no owner key is set/); assert.equal(q.wave().budget, 1);
});

test('a task: raised by whoever leads, only into what its wave has left; plans count', (t) => {
  const p = made(t); p.spend(0.5);
  p.ok('budget', 'T1', '0.90', 'one more try', '--who', 'cap'); assert.equal(p.task().budget, 0.9);
  assert.match(p.no('budget', 'T1', '1.20', 'more', '--who', 'cap'), /T1 would have \$0\.700 more to spend, and wave W1 has \$0\.500 left of \$1\.00[\s\S]*fix: [^\n]*ldgr budget W1 <usd> "why"/);
  p.ok('plan', '--est', '0.3', '--task', 'T2');
  assert.match(p.no('budget', 'T1', '0.95', 'more', '--who', 'cap'), /has \$0\.200 left/);
  p.ok('budget', 'T1', '0.4', 'less', '--who', 'cap');
  p.ok('budget', 'T2', '0.1', 'its first', '--who', 'cap'); assert.equal(p.task('T2').budget, 0.1);
});

test('spent work is offered to nobody, said once to the lead with what to type, and is offered again after a raise', (t) => {
  const p = made(t); p.ok('drop', 'T2', 'no'); p.spend(0.3);
  const offers = () => /ldgr (?:start|brief) T1/.test(p.ok('go', '--who', 'ben'));
  assert.ok(!offers()); assert.match(p.ok('brief', 'T1', '--who', 'ben'), /next: Learn\. T1 has spent its budget: the captain decides/); assert.match(p.ok('ready'), /nothing is ready/);
  const said = p.ok('go').split('\n').filter((l) => /T1/.test(l) && /budget/.test(l));
  assert.deepEqual(said, ['  T1 has spent its budget, $0.300 of $0.300: the captain decides: ldgr budget T1 <usd> "why"']);
  p.ok('budget', 'T1', '0.6', 'one more', '--who', 'cap'); assert.ok(offers()); assert.match(p.ok('ready'), /^T1/m);
});

test('work that failed and is to be tried again is held too; whoever has it in hand goes on', (t) => {
  const p = made(t); p.ok('start', 'T1', '--who', 'ana'); p.spend(0.4);
  assert.match(p.ok('go', '--who', 'ana'), /ldgr done T1/, 'its holder may finish');
  p.ok('step', 'T1', '1', '--who', 'ana'); p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a');
  p.ok('verdict', 'T1', '--result', 'fail', '--who', 'ben', '--evidence', 'test:a'); p.ok('postmortem', 'T1', 'a slip', '--cause', 'skill', '--resolution', 'retry', '--who', 'cap', '--evidence', 'test:a');
  assert.doesNotMatch(p.ok('go', '--who', 'cy'), /ldgr start T1|ldgr brief T1/);
  assert.match(p.ok('go'), /T1 is over budget, \$0\.400 of \$0\.300: the captain decides: ldgr budget T1/);
});

test('dropped work is over no budget, and what it spent still counts', (t) => {
  const p = made(t); p.spend(0.5); p.ok('drop', 'T1', 'not wanted');
  assert.doesNotMatch(p.ok('go') + JSON.stringify(p.seen().attention), /T1[^"\n]*budget/); assert.equal(p.wave().usd, 0.5);
});

test('what is typed wrong is refused with the right form, and nothing is written', (t) => {
  const p = made(t), was = p.read();
  for (const [a, why] of [[['W9', '2', 'x'], /no wave "W9"/], [['T9', '2', 'x'], /no task "T9"/], [['T1', 'lots', 'x'], /"lots" is not an amount/], [['T1', '-1', 'x'], /not an amount/], [['T1'], /not an amount/], [['T1', '0.5'], /say why/], [['T1', 'none', 'x'], /not an amount/], [['T1', '<usd>', 'x'], /not an amount/]]) assert.match(p.no('budget', ...a, '--who', 'cap'), why, a.join(' '));
  assert.equal(p.read(), was);
  p.ok('drop', 'T1', 'no'); p.ok('drop', 'T2', 'no'); assert.match(p.no('budget', 'T1', '0.5', 'x'), /T1 is dropped/);
  p.ok('ceremony', '--closes', 'W1', 'done'); assert.match(p.no('budget', 'W1', '0.5', 'x'), /W1 is closed/);
});

test('a raise written into the file by hand, with no signature, is refused on reading', (t) => {
  const p = made(t); p.ok('budget', 'W1', '0.5', 'less', '--who', 'cap');
  writeFileSync(p.ledger, p.read().replace('"budget":0.5', '"budget":500')); assert.equal(p.call(['check']).code, 1);
  assert.ok(readFileSync(p.ledger, 'utf8').includes('"budget":500'));
});

test('a wave that has spent its budget offers its work to nobody, until the owner raises it', (t) => {
  const p = made(t), offers = () => /ldgr (?:start|brief) T[12]/.test(p.ok('go', '--who', 'ben')); assert.ok(offers());
  p.ok('cost', '--usd', '1', '--wave', 'W1'); assert.ok(!offers());
  assert.match(p.ok('brief', 'T2', '--who', 'ben'), /W1 has spent its budget: the owner decides/);
  assert.match(p.ok('go'), /Wave W1 has spent its budget: \$1\.00 of \$1\.00: the owner raises it, ldgr budget W1 <usd> "why"/);
  assert.equal(p.owner('budget', 'W1', '2', 'more', '--who', 'owner').code, 0); assert.ok(offers());
});

test('spent work is not offered for another try, nor to take over; a plan of its own is not counted against it', (t) => {
  const p = made(t); p.ok('plan', '--est', '0.3', '--task', 'T1'); p.ok('budget', 'T1', '0.9', 'its own plan is inside it', '--who', 'cap'); p.ok('budget', 'T1', '0.3', 'back', '--who', 'cap');
  p.ok('start', 'T1', '--who', 'ana'); p.spend(0.4); p.ok('handoff', '--did', 'half', '--next', 'rest', '--who', 'ana');
  assert.doesNotMatch(p.ok('go', '--who', 'cy'), /ldgr (?:start|brief) T1/); assert.match(p.ok('go', '--who', 'ana'), /T1/, 'its holder goes on');
  p.ok('step', 'T1', '1', '--who', 'ana'); p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a'); p.ok('verdict', 'T1', '--result', 'fail', '--who', 'ben', '--evidence', 'test:a');
  assert.doesNotMatch(p.ok('postmortem', 'T1', 'a slip', '--cause', 'skill', '--resolution', 'retry', '--who', 'cap', '--evidence', 'test:a'), /ldgr start T1/);
});

/** Every way work can come to wait for somebody, as an agent other than its holder finds it. */
const WAITING = {
  'never begun': [],
  'failed, to be tried again': ['start', 'done', 'fail', 'retry'], 'failed and set aside': ['start', 'done', 'fail', 'pooled'],
  'a question not answered': ['start', 'block'], 'a question answered': ['start', 'block', 'answer'],
  'a question about failed work, answered': ['start', 'done', 'fail', 'retry', 'block', 'answer'],
  'handed off': ['start', 'handoff'], 'left silent for an hour': ['start', 'later'],
};
const MOVES = { start: ['start', 'T1', '--who', 'ana'], done: ['done', 'T1', '--who', 'ana', '--evidence', 'test:a'], fail: ['verdict', 'T1', '--result', 'fail', '--who', 'ben', '--evidence', 'test:a'],
  retry: ['postmortem', 'T1', 'a slip', '--cause', 'skill', '--resolution', 'retry', '--who', 'cap', '--evidence', 'test:a'], pooled: ['postmortem', 'T1', 'a slip', '--cause', 'skill', '--resolution', 'pooled', '--who', 'cap', '--evidence', 'test:a'],
  block: ['block', 'T1', 'which one?', '--who', 'ana', '--type', 'unknown'], answer: ['answer', 'T1', 'the first', '--who', 'dan'], handoff: ['handoff', '--did', 'half', '--next', 'rest', '--who', 'ana'] };

for (const [state, how] of Object.entries(WAITING)) test(`spent work is offered to nobody new on any screen: ${state}`, (t) => {
  for (const spends of ['task', 'wave']) {
    const p = made(t); p.ok('drop', 'T2', 'no'); const said = [], late = how.includes('later') ? moved(60) : {};
    if (how.length) p.ok(...MOVES.start);
    p.ok('cost', '--usd', '1', ...(spends === 'task' ? ['--task', 'T1'] : ['--wave', 'W1']));
    if (spends === 'task') p.owner('budget', 'W1', '9', 'room', '--who', 'owner');
    for (const m of how.slice(1).filter((x) => x !== 'later')) said.push([m, p.ok(...MOVES[m])]);
    for (const a of [['go'], ['go', 'W1'], ['go', '--who', 'cy'], ['brief', 'T1'], ['brief', 'T1', '--who', 'cy'], ['ready']]) said.push([a.join(' '), p.call(a, late).out]);
    if (spends === 'wave') said.push(['task', p.ok('task', 'Extra', '--accept', 'ok', '--step', 'a', '--wave', 'W1')]);
    for (const [on, out] of said) assert.doesNotMatch(out, /ldgr start T\d(?! --who ana)|You take T1\b/m, `${spends}, ${on}\n${out}`.replace(/^T1 {2}Pay.*$/m, ''));
    assert.match(said.find(([on]) => on === 'go')[1], /budget/, 'the lead is told');
  }
});

test('no reply and no refusal tells a new agent to start spent work', (t) => {
  const startsNew = /ldgr start T1(?! --who ana)/, failed = () => { const p = made(t); p.ok(...MOVES.start); p.spend(0.4); for (const m of ['done', 'fail', 'retry']) p.ok(...MOVES[m]); return p; };
  // The answer to a question about failed work, a second answer to it, and the one who waits for it.
  const p = failed(); p.ok('block', 'T1', 'which one?', '--who', 'cap', '--type', 'unknown');
  assert.doesNotMatch(p.ok('answer', 'T1', 'the first', '--who', 'dan'), startsNew);
  assert.doesNotMatch(p.no('answer', 'T1', 'the second', '--who', 'eve'), startsNew);
  assert.doesNotMatch(p.ok('block', 'T1', 'which one?', '--who', 'cap', '--type', 'unknown', '--wait'), startsNew);
  // A finish typed on work somebody left.
  const q = made(t); q.ok(...MOVES.start); q.spend(0.4); q.ok(...MOVES.handoff);
  assert.match(q.no('done', 'T1', '--who', 'cy', '--evidence', 'test:a'), /nothing to take: T1 has spent its budget: the captain decides/);
  // A proposal from a task nobody has begun.
  const r = made(t); r.ok('module', 'on', 'standards'); r.spend(0.4);
  assert.match(r.no('goal', 'It is quick', '--measure', 'seconds', '--target', '1', '--from', 'T1', '--who', 'cy'), /nothing to start: T1 has spent its budget/);
});

test('whatever prints the command that takes work up asks first whether its money is spent', () => {
  // A new place that prints it goes through takeUp, or is named here with the reason it need not.
  const known = { 'core/engine.mjs': 1, 'core/flow.mjs': 7, 'modules/tryout.mjs': 0 };
  for (const dir of ['core', 'modules']) for (const f of readdirSync(join(KIT, dir)).filter((x) => x.endsWith('.mjs'))) {
    const n = (readFileSync(join(KIT, dir, f), 'utf8').match(/ldgr start \$\{/g) ?? []).length;
    assert.equal(n, known[`${dir}/${f}`] ?? 0, `${dir}/${f} prints "ldgr start" in ${n} places: use takeUp, or hold it back by heldBy and test the state above`);
  }
});

/** A wave closed over its budget, and a task put into it by an older version, which took it: the line is written as that version did. */
function stranded(t, { own = [] } = {}) {
  const p = made(t); p.ok('drop', 'T2', 'no');
  p.ok('start', 'T1', '--who', 'ana'); p.ok('step', 'T1', '1', '--who', 'ana'); p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a'); p.ok('verdict', 'T1', '--result', 'pass', '--who', 'ben', '--evidence', 'test:a');
  p.spend(2);
  p.ok('ceremony', '--closes', 'W1', '--who', 'ana', 'learned');
  const { st } = load(openProject(p.dir));
  const row = serialise(st, { kind: 'task', who: 'cap', task: 'T3', title: 'Late', text: 'Late', acceptance: ['ok'], steps: ['a'], wave: 'W1', ts: new Date().toISOString(), ...(own.length ? { budget: own[0] } : {}) });
  const text = `${p.read()}${row}\n`;
  writeFileSync(p.ledger, text);
  writeFileSync(p.head, `L${text.split('\n').length - 1} ${hashOf(row)} ${Buffer.byteLength(text)}\n`);
  return p;
}

test('a task an older version put into a closed wave that is over its budget replays, and its screens print a line that works', (t) => {
  const p = stranded(t);
  assert.match(p.ok('check'), /ledger replays/);
  assert.match(p.ok('brief', 'T3'), /^next: Do\. Before any work: ldgr start T3 --who <you>$/m);
  assert.match(p.ok('go', '--who', 'cy'), /ldgr brief T3/);
  assert.match(p.ok('go'), /^Hand out next\n {2}T3 /m);
  assert.doesNotMatch(p.ok('go') + p.ok('go', 'all') + p.ok('brief', 'T3'), /the owner decides|ldgr budget W1/);
  p.ok('start', 'T3', '--who', 'cy');
  assert.match(p.ok('go', '--who', 'cy'), /ldgr done T3/);
});

test('in a closed wave only a task\'s own budget still holds it, and no line names the budget of the wave', (t) => {
  const p = stranded(t, { own: [0.1] });
  const said = p.ok('cost', '--usd', '0.2', '--task', 'T3');
  assert.match(said, /^warned: cost-over-wave/m);
  assert.doesNotMatch(said, /ldgr budget W1/);
  assert.match(p.ok('brief', 'T3'), /T3 has spent its budget: the captain decides/);
  p.ok('budget', 'T3', '0.5', 'one more try', '--who', 'cap');
  p.ok('start', 'T3', '--who', 'cy');
});

test('work that passes over its budget is not told to raise it: nothing can once it has passed', (t) => {
  const p = made(t); p.ok('start', 'T1', '--who', 'ana'); p.spend(0.5);
  p.ok('step', 'T1', '1', '--who', 'ana'); p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a');
  const out = p.ok('verdict', 'T1', '--result', 'pass', '--who', 'ben', '--evidence', 'test:a');
  assert.match(out, /^warned: over-budget \(T1 spent \$0\.500 of \$0\.300; fix: it has passed, so give the next task its own budget\)$/m);
  assert.doesNotMatch(out, /ldgr budget T1/);
});
