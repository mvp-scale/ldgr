// Shared by the tests: temp folders that remove themselves, and projects driven through the real command.
import { asOld, ledgerIn } from './folder.mjs';
import './own-home.mjs';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const KIT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
/** The command under test: the source, or with LDGR_TEST_BUILT set, the one-file tool projects get. */
export const CLI = process.env.LDGR_TEST_BUILT ? join(KIT, 'dist', 'ldgr.mjs') : join(KIT, 'bin', 'ldgr.mjs');

/** The environment that makes one file operation fail in the child (see faults.mjs). */
export const faulty = (fault) => ({ NODE_OPTIONS: `--import=${pathToFileURL(join(KIT, 'test', 'faults.mjs')).href}`, LDGR_FAULT: fault });

/** The passphrase of the made-up owner of a test project. */
export const PASS = 'four plain words on a shelf';
/** The owner at their own terminal: a stand-in terminal (tty.mjs) that types these when asked. A real project has neither. */
export const atTerminal = (words = [PASS]) => ({ NODE_OPTIONS: `--import=${pathToFileURL(join(KIT, 'test', 'tty.mjs')).href}`, LDGR_TYPE: JSON.stringify(words) });

/** How a command starts where it is printed for a test: the installed program, in the made-up home, or in ~/.ldgr/ on a page drawn
 *  in the test's own process. As the source of a regular expression, and as the words a child process prints. */
export const RUN = String.raw`node (?:~/\.ldgr|\S*ldgr-no-home-\d+)/ldgr\.mjs`;
export const TYPED = `node ${join(process.env.LDGR_HOME, 'ldgr.mjs')}`;

export function tmp(t) {
  const dir = mkdtempSync(join(tmpdir(), 'ldgr-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** A home holding the program under test, so that a printed command runs as it stands: the environment that names it. It is named
 *  as the made-up home is, so RUN matches what is printed there. */
export function installed(t) {
  const home = join(tmp(t), 'ldgr-no-home-0');
  mkdirSync(home);
  writeFileSync(join(home, 'ldgr.mjs'), `import ${JSON.stringify(pathToFileURL(CLI).href)};\n`);
  return { LDGR_HOME: home };
}

export function run(args, { cwd = tmpdir(), env = {}, input, timeout = 60000, cli = CLI } = {}) {
  const r = spawnSync(process.execPath, [cli, ...args], { cwd, input, timeout, encoding: 'utf8', env: { ...process.env, LDGR_WHO: '', ...env } });
  return { code: r.status, out: `${r.stdout}${r.stderr}`, stdout: r.stdout };
}

export function start(args, { env = {}, cwd } = {}) {
  return new Promise((done) => {
    const child = spawn(process.execPath, [CLI, ...args], { cwd, env: { ...process.env, LDGR_WHO: '', ...env } });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('close', (code) => done({ code, out }));
  });
}

/** Puts the project's own words over a draft's placeholders, as an owner would before releasing it. */
export function fillDraft(dir, version = 'v1.1') {
  const at = (file) => join(ledgerIn(dir), 'contract', version, file);
  for (const [file, from, to] of [['journey.yaml', 'First stage', 'Arrive'], ['capabilities/first-capability.yaml', 'First capability', 'Booking'],
    ['north-star.yaml', 'Your project', 'Demo'], ['experience.yaml', 'Your main persona', 'Rider']]) {
    writeFileSync(at(file), readFileSync(at(file), 'utf8').replaceAll(from, to));
  }
}

/** The files the tests' proofs name, which every project holds: the writer refuses a `test:` or `file:` proof that is not there. */
const PROOFS = ['a', 'b', 'c', 'd', 'n', 'x', 'y', 'a.mjs', 'a.test.js', 'search.test.js', 'all-searches', 'mail', 'old.txt', 'other.txt', 'count', 'counts/calls.txt',
  'notes.txt', 'notes/pages.md', 'notes/sandbox.md', 'spec/kestrel.md', 'T1.check.mjs'];
function writeProofs(dir) {
  for (const name of PROOFS) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), '');
  }
}

/** A project set up by `ldgr init` in a temp folder, with the given modules answered for. `old` gives it the folder name of an older
 *  version, .ledger/. */
export function project(t, { runs = 'agents', recheck = 'no', research = 'no', journey = 'no', flags = [], old = false } = {}) {
  const dir = join(tmp(t), 'proj');
  const made = run(['init', '--project', dir, '--yes', '--runs', runs, '--recheck', recheck, '--research', research, '--journey', journey, ...flags]);
  assert.equal(made.code, 0, made.out);
  if (old) asOld(dir);
  writeProofs(dir);
  const call = (args, opts) => run([...args, '--project', dir], opts);
  const ledger = join(ledgerIn(dir), 'ledger.jsonl');
  return {
    dir,
    ledger,
    head: join(ledgerIn(dir), 'ledger.jsonl.head'),
    call,
    /** Runs a command that must succeed. */
    ok(...args) { const r = call(args); assert.equal(r.code, 0, `ldgr ${args.join(' ')}\n${r.out}`); return r.out; },
    /** Runs a command that must be refused (exit 1), or be a usage error (exit 2). */
    no(...args) { const r = call(args); assert.ok([1, 2].includes(r.code), `ldgr ${args.join(' ')} should be refused, got ${r.code}\n${r.out}`); return r.out; },
    /** The owner sets their key, if the project has none. */
    key() { if (!this.lines().some((l) => l.kind === 'key')) { const r = call(['key'], { env: atTerminal([PASS, PASS]) }); assert.equal(r.code, 0, r.out); } },
    /** Runs a command as the owner, who sets their key first if the project has none. It must succeed; what it printed is returned,
     *  without what was shown to the owner on the way. */
    owner(...args) {
      this.key();
      const r = call(args, { env: atTerminal() });
      assert.equal(r.code, 0, `ldgr ${args.join(' ')}\n${r.out}`);
      return r.stdout;
    },
    read: () => readFileSync(ledger, 'utf8'),
    lines: () => readFileSync(ledger, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)),
    file(name, text) { writeFileSync(join(dir, name), text); },
    task(title = 'Do it', ...rest) { return this.ok('task', title, '--accept', 'it works', '--step', 'one', '--step', 'two', ...rest); },
  };
}
