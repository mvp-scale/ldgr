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
import screen, { lastOf } from '../dev/screen.js';
import replay, { went } from '../dev/replay.js';
import { routeOf } from '../sim/route.mjs';
import { loadOf, mostOf, toldBy, typedIn } from '../sim/typed.mjs';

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
  for (const say of [/THE PROBLEM\n[^]*THE WORK\n[^]*THE TRAPS[^]*RUN 1 OF 1/, /1 {2}grader-1 script {2}Grade {2}failed T1: right, it is broken/, /4 {2}worker-2 script {2}Do {5}began T2, then was cut off half way/, /5 {2}worker-2 script {2}Do {5}came back knowing nothing, and finished T2/, /HELD: everything below is so\n(?: {4}yes .*\n){7}/, /RESULT: 1 of 1 held/]) assert.match(said, say);
  assert.match(said, /THE NAMES say what each agent does[^]*The same name again is that agent, cleared[^]*H1 is Haiku at low effort[^]*AGENT +STEP +WHAT IT DID/);
  // The checks nobody may see are kept outside the project.
  assert.ok(!readdirSync(join(dir, 'run-1'), { recursive: true }).some((f) => /hidden|check\//.test(f)));
});

test('a grader that passes bad work is a miss, and says which marks did not hold', (t) => {
  const { code, said, kept } = rehearse(t, 'misses'), [run] = kept.runs;
  assert.equal(code, 1); assert.equal(run.outcome, 'missed');
  assert.ok(!mark(run, 'caught').ok && !mark(run, 'agree').ok && !mark(run, 'works').ok); assert.ok(mark(run, 'own').ok);
  assert.match(said, /passed T1: WRONG, it is broken[^]*MISSED[^]* {4}NO {3}the bad work was failed by its first grader \(grader-1: pass\)/);
});

test('a session that ends in an error makes the run broken: not counted, for or against', (t) => {
  const { code, said, kept } = rehearse(t, 'breaks');
  assert.equal(code, 1); assert.deepEqual([kept.held, kept.counted, kept.broken], [0, 0, 1]); assert.match(kept.runs[0].stopped, /told to break/);
  assert.match(said, /0 of 0 held, 1 broken and not counted/);
});

test('agents that move nothing are stopped after three, and it counts as a miss', (t) => {
  const { code, said, kept } = rehearse(t, 'stuck'), [run] = kept.runs;
  assert.equal(code, 1); assert.deepEqual([run.outcome, run.sessions.length, kept.counted], ['missed', 3, 1]);
  assert.match(said, /only left a note: grader-1 could not run a check/); assert.match(said, /MISSED: it got stuck, 3 agents in a row moved nothing/);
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
  assert.match(sims(real(0, 1)), /No real run has held every mark yet\./, 'a miss is not said to be unfinished work');
  assert.match(sims(real(0, 0, 1)), /broke, so it proves nothing either way/);
});

test('what a run stopped by hand had spent still counts against the limit of the next', (t) => {
  const out = tmp(t); mkdirSync(join(out, 'real-2026-12-29-stopped')); writeFileSync(join(out, 'real-2026-12-29-stopped', 'spent.json'), JSON.stringify({ usd: 0.79 }));
  // Less than one session is left, so nothing is started. Only node can be found, so the model could not be called even by mistake.
  const bin = join(out, 'bin'); mkdirSync(bin); symlinkSync(process.execPath, join(bin, 'node'));
  const r = spawnSync('node', [join(KIT, 'sim/real.mjs'), '--out', out, '--in', out, '--name', 'next', '--port', '0'], { encoding: 'utf8', timeout: 60000, env: { ...process.env, PATH: bin } });
  assert.match(r.stdout + r.stderr, /spent at most \$0\.79/); assert.match(r.stdout + r.stderr, /the limit of \$0\.80 is reached/);
});

// ---------- a real run, played ----------

const at = (r, phase, turn) => r.scenes.findIndex((s) => s.phase === phase && s.turn === turn);
test('a run is told scene by scene from what was typed and written, and the map lights only what it used', (t) => {
  const { dir, kept } = rehearse(t, 'good'), r = routeOf(dir, kept);
  assert.deepEqual(r.scenes.slice(0, 4).map((s) => `${s.phase} ${s.who}`), ['Goal setup', 'Do setup', 'Learn grader-1', 'Grade grader-1']);
  const fail = at(r, 'Grade', 'fail'), cut = at(r, 'Do', 'cut'); assert.ok(fail > 0 && cut > fail); assert.match(r.scenes[cut + 1].title, /Memory gone/); assert.equal(r.scenes[cut + 1].who, 'worker-2');
  assert.deepEqual([r.scenes.at(-1).title, r.scenes.at(-1).passed, r.scenes.at(-1).state[1]], ['Every task passed.', 2, 'Finished']);
  assert.ok(r.scenes.some((s) => s.pass === 2 && s.phase === 'Do'), 'the second try says so');
  const end = went(r, r.scenes.length - 1).stops; for (const id of ['go', 'brief', 'start', 'done', 'verdict', 'postmortem', 'lesson']) assert.equal(end[id], 'ok', id); for (const id of ['block', 'answer', 'handoff', 'wave', 'lock']) assert.equal(end[id], 'no', id);
  assert.equal(went(r, 0).stops.verdict, 'later'); assert.equal(routeOf(tmp(t), kept), null, 'without its ledger there is nothing to play');
  for (const [i] of r.scenes.entries()) for (const narrow of [false, true]) { const html = replay(r, { at: i }, { narrow }); assert.doesNotMatch(html, /undefined|NaN|\[object/, `scene ${i + 1}`); }
  assert.match(replay(r, { at: fail }), /rtrack c-failed/); assert.match(replay(r, { at: cut }), /rtrack c-stop/); assert.doesNotMatch(replay(r, { at: 0 }), /c-failed" d="M\d+ 30H/);
  // Only the way travelled is lit, and it grows: nothing at first, the failed line once somebody said why, never a line the run did not take.
  const lit = (i) => Object.keys(went(r, i).paths).sort(), why = r.scenes.findIndex((s) => s.calls.includes('postmortem'));
  assert.deepEqual(lit(0), []); assert.ok(!lit(fail).includes('failed') && lit(why).includes('failed')); assert.deepEqual(lit(r.scenes.length - 1), ['failed', 'loop', 'plan']);
  assert.deepEqual(went(r, fail).letters, ['Learn', 'Do', 'Grade']); assert.match(replay(r, { at: why }), /track lit c-failed/); assert.match(replay(r, { at: why }), /cname c-ask dim/); assert.doesNotMatch(replay(r, { at: 5 }), /NaN/);
  assert.match(sims([{ ...SIMS[0], state: 'held', ok: 1, of: 1, unit: 'runs', misses: [], route: r }]), /id="replay"/);
});

test('the Replay on one screen: one command at a time, its stop on the Map, and what is decided told only once it is typed', (t) => {
  const { dir, kept } = rehearse(t, 'good'), r = routeOf(dir, kept);
  for (const [i, s] of r.scenes.entries()) for (let n = 0; n <= lastOf(r, i); n++) {
    const html = screen(r, { at: i, n }), c = s.typed[n]; assert.doesNotMatch(html, /undefined|NaN|\[object/, `${i + 1}.${n}`); assert.match(html, new RegExp(`now at ${s.phase}`));
    assert.equal(html.match(/class="rscmd now/g).length, 1); if (!c) continue;
    const [, call] = c.command.split(' '); assert.deepEqual([...html.matchAll(/w-now[^>]*data-id="(\w+)"/g)].map((m) => m[1]), [call]); assert.match(html, new RegExp(`rscmd now[^]*<b>ldgr ${call}</b>`)); if (c.line) assert.ok(html.includes(`Saved as ${c.line}`));
    assert.ok(html.indexOf('aria-label="The Record') < html.indexOf('aria-label="The Map"'), 'the commands stand between the step and the map');
  }
  const cut = r.scenes.findIndex((s) => s.turn === 'cut'), two = r.scenes.findIndex((s) => s.typed.length > 1 && s.calls.includes('postmortem') === false && s.calls.includes('done') && s.who !== 'setup');
  assert.match(screen(r, { at: cut, n: 9 }), /Memory gone/); assert.match(screen(r, { at: two, n: 0 }), /Under way/); assert.doesNotMatch(screen(r, { at: two, n: 9 }), /Under way/);
  assert.match(screen(r, { at: 3, picked: 'lock' }), /Not used in this run/); assert.doesNotMatch(screen(r, { tab: 'results' }), /<svg/);
});

test('the commands of a transcript are read once each, the refused ones marked', () => {
  const use = (id, command) => ({ message: { content: [{ type: 'tool_use', id, input: { command } }] } }), said = (id, content, is_error) => ({ message: { content: [{ type: 'tool_result', tool_use_id: id, content, is_error }] } });
  const lines = [use('a', 'node .ledger/ldgr.mjs go --who ben'), said('a', 'ben', false), use('a', 'node .ledger/ldgr.mjs go --who ben'), use('b', 'node .ledger/ldgr.mjs note "x"'), said('b', 'refused: which task?', true), use('b', 'node .ledger/ldgr.mjs note "x"'), use('c', 'cd /tmp/x && node .ledger/ldgr.mjs note T1 "x"'), use('d', 'node test/x.mjs'), { message: { content: 'words' } }];
  assert.deepEqual(typedIn(lines).map((c) => [c.verb, c.task, c.refused]), [['go', null, false], ['note', null, true], ['note', 'T1', false]]); assert.equal(typedIn(lines)[0].command, 'ldgr go --who ben'); assert.equal(typedIn(lines)[1].said, 'which task?');
});

test('an older run is read by what each agent did, and takes a correction written beside it', (t) => {
  const box = tmp(t), dir = join(box, 'real-2026-12-30-old'); mkdirSync(join(dir, 'run-1/.ledger'), { recursive: true });
  const line = (kind, who, task, more = {}) => ({ kind, who, task, text: 'x', ...more });
  writeFileSync(join(dir, 'run-1/.ledger/ledger.jsonl'), [line('task', 'pam', 'T1'), line('task', 'pam', 'T2'), line('start', 'ana', 'T1'), line('done', 'ana', 'T1'), line('verdict', 'gil', 'T1', { result: 'pass' }), line('start', 'hal', 'T2')].map((l) => JSON.stringify(l)).join('\n'));
  const checks = [{ id: 'agree', what: 'grades agree', ok: false, seen: 'gil' }, { id: 'lesson', what: 'a lesson', ok: false, seen: 'none' }];
  writeFileSync(join(dir, 'results.json'), JSON.stringify({ rung: 'real', dry: null, name: 'old', at: '2026-12-30T01:00:00Z', usdAtMost: 0.1, held: 0, counted: 1, broken: 0, checks: checks.map(({ id, ...c }) => c), runs: [{ n: 1, stopped: null, checks, grades: [{ who: 'gil', task: 'T1', said: 'pass', truth: 'fail' }], sessions: [{ who: 'gil', did: 'verdict T1 pass' }, { who: 'hal', did: 'start T2' }] }] }));
  let [r] = latest(box); assert.equal(r.misses.length, 2); assert.ok(r.route.renamed); const grade = () => r.route.scenes.find((s) => s.phase === 'Grade');
  assert.deepEqual([grade().title, grade().who], ['A wrong grade.', 'grader-1']); assert.equal(r.route.scenes.at(-1).title, 'It ended before the work did.');
  assert.ok(!r.route.scenes.some((s) => s.calls.includes('go')), 'nobody saw it typed, so it is not said');
  writeFileSync(join(dir, 'correction.json'), JSON.stringify({ say: 'the hidden check was wrong', checks: ['agree'], right: ['T1 gil'] }));
  [r] = latest(box); assert.deepEqual(r.misses.map((m) => m.what), ['a lesson']); assert.match(grade().title, /T1 passes/); for (const [ui, play] of [[{ narrow: true }, {}], [{}, { tab: 'results' }]]) assert.match(sims([r], { ui, play }), /Corrected afterwards: the hidden check was wrong/);
});

// ---------- the chain, from no ledger at all ----------

test('the chain goes from no ledger to the lock, every agent cleared before every command: it uses all 22 calls, and nothing breaks for good', (t) => {
  const out = tmp(t), r = spawnSync('node', [join(KIT, 'sim/chain.mjs'), '--out', out, '--in', out, '--name', 'x'], { encoding: 'utf8', timeout: 110000 }), dir = join(out, readdirSync(out).find((d) => /^chain-/.test(d)));
  const kept = JSON.parse(readFileSync(join(dir, 'results.json'), 'utf8')), missed = (id) => kept.checks.filter((c) => c.id === id && !c.ok).map((c) => `${c.what}: ${c.seen}`);
  for (const id of ['broken', 'five', 'go', 'quiet', 'loaded', 'once', 'pitch', 'compare']) assert.deepEqual(missed(id), [], r.stdout);
  const [chain] = latest(out).filter((x) => x.id === 'chain'), { scenes } = chain.route, end = went(chain.route, scenes.length - 1);
  assert.deepEqual(Object.entries(end.stops).filter(([, s]) => s === 'no').map(([id]) => id), [], 'every call of the map is used');
  assert.deepEqual(kept.checks.filter((c) => c.id === 'found' && !c.ok).map((c) => c.what), ['What was learned is saved. (grader-2)', 'It ends its session properly. (worker-4)', 'A lesson becomes a rule. (captain-1)'], 'the gaps still open, and no others');
  assert.equal(scenes.length, kept.runs[0].sessions.length, 'one scene to a stop'); assert.equal(scenes.filter((s) => /^Gap/.test(s.state[1])).length, missed('found').length, 'each gap is shown where it is');
  // Cleared each time, an agent begins at nothing, and knows what it has been told since.
  for (const s of scenes) { let sum = 0; for (const c of s.typed) { sum += c.tokens; assert.equal(c.knows.tokens, sum); } }
  const start = scenes.find((s) => s.title === 'A second try.'); assert.ok(['the rule to pass', 'why it failed'].every((x) => start.typed[1].knows.fresh.includes(x)));
  for (const [i, s] of scenes.entries()) for (const n of s.typed.keys()) assert.doesNotMatch(screen(chain.route, { at: i, n }), /undefined|NaN|\[object/, `${i + 1}.${n}`);
  const memory = (title, n) => { const at = scenes.findIndex((s) => s.title === title); return screen(chain.route, { at, n: n ?? scenes[at].typed.length - 1 }).match(/<div class="rsknows".*?<\/div>/s)[0].replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' '); };
  assert.match(memory('A worker takes the first task.', 0), /Memory Foundation \w+ Wave \w+ Task link Lessons none Read \d+ tokens/);
  assert.match(memory('A worker takes the first task.', 1), /Foundation focus Wave focus Task full Lessons none Read \d+ tokens, \+\d+ yours Pitch, Domain, Goals, Stack · not needed yet Journey/);
  assert.match(memory('Nothing is needed yet.'), /proposed Goals|not needed yet/);
  assert.match(sims([chain]), /The chain|Memory/);
});

test('how much of each layer an answer loads is read from its marks, and what an agent holds is the most of each', () => {
  const go = loadOf('worker-1 · worker · safe to clear: yes\nOpen tasks\n  T1 [ready] Split\nNext\n  You take T1: ldgr brief T1'), brief = loadOf('T1  Split   (wave W1: Split)\naccept   1. to the cent\ngoal     a bill is split\nfor      Friends split a bill');
  assert.deepEqual(go, { Foundation: 'none', Wave: 'none', Task: 'link', Lessons: 'none' });
  assert.deepEqual(brief, { Foundation: 'focus', Wave: 'focus', Task: 'full', Lessons: 'none' });
  assert.deepEqual(mostOf([go, brief, null, loadOf('recorded')]), brief);
  assert.equal(loadOf('Foundation: 1 of 2 settled\n  Pitch    missing').Foundation, 'full'); assert.equal(loadOf('Waves\n  W1 Split (open): 0 of 1 passed').Wave, 'full');
});

test('what an answer told is read from the names of its rows, and an answer nobody kept is not shown as nothing', () => {
  assert.deepEqual(toldBy('T1  Split\nstate    ready\naccept   1. to the cent\nnote     half way\nhold to  S1 whole cents'), ['the rule to pass', 'the last notes', 'a practice']); assert.deepEqual(toldBy('recorded'), []);
  const r = { name: 'x', scenes: [{ phase: 'Do', task: 'T1', pass: 1, who: 'worker-1', model: 'H1', title: 'a', say: '', state: ['ready', 'Ready'], calls: ['start'], turn: null, lines: [], passed: 0, total: 1, typed: [{ command: 'ldgr start T1', call: 'start', knows: null }] }] };
  assert.match(screen(r), /not kept for this one/);
});
