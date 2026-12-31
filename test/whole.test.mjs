// The whole cost: the four kinds of token are counted apart, a finish and a grade each keep theirs, a wave adds up its work, its grading
// and what its lead read, and a team stands beside solo. What nobody counted is unknown, never zero.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import claude from '../adapters/claude-code.mjs';
import { append, openProject, tools } from '../core/store.mjs';
import { hear } from '../modules/reports.mjs';
import { project, tmp } from './helpers.mjs';

const EV = ['--evidence', 'test:a'];
const line = (id, [fresh, written, cached, output], model = 'small-1') => `${JSON.stringify({ message: { id, model, usage: { input_tokens: fresh, cache_creation_input_tokens: written, cache_read_input_tokens: cached, output_tokens: output, service_tier: 'standard' } } })}\n`;
const kinds = (fresh, written, cached, output) => ({ fresh, written, cached, output });
const last = (p, kind) => p.lines().findLast((l) => l.kind === kind);

/** A Claude Code session with its transcript, in which commands are typed as an agent types them: the hook before, the command, the hook after. */
function session(t, p, id = 's1') {
  const dir = tmp(t), transcript = join(dir, `${id}.jsonl`), helpers = join(dir, id, 'subagents');
  mkdirSync(helpers, { recursive: true });
  writeFileSync(transcript, '');
  let n = 0;
  const used = (counts, helper) => appendFileSync(helper ? join(helpers, `agent-${helper}.jsonl`) : transcript, line(`${id}-${n++}`, counts));
  const hook = (hook_event_name, command, more) => hear(tools(openProject(p.dir)), claude, { hook_event_name, session_id: id, transcript_path: transcript, tool_name: 'Bash', tool_input: { command }, ...more }, {});
  const type = (args, helper, how = 'ok') => {
    const command = `node .ledger/ldgr.mjs ${args.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ')}`, more = helper ? { agent_id: helper } : {};
    hook('PreToolUse', command, more);
    const stdout = p[how](...args);
    hook('PostToolUse', command, { ...more, tool_response: { stdout } });
    return stdout;
  };
  return { used, type };
}
const paid = (t) => { const p = project(t, { runs: 'agents,paid-models' }); p.ok('module', 'off', 'standards', '--who', 'owner'); p.ok('wave', '--title', 'First', '--goal', 'it works'); return p; };

// ---------- 7a: four kinds, counted apart ----------

test('a transcript is counted as fresh, written, cached and output, and the old total stays', (t) => {
  const file = join(tmp(t), 't.jsonl'), read = (text) => { writeFileSync(file, text); return claude.usage({ transcript_path: file, session_id: 'x' }); };
  const both = read(line('m1', [1, 20, 300, 4]) + line('m1', [1, 20, 300, 9]) + line('m2', [2, 0, 500, 5]));
  assert.deepEqual([both.tokens, both.counts], [837, kinds(3, 20, 800, 14)]);
  const odd = read(line('m1', [1, 20, 300, 4]) + `${JSON.stringify({ message: { id: 'm2', usage: { input_tokens: 5, output_tokens: 6 } } })}\n`);
  assert.deepEqual([odd.tokens, odd.counts], [336, null], 'a kind one message does not give is unknown, not zero');
});

// ---------- 7b: a finish and a grade keep them ----------

test('done and verdict keep the four counts of what each used, and the card keeps its old total', (t) => {
  const p = project(t), ana = session(t, p, 's1'), ben = session(t, p, 's2');
  p.task();
  ana.used([1, 1000, 0, 10]);
  ana.type(['start', 'T1', '--who', 'ana']);
  ana.used([2, 30, 400, 5]);
  ana.type(['done', 'T1', ...EV, '--who', 'ana']);
  assert.deepEqual([last(p, 'done').tokens, last(p, 'done').counts], [437, kinds(2, 30, 400, 5)]);
  ben.used([9, 9, 9, 9]);
  ben.type(['brief', 'T1']);
  ben.used([1, 2, 30, 4]);
  ben.type(['verdict', 'T1', '--result', 'pass', '--who', 'ben'], undefined, 'no');
  ben.used([1, 0, 0, 0]);
  ben.type(['verdict', 'T1', '--result', 'pass', '--who', 'ben', ...EV]);
  const v = last(p, 'verdict');
  assert.deepEqual([v.tokens, v.counts, v.model], [38, kinds(2, 2, 30, 4), 'small-1'], 'a refused grade loses nothing');
  assert.equal(JSON.parse(p.ok('view')).tasks[0].used.tokens, 437, 'grading is apart from the work');
});

test('one grader of two tasks counts each once, and a grade nobody counted says nothing', (t) => {
  const p = project(t), ben = session(t, p);
  for (const id of ['T1', 'T2', 'T3']) { p.task(`Do ${id}`); p.ok('start', id, '--who', 'ana'); p.ok('done', id, ...EV, '--who', 'ana'); }
  ben.type(['brief', 'T1']);
  ben.used([1, 0, 0, 0]);
  ben.type(['verdict', 'T1', '--result', 'pass', '--who', 'ben', ...EV]);
  assert.equal(last(p, 'verdict').tokens, 1);
  ben.used([0, 0, 0, 20]);
  ben.type(['verdict', 'T2', '--result', 'pass', '--who', 'ben', ...EV]);
  assert.equal(last(p, 'verdict').tokens, 20);
  p.ok('verdict', 'T3', '--result', 'pass', '--who', 'cat', ...EV);
  assert.deepEqual([last(p, 'verdict').tokens, last(p, 'verdict').counts], [undefined, undefined]);
});

test('one agent with a task in hand and a card to grade has nothing counted twice', (t) => {
  const p = project(t), ana = session(t, p);
  for (const id of ['T1', 'T2', 'T3', 'T4']) p.task(`Do ${id}`);
  for (const id of ['T2', 'T4']) { p.ok('start', id, '--who', 'bo'); p.ok('done', id, ...EV, '--who', 'bo'); }
  ana.type(['start', 'T1', '--who', 'ana']);
  ana.used([1, 0, 0, 0]);
  ana.type(['brief', 'T2']);
  ana.used([0, 20, 0, 0]);
  ana.type(['verdict', 'T2', '--result', 'pass', '--who', 'ana', ...EV]);
  ana.type(['brief', 'T4']);
  ana.used([0, 0, 0, 4000]);
  ana.type(['done', 'T1', ...EV, '--who', 'ana']);
  assert.deepEqual([last(p, 'done').tokens, last(p, 'done').counts], [4001, kinds(1, 0, 0, 4000)], 'the task, without the grading');
  ana.used([0, 7, 0, 0]);
  ana.type(['verdict', 'T4', '--result', 'pass', '--who', 'ana', ...EV]);
  assert.equal(last(p, 'verdict').tokens, 7, 'the grading, without the task finished in between');
});

test('an agent that takes a second task is followed on that one, so the first reads unknown', (t) => {
  const p = project(t), ana = session(t, p);
  for (const id of ['T1', 'T2']) { p.task(`Do ${id}`); ana.type(['start', id, '--who', 'ana']); ana.used([10, 0, 0, 0]); }
  ana.type(['done', 'T2', ...EV, '--who', 'ana']);
  assert.equal(last(p, 'done').tokens, 10);
  ana.type(['done', 'T1', ...EV, '--who', 'ana']);
  assert.equal(last(p, 'done').tokens, undefined);
});

test('what was typed wins, and a figure that cannot be is refused', (t) => {
  const p = project(t), ana = session(t, p);
  p.task();
  ana.type(['start', 'T1', '--who', 'ana']);
  ana.used([2, 30, 400, 5]);
  ana.type(['done', 'T1', ...EV, '--who', 'ana', '--tokens', '50']);
  assert.deepEqual([last(p, 'done').tokens, last(p, 'done').counts], [50, undefined], 'four counts that are not of the typed total are left out');
  assert.match(p.no('verdict', 'T1', '--result', 'pass', '--who', 'ben', ...EV, '--tokens', '1.5'), /bad-used/);
  const r = append(openProject(p.dir), { kind: 'verdict', who: 'ben', task: 'T1', result: 'pass', text: 'x', evidence: [{ type: 'test', ref: 'a' }], criteria: [{ criterion: 'it works', result: 'pass' }], tokens: 9, counts: kinds(1, 1, 1, 1) });
  assert.match(r.why, /bad-used|counts/);
  p.ok('verdict', 'T1', '--result', 'pass', '--who', 'ben', ...EV, '--tokens', '70', '--model', 'light-1');
  assert.deepEqual([last(p, 'verdict').tokens, last(p, 'verdict').model], [70, 'light-1']);
});

// ---------- 7c: a wave's whole cost ----------

test('a wave adds up its work, its grading and the shared read, and the three together are all its session used', (t) => {
  const p = paid(t), s = session(t, p);
  for (const n of [1, 2]) p.task(`Do ${n}`, '--wave', 'W1');
  s.used([10, 1000, 0, 10]);                                        // the captain reads for everybody
  for (const [id, crew] of [['T1', 'c1'], ['T2', 'c2']]) {
    s.used([1, 0, 1000, 0], crew);                                  // a fork's first turn, before it has a task
    s.type(['start', id, '--who', crew], crew);
    s.used([1, 50, 1000, 20], crew);
    s.type(['done', id, ...EV, '--who', crew], crew);
  }
  for (const id of ['T1', 'T2']) { s.type(['brief', id], 'g1'); s.used([0, 5, 100, 1], 'g1'); s.type(['verdict', id, '--result', 'pass', '--who', 'gus', ...EV], 'g1'); }
  const before = p.ok('go', 'W1');
  assert.match(before, /^Whole cost of W1: at least 2,354 tokens \(2 fresh, 110 written, 2,200 cached, 42 output\)$/m);
  assert.match(before, /^ {2}work 2,142, grading 212, lead and shared read unknown; the lead types: ldgr cost --wave W1 "shared read"$/m);
  s.type(['cost', '--wave', 'W1', 'shared read', '--who', 'lead']);
  assert.deepEqual([last(p, 'cost').tokens, last(p, 'cost').counts, last(p, 'cost').usd], [3022, kinds(12, 1000, 2000, 10), undefined]);
  const after = p.ok('go', 'W1');
  assert.match(after, /^Whole cost of W1: 5,376 tokens \(14 fresh, 1,110 written, 4,200 cached, 52 output\)$/m);
  assert.match(after, /^ {2}work 2,142, grading 212, lead and shared read 3,022$/m);
  s.used([0, 0, 7, 0]);
  s.type(['cost', '--wave', 'W1', 'the rest', '--who', 'lead']);
  assert.equal(last(p, 'cost').tokens, 7, 'said twice, only what is new counts');
  assert.doesNotMatch(p.ok('go'), /Whole cost/, 'the lead\'s first screen stays short');
});

test('work in hand is not in the shared read, and money typed is not given the session\'s tokens', (t) => {
  const p = paid(t), s = session(t, p);
  p.task('Do 1', '--wave', 'W1');
  s.used([5, 0, 0, 0]);
  s.type(['start', 'T1', '--who', 'c1'], 'c1');
  s.used([0, 0, 0, 40], 'c1');
  s.type(['cost', '--usd', '2', '--wave', 'W1', 'a rented machine']);
  assert.deepEqual([last(p, 'cost').usd, last(p, 'cost').tokens], [2, undefined]);
  s.type(['cost', '--wave', 'W1', 'shared read']);
  assert.equal(last(p, 'cost').tokens, 5);
  s.type(['done', 'T1', ...EV, '--who', 'c1'], 'c1');
  assert.equal(last(p, 'done').tokens, 40);
});

test('a part nobody counted is named as unknown, tokens alone are no money, and a cost of nothing is refused', (t) => {
  const p = paid(t);
  for (const id of ['T1', 'T2']) { p.task(`Do ${id}`, '--wave', 'W1'); p.ok('start', id, '--who', 'ana'); }
  assert.doesNotMatch(p.ok('go', 'W1'), /Whole cost/, 'nothing is finished yet');
  p.ok('done', 'T1', ...EV, '--who', 'ana');
  assert.match(p.ok('go', 'W1'), /^Whole cost of W1: unknown$/m);
  p.ok('done', 'T2', ...EV, '--who', 'ana', '--tokens', '500');
  assert.match(p.ok('go', 'W1'), /^Whole cost of W1: at least 500 tokens \(kinds unknown\)\n {2}work 500 \(unknown for T1\), grading unknown, /m);
  assert.match(p.no('cost', '--wave', 'W1'), /bad-amount[\s\S]*--usd <amount>[\s\S]*--tokens <n>/);
  p.ok('plan', '--est', '3', '--wave', 'W1', '--run', 'R9');
  p.ok('cost', '--wave', 'W1', '--run', 'R9', '--tokens', '80');
  const { spend } = JSON.parse(p.ok('view')).modules;
  assert.deepEqual([spend.total, spend.reserved, spend.tokens], [null, 3, 580], 'the plan still waits for its money');
});

// ---------- 7d: team beside solo ----------

test('the lead sees what a passed task took, team beside solo, with how many were counted', (t) => {
  const p = paid(t), s = session(t, p);
  p.ok('module', 'on', 'patterns');
  p.owner('release', 'v1.1', '--by', 'owner');
  assert.doesNotMatch(p.ok('go'), /a passed task/);
  const pass = (id, wave, tokens, team, read) => {
    p.task(`Do ${id}`, '--wave', wave);
    s.type(['start', id, '--who', id, ...(team ? ['--team', team] : [])], id);
    if (tokens) s.used(tokens, id);
    s.type(['done', id, ...EV, '--who', id], id);
    p.ok('verdict', id, '--result', 'pass', '--who', 'gus', ...EV);
    if (read) { s.used(read); s.type(['cost', '--wave', wave, 'shared read']); }
  };
  pass('T1', 'W1', [100, 0, 300, 0], 'captain');
  pass('T2', 'W1', [100, 0, 300, 0], 'captain', [0, 200, 0, 0]);
  assert.match(p.ok('go'), /^Tokens for a passed task: captain 500, 60% cached \(2 of 2 counted\)$/m);
  p.ok('wave', '--title', 'Second', '--goal', 'it works');
  pass('T3', 'W2', [700, 0, 300, 0]);
  p.task('Do T4', '--wave', 'W2'); p.ok('start', 'T4', '--who', 'zed'); p.ok('done', 'T4', ...EV, '--who', 'zed'); p.ok('verdict', 'T4', '--result', 'pass', '--who', 'gus', ...EV);
  const go = p.ok('go');
  assert.match(go, /^Tokens for a passed task: captain 500, 60% cached \(2 of 2 counted\); solo 1,000, 30% cached \(1 of 2 counted, lead's read of W2 left out\)$/m);
  assert.ok(go.length <= 1600, `${go.length} characters`);
  assert.ok(!readFileSync(p.ledger, 'utf8').includes('s1-'), 'the ledger holds counts, never what a transcript says');
});

test('where no program counts, the line for the shared read holds the blank it needs, and filled it is accepted', (t) => {
  const p = paid(t);
  p.task('Do 1', '--wave', 'W1');
  p.ok('cost', '--tokens', '5000', '--task', 'T1', '--who', 'ana');
  const [, line] = /the lead types: ldgr (cost .*)$/m.exec(p.ok('go', 'W1'));
  assert.equal(line, 'cost --wave W1 --tokens <n> "shared read"');
  p.ok('cost', '--wave', 'W1', '--tokens', '100', 'shared read');
  assert.match(p.ok('go', 'W1'), /lead and shared read 100$/m);
});
