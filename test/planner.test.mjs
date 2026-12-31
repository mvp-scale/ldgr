// What a planner is told after a clear, from an empty plan to the next wave: each of these was a gap the chain found (sim/chain.mjs), where
// the only screen that said it was the answer to the command before.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { project } from './helpers.mjs';

const goal = (p) => p.ok('goal', 'Every bill splits', '--measure', 'bills that differ', '--target', '0 of 200', '--who', 'pat');
const wave = (p, title = 'Split') => p.ok('wave', '--title', title, '--goal', 'A bill is split', '--who', 'pat');
const recon = (p) => { p.ok('task', 'Recon: money', '--recon', 'money', '--wave', 'W1', '--accept', 'a tool is proposed', '--step', 'look', '--who', 'pat'); through(p, 'T1', () => p.ok('decision', 'cents are whole', '--pick', 'none', '--area', 'money', '--evidence', 'file:a', '--from', 'T1', '--who', 'ana'), () => p.ok('practice', 'Count whole cents', '--check', 'no decimals', '--area', 'money', '--from', 'T1', '--who', 'ana')); };
const through = (p, id, ...between) => { p.ok('start', id, '--who', 'ana'); for (const f of between) f(); p.ok('done', id, '--who', 'ana', '--evidence', 'test:a'); p.ok('verdict', id, '--result', 'pass', '--who', 'ben', '--evidence', 'test:b'); };
const NEW_WAVE = /ldgr wave --title "2-4 words" --goal "what is true when it ends, max 15 words" --who <you>/;

test('with a goal and no wave, the lead and the planner are told how to begin one; a named agent and an empty project are not', (t) => {
  const p = project(t); assert.doesNotMatch(p.ok('go'), /ldgr wave/, 'without a goal there is nothing to go round for');
  goal(p); for (const a of [['go'], ['go', 'all']]) assert.match(p.ok(...a), NEW_WAVE);
  assert.doesNotMatch(p.ok('go', '--who', 'ana'), /ldgr wave/);
  wave(p); assert.doesNotMatch(p.ok('go'), NEW_WAVE, 'one is open');
});

test('a wave that waits for research says so on every planner\'s screen, before it has any work', (t) => {
  const p = project(t); goal(p); wave(p);
  for (const a of [['go'], ['go', 'W1']]) { const out = p.ok(...a); assert.match(out, /W1 waits for research/); assert.match(out, /ldgr task "Recon: [^"]*" --recon \S+ --wave W1/); }
  assert.match(p.ok('go'), /^Next step\n {2}W1 waits for research/m);
});

test('a wave with only its research passed is not called complete: its work is to be filed', (t) => {
  const p = project(t); goal(p); wave(p); recon(p); const out = p.ok('go');
  assert.doesNotMatch(out, /is complete: close it|All the work of W1 has passed/); assert.match(out, /^Next step\n {2}W1 has its research, and no work yet: file it/m);
  assert.match(out, /ldgr task "title, 2-5 words" --accept "[^"]*" --wave W1/); assert.match(out, /W1 was for research only, and you close it: ldgr ceremony --closes W1/, 'which it may have been');
  p.ok('task', 'Split a bill', '--accept', 'to the cent', '--step', 'build', '--wave', 'W1', '--area', 'money', '--who', 'pat'); through(p, 'T2');
  assert.match(p.ok('go'), /wave W1 is complete: close it/); assert.match(p.ok('go'), /All the work of W1 has passed, and you close it/);
});

test('more work goes into the wave that is open: its planner is shown how while work is under way, the lead only when none is', (t) => {
  const p = project(t); goal(p); wave(p); recon(p); p.ok('task', 'Split a bill', '--accept', 'to the cent', '--step', 'build', '--wave', 'W1', '--area', 'money', '--who', 'pat');
  assert.match(p.ok('go', 'W1'), /More work for W1: ldgr task [^\n]* --wave W1/); assert.match(p.ok('go', 'W1'), /ldgr task [^\n]* --needs T2 --wave W1/);
  assert.doesNotMatch(p.ok('go'), /ldgr task "title/, 'the lead has work to hand out');
});

test('after a wave is closed, the next one is offered, and its first task is filed into it', (t) => {
  const p = project(t); goal(p); wave(p); recon(p); p.ok('ceremony', '--closes', 'W1', '--who', 'pat', 'whole cents');
  assert.match(p.ok('go'), NEW_WAVE); wave(p, 'Share'); p.ok('task', 'Recon: links', '--recon', 'links', '--wave', 'W2', '--accept', 'a way is proposed', '--step', 'look', '--who', 'pat');
  assert.match(p.ok('go', 'W2'), /--wave W2/); assert.doesNotMatch(p.ok('go', 'W1'), /ldgr task [^\n]*--wave W1/, 'nothing is filed into a closed wave');
});
