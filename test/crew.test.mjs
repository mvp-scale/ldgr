// How many agents a wave has: `go` and `go W1` say in one line who is working, the most it allows and what can start now. The most is
// guidance: going past it is warned about, never refused.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync } from 'node:fs';
import { join } from 'node:path';
import { KIT, project, tmp } from './helpers.mjs';
import { moved } from './clock.mjs';
import waves from '../console/pages/waves.js';
import board from '../console/pages/board.js';
import sessions from '../modules/sessions.mjs';
import { load, openProject } from '../core/store.mjs';

const EV = ['--evidence', 'test:a'];

/** W1 with T1, T2 and T3, each naming its own file unless `files` says otherwise. */
function made(t, { flags = [], files = ['one.mjs', 'two.mjs', 'three.mjs'], ...setup } = {}) {
  const p = project(t, setup);
  p.ok('module', 'off', 'standards');
  p.ok('wave', 'W1', '--title', 'One', '--goal', 'it works', ...flags);
  files.forEach((file, i) => p.ok('task', `T${i + 1}`, `Part ${i + 1}`, '--accept', 'ok', '--step', 'a', '--wave', 'W1', '--touches', file));
  return Object.assign(p, { start: (id, who) => p.ok('start', id, '--who', who), seen: () => JSON.parse(p.ok('view')) });
}
const rows = (out) => out.split('\n').filter((l) => /^Agents |more open waves?:/.test(l.trim()));
/** The lines the lead and the wave's planner read, which must say the same. */
function both(p, opts) {
  const said = [['go'], ['go', 'W1']].map((a) => { const r = p.call(a, opts); assert.equal(r.code, 0, r.out); return rows(r.out); });
  assert.deepEqual(said[0], said[1]);
  return said[0];
}
const finish = (p, id, who) => { p.ok('step', id, '1', '--who', who); p.ok('done', id, '--who', who, ...EV); };

test('no limit said: it says so, and invents none', (t) => {
  const p = made(t);
  assert.deepEqual(both(p), ['Agents W1: 0 working, most not said · free now: T1, T2, T3']);
  p.start('T1', 'ana');
  assert.deepEqual(both(p), ['Agents W1: 1 working (ana T1), most not said · free now: T2, T3']);
});

test('under the most, at it, and over it: over is warned about and never refused', (t) => {
  const p = made(t, { flags: ['--agents', '2'] });
  assert.doesNotMatch(p.start('T1', 'ana'), /over-agents/);
  assert.deepEqual(both(p), ['Agents W1: 1 working (ana T1), most 2 · free now: T2, T3']);
  assert.doesNotMatch(p.start('T2', 'ben'), /over-agents/);
  assert.deepEqual(both(p), ['Agents W1: 2 working (ana T1, ben T2), most 2: full · free now: T3']);
  const out = p.start('T3', 'cy');
  assert.match(out, /^T3 start recorded/);
  assert.match(out, /^warned: over-agents \(T3 makes 3 agents on W1, and its most is 2; fix: see who is on it, ldgr go W1, or move the most: ldgr wave W1 --agents 3\)$/m);
  assert.deepEqual(both(p), ['Agents W1: 3 working (ana T1, ben T2, cy T3), most 2: 1 over · free now: none']);
  p.ok('wave', 'W1', '--agents', '3');
  assert.deepEqual(both(p), ['Agents W1: 3 working (ana T1, ben T2, cy T3), most 3: full · free now: none']);
});

test('the most is moved with the wave command, or taken away; typed wrong it is refused and nothing is written', (t) => {
  const p = made(t);
  assert.match(p.ok('wave', 'W1', '--agents', '4', 'two more lanes', '--who', 'cap'), /^D2 decision recorded/);
  assert.match(p.ok('go', 'W1'), /^ {2}D2 agents of W1 set to 4: two more lanes$/m);
  assert.deepEqual(both(p), ['Agents W1: 0 working, most 4 · free now: T1, T2, T3']);
  p.ok('wave', 'W1', '--agents', 'none', '--who', 'cap');
  assert.deepEqual(both(p), ['Agents W1: 0 working, most not said · free now: T1, T2, T3']);
  const was = p.read();
  for (const bad of ['0', 'two', '1.5']) assert.match(p.no('wave', 'W1', '--agents', bad), /^refused: bad-amount: the most agents is a whole number of 1 or more, or none, not /m, bad);
  assert.match(p.no('wave', 'W2', '--title', 'Two', '--goal', 'g', '--agents', '0'), /whole number/);
  assert.match(p.no('wave', 'W1', '--title', 'Again', '--agents', '2'), /wave "W1" already exists/, 'a new title is no move of the most');
  assert.equal(p.read(), was);
  assert.match(p.ok('check'), /ledger replays/);
  assert.match(p.no('decision', 'x', '--rule', 'over-agents', '--mode', 'enforce', ...EV), /"over-agents" only warns: the most agents of a wave is guidance/);
});

test('no ready task, and every ready task sharing files with one in hand', (t) => {
  const p = made(t, { flags: ['--agents', '3'], files: ['one.mjs', 'one.mjs,two.mjs', 'one.mjs'] });
  p.start('T1', 'ana');
  assert.deepEqual(both(p), ['Agents W1: 1 working (ana T1), most 3 · free now: none · T2, T3 wait beside T1']);
  finish(p, 'T1', 'ana');
  p.start('T2', 'ben');
  assert.deepEqual(both(p), ['Agents W1: 1 working (ben T2), most 3 · free now: none · T3 waits beside T2']);
  finish(p, 'T2', 'ben');
  p.start('T3', 'cy'); finish(p, 'T3', 'cy');
  assert.deepEqual(both(p), ['Agents W1: 0 working, most 3 · free now: none']);
});

test('one agent with two tasks is one agent, and taking a second is no more agents', (t) => {
  const p = made(t, { flags: ['--agents', '1'] });
  p.start('T1', 'ana');
  assert.doesNotMatch(p.start('T2', 'ANA'), /over-agents/);
  assert.deepEqual(both(p), ['Agents W1: 1 working (ana T1 T2), most 1: full · free now: T3']);
});

test('a task in hand whose agent went quiet is still counted, and said to be quiet', (t) => {
  const p = made(t, { flags: ['--agents', '2'] });
  p.start('T1', 'ana');
  assert.deepEqual(both(p, moved(31)), ['Agents W1: 1 working (ana T1 quiet), most 2 · free now: T2, T3']);
});

test('a task in no wave is counted nowhere, and its files are still in hand', (t) => {
  const p = made(t);
  p.ok('task', 'T4', 'Loose', '--accept', 'ok', '--step', 'a', '--touches', 'one.mjs');
  p.start('T4', 'dee');
  assert.deepEqual(both(p), ['Agents W1: 0 working, most not said · free now: T2, T3 · T1 waits beside T4']);
});

test('spent money holds a task back: it is not said to be free', (t) => {
  const p = made(t, { runs: 'agents,paid-models', flags: [], files: [] });
  p.ok('task', 'T1', 'Pay', '--accept', 'ok', '--step', 'a', '--wave', 'W1', '--budget', '0.30');
  p.ok('task', 'T2', 'Thank', '--accept', 'ok', '--step', 'a', '--wave', 'W1');
  p.ok('cost', '--usd', '0.3', '--task', 'T1');
  assert.deepEqual(both(p), ['Agents W1: 0 working, most not said · free now: T2']);
});

test('a closed wave, and a wave whose work has all passed, have no line', (t) => {
  const p = made(t, { files: ['one.mjs'] });
  p.start('T1', 'ana'); finish(p, 'T1', 'ana'); p.ok('verdict', 'T1', '--result', 'pass', '--who', 'ben', ...EV);
  assert.deepEqual(both(p), []);
  p.ok('ceremony', '--closes', 'W1', 'done');
  assert.deepEqual(both(p), []);
  assert.equal(p.no('wave', 'W1', '--agents', '2'), 'refused: bad-transition: W1 is closed, so its agents no longer count\n'
    + '  fix: open a new wave with its own most: ldgr wave --title "2-4 words" --goal "what is true when it ends, max 15 words" --agents 2\n');
  p.ok('wave', '--title', 'Pay next', '--goal', 'what is true when it ends', '--agents', '2');
});

test('many waves: the lead reads the three with work, the planner all of them', (t) => {
  const p = made(t, { files: [] });
  for (let i = 2; i <= 5; i++) p.ok('wave', `W${i}`, '--title', `Wave ${i}`, '--goal', 'g');
  p.ok('task', 'T1', 'Last', '--accept', 'ok', '--step', 'a', '--wave', 'W5');
  assert.deepEqual(rows(p.ok('go')), ['Agents W1: 0 working, most not said · free now: none', 'Agents W2: 0 working, most not said · free now: none',
    'Agents W5: 0 working, most not said · free now: T1', '  and 2 more open waves: ldgr go all']);
  assert.equal(rows(p.ok('go', 'all')).length, 5);
  assert.deepEqual(rows(p.ok('go', 'W5')), ['Agents W5: 0 working, most not said · free now: T1']);
});

test('a long list is cut with its count, and the screens stay within their limits', (t) => {
  const files = Array.from({ length: 14 }, (_, i) => `f${i}.mjs`);
  const p = made(t, { files });
  for (let i = 1; i <= 6; i++) p.start(`T${i}`, `agent-number-${i}`);
  const [line] = both(p);
  assert.equal(line, 'Agents W1: 6 working (agent-number-1 T1, agent-number-2 T2, agent-number-3 T3, agent-number-4 T4 and 2 more), most not said · free now: T7, T8, T9, T10, T11 and 3 more');
  for (const [args, limit] of [[['go'], 400], [['go', 'W1'], 1200]]) assert.ok(p.ok(...args).length / 4 <= limit, args.join(' '));
});

test('a worker reads the same with a most or without one', (t) => {
  const p = made(t, { flags: ['--agents', '1'] }), q = made(t);
  for (const who of ['ana', 'ben']) assert.equal(p.ok('go', '--who', who), q.ok('go', '--who', who));
  p.start('T1', 'ana'); q.start('T1', 'ana');
  for (const who of ['ana', 'ben']) assert.equal(p.ok('go', '--who', who), q.ok('go', '--who', who));
  assert.doesNotMatch(p.ok('go', '--who', 'ana'), /Agents /);
});

test('the console says it where a wave is opened, and on hover on the board label', (t) => {
  const p = made(t, { flags: ['--agents', '2'] });
  p.start('T1', 'ana');
  const S = p.seen(), said = '1 working (ana T1), most 2 · free now: T2, T3';
  assert.deepEqual(S.modules.sessions.crew, { W1: said });
  assert.deepEqual(made(t).seen().modules.sessions, {}, 'no most said: the view is as it was');
  const ui = { waveOpen: ['W1'], now: Date.now(), filters: {}, folds: {} };
  assert.ok(waves(S, ui, 'all').includes(`<div class="small"><b>Agents:</b> ${said}</div>`));
  assert.ok(board(S, ui).includes(`title="One · it works · 0 of 3 passed · ${said}"`));
});

test('waiting beside more than two: the first two are named and the rest counted', (t) => {
  const p = made(t, { files: ['a.mjs', 'b.mjs', 'c.mjs', 'a.mjs', 'b.mjs', 'c.mjs'] });
  for (const [id, who] of [['T1', 'ana'], ['T2', 'ben'], ['T3', 'cy']]) p.start(id, who);
  assert.deepEqual(both(p), ['Agents W1: 3 working (ana T1, ben T2, cy T3), most not said · free now: none · T4 waits beside T1 · T5 waits beside T2 · 1 more waits']);
});

test('what is listed as free can start together: a shared file waits beside the one listed first', (t) => {
  const two = made(t, { files: ['one.mjs', 'one.mjs'] });
  assert.deepEqual(both(two), ['Agents W1: 0 working, most not said · free now: T1 · T2 waits beside T1']);
  const inside = made(t, { files: ['src', 'src/pay.mjs', './src/', 'srcs.mjs'] });
  assert.deepEqual(both(inside), ['Agents W1: 0 working, most not said · free now: T1, T4 · T2, T3 wait beside T1']);
  const folderLast = made(t, { files: ['src/pay.mjs', 'src'] });
  assert.deepEqual(both(folderLast), ['Agents W1: 0 working, most not said · free now: T1 · T2 waits beside T1']);
  // T2 shares with both ends and waits; T3 shares only with T2, which is not listed, so it can start beside T1.
  const chain = made(t, { files: ['a.mjs', 'a.mjs,b.mjs', 'b.mjs'] });
  assert.deepEqual(both(chain), ['Agents W1: 0 working, most not said · free now: T1, T3 · T2 waits beside T1']);
});

test('free across waves too: the lead reads them side by side, and each wave says the same alone', (t) => {
  const p = made(t, { files: ['one.mjs'] });
  p.ok('wave', 'W2', '--title', 'Two', '--goal', 'g');
  p.ok('task', 'T2', 'Also', '--accept', 'ok', '--step', 'a', '--wave', 'W2', '--touches', 'one.mjs');
  assert.deepEqual(rows(p.ok('go')), ['Agents W1: 0 working, most not said · free now: T1', 'Agents W2: 0 working, most not said · free now: none · T2 waits beside T1']);
  assert.deepEqual(rows(p.ok('go', 'W2')), ['Agents W2: 0 working, most not said · free now: none · T2 waits beside T1']);
});

/** The lead's and the planner's whole screens keep every line they have without Agents, and add nothing else. */
function keeps(dir, size, seen) {
  const { st, config } = load(openProject(dir));
  for (const [level, limit] of [['lead', 400], ['planner', 1200]]) {
    const ctx = { level, config, now: '2027-01-01T00:00:00.000Z' };
    const had = sessions.screen(st, { ...ctx, agents: false }).split('\n'), has = sessions.screen(st, ctx).split('\n');
    let at = 0;
    const added = has.filter((line) => !(line === had[at] && ++at));
    assert.deepEqual(had.slice(at), [], `${level}, ${size}: these lines were lost to Agents`);
    for (const line of added) assert.match(line, /^Agents |^ {2}and \d+ more open waves?: /, `${level}, ${size}`);
    assert.ok(has.join('\n').length < limit * 4, `${level}, ${size}: over its limit`);
    if (had.some((l) => l.startsWith('Not shown') || /^ {2}and \d+ more$/.test(l))) seen.full += 1;
    if (added.length) seen.added += 1;
  }
}

test('Agents never cost a line: over a range of sizes, and on the old ledger and the example', (t) => {
  const p = made(t, { flags: ['--agents', '2'], files: [], runs: 'agents,paid-models' }), seen = { full: 0, added: 0 };
  p.ok('module', 'on', 'standards');
  p.ok('standards', '--start', 'base');
  p.ok('goal', 'Every bill splits to the cent', '--measure', 'bills that do not add up', '--target', '0 of 200');
  for (const w of [2, 3, 4]) p.ok('wave', `W${w}`, '--title', `Wave ${w}`, '--goal', 'g', '--budget', '5');
  for (let i = 1; i <= 24; i++) {
    const id = `T${i}`;
    p.ok('task', id, `Part ${i} ${'of the split bill '.repeat(i % 3)}`.trim(), '--accept', 'ok', '--step', 'a', '--wave', `W${1 + (i % 4)}`, '--touches', `f${i % 7}.mjs`);
    if (i % 3 === 0) p.start(id, `agent-number-${i}`);
    if (i % 9 === 0) p.ok('block', id, 'Do we round half up or to even when it does not split?', '--who', `agent-number-${i}`, '--type', 'decision');
    keeps(p.dir, `${i} tasks`, seen);
  }
  assert.ok(seen.full > 10 && seen.added > 10, `the range holds full screens and screens with Agents: ${seen.full}, ${seen.added}`);
  for (const [name, from] of [['old', ['test', 'fixtures', 'old']], ['fixit', ['examples', 'fixit']]]) {
    const dir = join(tmp(t), name);
    cpSync(join(KIT, ...from), dir, { recursive: true });
    keeps(dir, name, seen);
  }
});
