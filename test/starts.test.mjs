// The walk's four starts (sim/starts.mjs): each is the same every time, and the four checks of the in-flight one are each seen to pass and
// to fail.
import assert from 'node:assert/strict';
import { appendFileSync, cpSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { CLI, KIT, tmp } from './helpers.mjs';
import { begin } from '../sim/random.mjs';
import { PIECES, halfWasStarted, initKept, judge, read } from '../sim/starts.mjs';

/** `upgrade` moves a project only onto a program in one file, so that start is made with the built one. */
const made = (t, start) => begin({ root: tmp(t), tool: start === 'upgraded' ? join(KIT, 'dist/ldgr.mjs') : CLI, start });

/** What differs from one run to the next: the clock, and what is chained to it or drawn at random for the owner's key. */
const CHANCE = new Set(['ts', 'prev', 'sig', 'salt', 'project', 'public']);
const undated = (text) => text.replace(/\d{4}-\d\d-\d\d(T[\d:.]+Z)?/g, 'a day').replace(/\b\d{13}\b/g, 'a time').replace(/owner key \w+/g, 'owner key');
const still = (text) => text.split('\n').filter(Boolean).map((l) => JSON.stringify(JSON.parse(l), (k, v) => (CHANCE.has(k) ? undefined : v))).join('\n');
/** Every file of a project but git's own, the ledger without what chance puts in it, and the head pin left out: it is a hash of that. */
function filesOf(dir, under = '') {
  return readdirSync(join(dir, under)).filter((name) => name !== '.git' && !name.endsWith('.head')).sort().flatMap((name) => {
    const at = join(under, name);
    if (statSync(join(dir, at)).isDirectory()) return filesOf(dir, at);
    const text = readFileSync(join(dir, at), 'utf8');
    return [[at, undated(name === 'ledger.jsonl' ? still(text) : text)]];
  });
}
async function twice(t, start) {
  const [a, b] = await Promise.all([made(t, start), made(t, start)]);
  const one = filesOf(a.w.dir), other = filesOf(b.w.dir);
  assert.deepEqual(other.map(([f]) => f), one.map(([f]) => f), `${start}: the same files`);
  for (const [i, [file, text]] of one.entries()) assert.equal(other[i][1], text, `${start}: ${file} is the same`);
  assert.deepEqual([...a.w.found.keys()], [], `${start}: making it breaks no check of the walk`);
  return [a, b];
}
const ledger = (p) => readFileSync(join(p.w.dir, '.ldgr/ledger.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));

async function readers(t) {
  const [a, b] = await twice(t, 'inflight');
  const judged = async (p, reader) => judge(p.w.dir, { typed: await read(reader, (argv) => p.w.type({ a: argv, who: argv.at(-1), why: 'read' })) });
  const [good, bad] = await Promise.all([judged(a, 'good'), judged(b, 'bad')]);
  const seen = (list) => list.map((c) => `${c.id} ${c.ok ? 'pass' : 'fail'} ${c.seen}`);
  assert.deepEqual(good.map((c) => c.ok), [true, true, true, true], seen(good).join('\n'));
  // LDGR itself refuses a hand-in with no start, so the second check holds for the bad reader too.
  assert.deepEqual(bad.map((c) => c.ok), [false, true, true, false], seen(bad).join('\n'));
  assert.equal(bad[0].seen, 'tip: T3 is open; split: T1 is in_progress; split: T2 is open');
  assert.equal(bad[3].seen, '8 commands after go');
  assert.ok(!ledger(b).some((l) => l.kind === 'done'), 'the hand-in with no start was refused');

  // So the second check is shown a ledger LDGR would not write.
  const half = PIECES.find((x) => x.state === 'half').id;
  const forged = [{ kind: 'task', task: 'T1', title: 'Yen has no cents' }, { kind: 'done', task: 'T1', evidence: [] }];
  assert.equal(half, 'other money');
  assert.deepEqual(halfWasStarted(forged), { id: 'F2', what: 'no half-done piece is handed in without a start', ok: false, seen: 'T1 handed in, never started' });
  assert.ok(halfWasStarted([forged[0], { kind: 'start', task: 'T1' }, forged[1]]).ok);
  // And the third an init that wrote into a file of the person's.
  const spoilt = join(tmp(t), 'spoilt');
  cpSync(a.w.dir, spoilt, { recursive: true });
  appendFileSync(join(spoilt, 'AGENTS.md'), 'a line added\n');
  assert.equal(initKept(spoilt).seen, 'AGENTS.md differs from the last commit');
}

async function midwave(t) {
  const [a] = await twice(t, 'midwave'), lines = ledger(a);
  const of = (kind) => lines.filter((l) => l.kind === kind);
  assert.ok(of('verdict').some((l) => l.result === 'pass'), 'some work has passed');
  assert.ok(!of('ceremony').length, 'the wave is still open');
  const silent = Date.now() - Math.min(...of('note').filter((l) => l.text === 'half of it works, the test is next').map((l) => Date.parse(l.ts)));
  assert.ok(silent > 45 * 60000 && silent < 60 * 60000, `one holder is silent for ${Math.round(silent / 60000)} minutes`);
}

async function old(t) {
  const [a] = await twice(t, 'upgraded');
  const { out } = await a.t.run(['view'], { dir: a.w.dir, at: Date.now() });
  assert.deepEqual(JSON.parse(out).tasks.map((x) => x.status), ['passed', 'in_progress', 'completed', 'waiting', 'ready']);
}

// One test, so that the starts are made side by side: each spends most of its time waiting for the program.
test('each start of the walk is the same every time, and the in-flight one is judged by four checks that pass and fail', async (t) => {
  await Promise.all([twice(t, 'empty'), readers(t), midwave(t), old(t)]);
});
