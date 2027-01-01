// Every move, from every state: MOVES.md says what should happen in each cell, and this types them all and compares.
// node sim/moves.mjs [--ldgr <folder>] [--all]     --all prints every cell's answer, to hold two builds side by side.
// DIFFERS is another answer than the table's: a fault for wave 2 of PLAN.md. OTHER RULE is the same answer under another name,
// listed only, as the names of rules not yet built are the table's guess. The table is never changed to match what is printed.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { PASS, atTerminal } from '../test/helpers.mjs';

const from = process.argv.indexOf('--ldgr');
const tool = join(from > 0 ? resolve(process.argv[from + 1]) : resolve(import.meta.dirname, '..'), 'bin/ldgr.mjs');
const AT_ONCE = 6;      // leaves cores for whoever else is working
const TOO_LONG = 30000;      // a command still waiting after this many ms wants something typed: it is stopped and not judged
const ACTORS = { holder: 'ana', another: 'ben', owner: 'owner' };

const PROOF = ['--evidence', 'test:proof.test.mjs'];
const task = (id, ...more) => ['task', id, `Task ${id}`, '--accept', 'it is true', '--step', 'build it', '--who', 'lead', ...more];
const start = ['start', 'T1', '--who', 'ana'];
const done = ['done', 'T1', '--who', 'ana', ...PROOF];
const ask = ['block', 'T1', 'Which colour?', '--type', 'decision', '--who', 'ana'];
const reply = ['answer', 'T1', 'the green one', '--who', 'cy'];
const grade = (result) => ['verdict', 'T1', '--result', result, ...(result === 'fail' ? ['--failed', '1'] : []), '--who', 'cy', ...PROOF];
const reason = ['postmortem', 'T1', 'a slip', '--cause', 'skill', '--resolution', 'retry', '--who', 'cy', ...PROOF];

/** How each state is reached from a clean project. */
export const STATES = {
  ready: [task('T1')],
  waiting: [task('T1'), task('T2', '--needs', 'T1')],
  'in hand': [task('T1'), start],
  asked: [task('T1'), start, ask],
  answered: [task('T1'), start, ask, reply],
  done: [task('T1'), start, done],
  failed: [task('T1'), start, done, grade('fail')],
  'failed with its reason': [task('T1'), start, done, grade('fail'), reason],
  passed: [task('T1'), start, done, grade('pass')],
  dropped: [task('T1'), start, ['drop', 'T1', 'not wanted', '--who', 'ana']],
};
export const subject = (state) => (state === 'waiting' ? 'T2' : 'T1');

const MOVES = {
  start: (id) => ['start', id],
  step: (id) => ['step', id, '1', '--sure', 'high'],
  done: (id) => ['done', id, ...PROOF],
  block: (id) => ['block', id, 'Which size?', '--type', 'decision'],
  note: (id) => ['note', id, 'half of it is written'],
  drop: (id) => ['drop', id, 'no longer wanted'],
  'verdict pass': (id) => ['verdict', id, '--result', 'pass', ...PROOF],
  'verdict fail': (id) => ['verdict', id, '--result', 'fail', '--failed', '1', ...PROOF],
  postmortem: (id) => ['postmortem', id, 'it slipped', '--cause', 'skill', '--resolution', 'retry', ...PROOF],
  answer: (id) => ['answer', id, 'the round one'],
};

/** Types one command in a project, without waiting for the others. */
function type(dir, args, env = {}) {
  return new Promise((ok) => {
    const child = spawn(process.execPath, [tool, ...args, '--project', dir], { env: { ...process.env, LDGR_WHO: '', ...env }, timeout: TOO_LONG });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('close', (code) => ok({ code, out }));
  });
}

const warnings = (out) => [...out.matchAll(/^warned: ([a-z-]+) /gm)].map((m) => m[1]);

async function must(dir, args, env) {
  const r = await type(dir, args, env);
  // A step left open is the one warning expected on the way: no state closes its step.
  if (r.code !== 0 || warnings(r.out).some((rule) => rule !== 'steps-unfinished')) throw new Error(`could not set up: ldgr ${args.join(' ')}\n${r.out}`);
}

/** A clean project with the owner's key and the file every proof names; made once and copied, as a key is slow to make. */
async function clean(root) {
  const dir = join(root, 'clean');
  await must(dir, ['init', '--yes']);
  await must(dir, ['key'], atTerminal([PASS, PASS]));
  writeFileSync(join(dir, 'proof.test.mjs'), '// what the proofs name\n');
  return dir;
}

async function reach(root, base, state) {
  const dir = join(root, state.replaceAll(' ', '-'));
  cpSync(base, dir, { recursive: true });
  for (const args of STATES[state]) await must(dir, args);
  return dir;
}

// --- reaching the states ends here; what follows tries the table's moves ---

/** The table as MOVES.md has it: one section for each move, one row for each state, a column for each actor. */
function table() {
  const want = new Map(), text = readFileSync(join(import.meta.dirname, 'MOVES.md'), 'utf8');
  const frozen = readFileSync(join(import.meta.dirname, 'FROZEN.txt'), 'utf8');
  if (!frozen.includes(createHash('sha256').update(text).digest('hex'))) throw new Error('MOVES.md changed after it was frozen');
  let move = null;
  for (const line of text.split('\n')) {
    if (line.startsWith('#')) { move = Object.hasOwn(MOVES, line.replace(/^#+ /, '')) ? line.replace(/^#+ /, '') : null; continue; }
    if (!move || !line.startsWith('|')) continue;
    const [state, ...cells] = line.split('|').slice(1, -1).map((c) => c.trim());
    if (state === 'state' && cells.slice(0, 3).join() !== Object.keys(ACTORS).join()) throw new Error(`MOVES.md: the columns of "${move}" are not ${Object.keys(ACTORS).join(', ')}`);
    if (Object.hasOwn(STATES, state)) Object.keys(ACTORS).forEach((actor, n) => want.set(`${state} · ${move} · ${actor}`, cells[n]));
  }
  return want;
}

/** Every cell to try, each with what the table says of it; a missing or unreadable cell stops the run. */
function cells() {
  const want = table();
  return Object.keys(STATES).flatMap((state) => Object.keys(MOVES).flatMap((move) => Object.keys(ACTORS).map((actor) => {
    const name = `${state} · ${move} · ${actor}`, says = want.get(name);
    if (!/^(ok|(warned|refused) [a-z-]+)$/.test(says ?? '')) throw new Error(`MOVES.md: the cell "${name}" says ${says ?? 'nothing'}`);
    return { name, state, move, actor, says };
  })));
}

/** What LDGR answered: ok, warned or refused, with the rules it named. Anything else means the command was not judged. */
function answerOf({ code, out }) {
  const warned = warnings(out), refused = /^refused: ([a-z-]+): /m.exec(out);
  if (code === 0) return { kind: warned.length ? 'warned' : 'ok', rules: warned };
  // A refusal that names no rule is about the project or the disk, not about the move.
  if (code === 1 && refused) return { kind: 'refused', rules: [refused[1]] };
  return { kind: 'error', rules: [], out };
}

async function attempt(root, dirs, cell, n) {
  const dir = join(root, `cell-${n}`), who = ACTORS[cell.actor];
  cpSync(dirs[cell.state], dir, { recursive: true });
  const r = await type(dir, [...MOVES[cell.move](subject(cell.state)), '--who', who], cell.actor === 'owner' ? atTerminal() : {});
  rmSync(dir, { recursive: true, force: true });
  return { ...cell, got: answerOf(r) };
}

/** Runs the jobs a few at a time and keeps their order. */
async function pooled(jobs) {
  const results = [];
  let next = 0;
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let n = next++; n < jobs.length; n = next++) results[n] = await jobs[n]();
  }));
  return results;
}

async function tryAll(list) {
  const root = mkdtempSync(join(tmpdir(), 'moves-'));
  try {
    const base = await clean(root);
    const states = Object.keys(STATES), made = await pooled(states.map((s) => () => reach(root, base, s)));
    const dirs = Object.fromEntries(states.map((s, n) => [s, made[n]]));
    return await pooled(list.map((cell, n) => () => attempt(root, dirs, cell, n)));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const said = (got) => [got.kind, got.rules.join(', ')].join(' ').trim();
function verdictOn({ says, got }) {
  const [kind, rule] = says.split(' ');
  if (got.kind === 'error') return 'NOT JUDGED';
  if (got.kind !== kind) return 'DIFFERS';
  return !rule || got.rules.includes(rule) ? 'same' : 'OTHER RULE';
}

async function typeTheTable() {
  const results = await tryAll(cells());
  const all = process.argv.includes('--all');
  const count = { same: 0, DIFFERS: 0, 'OTHER RULE': 0, 'NOT JUDGED': 0 };
  for (const r of results) {
    const verdict = verdictOn(r);
    count[verdict] += 1;
    if (all || verdict !== 'same') console.log(`${verdict.padEnd(10)}  ${r.name}: table ${r.says}, got ${said(r.got)}`);
    if (verdict === 'NOT JUDGED') console.log(r.got.out);
  }
  console.log(`${results.length} cells: ${count.same} as the table says, ${count.DIFFERS} differ, ${count['OTHER RULE']} under another rule name, ${count['NOT JUDGED']} not judged. LDGR: ${tool}`);
  process.exitCode = count.DIFFERS || count['NOT JUDGED'] ? 1 : 0;
}
// sim/sweep.mjs takes the states from here, so the table is typed only when this file is what runs.
if (import.meta.filename === process.argv[1]) await typeTheTable();
