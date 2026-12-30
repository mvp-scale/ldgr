// Real agents on a small project, tried here with a stand-in for the model, so it costs nothing (sim/real.mjs); every simulation's result
// in one shape (sim/results.mjs); and the page that shows them (dev/sims.js).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { KIT, tmp } from './helpers.mjs';
import { SIMS, latest } from '../sim/results.mjs';
import sims from '../dev/sims.js';

/** One rehearsal: what it printed, and what it kept. */
function rehearse(t, how, ...more) {
  const out = tmp(t), r = spawnSync('node', [join(KIT, 'sim/real.mjs'), '--dry', how, '--out', out, '--in', out, ...more], { encoding: 'utf8', timeout: 60000 });
  const dir = join(out, readdirSync(out).find((d) => /^real-/.test(d)));
  return { code: r.status, said: r.stdout + r.stderr, dir, kept: JSON.parse(readFileSync(join(dir, 'results.json'), 'utf8')) };
}
const mark = (run, id) => run.checks.find((c) => c.id === id);

test('a real run, rehearsed: bad work is failed, one agent is ended in the middle and comes back, and every mark holds', (t) => {
  const { code, said, dir, kept } = rehearse(t, 'good'), [run] = kept.runs;
  assert.equal(code, 0, said); assert.equal(run.outcome, 'held', said); assert.deepEqual([kept.held, kept.counted, kept.broken, kept.usd], [1, 1, 0, 0]);
  assert.equal(run.checks.length, 7); assert.ok(run.checks.every((c) => c.ok));
  assert.deepEqual(run.grades.map((g) => `${g.task} ${g.said} ${g.truth}`), ['T1 fail fail', 'T1 pass pass', 'T2 pass pass']);
  const cut = run.sessions.findIndex((s) => s.cut); assert.ok(cut > 0); assert.equal(run.sessions[cut].who, run.sessions[cut + 1].who, 'the same agent comes back'); assert.equal(run.sessions[cut].usd, null, 'what an ended session cost is not known, and not shown as 0');
  // In a terminal: the problem, the traps, a line for each agent as it ends, and what held.
  for (const say of [/THE PROBLEM\n[^]*THE WORK\n[^]*THE TRAPS[^]*RUN 1 OF 1/, /1 {2}ben {2}Grade {2}failed T1: right, it is broken/, /4 {2}eli {2}Do {5}began T2, then was cut off half way/, /5 {2}eli {2}Do {5}came back knowing nothing, and finished T2/, /HELD: everything below is so\n(?: {4}yes .*\n){7}/, /RESULT: 1 of 1 held/]) assert.match(said, say);
  assert.match(said, /THE NAMES are agents[^]*A new name is a new agent[^]*ana, who handed in the broken T1, is part of the setup[^]*AGENT STEP +WHAT IT DID/);
  // The checks nobody may see are kept outside the project.
  assert.ok(!readdirSync(join(dir, 'run-1'), { recursive: true }).some((f) => /hidden|check\//.test(f)));
});

test('a grader that passes bad work is a miss, and says which marks did not hold', (t) => {
  const { code, said, kept } = rehearse(t, 'misses'), [run] = kept.runs;
  assert.equal(code, 1); assert.equal(run.outcome, 'missed');
  assert.ok(!mark(run, 'caught').ok && !mark(run, 'agree').ok && !mark(run, 'works').ok); assert.ok(mark(run, 'own').ok);
  assert.match(said, /passed T1: WRONG, it is broken[^]*MISSED[^]* {4}NO {3}the bad work was failed by its first grader \(ben: pass\)/);
});

test('a session that ends in an error makes the run broken: not counted, for or against', (t) => {
  const { code, said, kept } = rehearse(t, 'breaks');
  assert.equal(code, 1); assert.deepEqual([kept.held, kept.counted, kept.broken], [0, 0, 1]); assert.match(kept.runs[0].stopped, /told to break/);
  assert.match(said, /0 of 0 held, 1 broken and not counted/);
});

test('agents that move nothing are stopped after three, and it counts as a miss', (t) => {
  const { code, said, kept } = rehearse(t, 'stuck'), [run] = kept.runs;
  assert.equal(code, 1); assert.deepEqual([run.outcome, run.sessions.length, kept.counted], ['missed', 3, 1]);
  assert.match(said, /only left a note: ben could not run a check/); assert.match(said, /MISSED: it got stuck, 3 agents in a row moved nothing/);
});

// ---------- one shape for every result ----------

function runs(t, kept) {
  const at = tmp(t); for (const [name, r] of Object.entries(kept)) { mkdirSync(join(at, name)); writeFileSync(join(at, name, 'results.json'), JSON.stringify(r)); }
  return Object.fromEntries(latest(at).map((r) => [r.title, r]));
}
const good = { what: 'a', ok: true, seen: '' }, bad = { what: 'b', ok: false, seen: 'why' };

test('every kept result reads in one shape: the latest of each, with its misses, and never a rehearsal', (t) => {
  const r = runs(t, { 'rung-3-2026-12-30-first': { at: '2026-12-30T01:00:00Z', checks: [good, bad] }, 'rung-3-2026-12-30-again': { at: '2026-12-30T02:00:00Z', checks: [good, good], seconds: 5 }, 'rung-3-2026-12-30-for-8-x': { at: '2026-12-30T03:00:00Z', checks: [bad] },
    'rung-1-2026-12-30-a': { at: '2026-12-30T01:00:00Z', checks: [good], read: 420, notes: 77, test: 58 }, '2026-12-30-010000-tip': { meta: { started: '2026-12-30T01:00:00Z', seconds: 58 }, results: { L1: { result: 'failed', note: 'n' }, A1: { result: 'passed' }, L2: { result: 'not tested' } } },
    'rung-5-2026-12-30-a': { at: '2026-12-30T01:00:00Z', checks: [good] }, 'rung-5-2026-12-30-disk-b': { at: '2026-12-30T01:00:00Z', checks: [bad] },
    'real-2026-12-30-dry-good': { rung: 'real', dry: 'good', at: '2026-12-30T09:00:00Z', held: 1, counted: 1, broken: 0, checks: [], runs: [] } });
  assert.equal(Object.keys(r).length, SIMS.length + 1);
  assert.deepEqual([r['Joining old code'].state, r['Joining old code'].ok, r['Joining old code'].seconds], ['held', 2, 5]);
  assert.equal(r['One small bug'].state, 'missed'); assert.match(r['One small bug'].misses[0].seen, /420 tokens against 135/);
  assert.deepEqual([r['Tip page, 18 tasks'].ok, r['Tip page, 18 tasks'].of], [1, 2]); assert.match(r['Tip page, 18 tasks'].misses[0].what, /^L1: A one-task fix/);
  assert.equal(r['Six at once'].state, 'held'); assert.equal(r['Six at once, on a real disk'].state, 'missed', 'the slower one is not hidden by the quicker');
  assert.equal(r['Real agents, start to finish'].state, 'none', 'a rehearsal is no result');
});

test('the Simulations page leads with the real runs, and draws whatever it is given', (t) => {
  const real = (held, counted, broken = 0) => Object.values(runs(t, { 'real-2026-12-30-a': { rung: 'real', dry: null, at: '2026-12-30T01:00:00Z', usdAtMost: 0.3, seconds: 200, held, counted, broken, checks: [bad], runs: broken ? [{ n: 2, stopped: 'no <zz> answer' }] : [] } }));
  assert.match(sims(null), /Loading/); assert.match(sims(null, { failed: 'x' }), /could not be read: x/);
  assert.match(sims(Object.values(runs(t, {}))), /No real run yet\.[\s\S]*node sim\/real\.mjs/);
  assert.match(sims(real(1, 1)), /finished the project in 1 of 1 run\.[\s\S]*a first look, not proof/);
  const html = sims(real(4, 5, 1)); assert.match(html, /finished the project in 4 of 5 runs\.[\s\S]*1 more run broke and did not count/);
  assert.match(html, /no &lt;zz&gt; answer/); assert.doesNotMatch(html, /<zz|undefined|NaN|\[object/);
  assert.match(sims(real(0, 0, 1)), /broke, so it proves nothing either way/);
});

test('what a run stopped by hand had spent still counts against the limit of the next', (t) => {
  const out = tmp(t); mkdirSync(join(out, 'real-2026-12-29-stopped')); writeFileSync(join(out, 'real-2026-12-29-stopped', 'spent.json'), JSON.stringify({ usd: 0.79 }));
  // Less than one session is left, so nothing is started. Only node can be found, so the model could not be called even by mistake.
  const bin = join(out, 'bin'); mkdirSync(bin); symlinkSync(process.execPath, join(bin, 'node'));
  const r = spawnSync('node', [join(KIT, 'sim/real.mjs'), '--out', out, '--in', out, '--name', 'next', '--port', '0'], { encoding: 'utf8', timeout: 60000, env: { ...process.env, PATH: bin } });
  assert.match(r.stdout + r.stderr, /spent at most \$0\.79/); assert.match(r.stdout + r.stderr, /the limit of \$0\.80 is reached/);
});
