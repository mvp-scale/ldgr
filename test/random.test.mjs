// The random walk (sim/random.mjs): the same seed walks the same way, a fault put into a copy of the program is caught and cut to its
// shortest commands, and what is kept plays in the Replay.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { CLI, KIT, tmp } from './helpers.mjs';
import { KNOWN, drawer, fill, i2OnlyGrows, i4PrintedIsTaken, i7PlaceFound, judged, printed, teamRows, walk, wrong } from '../sim/random.mjs';
import { routeOf } from '../sim/route.mjs';

/** What a name may be: what its holder does and a number, or the owner. `setup` is the script; LDGR signs `ldgr init` and `agent` itself. A wrong turn may respell one. */
const NAMED = /^(?:(?:captain|worker|grader|scout|holder|member)-[1-9]\d*|owner|setup|ldgr init|agent)$/;
/** First names, spelt apart so that this file does not hold them itself. */
const FIRST = ['a_na', 'b_en', 'c_y', 'd_ee', 'r_ae', 'e_ve', 's_am'].map((n) => n.replace('_', ''));
const FIRST_NAME = new RegExp(`(?<![A-Za-z])(?:${FIRST.join('|')})(?![A-Za-z])`, 'i');
function namedByRole(run) {
  const typed = [...run.commands.join('\n').matchAll(/--who (?:"([^"]*)"|(\S+))/g)].map((m) => m[1] ?? m[2]);
  const written = readFileSync(join(run.dir, '.ldgr/ledger.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).who).filter(Boolean);
  const all = [...typed, ...written, ...run.sessions.map((s) => s.who)];
  assert.deepEqual([...new Set(all.filter((who) => !NAMED.test(who.trim().toLowerCase())))], []);
}

test('no first name is left in the walk, its starts, its planted faults or their tests', () => {
  const files = ['sim/random.mjs', 'sim/starts.mjs', ...readdirSync(join(KIT, 'sim/planted')).map((n) => `sim/planted/${n}`), 'test/random.test.mjs', 'test/starts.test.mjs'];
  const left = files.flatMap((file) => readFileSync(join(KIT, file), 'utf8').split('\n').flatMap((line, i) => (FIRST_NAME.test(line) ? [`${file}:${i + 1} ${line.trim().slice(0, 80)}`] : [])));
  assert.deepEqual(left, []);
});

/** Two walks of one seed, side by side. */
async function sameTwice(t) {
  const [a, b] = await Promise.all([1, 2].map(() => walk({ seed: 3, steps: 30, tool: CLI, root: tmp(t), finishing: false })));
  assert.ok(a.commands.length >= 30); assert.deepEqual(a.commands, b.commands);
  namedByRole(a);
  const draws = (seed) => { const d = drawer(seed); return [d.rnd(), d.rnd(), d.rnd()]; };
  assert.notDeepEqual(draws(3), draws(4), 'another seed draws others');
}

test('a printed line is read as a command: its blanks, its words and what stands before it', () => {
  const [row, next, prose] = printed('  You take T1: ldgr brief T1\nnext: Grade. A different agent: ldgr verdict T1 --result pass|fail --who <you> --evidence test:<file>\n  fix: run ldgr ready to see task ids');
  assert.deepEqual([row.cond, row.words.map((w) => w.t)], ['You take T1:', ['brief', 'T1']]);
  assert.deepEqual(next.words.map((w) => w.t), ['verdict', 'T1', '--result', 'pass|fail', '--who', '<you>', '--evidence', 'test:<file>']);
  assert.deepEqual(prose.words.map((w) => w.t), ['ready']);
});

/** The batch, as a person runs it: what it printed and how it ended. */
const batch = (args) => new Promise((done) => {
  const c = spawn(process.execPath, [join(KIT, 'sim/random.mjs'), ...args]); let out = '';
  c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; });
  c.on('close', (code) => done({ code, out }));
});

async function caughtCutAndKept(t) {
  // The fault: go all no longer lists work that waits for a grade.
  const at = tmp(t), tool = join(at, 'planted.mjs'), shipped = readFileSync(join(KIT, 'dist/ldgr.mjs'), 'utf8'), where = /isOpen\d*\(t\) && (?=\(!ctx\.wave)/;      // the bundler may renumber the name
  assert.match(shipped, where, 'the place the fault goes into is still in the built program');
  writeFileSync(tool, shipped.replace(where, '$&t.status !== "completed" && '));
  const { code, out } = await batch(['--seed', '1', '--steps', '15', '--ldgr', tool, '--out', at, '--name', 'planted']);
  const work = /the projects are left in (\S+)/.exec(out)?.[1];
  t.after(() => work && rmSync(work, { recursive: true, force: true }));
  assert.equal(code, 1, out);
  const cut = /^BROKE I3 .*cut from \d+ commands to (\d+)\)\n((?: {2}.*\n)+)/m.exec(out);
  assert.ok(cut, out); assert.ok(Number(cut[1]) <= 3, cut[0]);
  assert.match(cut[2], /ldgr start (T\d) --who [\w-]+(?: --team [\w-]+)?\n[^]*ldgr done \1 --who [\w-]+ --evidence test:proof\.test\.mjs\n {2}expected: .*\n {2}said: /);
  const kept = readdirSync(at).find((name) => /^random-.*-planted-I3-seed1$/.test(name));
  assert.ok(kept, out);
  const record = JSON.parse(readFileSync(join(at, kept, 'results.json'), 'utf8')), route = routeOf(join(at, kept), record);
  assert.equal(route.scenes.length, record.runs[0].sessions.length);
  assert.ok(route.scenes.every((s) => s.who && s.title && s.typed.length));
  assert.ok(route.scenes.at(-1).typed.some((c) => c.line), 'the lines each command wrote are in the kept ledger');
  assert.equal(record.checks.find((c) => c.id === 'I3').ok, false);
  keptWhole(record);
}

/** What Results shows is in the record: every call's answer whole, up to 2,000 characters, the rule's expected and seen, the command that
 *  broke it, and a first title with no start's name in it. */
function keptWhole(record) {
  const calls = record.runs[0].sessions.flatMap((s) => s.typed);
  assert.deepEqual(calls.filter((c) => typeof c.answer !== 'string' || !c.answer.trim() || c.answer.length > 2000).map((c) => c.command), [], 'every call keeps its answer');
  assert.ok(calls.some((c) => !c.refused && c.answer.includes('\n')), 'a taken call keeps more than its first line');
  const bad = record.checks.find((c) => c.id === 'I3'); assert.ok(bad.expected && bad.seen);
  assert.equal(calls.filter((c) => c.broke?.includes('I3')).length, 1, 'the command that broke it is marked');
  assert.equal(record.runs[0].sessions[0].title, 'The project as the walk finds it.');
}

// The two are one test so that they run side by side: each spends most of its time waiting for the program.
test('the same seed walks the same way; a planted fault is caught, cut down to its shortest commands, and kept for the Replay', async (t) => {
  await Promise.all([sameTwice(t), caughtCutAndKept(t)]);
});

const word = (t, q = false) => ({ t, q });
const draw = (seed) => ({ who: 'worker-1', d: drawer(seed), usd: 3, fail: 0 });

test('a blank is filled with what its place takes: tokens are a whole number, and a tool is not always the same one', () => {
  for (let seed = 1; seed <= 20; seed++) assert.match(fill(['cost', '--wave', 'W1', '--tokens', '<n>'].map((w) => word(w)), draw(seed))[4], /^[1-9]\d*$/);
  const tools = new Set(Array.from({ length: 40 }, (_, seed) => fill([word('decision'), word('--pick'), word('<tool>', true)], draw(seed + 1))[2]));
  assert.ok(tools.size > 1, [...tools].join());
});

test('a command that is taken has written its line', () => {
  const step = (more) => i2OnlyGrows({ a: ['done', 'T1', '--who', 'worker-1'], code: 0, was: '', now: '', out: 'T1 done recorded (L9)\n', ...more });
  assert.equal(step({})[0]?.key, 'I2 lost done');
  assert.deepEqual(step({ out: 'already recorded as T1\n' }), [], 'typed again, it is on record');
  assert.deepEqual(step({ code: 1, out: 'refused: x: y\n' }), []);
  assert.deepEqual(step({ a: ['go'] }), [], 'a read writes nothing');
  for (const verb of ['upgrade', 'pin-head']) assert.deepEqual(step({ a: [verb], out: 'moved\n' }), [], `${verb} looks after the files, not the ledger`);
});

test('a fix that ends in "..." is a form: it is not judged as a line to type as it stands', () => {
  const [form, whole] = printed('  fix: file the task first (ldgr task T1 ...)\n  fix: it starts once T1 has passed: ldgr brief T1');
  assert.deepEqual([form.more, whole.more], [true, false]);
  const model = { tasks: {}, waves: {} };
  assert.equal(judged(form, ['task', 'T1'], 'worker-1', model, 'agent'), false);
  assert.equal(judged(whole, ['brief', 'T1'], 'worker-1', model, 'agent'), true);
});

test('a grade nobody may give is tried with the name of somebody who had a hand in the work that waits', () => {
  const model = { tasks: { T1: { id: 'T1', status: 'completed', hands: new Set(['worker-2']), who: 'worker-2' }, T2: { id: 'T2', status: 'open', needs: [], hands: new Set(), who: null } }, waves: {} };
  const moves = Array.from({ length: 600 }, (_, seed) => wrong('worker-1', { d: drawer(seed + 1), model }).a);
  const respelled = moves.filter((a) => a[0] === 'verdict' && a[3] === 'pass').map((a) => a[5]).filter((name) => name !== name.trim().toLowerCase());
  assert.ok(respelled.length > 5);
  assert.deepEqual([...new Set(respelled.map((name) => name.trim().toLowerCase()))], ['worker-2']);
});

test('more work is taken under the name of somebody who holds some, and only work whose needs are met', () => {
  const task = (id, status, needs, who = null) => ({ id, status, needs, who, hands: new Set(who ? [who] : []) });
  const model = { tasks: { T1: task('T1', 'in_progress', [], 'worker-2'), T2: task('T2', 'open', []), T3: task('T3', 'open', ['T1']) }, waves: {} };
  const starts = Array.from({ length: 600 }, (_, seed) => wrong('worker-1', { d: drawer(seed + 1), model }).a).filter((a) => a[0] === 'start' && a[3] === 'worker-2');
  assert.ok(starts.length > 5);
  assert.deepEqual([...new Set(starts.map((a) => a[1]))], ['T2']);
});

test("a team's brief is read as its rows: how many of each role, and what each types, in the order printed", () => {
  const { roles, steps } = teamRows('team     pod (v1.1)\n         holder  opus, high effort\n         member  sonnet, medium effort, 2-3 of them\n         1. member  ldgr brief T1\n         2. holder  ldgr start T1 --who <you> --team pod\n                    ldgr done T1 --who <you> --evidence test:<file>\naim      G1\n');
  assert.deepEqual(roles, { holder: [1, 1], member: [2, 3] });
  assert.deepEqual(steps.map((s) => [s.role, s.rows.length]), [['member', 1], ['holder', 2]]);
});

test("a team's line that signs somebody else, and a holder read as a stranger, are each seen", () => {
  const start = { a: ['start', 'T1', '--who', 'captain-1', '--team', 'pod'], code: 0, out: 'T1 start recorded\n', who: 'holder-1', role: 'holder', from: { cond: '4. holder', words: [], text: 'holder: ...' } };
  const [signed] = i4PrintedIsTaken(start);
  assert.equal(signed.key, 'I4 signed');
  assert.ok(KNOWN.find((k) => k.id === 'brief-signs-the-reader').words.test(signed.said), 'and it is the one known');
  assert.deepEqual(i4PrintedIsTaken({ ...start, who: 'captain-1' }), []);
  const model = { tasks: { T1: { id: 'T1', status: 'in_progress', who: 'worker-1' } } };
  const read = (out) => i7PlaceFound({ a: ['brief', 'T1', '--team', 'captain'], out, model, who: 'worker-1' }).map((v) => v.key);
  assert.deepEqual(read('         4. crew  worker-1 has T1: it frees in 30 min. Other work: ldgr go\n'), ['I7 stranger']);
  assert.deepEqual(read('         4. crew  When it works: ldgr done T1 --who <you>\n'), []);
});

test('the same note twice is no fault, a name that is not there must be refused, and a wrong turn says it is a mistake', () => {
  const again = { a: ['note', 'T1', 'half done', '--who', 'worker-1'], code: 1, out: 'refused: duplicate-note: T1 already has this note\n', from: { judged: true, cond: '', words: [], text: '' } };
  assert.deepEqual(i4PrintedIsTaken(again), []);
  assert.equal(i2OnlyGrows({ a: ['brief', 'T1', '--team', 'squad'], code: 0, was: '', now: '', out: 'T1\n', refuse: true })[0].key, 'I2 took brief');
  const model = { tasks: { T1: { id: 'T1', status: 'open', needs: [], hands: new Set(), who: null } }, waves: {} };
  assert.ok(wrong('worker-1', { d: drawer(1), model }).mistake);
});
