// The install rig: one install from nothing, two new projects that hold no program, one old project, and eight marks (.ldgr/cards/rig.md).
// Run: node sim/install.mjs [--keep]. Prints each mark ok or FAIL with what was seen; exits 1 when any mark fails. A command that must
// work and does not stops the run with its output (exit 2): that is a crash, never a failing mark.
import '../test/own-home.mjs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ledgerIn } from '../test/folder.mjs';

const KIT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BUILT = join(KIT, 'dist', 'ldgr.mjs');
const FIXTURE_C = join(KIT, 'test', 'fixtures', 'old');
const keep = process.argv.includes('--keep');
const builtText = readFileSync(BUILT, 'utf8');
const olderText = builtText.replace(/^\/\/ ldgr .*$/m, '// ldgr 1.0.0');

const sha = (buf) => createHash('sha256').update(buf).digest('hex');
/** Every file under a folder, as relative path -> bytes. Hidden folders and files count. */
function snapshot(dir) {
  const out = new Map();
  if (!existsSync(dir)) return out;
  for (const rel of readdirSync(dir, { recursive: true })) {
    const p = join(dir, String(rel));
    if (statSync(p).isFile()) out.set(String(rel), readFileSync(p));
  }
  return out;
}
const sameFiles = (a, b) => a.size === b.size && [...a].every(([k, v]) => b.has(k) && b.get(k).equals(v));
const names = (snap) => [...snap.keys()].sort().join(', ') || '(none)';
const bytesOf = (snap) => [...snap.values()].reduce((n, b) => n + b.length, 0);
const ledgerLines = (dir) => (existsSync(join(dir, 'ledger.jsonl')) ? readFileSync(join(dir, 'ledger.jsonl'), 'utf8').split('\n').filter(Boolean).length : 0);

const temp = mkdtempSync(join(tmpdir(), 'ldgr-install-'));
const H = join(temp, 'my home');   // the program's home (the space is on purpose)
const U = join(temp, 'user');      // the user's folder, used as HOME
const A = join(temp, 'a');         // new project
const B = join(temp, 'b');         // new project
const C = join(temp, 'c');         // old project, copied from test/fixtures/old
const env = { ...process.env, HOME: U, LDGR_HOME: H };

/** Runs node on a file. Returns the exit code and the output. `must` stops the run with the output when the exit is not 0. */
function run(file, args, { cwd, must = false, input = undefined, env: e = env } = {}) {
  const r = spawnSync(process.execPath, [file, ...args], { cwd, env: e, encoding: 'utf8', input });
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  if (must && r.status !== 0) throw new Error(`crash: node ${file} ${args.join(' ')} (in ${cwd}) exited ${r.status}\n${out}`);
  return { code: r.status, out };
}
const ldgr = (args, opts = {}) => run(join(H, 'ldgr.mjs'), args, opts);
const must = (args, cwd) => ldgr(args, { cwd, must: true });

/** The line that installs: the program's own command, not merely the word. */
const INSTALLS = /ldgr\.mjs["']? install\b/;

const results = [];
/** A mark is a list of checks; it holds when all of them hold. Each check: [holds, text, seen]. */
function mark(name, says, checks) {
  results.push({ name, says, failing: checks.filter(([ok]) => !ok).map(([, text, seen]) => ({ text, seen })) });
}
const walkHooks = (node, acc = []) => {
  if (Array.isArray(node)) node.forEach((n) => walkHooks(n, acc));
  else if (node && typeof node === 'object') {
    if (node.type === 'command' && typeof node.command === 'string') acc.push(node.command);
    Object.values(node).forEach((n) => walkHooks(n, acc));
  }
  return acc;
};

let code = 0;
try {
  mkdirSync(U, { recursive: true });

  // 1. The install, from nothing. It runs from the built file, the one thing this rig does not run from H.
  run(BUILT, ['install'], { cwd: U, must: true });
  const userFiles = snapshot(U);
  const hFiles = snapshot(H);
  mark('home', 'H holds exactly ldgr.mjs, mode 755, same bytes as dist/ldgr.mjs; U has 0 files', [
    [[...hFiles.keys()].join() === 'ldgr.mjs', 'H holds exactly ldgr.mjs', names(hFiles)],
    [existsSync(join(H, 'ldgr.mjs')) && (lstatSync(join(H, 'ldgr.mjs')).mode & 0o777) === 0o755, 'ldgr.mjs is mode 755', existsSync(join(H, 'ldgr.mjs')) ? (lstatSync(join(H, 'ldgr.mjs')).mode & 0o777).toString(8) : 'missing'],
    [hFiles.get('ldgr.mjs')?.equals(Buffer.from(builtText)) ?? false, 'ldgr.mjs has the same bytes as dist/ldgr.mjs', 'different bytes'],
    [userFiles.size === 0, 'U has 0 files', names(userFiles)],
  ]);

  // 2. Again: a second install changes nothing; over an older program the old one is kept as ldgr.before.mjs.
  const before = snapshot(H);
  const again = run(BUILT, ['install'], { cwd: U });
  const afterAgain = snapshot(H);
  const againOk = again.code === 0 && sameFiles(before, afterAgain);
  writeFileSync(join(H, 'ldgr.mjs'), olderText);
  const olderCopy = Buffer.from(olderText);
  const over = run(BUILT, ['install'], { cwd: U });
  const afterOver = snapshot(H);
  const beforeFile = afterOver.get('ldgr.before.mjs');
  mark('again', 'a second install changes nothing; over an older program H holds 2 files, the old one as ldgr.before.mjs, same bytes', [
    [againOk, 'a second install exits 0 and changes nothing', `exit ${again.code}, ${names(afterAgain)}`],
    [over.code === 0 && afterOver.size === 2, 'over an older program H holds 2 files', `exit ${over.code}, ${names(afterOver)}`],
    [beforeFile?.equals(olderCopy) ?? false, 'ldgr.before.mjs has the older bytes', beforeFile ? 'different bytes' : 'missing'],
    [afterOver.get('ldgr.mjs')?.equals(Buffer.from(builtText)) ?? false, 'ldgr.mjs has the built bytes again', 'different bytes'],
  ]);

  // Two new projects, each holding no program: an empty .claude/ first so the hooks are written. A's init output is kept for told.
  mkdirSync(join(A, '.claude'), { recursive: true });
  const initA = must(['init', '--yes', '--runs', 'agents', '--claude', 'yes'], A).out;
  mkdirSync(join(B, '.claude'), { recursive: true });
  must(['init', '--yes', '--runs', 'agents', '--claude', 'yes'], B);
  const goA = must(['go', '--who', 'worker-5'], A).out;

  // 3. lean: A's ledger folder holds no copy of the program and is under 20,000 bytes.
  const ledgerA = snapshot(ledgerIn(A));
  mark('lean', "A's ledger folder holds 0 files named ldgr.mjs and under 20,000 bytes", [
    [![...ledgerA.keys()].some((k) => k.split('/').pop() === 'ldgr.mjs'), 'no file named ldgr.mjs in the ledger folder', names(ledgerA)],
    [bytesOf(ledgerA) < 20000, 'under 20,000 bytes', `${bytesOf(ledgerA)} bytes`],
  ]);

  // 4. one: tasks filed in A and B with H/ldgr.mjs; filing in B adds no lines to A's ledger; both replay.
  must(['task', 'Task in A', '--accept', 'A holds', '--step', 'build', '--who', 'worker-5'], A);
  const linesA = ledgerLines(ledgerIn(A));
  must(['task', 'Task in B', '--accept', 'B holds', '--step', 'build', '--who', 'worker-5'], B);
  const linesA2 = ledgerLines(ledgerIn(A));
  const checkA = ldgr(['check'], { cwd: A });
  const checkB = ldgr(['check'], { cwd: B });
  mark('one', "tasks filed in A and B with H/ldgr.mjs; filing in B adds 0 lines to A's ledger; both replay (check, exit 0)", [
    [linesA2 === linesA, "filing in B adds 0 lines to A's ledger", `${linesA2 - linesA} lines`],
    [checkA.code === 0, 'A replays (check exit 0)', checkA.out.trim()],
    [checkB.code === 0, 'B replays (check exit 0)', checkB.out.trim()],
  ]);

  // 5. told: no place in A names a program inside the project; not in AGENTS.md, .claude/, or what init and go printed.
  const named = /\.(?:ledger|ldgr)\/(?:v\d+\/)?ldgr\.mjs/g;
  // The home's program is no program of the project, however its path is written.
  const homes = [/(?:~|\$HOME|\$\{HOME\}|\$\{LDGR_HOME:-\$HOME\/\.ldgr\})\/(?:\.ldgr\/)?ldgr\.mjs/g];
  const inside = (text) => homes.reduce((s, re) => s.replace(re, ''), text.replaceAll(H, '')).match(named);
  const claudeA = snapshot(join(A, '.claude'));
  const agentsA = existsSync(join(A, 'AGENTS.md')) ? readFileSync(join(A, 'AGENTS.md'), 'utf8') : '';
  const hits = [];
  if (inside(agentsA)) hits.push('AGENTS.md');
  for (const [k, v] of claudeA) if (inside(v.toString('utf8'))) hits.push(`.claude/${k}`);
  if (inside(goA)) hits.push('go output');
  if (inside(initA)) hits.push('init output');
  mark('told', `0 places in A's AGENTS.md, .claude/ files, and what init and go printed name a program inside the project`, [
    [hits.length === 0, 'no place names a program inside the project', hits.join(', ')],
  ]);

  // 6. absent: with H moved away, each report hook fails as it should, the ledger is untouched, and AGENTS.md says to install.
  const hookSettings = JSON.parse(readFileSync(join(A, '.claude', 'settings.json'), 'utf8'));
  const reports = walkHooks(hookSettings).filter((c) => / report /.test(c));
  const ledgerBefore = snapshot(ledgerIn(A));
  const away = `${H}.away`;
  renameSync(H, away);
  const hookRows = [];
  try {
    for (const cmd of reports) {
      const r = spawnSync('/bin/sh', ['-c', cmd], { cwd: A, env: { ...env, CLAUDE_PROJECT_DIR: A }, encoding: 'utf8', input: '{}' });
      hookRows.push({ cmd, code: r.status, saysInstall: INSTALLS.test(`${r.stdout}${r.stderr}`) });
    }
  } finally {
    renameSync(away, H);
  }
  const ledgerAfter = snapshot(ledgerIn(A));
  const bad = hookRows.filter((h) => h.code !== 1 || !h.saysInstall);
  mark('absent', 'with H moved away: each report hook exits 1 and prints a line with the word install; the ledger bytes do not change; AGENTS.md has a line with install', [
    [reports.length > 0 && bad.length === 0, 'each report hook exits 1 and says install', bad.map((h) => `exit ${h.code}${h.saysInstall ? '' : ', no install line'}`).join('; ') || `${reports.length} hooks, none checked`],
    [sameFiles(ledgerBefore, ledgerAfter), 'the ledger bytes do not change', 'ledger changed'],
    [INSTALLS.test(agentsA), 'AGENTS.md has the line that installs', 'no install line'],
  ]);

  // 7. moved: an old project moves to the folder .ldgr/ with the same ledger, no program copy, and it replays; a broken ledger is refused.
  const C1 = join(temp, 'c1'), C2 = join(temp, 'c2');
  for (const dir of [C1, C2]) cpSync(FIXTURE_C, dir, { recursive: true });
  const ledgerOld = sha(readFileSync(join(C1, '.ledger', 'ledger.jsonl')));
  const up = ldgr(['upgrade'], { cwd: C1 });
  const newLedger = existsSync(join(C1, '.ldgr', 'ledger.jsonl')) ? sha(readFileSync(join(C1, '.ldgr', 'ledger.jsonl'))) : 'missing';
  const copies = [...snapshot(C1).keys()].filter((k) => k.split('/').pop() === 'ldgr.mjs');
  const check1 = ldgr(['check'], { cwd: C1 });
  // A broken ledger: half a line added; the upgrade must be refused and no file may change.
  appendFileSync(join(C2, '.ledger', 'ledger.jsonl'), '{"id"');
  const beforeC2 = snapshot(C2);
  const up2 = ldgr(['upgrade'], { cwd: C2 });
  const afterC2 = snapshot(C2);
  mark('moved', 'on a copy of C: upgrade exits 0; .ldgr/ is there, .ledger/ is not; ledger.jsonl has the same sha256; 0 program copies; check exits 0. On a second copy with half a line added: upgrade refused, every file the same bytes', [
    [up.code === 0, 'upgrade exits 0', up.out.trim()],
    [existsSync(join(C1, '.ldgr')) && !existsSync(join(C1, '.ledger')), '.ldgr/ is there and .ledger/ is not', `.ldgr ${existsSync(join(C1, '.ldgr'))}, .ledger ${existsSync(join(C1, '.ledger'))}`],
    [newLedger === ledgerOld, 'ledger.jsonl has the same sha256', newLedger],
    [copies.length === 0, '0 program copies in the project', copies.join(', ')],
    [check1.code === 0, 'check exits 0', check1.out.trim()],
    [up2.code !== 0 && sameFiles(beforeC2, afterC2), 'on the broken copy: upgrade refused and every file the same bytes', `exit ${up2.code}, ${sameFiles(beforeC2, afterC2) ? 'files same' : 'files changed'}`],
  ]);

  // 8. done: task, start, step, done and another agent's verdict pass, all exit 0, then check; in A and in a copy of C.
  const C3 = join(temp, 'c3');
  cpSync(FIXTURE_C, C3, { recursive: true });
  const worked = [];
  for (const dir of [A, C3]) {
    const failed = [], step = (args) => { const r = ldgr(args, { cwd: dir }); if (r.code !== 0) failed.push(`${args[0]}: ${r.out.trim().split('\n')[0]}`); return r; };
    const made = step(['task', 'Done flow', '--accept', 'the flow holds', '--step', 'build', '--who', 'worker-5']).out;
    const id = /\b(T\d+)\b/.exec(made)?.[1];
    step(['start', id, '--who', 'worker-5']);
    step(['step', id, '1', '--who', 'worker-5', '--sure', 'high']);
    writeFileSync(join(dir, 'proof.txt'), 'proof\n');
    step(['done', id, '--who', 'worker-5', '--evidence', 'file:proof.txt']);
    step(['verdict', id, '--result', 'pass', '--who', 'reviewer-5', '--evidence', 'file:proof.txt']);
    step(['check']);
    worked.push([!failed.length, `every step works in ${dir === A ? 'A' : 'the copy of C'}`, failed.join('; ')]);
  }
  mark('done', 'in A and in a copy of C: task, start, step, done, and another agent verdict --result pass, all exit 0; then check', worked);

  const failing = results.filter((r) => r.failing.length > 0).length;
  for (const r of results) {
    console.log(`${r.failing.length ? 'FAIL' : 'ok  '} ${r.name.padEnd(7)} ${r.says}`);
    for (const f of r.failing) console.log(`       - ${f.text}: seen ${f.seen}`);
  }
  console.log(`marks failing: ${failing} of ${results.length}`);
  code = failing > 0 ? 1 : 0;
} catch (e) {
  console.error(e.message);
  code = 2;
} finally {
  if (keep) console.log(`kept: ${temp}`);
  else rmSync(temp, { recursive: true, force: true });
}
process.exitCode = code;
