// Real agents on a small project, tried here with a stand-in for the model, so it costs nothing (sim/real.mjs); every simulation's result
// in one shape (sim/results.mjs); and the page that shows them (dev/sims.js).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { KIT, tmp } from './helpers.mjs';
import { SIMS, latest } from '../sim/results.mjs';
import sims, { callsOf, chosen, playable } from '../dev/sims.js';
import answers, { listBody, runBody } from '../dev/answers.mjs';
import screen, { ended, lastOf } from '../dev/screen.js';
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
/** The words a page shows: a run's folder, which its address holds, is not among them. */
const readOn = (html) => html.replace(/<[^>]*>/g, ' ');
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
  assert.deepEqual(r.scenes.slice(0, 4).map((s) => `${s.phase} ${s.who}`), ['Goal script', 'Do script', 'Learn grader-1', 'Grade grader-1']);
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

// ---------- the random walk's kept runs ----------

/** A kept random run as sim/random.mjs writes one: the chain's shape, `checks` by id, and `broke` on the session whose check failed. */
function walked(box, name, { at, seed, broke = null }) {
  const dir = join(box, `random-2026-12-31-${name}`); mkdirSync(join(dir, 'run-1/.ldgr'), { recursive: true });
  writeFileSync(join(dir, 'run-1/.ldgr/ledger.jsonl'), `${JSON.stringify({ kind: 'task', who: 'lead', task: 'T1', text: 'Split a bill' })}\n`);
  const typed = (command, said = '', lines = []) => ({ verb: command.split(' ')[1], task: /\bT\d+/.exec(command)?.[0] ?? null, command, refused: Boolean(said), said, tokens: 9, told: [], load: { Task: 'link' }, lines });
  const session = (who, list, more = {}) => ({ who, model: 'script', title: `${who} types.`, say: 'Cut down from the walk.', typed: list, cut: false, ...more });
  const sessions = [session('setup', [typed('ldgr task "Split a bill"', '', ['L1'])]), session('ben', [typed('ldgr go --who ben'), typed('ldgr start T1 --who ben', broke ? 'needs-unmet: T1 needs T0, which has not passed' : ''), typed('ldgr go all')], broke ? { broke: 'a printed line is taken as printed' } : {})];
  const checks = [{ id: 'I4', what: 'a printed line is taken as printed', ok: !broke, seen: broke ? 'refused: needs-unmet: T1 needs T0, which has not passed' : '' }, { id: 'I9', what: 'no dead end', ok: true, seen: '' }];
  writeFileSync(join(dir, 'results.json'), JSON.stringify({ rung: 'random', at, name, seed, steps: 4, usd: 0, checks, runs: [{ n: 1, grades: [], sessions }] }));
}
function twoWalks(t) {
  const box = tmp(t); walked(box, 'walk-held-seed1', { at: '2026-12-31T02:00:00Z', seed: 1 }); walked(box, 'walk-I4-seed16', { at: '2026-12-31T01:00:00Z', seed: 16, broke: true });
  return latest(box);
}

test('every kept random run is listed, the ones that broke first, and its rule is in plain words', (t) => {
  const mine = twoWalks(t).filter((r) => r.id === 'random');
  assert.deepEqual(mine.map((r) => [r.title, r.state, r.ok, r.of]), [['Random plan 16', 'missed', 1, 2], ['Random plan 1', 'held', 2, 2]]);
  assert.equal(mine[0].proves, 'A printed line was refused'); assert.equal(mine[1].proves, 'Every rule held');
  assert.deepEqual(mine[0].misses, [{ what: 'A printed line was refused', seen: 'needs-unmet: T1 needs T0, which has not passed' }]);
  assert.equal(mine[0].route.name, 'Random plan 16');
  const none = latest(tmp(t)).filter((r) => r.id === 'random'); assert.deepEqual(none.map((r) => [r.title, r.state]), [['Random plan', 'none']]);
  const html = sims(twoWalks(t), { play: { tab: 'results' } }); assert.match(html, /Random plan 16[^]*Random plan 1</); assert.doesNotMatch(readOn(html), /\bI\d\b|undefined|NaN|\[object/);
});

test('Random plan is one more choice, which says of each kept run its plan and whether it held', (t) => {
  const list = twoWalks(t), runs = playable(list), [broke, held] = list.filter((r) => r.id === 'random');
  assert.deepEqual(runs.map((r) => [r.id, r.say, r.kept]), [['random', 'Random plan', [broke.folder, held.folder]]]);
  assert.equal(chosen(list, 'random').folder, broke.folder); assert.equal(chosen(list, 'random', held.folder).folder, held.folder); assert.equal(chosen(list, 'random', 'gone').folder, broke.folder);
  const two = [{ id: 'chain', say: 'The chain' }, ...runs], first = screen(broke.route, { run: 'random', kept: broke.folder }, two);
  assert.match(first, />Random plan<\/button>/); assert.match(first, />plan 16 · broke<\/span>/); assert.match(first, new RegExp(`data-replay="kept" data-n="${held.folder}"`));
  assert.match(screen(held.route, { run: 'random', kept: held.folder }, two), />plan 1 · held<\/span>/);
  // One kept run is still said, with no arrows to step through.
  const one = screen(held.route, { run: 'random' }, [{ id: 'random', say: 'Random plan', kept: [held.folder] }]); assert.match(one, />plan 1 · held<\/span>/); assert.doesNotMatch(one, /data-replay="kept"/);
  assert.match(sims(list, { play: { run: 'random' } }), />plan 16 · broke<\/span>/);
  // On a narrow page the same choice stands above the longer replay.
  assert.match(sims(list, { ui: { narrow: true }, play: { run: 'random' } }), />Random plan<\/button>[^]*>plan 16 · broke<\/span>[^]*Random plan 16: what happened/);
  // With none kept the button is there, dim, and says how to make one.
  const none = screen(held.route, { run: 'chain' }, [{ id: 'chain', say: 'The chain' }]);
  assert.match(none, /<button type="button" disabled title="No random plan is kept yet\. Make one: node sim\/random\.mjs">Random plan<\/button>/);
});

test('a run opens at its start; one that broke marks the break on the bar and has one control to it, which says the rule once that command is typed', (t) => {
  const [broke, held] = twoWalks(t).filter((r) => r.id === 'random');
  assert.deepEqual(broke.route.broke, { at: 1, n: 1 }); assert.equal(held.route.broke, null);
  for (const draw of [(r, p) => screen(r, p), (r, p) => replay(r, p, { narrow: true })]) {
    const start = draw(broke.route, {});
    assert.match(start, /data-replay="broke">Go to the break<\/button>/); assert.match(start, /class="broke"[^>]*data-replay="at" data-n="1"|class="[\w ]*broke" data-replay="at" data-n="1"/);
    assert.doesNotMatch(start, /<h2 class="hsay">A printed line|Rule broken/); assert.doesNotMatch(draw(held.route, {}), /Go to the break|class="[\w ]*broke"/);
    assert.doesNotMatch(draw(broke.route, { at: 1, n: 1 }), /Go to the break/, 'there already');
  }
  const html = screen(broke.route, { ...broke.route.broke });
  assert.match(html, /<span class="badge t-stop[^]*Rule broken/); assert.match(html, /<h2 class="hsay">A printed line was refused\.<\/h2>/);
  assert.match(html, /Expected: the line is taken as printed\. LDGR said: needs-unmet: T1 needs T0, which has not passed/);
  // The step says it only then; the Player's marks keep their names, as they do for a fail.
  const before = /<div class="rsstep">.*?<\/section>/s.exec(screen(broke.route, { at: 1, n: 0 }))[0]; assert.match(before, /Under way/); assert.doesNotMatch(before, /Rule broken|was refused\./);
  assert.match(screen(broke.route, { at: 1, n: 2 }), /A printed line was refused\./, 'it stays said');
  assert.match(replay(broke.route, { at: 1 }, { narrow: true }), /A printed line was refused\.[^]*Expected: [^]*Rule broken/);
  for (const [i] of broke.route.scenes.entries()) for (let n = 0; n <= lastOf(broke.route, i); n++) assert.doesNotMatch(screen(broke.route, { at: i, n }), /\bI\d\b|undefined|NaN|\[object/);
});

/** A kept run with a ledger to count: two tasks, a failed grade, a task left half way and a wave over its budget. */
function counted(box, name, { fails }) {
  const dir = join(box, `random-2026-12-31-${name}`); mkdirSync(join(dir, 'run-1/.ldgr'), { recursive: true });
  const lines = [{ kind: 'aim', who: 'lead', aim: 'G1', text: 'Every bill splits to the cent' }, { kind: 'task', who: 'lead', task: 'T1', wave: 'W1', title: 'Split a bill' }, { kind: 'task', who: 'lead', task: 'T2', title: 'Show it' },
    { kind: 'decision', who: 'owner', budget_of: 'W1', budget: 1 }, ...(fails ? [{ kind: 'cost', who: 'ana', task: 'T1', usd: 2 }, { kind: 'verdict', who: 'cy', task: 'T1', result: 'fail' }] : []),
    { kind: 'verdict', who: 'cy', task: 'T1', result: 'pass' }, { kind: 'verdict', who: 'cy', task: 'T2', result: 'pass' }];
  writeFileSync(join(dir, 'run-1/.ldgr/ledger.jsonl'), lines.map((l) => JSON.stringify(l)).join('\n'));
  const session = (who, ...commands) => ({ who, model: 'script', title: `${who} types.`, say: 'Drawn.', typed: commands.map((command) => ({ verb: command.split(' ')[1], task: /\bT\d+/.exec(command)?.[0] ?? null, command, refused: false, said: '' })) });
  const sessions = [session('setup', 'ldgr init'), session('ana', 'ldgr go --who ana', ...(fails ? ['ldgr start T1 --who ana'] : [])), session('ben', 'ldgr start T2 --who ben', 'ldgr done T2 --who ben'), session('lead', 'ldgr go'), session('owner', 'ldgr decision "all goals met" --lock on')];
  writeFileSync(join(dir, 'results.json'), JSON.stringify({ rung: 'random', at: '2026-12-31T01:00:00Z', name, seed: 7, checks: [good, { ...good, what: 'b' }], runs: [{ n: 1, grades: [], sessions }] }));
}

test('a random run begins with its plan, counted from the record, and one that held ends by saying so', (t) => {
  const box = tmp(t); counted(box, 'walk-held-seed7', { fails: true });
  const [{ route }] = latest(box).filter((r) => r.id === 'random'), [first] = route.scenes, last = route.scenes.at(-1);
  assert.deepEqual([first.title, first.say], ['Every bill splits to the cent: 2 tasks, 2 agents, a lead, one owner.', 'What happened by chance: 1 failed grade, 1 agent cleared half way, a wave over its budget.']);
  assert.deepEqual([route.plan.title, route.plan.drawn], [first.title, first.say]);
  assert.match(screen(route), /<h2 class="hsay">Every bill splits to the cent: 2 tasks/);
  assert.deepEqual([last.title, last.state], ['LDGR held: 2 of 2 tasks finished, 2 of 2 rules kept.', ['good', 'Held']]);
  // Nothing drawn is nothing said.
  const calm = tmp(t); counted(calm, 'walk-held-seed7', { fails: false });
  assert.equal(latest(calm).find((r) => r.id === 'random').route.scenes[0].say, 'What happened by chance: nothing out of the way.');
});

/** A kept run with one of everything that happens by chance, each written by one call. */
function chanced(box, { flagged = false, type = 'decision' } = {}) {
  const folder = 'random-2026-12-31-walk-held-seed3', dir = join(box, folder); mkdirSync(join(dir, 'run-1/.ldgr'), { recursive: true });
  const lines = [{ kind: 'aim', who: 'lead', aim: 'G1', text: 'Every bill splits to the cent' }, { kind: 'task', who: 'lead', task: 'T1', title: 'Split a bill' }, { kind: 'start', who: 'worker-1', task: 'T1' }, { kind: 'done', who: 'worker-1', task: 'T1' },
    { kind: 'verdict', who: 'grader-1', task: 'T1', result: 'fail' }, { kind: 'block', who: 'worker-1', task: 'T1', type }, { kind: 'task', who: 'lead', task: 'T2', title: 'Show it' }, { kind: 'start', who: 'worker-2', task: 'T2' }, { kind: 'drop', who: 'lead', task: 'T2' }, { kind: 'verdict', who: 'grader-1', task: 'T1', result: 'pass' }];
  writeFileSync(join(dir, 'run-1/.ldgr/ledger.jsonl'), lines.map((l) => JSON.stringify(l)).join('\n'));
  const call = (command, line, more = {}) => ({ verb: command.split(' ')[1], task: /\bT\d+/.exec(command)?.[0] ?? null, command, refused: false, said: '', lines: line ? [line] : [], ...more });
  const session = (who, list, say = 'Drawn: it went where a screen sent it.') => ({ who, model: 'script', title: `${who} types.`, say, typed: list });
  const sessions = [session('setup', [call('ldgr task "Split a bill"', 'L2')], 'Typed by the script.'), session('worker-1', [call('ldgr start T1 --who worker-1', 'L3'), call('ldgr done T1 --who worker-1', 'L4')]),
    session('grader-1', [call('ldgr verdict T1 --result fail --who grader-1', 'L5', flagged ? { mistake: true } : {})], 'A wrong turn, drawn: no screen sent it there.'), session('worker-1', [call('ldgr block T1 "Which way?" --who worker-1', 'L6')]),
    session('lead', [call('ldgr task "Show it"', 'L7')]), session('worker-2', [call('ldgr start T2 --who worker-2', 'L8')]), session('lead', [call('ldgr drop T2 "not wanted"', 'L9')]), session('grader-1', [call('ldgr verdict T1 --result pass --who grader-1', 'L10')])];
  writeFileSync(join(dir, 'results.json'), JSON.stringify({ rung: 'random', at: '2026-12-31T01:00:00Z', seed: 3, checks: [good], runs: [{ n: 1, grades: [], sessions }] }));
  return { folder, list: latest(box) };
}
const linksIn = (html, folder) => [...html.matchAll(new RegExp(`<a href="#/sims/${folder}/(\\w+)">([^<]*)</a>`, 'g'))].map((m) => [m[1], m[2]]);

test('each count of the plan line that stands for calls is a link, and the list it opens holds that many', (t) => {
  const { list, folder } = chanced(tmp(t)), { route } = list.find((r) => r.folder === folder);
  const links = [['fail', '1 failed grade'], ['cleared', '1 agent cleared half way'], ['asked', '1 question for the owner'], ['dropped', '1 dropped task']];
  for (const html of [screen(route, { kept: folder }), replay(route, { kept: folder }, { narrow: true }), sims(list, { ui: { open: folder } })]) assert.deepEqual(linksIn(html, folder), links);
  const only = (key) => rowsOf(sims(list, { ui: { open: `${folder}/${key}` } })).map((r) => Number(r.split(' ')[0]));
  assert.deepEqual(links.map(([key]) => only(key)), [[4], [7], [5], [8]]);
  const html = sims(list, { ui: { open: `${folder}/fail` } }); assert.match(html, /<option value="fail" selected>Failed grades \(1\)<\/option>/); assert.doesNotMatch(html, /Dropped tasks|Questions for/, 'the choice holds no more than it did');
  assert.doesNotMatch(sims(list, { ui: { open: folder } }), /<option value="fail"/);
  // Which call was the mistake: linked only where the record says.
  const told = chanced(tmp(t), { flagged: true }), marked = told.list.find((r) => r.folder === told.folder).route;
  assert.match(route.plan.drawn, /1 mistake made on purpose\.$/); assert.ok(linksIn(screen(marked, { kept: folder }), folder).some(([key]) => key === 'mistake'));
  assert.equal(rowsOf(sims(told.list, { ui: { open: `${folder}/mistake` } })).length, 1);
});

test('a question anybody may answer is not said to be for the owner', (t) => {
  const { list, folder } = chanced(tmp(t), { type: 'dependency' }), { route } = list.find((r) => r.folder === folder), html = sims(list, { ui: { open: folder } });
  assert.doesNotMatch(route.plan.drawn, /question/);
  assert.match(html, /asked a question/); assert.doesNotMatch(html, /asked the owner/);
});

test('plain words: by chance, mistakes made on purpose, a script, and a call with no station says what that is', (t) => {
  const { list, folder } = chanced(tmp(t)), { route } = list.find((r) => r.folder === folder);
  assert.equal(route.plan.drawn, 'What happened by chance: 1 failed grade, 1 agent cleared half way, 1 question for the owner, 1 dropped task, 1 mistake made on purpose.');
  assert.deepEqual([route.scenes[1].say, route.scenes[2].say], ['What happened by chance: it went where a screen sent it.', 'A mistake made on purpose: no screen sent it there.']);
  const results = sims(list, { ui: { open: folder } }), every = [results, ...route.scenes.flatMap((s, at) => [screen(route, { at, kept: folder }), replay(route, { at, kept: folder }, { narrow: true })])].join('');
  assert.doesNotMatch(every, /setup|Drawn|drawn:|wrong turn/i);
  assert.match(rowsOf(results)[0], /^1 script /); assert.ok(results.includes('>script (1)</option>'));
  const { list: old } = answered(t); assert.match(sims(old, { ui: { open: 'random-2026-12-31-walk-I4-seed9' } }), /class="rnstn off" title="this command has no station on the map"/);
});

test('beside "Taken", a small word for what the call did, where its station does not say it', (t) => {
  const { list, folder } = chanced(tmp(t)), rows = rowsOf(sims(list, { ui: { open: folder } }));
  assert.match(rows[1], /start Taken$/); assert.match(rows[2], /done Taken handed in$/); assert.match(rows[3], /verdict Taken work failed$/);
  assert.match(rows[4], /block Taken asked the owner$/); assert.match(rows[8], /verdict Taken work passed$/);
});

test('where the tasks grew, the plan says how many there were to begin with', (t) => {
  const { list, folder } = chanced(tmp(t)), { route } = list.find((r) => r.folder === folder);
  assert.equal(route.plan.title, 'Every bill splits to the cent: 2 tasks (1 to begin with), 3 agents, a lead.');
  assert.match(screen(route), /0 of 1 tasks proven/);
});

test('the break is seen on the bar at every width, a long run leaves no gap on a phone, and what was seen is whole', (t) => {
  const [broke] = twoWalks(t).filter((r) => r.id === 'random'), r = broke.route, css = readFileSync(join(KIT, 'dev/dev.css'), 'utf8');
  assert.match(css, /(^|\})\.rprog button\.broke\{[^}]*min-width:4px/m);
  const long = (n) => replay({ ...r, scenes: Array.from({ length: n }, () => r.scenes[0]) }, {}, { narrow: true });
  assert.match(long(20), /<div class="rprog">/); for (const n of [136, 400]) assert.match(long(n), /<div class="rprog" style="gap:0">/, `${n} steps`);
  assert.match(screen(r, { at: 1, n: 2 }), /class="rsstep broke"/); assert.match(screen(r, { at: 0 }), /class="rsstep( plan)?"/);
  assert.match(css, /\.rsstep\.broke p\{[^}]*white-space:normal/); assert.doesNotMatch(css, /\.rsstep:not\(\.plan\) p\{display:none\}/, 'a low window keeps it too');
});

test('the plan of a run that broke says it was cut down to the calls that break it', (t) => {
  const [broke] = twoWalks(t).filter((r) => r.id === 'random');
  assert.deepEqual([broke.route.scenes[0].title, broke.route.scenes[0].say], ['Split a bill: 1 task, 1 agent.', 'Cut down to the 3 calls after set-up that break it.']);
  assert.doesNotMatch(broke.route.scenes.at(-1).title, /LDGR held/);
});

test('what was expected is taken from the record where it was kept', (t) => {
  const box = tmp(t); walked(box, 'walk-I4-seed16', { at: '2026-12-31T01:00:00Z', seed: 16, broke: true });
  const file = join(box, 'random-2026-12-31-walk-I4-seed16/results.json'), r = JSON.parse(readFileSync(file, 'utf8')); r.checks[0].expected = 'taken, as printed: "ldgr start T1"'; writeFileSync(file, JSON.stringify(r));
  const [run1] = latest(box).filter((x) => x.id === 'random'); assert.match(run1.route.scenes[1].say, /^Expected: taken, as printed: "ldgr start T1"\. LDGR said: /);
});

test('a run ends at its last command, not on reaching its last step', (t) => {
  const [broke] = twoWalks(t).filter((r) => r.id === 'random'), r = broke.route;
  assert.ok(!ended(r, 1, 0) && ended(r, 1, 2) && !ended(r, 0, 0));
  assert.match(screen(r, { at: 1, n: 0 }), /data-replay="next" aria-label="Step on">/); assert.match(screen(r, { at: 1, n: 0 }), />Play<\/button>/);
  assert.match(screen(r, { at: 1, n: 2 }), /data-replay="next" aria-label="Step on" disabled>/); assert.match(screen(r, { at: 1, n: 2 }), />Again<\/button>/);
});

/** A kept run of any kind, written as given: `sessions` as the record holds them, and a ledger of one task beside it. */
function keptAs(box, name, record, sessions) {
  const dir = join(box, name); mkdirSync(join(dir, 'run-1/.ldgr'), { recursive: true });
  writeFileSync(join(dir, 'run-1/.ldgr/ledger.jsonl'), `${JSON.stringify({ kind: 'task', who: 'lead', task: 'T1', text: 'Split a bill' })}\n`);
  writeFileSync(join(dir, 'results.json'), JSON.stringify({ at: '2026-12-31T01:00:00Z', ...record, runs: [{ n: 1, grades: [], sessions }] }));
}
const one = (who, ...commands) => ({ who, model: 'script', title: `${who} types.`, say: '', typed: commands.map((command) => ({ verb: command.split(' ')[1], task: null, command, refused: false, said: '' })) });
const mute = (who) => ({ ...one(who), title: `${who} looks.` });

test('a damaged record never takes the page or the other runs down: empty sessions are skipped, a run with no scenes is not offered', (t) => {
  const box = tmp(t), random = { rung: 'random', seed: 1, checks: [{ id: 'I4', what: 'a printed line is taken as printed', ok: false, seen: 'refused: no' }] }, chain = { rung: 'chain', checks: [good] };
  const real = { rung: 'real', held: 0, counted: 1, broken: 0, checks: [] };
  keptAs(box, 'random-2026-12-31-part', random, [one('setup', 'ldgr go'), mute('ana'), { ...one('ben', 'ldgr go'), broke: 'a printed line is taken as printed' }, mute('cy')]);
  keptAs(box, 'random-2026-12-31-none', { ...random, seed: 2 }, []);
  keptAs(box, 'random-2026-12-31-mute', { ...random, seed: 3 }, [mute('ana'), { who: 'ben' }, null]);
  keptAs(box, 'random-2026-12-31-bad', { ...random, seed: 4 }, [{ ...one('ana'), typed: [{}] }]);
  keptAs(box, 'random-2026-12-31-checks', { ...random, seed: 5, checks: 'gone' }, [one('setup', 'ldgr go')]);
  keptAs(box, 'random-2026-12-31-when', { ...random, seed: 6, at: 5 }, [one('setup', 'ldgr go')]);
  keptAs(box, 'chain-2026-12-31-part', chain, [mute('ana'), one('ben', 'ldgr go'), mute('cy')]);
  keptAs(box, 'real-2026-12-31-part', real, [mute('ana'), null]);
  const list = latest(box), of = (id) => list.filter((r) => r.id === id);
  assert.deepEqual(of('random').map((r) => [r.title, r.route?.scenes.length ?? 0]).sort(), [['Random plan 1', 2], ['Random plan 2', 0], ['Random plan 3', 0], ['Random plan 4', 0], ['Random plan 6', 1]]);
  assert.deepEqual(of('random').find((r) => r.title.endsWith('plan 1')).route.broke, { at: 1, n: 0 }, 'the break is where it was, with the empty ones gone');
  assert.equal(of('chain')[0].route.scenes.length, 1); assert.equal(of('real')[0].state, 'missed', 'its result still stands');
  assert.deepEqual(playable(list).find((r) => r.id === 'random').kept.sort(), ['random-2026-12-31-part', 'random-2026-12-31-when']);
  for (const r of list.filter((x) => x.route)) for (const [i] of r.route.scenes.entries()) for (const narrow of [false, true]) sims(list, { ui: { narrow }, play: { run: r.id, kept: r.folder, at: i } });
  keptAs(box, 'chain-2026-12-31-part', chain, []); assert.equal(latest(box).find((r) => r.id === 'chain').route, null, 'a chain with no scenes');
  for (const sessions of [[], [mute('ana')]]) { keptAs(box, 'real-2026-12-31-part', real, sessions); assert.equal(latest(box).find((r) => r.id === 'real').route, null, 'a real run in which nothing was typed'); }
});

test('a break says "LDGR said" only for what LDGR answered; what the walk saw for itself is "Seen"', (t) => {
  const seen = { I0: 'none to: ldgr go', I1: 'view counts 3', I2: 'ldgr go wrote 12 bytes', I3: 'go all does not list it', I4: 'refused: needs-unmet: T3 needs T2', I5: 'ana graded her own', I6: 'Spend: $3', I7: 'ana / cleared', I8: '2 taken, 1 lines', I9: "T8 failed, T9 open; the lead's go: tip-page" };
  for (const [id, words] of Object.entries(seen)) {
    const box = tmp(t); keptAs(box, 'random-2026-12-31-x', { rung: 'random', seed: 1, checks: [{ id, what: id, ok: false, seen: words }] }, [one('ana', 'ldgr go')]);
    const [{ route }] = latest(box).filter((r) => r.id === 'random'), { say } = route.scenes[0];
    assert.match(say, id === 'I4' ? /^Expected: .+\. LDGR said: needs-unmet: T3 needs T2$/ : /^Expected: .+\. Seen: /, id);
    if (id !== 'I4') assert.doesNotMatch(say, /LDGR said|lead's go/, id);
  }
});

test('a word of any length is cut where its room ends, so the wide page never scrolls sideways', (t) => {
  const box = tmp(t), long = 'x'.repeat(500); keptAs(box, 'random-2026-12-31-long', { rung: 'random', seed: 1, checks: [good] }, [one(long, `ldgr go ${long}`)]);
  const [{ route }] = latest(box).filter((r) => r.id === 'random'), html = screen(route);
  for (const part of [/<div class="rs" style="grid-template-columns:minmax\(0,1fr\)">/, /class="small rswho"><span style="min-width:0;overflow:hidden;text-overflow:ellipsis/, /class="rscame" style="min-width:0;overflow:hidden;text-overflow:ellipsis/, /class="rsrecord" style="overflow:hidden"/]) assert.match(html, part);
});

// ---------- Results: every call of a kept run, with its answer ----------

/** A kept run that broke, with LDGR's answers as sim/random.mjs keeps them; its last command is off the map and from before answers were kept. */
function answered(t) {
  const box = tmp(t), dir = join(box, 'random-2026-12-31-walk-I4-seed9'), long = `ldgr note T1 "${'word '.repeat(80)}end" --who ben`; mkdirSync(join(dir, 'run-1/.ldgr'), { recursive: true });
  const lines = [{ kind: 'aim', who: 'lead', aim: 'G1', text: 'Every bill splits to the cent' }, { kind: 'task', who: 'lead', task: 'T1', title: 'Split a bill' }, { kind: 'start', who: 'ben', task: 'T1' }, { kind: 'done', who: 'ben', task: 'T1' }, { kind: 'warning', who: 'ben', rule: 'steps-unfinished', about: 'L4' }];
  writeFileSync(join(dir, 'run-1/.ldgr/ledger.jsonl'), lines.map((l) => JSON.stringify(l)).join('\n'));
  const typed = (command, answer, { said = '', wrote = [], ...more } = {}) => ({ verb: command.split(' ')[1], task: /\bT\d+/.exec(command)?.[0] ?? null, command, refused: Boolean(said), said, tokens: 9, told: [], load: { Task: 'link' }, lines: wrote, ...(answer === null ? {} : { answer }), ...more });
  const session = (who, list, more = {}) => ({ who, model: 'script', title: `${who} types.`, say: '', typed: list, ...more });
  const sessions = [session('setup', [typed('ldgr task "Split a bill"', 'T1 filed\nnext: ldgr go', { wrote: ['L2'] })]),
    session('ben', [typed('ldgr start T1 --who ben', 'T1 start recorded (L3)\nnext: Do.', { wrote: ['L3'] }), typed('ldgr done T1 --who ben --evidence test:<b>.mjs', 'T1 done recorded (L4)\nwarned: steps-unfinished (T1 is done with a step open)', { wrote: ['L4'] }),
      typed('ldgr start T1 --who ben', 'refused: bad-transition: T1 is completed\n  fix: ldgr ready', { said: 'bad-transition: T1 is completed', broke: ['I4'] }), typed(long, null)], { broke: 'a printed line is taken as printed' }),
    session('cy', [typed('ldgr view', null)])];
  const checks = [{ id: 'I4', what: 'a printed line is taken as printed', ok: false, seen: 'refused: bad-transition: T1 is completed', expected: 'taken, as printed: "ldgr start T1"' }, { id: 'I9', what: 'no dead end', ok: true, seen: '' }];
  writeFileSync(join(dir, 'results.json'), JSON.stringify({ rung: 'random', at: '2026-12-31T01:00:00Z', seed: 9, checks, runs: [{ n: 1, grades: [], sessions }] }));
  return { box, long, list: latest(box) };
}
const rowsOf = (html) => [...html.matchAll(/<tr id="call-(\d+)"[^>]*>(.*?)<\/tr>/gs)].map((m) => m[2].replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim());

test('a row with a kept record opens; one without is no link', (t) => {
  const { list } = answered(t), html = sims(list, { play: { tab: 'results' } });
  assert.match(html, /<tr data-href="#\/sims\/random-2026-12-31-walk-I4-seed9"><td[^>]*><a href="#\/sims\/random-2026-12-31-walk-I4-seed9"><b>Random plan 9<\/b><\/a>/);
  assert.equal(html.match(/<tr data-href=/g).length, 1); assert.match(html, /<tr><td[^>]*><b>One small bug<\/b>/); assert.match(html, /t-stop">Broke<\/span>/);
});

test('a run opened: its plan, what broke, the count of calls, and every call in order with the command whole, its station, its answer and LDGR words', (t) => {
  const { list, long } = answered(t), folder = 'random-2026-12-31-walk-I4-seed9', html = sims(list, { ui: { open: folder } }), rows = rowsOf(html);
  assert.match(html, /<a href="#\/sims">← All results<\/a>/);
  assert.match(html, /<h2>Every bill splits to the cent: 1 task, 2 agents\.<\/h2><p>Cut down to the 5 calls after set-up that break it\./);
  assert.match(html, /t-stop">Broke<\/span> A printed line was refused/); assert.match(html, /6 calls: 4 taken, 1 warned, 1 refused/);
  assert.equal(rows.length, 6); assert.match(rows[0], /^1 script ldgr task &quot;Split a bill&quot; T1 filed/);
  assert.match(rows[1], /^2 ben ldgr start T1 --who ben .*start Taken$/); assert.match(rows[2], /test:&lt;b&gt;\.mjs .*warned: steps-unfinished .*done Warned handed in$/);
  assert.match(rows[3], /refused: bad-transition: T1 is completed .*start Refused$/);
  assert.ok(rows[4].includes(long.replaceAll('"', '&quot;')), 'a long command is whole'); assert.match(rows[4], /answer not kept .*note Taken$/); assert.match(rows[5], /answer not kept .*off the map Taken$/);
  // LDGR's words: one line, the line that matters, and whole on a click.
  assert.match(html, /<details class="rnsaid"><summary>warned: steps-unfinished \(T1 is done with a step open\)<\/summary><pre>T1 done recorded \(L4\)\nwarned:/);
  // The break: its row marked, with the rule, what was expected and what was seen, and one control to it.
  assert.match(html, /<tr id="call-3" class="broke">/); assert.equal(html.match(/class="broke"/g).length, 1);
  assert.match(rows[3], /A printed line was refused\. Expected: taken, as printed: &quot;ldgr start T1&quot;\. LDGR said: bad-transition: T1 is completed/);
  assert.match(html, /data-run="broke" data-n="3">Show it</);
  assert.match(html, /data-run="call" data-n="3"[^>]*>4</);
  assert.doesNotMatch(readOn(html), /\bI\d\b|undefined|NaN|\[object/); assert.doesNotMatch(html, /<b>\.mjs/);
});

test('the calls are filtered by all, refused, warned or one agent, and a number finds its call in the Replay', (t) => {
  const { list } = answered(t), folder = 'random-2026-12-31-walk-I4-seed9', only = (want) => rowsOf(sims(list, { ui: { open: folder, filters: { [`sims:${folder}`]: want } } })).map((r) => Number(r.split(' ')[0]));
  assert.deepEqual([only('all'), only('refused'), only('warned'), only('who:cy'), only('who:gone')], [[1, 2, 3, 4, 5, 6], [4], [3], [6], [1, 2, 3, 4, 5, 6]]);
  const html = sims(list, { ui: { open: folder } }); assert.match(html, /<select data-act="filter" data-id="sims:random-2026-12-31-walk-I4-seed9"/);
  for (const say of ['All calls (6)', 'Refused (1)', 'Warned (1)', 'ben (4)', 'cy (1)']) assert.ok(html.includes(`>${say}</option>`), say);
  const { route } = list.find((r) => r.folder === folder);
  assert.deepEqual(callsOf(route).map((c) => [c.at, c.n]), [[0, 0], [1, 0], [1, 1], [1, 2], [1, 3], [2, 0]]);
  assert.match(replay(route, { at: 1, n: 2, mark: true }, { narrow: true }), /<div class="hcmd no on">ldgr start T1/);
});

test('a run is read by its address: loading, then the run, or plain words where there is none', (t) => {
  const { list } = answered(t), folder = 'random-2026-12-31-walk-I4-seed9';
  assert.match(sims(list, { ui: { open: folder }, full: null }), /Loading the run/);
  assert.match(sims(list, { ui: { open: 'random-gone' } }), /href="#\/sims">← All results<[^]*No kept run is called random-gone\./);
  assert.match(sims(list, { ui: { open: folder }, full: { error: 'no <x>' } }), /could not be read: no &lt;x&gt;/);
  assert.match(sims(list, { ui: { open: 'random-gone' }, full: { error: 'the server answered 404' } }), /No kept run is called random-gone\./);
  // The list is read every few seconds, so it carries no answers; one run is read with them.
  assert.doesNotMatch(listBody(list), /"answer":"/); assert.match(runBody(list, folder), /"answer":"T1 filed/);
  assert.equal(runBody(list, 'random-gone'), null); assert.equal(answers('/dev/run/random-gone.json', {}), null);
});

test('hundreds of calls are drawn at once, each row by itself', (t) => {
  const { list } = answered(t), row = list.find((r) => r.id === 'random'), scene = row.route.scenes[1], many = { ...row, route: { ...row.route, scenes: Array.from({ length: 300 }, () => scene) } };
  const began = performance.now(), html = sims([many], { ui: { open: row.folder } });
  assert.equal(rowsOf(html).length, 1200); assert.ok(performance.now() - began < 1000);
});
