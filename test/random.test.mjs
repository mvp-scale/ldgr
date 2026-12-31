// The random walk (sim/random.mjs): the same seed walks the same way, a fault put into a copy of the program is caught and cut to its
// shortest commands, and what is kept plays in the Replay.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { CLI, KIT, tmp } from './helpers.mjs';
import { drawer, printed, walk } from '../sim/random.mjs';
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
}

// The two are one test so that they run side by side: each spends most of its time waiting for the program.
test('the same seed walks the same way; a planted fault is caught, cut down to its shortest commands, and kept for the Replay', async (t) => {
  await Promise.all([sameTwice(t), caughtCutAndKept(t)]);
});
