// The random walk (sim/random.mjs): the same seed walks the same way, a fault put into a copy of the program is caught and cut to its
// shortest commands, and what is kept plays in the Replay.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { CLI, KIT, tmp } from './helpers.mjs';
import { drawer, fill, i2OnlyGrows, judged, printed, walk, wrong } from '../sim/random.mjs';
import { routeOf } from '../sim/route.mjs';

/** Two walks of one seed, side by side. */
async function sameTwice(t) {
  const [a, b] = await Promise.all([1, 2].map(() => walk({ seed: 3, steps: 30, tool: CLI, root: tmp(t), finishing: false })));
  assert.ok(a.commands.length >= 30); assert.deepEqual(a.commands, b.commands);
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
  assert.match(cut[2], /ldgr start (T\d) --who \w+\n[^]*ldgr done \1 --who \w+ --evidence test:proof\.test\.mjs\n {2}expected: .*\n {2}said: /);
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
const draw = (seed) => ({ who: 'ana', d: drawer(seed), usd: 3, fail: 0 });

test('a blank is filled with what its place takes: tokens are a whole number, and a tool is not always the same one', () => {
  for (let seed = 1; seed <= 20; seed++) assert.match(fill(['cost', '--wave', 'W1', '--tokens', '<n>'].map((w) => word(w)), draw(seed))[4], /^[1-9]\d*$/);
  const tools = new Set(Array.from({ length: 40 }, (_, seed) => fill([word('decision'), word('--pick'), word('<tool>', true)], draw(seed + 1))[2]));
  assert.ok(tools.size > 1, [...tools].join());
});

test('a command that is taken has written its line', () => {
  const step = (more) => i2OnlyGrows({ a: ['done', 'T1', '--who', 'ana'], code: 0, was: '', now: '', out: 'T1 done recorded (L9)\n', ...more });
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
  assert.equal(judged(form, ['task', 'T1'], 'ana', model, 'agent'), false);
  assert.equal(judged(whole, ['brief', 'T1'], 'ana', model, 'agent'), true);
});

test('a grade nobody may give is tried with the name of somebody who had a hand in the work that waits', () => {
  const model = { tasks: { T1: { id: 'T1', status: 'completed', hands: new Set(['ben']), who: 'ben' }, T2: { id: 'T2', status: 'open', needs: [], hands: new Set(), who: null } }, waves: {} };
  const moves = Array.from({ length: 600 }, (_, seed) => wrong('ana', { d: drawer(seed + 1), model }).a);
  const respelled = moves.filter((a) => a[0] === 'verdict' && a[3] === 'pass').map((a) => a[5]).filter((name) => name !== name.trim().toLowerCase());
  assert.ok(respelled.length > 5);
  assert.deepEqual([...new Set(respelled.map((name) => name.trim().toLowerCase()))], ['ben']);
});

test('more work is taken under the name of somebody who holds some, and only work whose needs are met', () => {
  const task = (id, status, needs, who = null) => ({ id, status, needs, who, hands: new Set(who ? [who] : []) });
  const model = { tasks: { T1: task('T1', 'in_progress', [], 'ben'), T2: task('T2', 'open', []), T3: task('T3', 'open', ['T1']) }, waves: {} };
  const starts = Array.from({ length: 600 }, (_, seed) => wrong('ana', { d: drawer(seed + 1), model }).a).filter((a) => a[0] === 'start' && a[3] === 'ben');
  assert.ok(starts.length > 5);
  assert.deepEqual([...new Set(starts.map((a) => a[1]))], ['T2']);
});
