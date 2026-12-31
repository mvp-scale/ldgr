// `upgrade` moves an old project: .ledger/ becomes .ldgr/ and nothing is lost. One row for each state a project can be in, by each way
// in: upgrade (U), init (I), go (G), the report hook (H) and the guard (D). Every state is set up for real on disk, a stopped move by
// killing the real program part way, and in every row the ledger and its pin are the same bytes before and after.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, chmodSync, cpSync, existsSync, linkSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, realpathSync, renameSync, rmSync, symlinkSync,
  unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { bundle } from '../scripts/bundle.mjs';
import { pointer } from '../core/agents.mjs';
import { VERSION } from '../core/assets.mjs';
import { shellQuote as q } from '../core/store.mjs';
import { KIT } from './helpers.mjs';

/** The program under test as the one file a person installs. */
const PROGRAM = await bundle();
/** The last build that gave every project its own copy: what an older project runs. From git, so nothing old is kept here. */
const OLDER = spawnSync('git', ['show', '4211da5:dist/ldgr.mjs'], { cwd: KIT, encoding: 'utf8', maxBuffer: 1e8 });
/** The released 2.0.0, whose `init` wrote the AGENTS.md of the projects still out there. */
const V2 = spawnSync('git', ['show', 'v2.0.0:dist/ldgr.mjs'], { cwd: KIT, encoding: 'utf8', maxBuffer: 1e8 });
/** A guard from before the one that covers .ldgr/. */
const OLD_GUARD = readFileSync(join(KIT, 'test', 'previous-guard.txt'), 'utf8');
const TTY = `--import=${pathToFileURL(join(KIT, 'test', 'tty.mjs')).href}`;
const ROOTED = process.getuid?.() === 0;

// ---------- a real program stopped, refused or watched, with nothing in the source for it ----------

// Preloaded into a child. LDGR_STOP kills it at a named point of the move, LDGR_REFUSE makes the disk refuse one step, and LDGR_SEEN
// names a file to write once the child has seen somebody else's ledger lock.
const PRELOAD = `--import=data:text/javascript,${encodeURIComponent(`
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
const stop = process.env.LDGR_STOP, refuse = process.env.LDGR_REFUSE, seen = process.env.LDGR_SEEN;
// Another upgrade, which removes the copy just before this one does, or just before this one reads it.
let taking = false;
const taken = (path) => {
  if (taking || !ends(path, 'my app/.ldgr/ldgr.mjs')) return;
  taking = true;
  real.rmSync(path, { force: true });
  taking = false;
};
const real = { ...fs };
const ends = (path, end) => String(path).replaceAll('\\\\', '/').endsWith(end);
const die = (at) => { if (stop === at) process.kill(process.pid, 'SIGKILL'); };
const no = (code, syscall) => { throw Object.assign(new Error(code), { code, syscall }); };
const theMove = (from, to) => ends(from, '/.ledger') && ends(to, '/.ldgr');
const excluded = (path) => { if (ends(path, 'info/exclude') && !String(path).includes('ldgr-git-')) die('ignored'); };
const removing = (path) => {
  if (refuse === 'gone') taken(path);
  if (ends(path, '.ldgr/ldgr.mjs')) { die('copy'); if (refuse === 'copy') no('EPERM', 'unlink'); }
};
// Another upgrade, which moves the folder while this one is still reading it.
fs.readdirSync = (path, ...rest) => {
  if (refuse === 'away' && ends(path, 'my app/.ledger')) real.renameSync(path, String(path).slice(0, -'.ledger'.length) + '.ldgr');
  return real.readdirSync(path, ...rest);
};
fs.renameSync = (from, to) => {
  if (theMove(from, to)) { die('kit'); if (refuse === 'rename') no('EBUSY', 'rename'); }
  if (ends(to, 'ledger.jsonl.head')) die('pin');
  real.renameSync(from, to);
  if (theMove(from, to)) die('renamed');
  if (ends(to, 'AGENTS.md')) die('told');
  if (ends(to, '.claude/settings.json')) die('hooks');
  excluded(to);
};
// The throwaway folders of a move: stopped, or out of room, while one is being filled.
const throwaway = (path) => {
  if (String(path).includes('ldgr-git-')) { die('judging'); if (refuse === 'scratch') no('ENOSPC', 'write'); }
  if (String(path).includes('ldgr-guard-')) die('probe');
};
fs.copyFileSync = (from, to, ...rest) => { throwaway(to); real.copyFileSync(from, to, ...rest); };
fs.writeFileSync = (path, ...rest) => { throwaway(path); real.writeFileSync(path, ...rest); excluded(path); };
fs.appendFileSync = (path, ...rest) => { real.appendFileSync(path, ...rest); excluded(path); };
fs.unlinkSync = (path) => { removing(path); real.unlinkSync(path); if (/[.]ledger\\/ledger[.]jsonl[.]lock[.][0-9]+[.]/.test(String(path))) die('locked'); };
fs.rmSync = (path, ...rest) => { removing(path); real.rmSync(path, ...rest); };
fs.existsSync = (path) => {
  if (refuse === 'vanished') taken(path);
  const is = real.existsSync(path);
  if (seen && is && ends(path, 'ledger.jsonl.lock')) real.writeFileSync(seen, '');
  return is;
};
syncBuiltinESMExports();
`)}`;

// ---------- a computer, a project and what is typed into it ----------

const text = (file) => readFileSync(file, 'utf8');
const sha = (data) => createHash('sha256').update(data).digest('hex');
const there = (path) => { try { lstatSync(path); return true; } catch { return false; } };
const put = (file, data) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, data); };
const escaped = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Every entry under a folder, links as links, with a fingerprint of each file, so "nothing changed" is one comparison. Git's index is
 *  left out: asking git anything may write it. */
function snapshot(dir, under = '') {
  return readdirSync(dir).sort().flatMap((name) => {
    const path = join(dir, name), rel = `${under}${name}`, is = lstatSync(path);
    if (rel.endsWith('.git/index')) return [];
    if (is.isSymbolicLink()) return [`${rel} -> ${readlinkSync(path)}`];
    if (is.isDirectory()) return [`${rel}/`, ...snapshot(path, `${rel}/`)];
    return [`${rel} ${sha(readFileSync(path))}`];
  });
}
/** The fingerprint of every ledger and pin on this computer, wherever it has got to. */
function ledgers(dir) {
  return [...new Set(readdirSync(dir).flatMap((name) => {
    const path = join(dir, name), is = lstatSync(path);
    if (name === 'ledger.jsonl' || name === 'ledger.jsonl.head') return existsSync(path) ? [`${name} ${sha(readFileSync(path))}`] : [];
    return is.isDirectory() ? ledgers(path) : [];
  }))].sort();
}

/** The environment of the person at this computer. */
const environment = (user) => ({
  ...process.env, HOME: user, XDG_CONFIG_HOME: join(user, '.config'), LDGR_HOME: '', LDGR_WHO: '', NODE_OPTIONS: '', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: join(user, '.gitconfig'),
  GIT_AUTHOR_NAME: 'ana', GIT_AUTHOR_EMAIL: 'ana@example.test', GIT_COMMITTER_NAME: 'ana', GIT_COMMITTER_EMAIL: 'ana@example.test',
});

function exec(file, args, { cwd, env, input = '' }) {
  return new Promise((done) => {
    const child = spawn(file, args, { cwd, env: { ...env, PWD: cwd }, timeout: 30000 });
    let stdout = '', stderr = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.stdin.on('error', () => {});
    child.stdin.end(input);
    child.on('close', (code, signal) => done({ code, signal, stdout, stderr, out: `${stdout}${stderr}` }));
  });
}

function computer(base, more = {}) {
  const user = join(base, 'user'), root = join(base, 'my app');
  const w = {
    base, user, root, home: join(user, '.ldgr', 'ldgr.mjs'), env: environment(user), ...more,
    /** A command typed into a shell, as it stands. */
    sh: (command, { cwd = w.root, env = {}, input } = {}) => exec('sh', ['-c', command], { cwd, input, env: { ...w.env, ...env } }),
    /** The program: the installed one unless `file` names another. `gone` runs it from a folder that is deleted under it. */
    ldgr: (args, { file = w.home, cwd = w.root, env = {}, gone = false } = {}) => {
      if (!gone) return exec(process.execPath, [file, ...args], { cwd, env: { ...w.env, ...env } });
      const lost = join(w.base, `gone-${Math.random().toString(36).slice(2)}`);
      mkdirSync(lost);
      return exec('sh', ['-c', 'cd "$0" && rmdir "$0" && exec "$@"', lost, process.execPath, file, ...args], { cwd: w.base, env: { ...w.env, ...env } });
    },
    git: (...args) => {
      const r = spawnSync('git', args, { cwd: w.repo ?? w.root, env: w.env, encoding: 'utf8' });
      assert.equal(r.status, 0, `git ${args.join(' ')}\n${r.stderr}`);
      return r.stdout;
    },
  };
  return w;
}

const okay = (r) => { assert.equal(r.code, 0, r.out); return r; };

// ---------- the states a project starts from, each built once and copied for each way ----------

const ALL = mkdtempSync(join(tmpdir(), 'ldgr-move-'));
/** Folders a row made read-only are opened again, so that they can be removed. */
function open(dir) {
  if (!there(dir) || !lstatSync(dir).isDirectory()) return;
  chmodSync(dir, 0o755);
  for (const name of readdirSync(dir)) open(join(dir, name));
}

function fresh() {
  const w = computer(mkdtempSync(join(ALL, 'w-')));
  put(w.home, PROGRAM);
  mkdirSync(join(w.root, '.claude'), { recursive: true });
  return w;
}
const lastTask = (file) => {
  const line = JSON.parse(text(file).trim().split('\n').filter((l) => l.includes('"kind":"task"')).at(-1));
  return line.task ?? line.id;
};
/** A task filed and started, so that the report hook has something to be told of. */
async function inHand(w, file) {
  okay(await w.ldgr(['task', 'One', '--accept', 'ok', '--step', 'a'], { file }));
  const task = lastTask(join(w.root, existsSync(join(w.root, '.ldgr')) ? '.ldgr' : '.ledger', 'ledger.jsonl'));
  const started = okay(await w.ldgr(['start', task, '--who', 'zed'], { file }));
  return { command: `ldgr start ${task} --who zed`, stdout: started.stdout, task };
}
const BUILD = {
  /** The base: the signed fixture's ledger in .ledger/, the older program as its copy, its kit, and the program installed. */
  async old() {
    const w = fresh(), copy = join(w.root, '.ledger', 'ldgr.mjs');
    cpSync(join(KIT, 'test', 'fixtures', 'old', '.ledger'), join(w.root, '.ledger'), { recursive: true });
    writeFileSync(copy, OLDER.stdout);
    okay(await w.ldgr(['claude', 'on'], { file: copy }));
    return { w, started: await inHand(w, copy) };
  },
  /** The fixture as it is: no copy, no kit. */
  async bare() {
    const w = fresh();
    cpSync(join(KIT, 'test', 'fixtures', 'old', '.ledger'), join(w.root, '.ledger'), { recursive: true });
    return { w };
  },
  /** A project this version made, with its kit and a task in hand. */
  async made() {
    const w = fresh();
    okay(await w.ldgr(['init', '--yes', '--runs', 'agents', '--claude', 'yes']));
    return { w, started: await inHand(w, w.home) };
  },
  async nothing() { return { w: fresh() }; },
  /** A project as the released 2.0.0 made it: its AGENTS.md, its copy and its kit. */
  async two() {
    const w = fresh(), first = join(w.base, 'two.mjs');
    writeFileSync(first, V2.stdout);
    okay(await w.ldgr(['init', '--yes', '--runs', 'agents', '--claude', 'yes'], { file: first }));
    return { w };
  },
};
const built = new Map();
const template = (name) => built.get(name) ?? built.set(name, BUILD[name]()).get(name);

async function copyOf(from) {
  const { w: made, started } = await template(from);
  const base = mkdtempSync(join(ALL, 'w-'));
  cpSync(made.base, base, { recursive: true, verbatimSymlinks: true });
  return computer(base, { started });
}

// ---------- what a state does to a copy ----------

const at = (w, ...path) => join(w.root, ...path);
/** The real program, started as `upgrade` and killed at a point of the move. A move that never gets there fails the row. */
async function stopped(w, point, args = ['upgrade', '--project', w.root]) {
  const r = await w.ldgr(args, { env: { NODE_OPTIONS: PRELOAD, LDGR_STOP: point } });
  assert.equal(r.signal, 'SIGKILL', `the move never reached "${point}": exit ${r.code}\n${r.out}`);
}
const movedByHand = (w) => renameSync(at(w, '.ledger'), at(w, '.ldgr'));
const guardFile = (w) => at(w, '.claude', 'skills', 'ldgr', 'guard.mjs');
const skillFile = (w) => at(w, '.claude', 'skills', 'ldgr', 'SKILL.md');
const settingsFile = (w) => at(w, '.claude', 'settings.json');
const oldGuard = (w) => {
  writeFileSync(guardFile(w), OLD_GUARD);
  const config = at(w, '.ledger', 'config.yaml');
  writeFileSync(config, text(config).replace(/^( {2}guard: ).*$/m, `$1${sha(OLD_GUARD)}`));
};
/** A git repository at the project, or with `sub` above it. */
function repository(w, { sub = false, ignore = false, commit = true } = {}) {
  if (sub) {
    const inner = join(w.root, 'sub');
    mkdirSync(inner);
    for (const name of ['.ledger', '.claude']) renameSync(join(w.root, name), join(inner, name));
    w.repo = w.root;
    w.root = inner;
  }
  w.git('init', '-q');
  writeFileSync(join(w.repo ?? w.root, '.gitignore'), ignore ? '.ledger/\n' : 'nothing-of-this-name\n');
  if (!commit) return;
  w.git('add', '-A');
  w.git('commit', '-qm', 'as it was');
}
function aside(w, name, link) {
  renameSync(at(w, '.ledger'), at(w, name));
  symlinkSync(link, at(w, '.ledger'));
}
/** A second ledger, in `.ldgr` or a folder of it: the first one without its program. */
function second(w, ...into) {
  cpSync(at(w, '.ledger'), at(w, ...into), { recursive: true });
  unlinkSync(at(w, ...into, 'ldgr.mjs'));
}
const clone = (w) => { const file = join(w.base, 'clone', 'ldgr.mjs'); put(file, PROGRAM); return file; };
function noProgram(w) {
  w.tool = clone(w);
  rmSync(dirname(w.home), { recursive: true });
}
/** Move the whole project somewhere else on this computer. */
function relocate(w, root, { keep = false } = {}) {
  mkdirSync(root, { recursive: true });
  for (const name of ['.ledger', '.claude']) renameSync(join(w.root, name), join(root, name));
  if (!keep) w.root = root;
}
function holdLock(w) { writeFileSync(at(w, '.ledger', 'ledger.jsonl.lock'), `${process.pid}\n`); }

// ---------- the ways in ----------

const upgradeArgs = (w) => w.upgrade ?? ['upgrade', '--project', w.root];
const U = (w, more = {}) => w.ldgr(upgradeArgs(w), { file: w.tool ?? w.home, ...w.typed, ...more });
const I = (w) => w.ldgr(w.init ?? ['init', '--yes'], { file: w.tool ?? w.home, ...w.typed });
const G = (w) => w.ldgr(w.goArgs ?? ['go'], { file: w.goFile ?? w.home, ...w.typed, ...w.goTyped });

const settings = (w) => JSON.parse(text(settingsFile(w)));
const hooks = (w, event) => (settings(w).hooks[event] ?? []).flatMap((g) => g.hooks.map((h) => h.command));
const reports = (w, event) => hooks(w, event).filter((c) => / report /.test(c));
const nowFile = (w) => [['.ledger'], ['.ldgr'], ['.ldgr', 'v0']].map((d) => at(w, ...d, 'now.json')).find((f) => existsSync(f));
const sessionOf = (w) => (nowFile(w) ? JSON.parse(text(nowFile(w))).agents.zed?.metadata.ldgr.session : undefined);
/** The settings' report hook, run as Claude Code runs it after a `start`. */
async function H(w) {
  const [command] = reports(w, 'PostToolUse');
  assert.ok(command, 'the settings hold a report hook');
  const dir = w.hookDir ?? w.root;
  const input = JSON.stringify({ session_id: 's1', transcript_path: join(w.base, 'none.jsonl'), cwd: w.root, hook_event_name: 'PostToolUse', tool_name: 'Bash',
    tool_input: { command: w.started.command }, tool_response: { stdout: w.started.stdout, stderr: '' } });
  if (!w.typed?.gone) return w.sh(command, { env: { CLAUDE_PROJECT_DIR: dir }, input });
  const lost = join(w.base, `gone-hook-${Math.random().toString(36).slice(2)}`);
  mkdirSync(lost);
  return exec('sh', ['-c', 'cd "$0" && rmdir "$0" && exec sh -c "$1"', lost, command], { cwd: w.base, env: { ...w.env, CLAUDE_PROJECT_DIR: dir }, input });
}
const rep = async (w) => {
  assert.equal(sessionOf(w), undefined, 'nothing is reported yet');
  okay(await H(w));
  assert.equal(sessionOf(w), 's1', 'the report is in now.json');
};
const quiet = async (w) => {
  const before = snapshot(w.base);
  okay(await H(w));
  assert.deepEqual(snapshot(w.base), before, 'nothing is recorded');
};
/** The settings' guard, asked about removing each ledger's folder and editing its ledger. */
const guardSays = (code) => async (w) => {
  const command = hooks(w, 'PreToolUse').filter((c) => c.includes('guard.mjs'));
  assert.equal(command.length, 1);
  const folders = ['.ledger', '.ldgr', '.ldgr/v0'].filter((d) => existsSync(at(w, d, 'ledger.jsonl')));
  assert.ok(folders.length);
  const asks = folders.flatMap((folder) => [{ tool_name: 'Bash', tool_input: { command: `rm -rf ${folder}` } },
    { tool_name: 'Edit', tool_input: { file_path: at(w, folder, 'ledger.jsonl') } }]);
  for (const ask of asks) {
    const r = await w.sh(command[0], { env: { CLAUDE_PROJECT_DIR: w.root }, input: JSON.stringify({ ...ask, cwd: w.root }) });
    assert.equal(r.code, code, `${JSON.stringify(ask.tool_input)}\n${r.out}`);
  }
};
const blk = guardSays(2);
const openD = guardSays(0);

// ---------- what a way answers ----------

/** A refusal in these words, and every byte as it was. */
const refusedAs = (way, why, fix) => async (w) => {
  const before = snapshot(w.base), r = await way(w);
  assert.equal(r.code, 1, r.out);
  const want = `^refused: ${why(w)}\n {2}fix: ${fix(w)}\n$`;
  assert.match(r.stdout, new RegExp(want), r.out);
  assert.deepEqual(snapshot(w.base), before, 'nothing was changed');
  return r;
};
/** A refusal the tool already makes, matched by its words. */
const says = (way, pattern) => async (w) => {
  const before = snapshot(w.base), r = await way(w);
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, pattern);
  assert.deepEqual(snapshot(w.base), before, 'nothing was changed');
};
const just = (words) => () => escaped(words);
const root = (words) => (w) => escaped(words.replaceAll('<root>', w.root));

const R1 = just('this is the project\'s own copy of the tool; nothing was changed');
const R1_FIX = (w) => escaped(`run the installed one: node ${q(w.home)} upgrade --project ${q(w.root)}`);
const R2 = (words) => (w) => escaped(`${w.home} ${words}; nothing was changed`);
const R2_GONE = R2('is not there, so the project would be left with no program');
const R2_FIX = (w) => escaped(`in your own terminal: node ${q(w.tool)} install`);
const R3 = just(`the project has 9.0.0, which is newer than this ${VERSION}; nothing was changed`);
const R3_FIX = just('upgrade with the newer tool');
const R5 = root('<root> holds two ledgers, .ldgr/ and .ledger/');
const R5_FIX = just('move the one you do not use out of the folder');
const R6 = root('<root>/.ldgr holds no ledger, and <root>/.ledger/ beside it does; nothing was changed');
const R6_FIX = (w) => escaped(`move the new one away: mv ${q(at(w, '.ldgr'))} ${q(at(w, '.ldgr.aside'))}`);
const R7 = root('<root>/.ldgr is where the program is installed, so .ledger/ cannot move there; nothing was changed');
const R7_FIX = just('it is read as it is through 3.x; to move it, put the project in a folder of its own');
const R8 = root('<root> is inside a ledger\'s folder, so its .ledger/ stays as it is; nothing was changed');
const READ_ON = just('it is read as it is through 3.x');
const R9 = (w) => escaped(`${at(w, '.ledger')} leads into another ledger folder, ${realpathSync(at(w, '.ledger'))}; nothing was changed`);
const R9_FIX = just('it is read as it is through 3.x; leave it, or give this project a folder of its own');
const R10 = (path) => (w) => escaped(`${path(w)} cannot be written (EACCES); nothing was changed`);
const R10_FIX = (path) => (w) => escaped(`make ${q(path(w))} writable, then run the command again`);
const R11 = () => `the ledger is locked by process ${process.pid} \\(.*\\)`;
const R11_FIX = just('wait for it to finish; if no writer is running, remove the lock file');
const R12 = 'refused: the ledger moved while this command waited, so nothing was written\n  fix: run it again\n';
const R13 = refusedAs(I, root('<root>/.ledger already exists; nothing was changed'), (w) => escaped(`it is read as it is; to move it to .ldgr/: node ${q(w.home)} upgrade --project ${q(w.root)}`));
/** With nothing installed the card's line would run a file that is not there, so the install is said first. */
const R13_NONE = refusedAs(I, root('<root>/.ledger already exists; nothing was changed'),
  (w) => `it is read as it is; to move it to \\.ldgr/: ${escaped(`node ${q(w.tool)} install`)}\n {2}then: ${escaped(`node ${q(w.home)} upgrade --project ${q(w.root)}`)}`);
const R15 = just('the folder you are in no longer exists; nothing was changed');
const R15_FIX = just('cd to your project\'s folder, or name it whole: --project /path/to/your/project');
const HELD = says(I, /holds a project already, in \.ldgr\//);
const IN_LEDGER = says(I, /is a ledger's folder, or in one, where no project is made/);

const MOVED = (w) => `moved: ${at(w, '.ledger')}/ is now ${at(w, '.ldgr')}/; the ledger was not touched`;
const FINISHED = () => 'finished the move to .ldgr/; the ledger was not touched';
const SETTINGS_LINE = (n) => () => `updated .claude/settings.json: ${n} hooks run the installed program`;
const GUARD_LINE = () => 'updated .claude/skills/ldgr/guard.mjs';
const SKILL_LINE = () => 'updated .claude/skills/ldgr/SKILL.md';
/** The older program's own guard is one shipped before, unedited: upgrade puts the new one in its place, as it does the skill. */
const KIT_LINES = [SETTINGS_LINE(6), GUARD_LINE, SKILL_LINE];
const REMOVED = (w) => `removed .ldgr/ldgr.mjs: ${w.home} runs this project`;
const BACK = (w) => `to go back, a person types: mv ${q(at(w, '.ldgr'))} ${q(at(w, '.ledger'))}`;
const NO_COPY = (w) => `the program that folder held does not come back with it; the installed one reads .ledger/ too: node ${q(w.home)} go --project ${q(w.root)}`;
const SERVE = () => 'restart any `serve` of this project';
const K1 = () => 'kept .ldgr/ldgr.mjs: it is not a copy of this tool';
const K2 = (w) => `kept 1 hook(s) in .claude/settings.json that still run .ledger/ldgr.mjs: not as the kit wrote them. That file is gone: remove them, then: node ${q(w.home)} claude on --project ${q(w.root)}`;
const K3 = (words) => () => `kept your .claude/skills/ldgr/guard.mjs: it was edited${words}`;
const asideFile = (w, name) => at(w, '.claude', 'skills', 'ldgr', name);
const ASIDE = (name) => () => `your edited .claude/skills/ldgr/guard.mjs did not guard .ldgr/: the new guard is in its place, yours is kept beside it as .claude/skills/ldgr/${name}`;
const K4 = () => 'kept your .claude/skills/ldgr/SKILL.md: it was edited; it still names .ledger/';
const K5 = () => /^kept \.ldgr\/ldgr\.mjs: \.ledger was a link, so \.ldgr is now the same link to \S.*, which others may use$/;
const G1 = [() => 'git holds the ledger as .ledger/ until you commit the move:',
  (w) => new RegExp(`^ {2}cd ${escaped(q(w.root))} && git add -A \\.ledger \\.ldgr( .+)? && git commit -m "ldgr: \\.ledger/ is now \\.ldgr/" -- \\.ledger \\.ldgr( .+)?$`),
  () => '  everyone who pulls it needs the program installed'];
const G2 = (line) => () => new RegExp(`^git ignored \\.ledger/, so \\.ldgr/ is ignored too: added ${escaped(line)} to .*info/exclude$`);
const G4 = () => 'git could not be asked about .ldgr/: look at git status before you commit';

const filesUnder = (dir) => (existsSync(dir) ? readdirSync(dir, { recursive: true }).map(String).filter((f) => !lstatSync(join(dir, f)).isDirectory()) : []);
/**
 * The project is moved, or its move finished: the words, what is on disk, and then go, the hook and the guard once more.
 * `lines` are the change and note lines between the first and the way back; `tail` those after it; `may` lines that are allowed besides.
 */
const moved = ({ first = MOVED, lines = [...KIT_LINES, REMOVED], tail = [], may = [], keeps = false, again = ['G', 'H', 'D'], guard = blk, then } = {}) => async (w) => {
  const from = there(at(w, '.ledger')) ? at(w, '.ledger') : at(w, '.ldgr');
  const had = filesUnder(from).filter((f) => !/lock/.test(f)).map((f) => [f, sha(readFileSync(join(from, f)))]);
  const r = await U(w);
  assert.equal(r.code, 0, r.out);
  const want = [first, ...lines, BACK, ...(lines.includes(REMOVED) ? [NO_COPY] : []), ...tail, SERVE].map((line) => line(w));
  const got = r.stdout.trimEnd().split('\n').filter((l) => !l.startsWith('This version also has ') && !may.some((m) => m.test(l)));
  assert.equal(got.length, want.length, `said:\n${r.out}\nwanted:\n${want.join('\n')}`);
  want.forEach((line, i) => (line instanceof RegExp ? assert.match(got[i], line, r.out) : assert.equal(got[i], line, r.out)));

  assert.ok(!there(at(w, '.ledger')), '.ledger is gone');
  for (const [file, hash] of had) {
    if (file === 'ldgr.mjs' && !keeps) continue;
    assert.ok(existsSync(at(w, '.ldgr', file)), `.ldgr/${file} is there`);
    if (file.startsWith('ledger.jsonl') || file.startsWith('contract')) assert.equal(sha(readFileSync(at(w, '.ldgr', file))), hash, `.ldgr/${file} is the same`);
  }
  assert.equal(existsSync(at(w, '.ldgr', 'ldgr.mjs')), keeps, keeps ? 'the copy is kept' : 'the copy is gone');
  assert.ok(!there(at(w, '.ldgr', 'ledger.jsonl.lock')), 'no lock is left');
  okay(await w.ldgr(['check', '--project', w.root]));
  if (w.started) {
    if (again.includes('G')) okay(await w.ldgr(['go', '--project', w.root]));
    if (again.includes('H')) await rep({ ...w, typed: undefined, hookDir: undefined });
    if (again.includes('D')) await guard(w);
  } else if (again.includes('G')) okay(await w.ldgr(['go', '--project', w.root]));
  await then?.(w, r);
};
const M = moved();
const F = (more = {}) => moved({ first: FINISHED, lines: [REMOVED], ...more });
/** "holds no program": T20's answer for a project that is moved already. */
const B = async (w) => {
  const before = snapshot(w.base), r = await U(w);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /holds no program/);
  assert.deepEqual(snapshot(w.base), before, 'nothing was changed');
};
const ok = async (w) => { okay(await G(w)); };

// ---------- the table ----------

/** What most rows share: init is refused, go works, the hook reports and the guard guards. */
const USUAL = { I: R13, G: ok, H: rep, D: blk };
const row = (name, from, set, ways, { skip = false, lenient = false } = {}) => ({ name, from, set, ways, skip, lenient });
const old = (name, set, ways, more) => row(name, 'old', set, { ...USUAL, ...ways }, more);
const readOnly = { skip: ROOTED && 'the user is root, to whom nothing is read-only' };
const lock = (w, mode) => chmodSync(w, mode);

const stop = {
  locked: (w) => stopped(w, 'locked'),
  ignored: async (w) => { repository(w, { ignore: true }); await stopped(w, 'ignored'); assert.ok(there(at(w, '.ledger'))); assert.equal(reports(w, 'Stop')[0].includes('.ledger/ldgr.mjs'), true, 'the hooks are still old'); },
  hooks: async (w) => {
    oldGuard(w);
    await stopped(w, 'hooks');
    assert.ok(!reports(w, 'Stop')[0].includes('.ledger/'), 'the hooks are new');
    assert.equal(text(guardFile(w)), OLD_GUARD, 'the guard is still old');
    assert.ok(text(skillFile(w)).includes('.ledger/ldgr.mjs'), 'the skill is still old');
  },
  kit: async (w) => { await stopped(w, 'kit'); assert.ok(there(at(w, '.ledger')) && !there(at(w, '.ldgr'))); assert.ok(!text(skillFile(w)).includes('.ledger/'), 'the kit is new'); },
  renamed: async (w) => { await stopped(w, 'renamed'); assert.ok(!there(at(w, '.ledger')) && existsSync(at(w, '.ldgr', 'ldgr.mjs'))); },
  copy: async (w) => { await stopped(w, 'copy'); assert.ok(!there(at(w, '.ledger')) && existsSync(at(w, '.ldgr', 'ldgr.mjs'))); },
};
const excludeLines = (w) => text(join(w.repo ?? w.root, '.git', 'info', 'exclude')).split('\n').filter((l) => l.endsWith('.ldgr/'));
const unseen = async (w) => {
  assert.equal(excludeLines(w).length, 1, 'the ignore line is there once');
  assert.ok(!w.git('status', '--porcelain', '--untracked-files=all').includes('.ldgr'), 'git does not show the private ledger');
};
/** G1's command, typed as printed: the guard lets it through, and it leaves a clean tree in which git sees renames. */
const committedAsPrinted = async (w, r) => {
  const command = r.stdout.split('\n').find((l) => l.startsWith('  cd ')).trim();
  const [guard] = hooks(w, 'PreToolUse').filter((c) => c.includes('guard.mjs'));
  okay(await w.sh(guard, { env: { CLAUDE_PROJECT_DIR: w.root }, input: JSON.stringify({ tool_name: 'Bash', tool_input: { command }, cwd: w.root }) }));
  okay(await w.sh(command));
  assert.equal(w.git('status', '--porcelain', '--untracked-files=all'), '', 'the tree is clean');
  assert.match(w.git('show', '-M', '--name-status', '--format=', 'HEAD'), /^R\d*\t\.ledger\/ledger\.jsonl\t\.ldgr\/ledger\.jsonl$/m);
};
const noGit = (w) => {
  const bin = join(w.base, 'bin');
  mkdirSync(bin);
  symlinkSync(process.execPath, join(bin, 'node'));
  symlinkSync(['/bin/sh', '/usr/bin/sh'].find((p) => existsSync(p)), join(bin, 'sh'));
  w.typed = { env: { PATH: bin } };
};

/** A ledger this version cannot read: U is refused with a whole command, and go names one where it adopts. */
function unreadable(name, set, adopt) {
  return old(name, async (w) => { await set(w); w.wrote = true; }, {
    U: refusedAs(U, () => 'this version cannot read the ledger, so nothing was changed: .*', (w) => `.*${escaped(`node ${q(w.home)} pin-head${adopt ? ' --adopt' : ''} --project ${q(w.root)}`)}`),
    G: async (w) => {
      const before = snapshot(w.base), r = await G(w);
      assert.equal(r.code, 1, r.out);
      assert.match(r.out, adopt ? new RegExp(`node ${escaped(q(w.home))} pin-head --adopt --project ${escaped(q(w.root))}$`, 'm') : /^refused: /);
      assert.deepEqual(snapshot(w.base), before);
    },
    // The card says quiet. The hook writes now.json, which is no record, and does not ask the ledger first: it reports, as before.
    H: rep,
  });
}
const ledger = (w) => at(w, '.ledger', 'ledger.jsonl');

const linkedAway = async (w) => { aside(w, join('..', 'ledger-store'), join('..', 'ledger-store')); };
const K5_MOVED = (more = {}) => async (w) => {
  const target = realpathSync(at(w, '.ledger')), link = readlinkSync(at(w, '.ledger'));
  // The card says the target is untouched. Its config.yaml holds the kit's record, which the new skill changes, as step 3 says.
  const files = () => snapshot(target).filter((r) => !/lock|now\.json|^config\.yaml /.test(r));
  const settingsOf = () => text(join(target, 'config.yaml')).replace(/^claude:\n( {2}.*\n)+/m, '');
  const before = files(), config = settingsOf();
  await moved({ lines: [...KIT_LINES, K5], keeps: true, ...more })(w);
  assert.equal(readlinkSync(at(w, '.ldgr')), link, 'the same link');
  assert.deepEqual(files(), before, 'the target is untouched');
  assert.equal(settingsOf(), config, 'only the kit\'s record changed in config.yaml');
};

/** The command a refusal's fix ends in, as printed. */
const printed = (r, start) => new RegExp(`${start}(.*)$`, 'm').exec(r.stdout)[1];
/** R6, then its printed fix typed, after which the move goes through. */
const r6ThenMove = async (w) => {
  const r = await refusedAs(U, R6, R6_FIX)(w);
  okay(await w.sh(printed(r, 'move the new one away: ')));
  await M(w);
};
const newOnly = (name, set, more = {}) => old(name, set, { U: r6ThenMove, I: refusedAs(I, R6, R6_FIX), G: refusedAs(G, R6, R6_FIX), H: quiet, ...more });

const installHas = (content, why, fix) => old(`44 the home ${why}`, (w) => { w.tool = clone(w); writeFileSync(w.home, content); w.goFile = at(w, '.ledger', 'ldgr.mjs'); },
  { U: refusedAs(U, R2(why), (w) => escaped(`${fix}in your own terminal: node ${q(w.tool)} install`)) });

const inGone = (w, project) => {
  w.typed = { gone: true };
  w.upgrade = ['upgrade', ...project]; w.init = ['init', '--yes', ...project]; w.goArgs = ['go', ...project];
};
const nowhere = (name, project) => old(`51 a deleted folder, ${name}`, (w) => { inGone(w, project); w.hookDir = '.'; },
  { U: refusedAs(U, R15, R15_FIX), I: refusedAs(I, R15, R15_FIX), G: refusedAs(G, R15, R15_FIX), H: quiet, D: null });

const TABLE = [
  // ----- one folder
  old('1 the base', null, { U: M, I: async (w) => { okay(await w.sh(printed(await R13(w), 'to move it to \\.ldgr/: '))); assert.ok(!there(at(w, '.ledger'))); } }),
  row('2 no copy, no kit', 'bare', (w) => { w.upgrade = ['upgrade']; }, { U: moved({ lines: [] }), I: R13, G: ok }),
  row('3 .ldgr/ only, made by init', 'made', null, { U: B, I: HELD, G: ok, H: rep, D: blk }),
  row('4 no ledger folder', 'nothing', (w) => { w.upgrade = ['upgrade']; }, {
    U: says(U, /no \.ldgr\/ here or above/),
    I: async (w) => { okay(await I(w)); assert.ok(existsSync(at(w, '.ldgr', 'ledger.jsonl')) && !there(at(w, '.ledger'))); w.grew = true; },
    G: says(G, /no \.ldgr\/ here or above/),
  }),
  old('5 run again on the result of 1', async (w) => { await moved({ again: [] })(w); }, { U: B, I: HELD }),
  // ----- both, or not ours
  old('6 both hold a ledger', (w) => second(w, '.ldgr'), { U: refusedAs(U, R5, R5_FIX), I: HELD, G: refusedAs(G, R5, R5_FIX), H: quiet }),
  newOnly('7a an empty .ldgr/', (w) => mkdirSync(at(w, '.ldgr'))),
  newOnly('7b a .ldgr/ with only cards/', (w) => put(at(w, '.ldgr', 'cards', 'move.md'), 'a card\n')),
  newOnly('7c a file called .ldgr', (w) => writeFileSync(at(w, '.ldgr'), 'a file\n')),
  newOnly('7d a dead link called .ldgr', (w) => symlinkSync('nowhere', at(w, '.ldgr'))),
  old('8 .ldgr/v0 holds a ledger beside .ledger/', (w) => second(w, '.ldgr', 'v0'),
    { U: says(U, /\.ldgr\/ holds no ledger/), I: HELD, G: says(G, /\.ldgr\/ holds no ledger/), H: quiet }),
  row('9a .ledger/ with no config.yaml', 'old', (w) => unlinkSync(at(w, '.ledger', 'config.yaml')),
    { U: says(U, /has no config\.yaml/), I: says(I, /already exists/), G: says(G, /has no config\.yaml/) }),
  row('9b .ledger is a dead link', 'nothing', (w) => symlinkSync('nowhere', at(w, '.ledger')),
    { U: says(U, /has no config\.yaml/), I: says(I, /already exists/), G: says(G, /has no config\.yaml/) }),
  row('10 .ldgr/v0 alone', 'old', (w) => {
    mkdirSync(at(w, '.ldgr'));
    renameSync(at(w, '.ledger'), at(w, '.ldgr', 'v0'));
    w.upgrade = ['upgrade', '--project', at(w, '.ldgr', 'v0')];
    w.goArgs = ['go', '--project', at(w, '.ldgr', 'v0')];
  }, {
    U: async (w) => {
      okay(await U(w));
      assert.equal(text(at(w, '.ldgr', 'v0', 'ldgr.mjs')), PROGRAM, 'the copy is written');
      assert.ok(!there(at(w, '.ledger')) && !there(at(w, '.ldgr', 'ledger.jsonl')), 'nothing moved');
    },
    I: HELD, G: ok, D: blk,
  }),
  // ----- stopped part way
  old('11 after step 1: a dead process\'s lock', stop.locked, { U: M }),
  old('12 after step 2: the ignore line only', stop.ignored, { U: moved({ lines: [...KIT_LINES, REMOVED], then: unseen }) }),
  old('13 inside step 3: hooks new, guard and skill old', stop.hooks, { U: moved({ lines: [GUARD_LINE, SKILL_LINE, REMOVED] }) }),
  old('14 after step 3: all kit new', stop.kit, { U: moved({ lines: [REMOVED] }) }),
  old('15 after step 4: .ldgr/, a dead lock, the copy', stop.renamed, { U: F(), I: HELD }),
  old('16 after step 6: .ldgr/, the copy', stop.copy, { U: F(), I: HELD }),
  old('17 moved by hand, T18 guard', movedByHand, { U: F({ lines: [...KIT_LINES, REMOVED] }), I: HELD, H: quiet }),
  old('18 moved by hand, pre-T18 guard', (w) => { oldGuard(w); movedByHand(w); }, { U: F({ lines: [SETTINGS_LINE(6), GUARD_LINE, SKILL_LINE, REMOVED] }), I: HELD, H: quiet, D: openD }),
  // ----- links
  old('19 .ledger is a relative link to a folder of its own', linkedAway, { U: K5_MOVED() }),
  old('20 .ledger is an absolute link to a folder of its own', (w) => aside(w, join('..', 'ledger-store'), join(w.base, 'ledger-store')), { U: K5_MOVED() }),
  old('21 upgrade again after 19', async (w) => { await linkedAway(w); await K5_MOVED({ again: [] })(w); }, {
    U: async (w) => {
      const before = snapshot(w.base), r = await U(w);
      assert.equal(r.code, 0, r.out);
      assert.equal(r.stdout.split('\n')[0], FINISHED());
      assert.match(r.stdout, /^kept \.ldgr\/ldgr\.mjs: \.ledger was a link/m);
      assert.deepEqual(snapshot(w.base), before);
    },
    I: HELD,
  }),
  old('22 a link into another project\'s .ledger/', (w) => {
    cpSync(at(w, '.ledger'), join(w.base, 'other', '.ledger'), { recursive: true });
    rmSync(at(w, '.ledger'), { recursive: true });
    symlinkSync(join('..', 'other', '.ledger'), at(w, '.ledger'));
  }, { U: refusedAs(U, R9, R9_FIX) }),
  old('23 ledger.jsonl is an absolute link inside .ledger/', (w) => {
    renameSync(ledger(w), at(w, '.ledger', 'kept.jsonl'));
    symlinkSync(at(w, '.ledger', 'kept.jsonl'), ledger(w));
  }, {
    U: refusedAs(U, (w) => `${escaped(at(w, '.ledger'))} could not be moved \\(.+\\); it is where it was`, READ_ON),
  }),
  // ----- git
  old('24 not in git', null, { U: M }),
  old('25 tracked, the kit too', (w) => repository(w), { U: moved({ lines: [...KIT_LINES, REMOVED, ...G1], again: ['G', 'H', 'D'], then: committedAsPrinted }) }),
  old('26 ignored', (w) => repository(w, { ignore: true }), { U: moved({ lines: [...KIT_LINES, REMOVED, G2('/.ldgr/')], then: unseen }) }),
  old('27 ignored, the project in a subfolder', (w) => repository(w, { ignore: true, sub: true }), { U: moved({ lines: [...KIT_LINES, REMOVED, G2('/sub/.ldgr/')], then: unseen }) }),
  old('28 neither tracked nor ignored', (w) => repository(w, { commit: false }), { U: M }),
  old('29 tracked, and .ldgr ignored', (w) => { repository(w); appendFileSync(at(w, '.gitignore'), '.ldgr/\n'); },
    { U: async (w) => {
      await byHand(w, { file: 'ledger.jsonl', why: decides(w, '.ldgr/', '.gitignore', 2, '.ldgr/ledger.jsonl') });
      addRule(at(w, '.gitignore'), '!.ldgr/');
      const { r } = await typedMove(w);
      assert.ok(r.stdout.includes(alsoBy('.gitignore')), r.out);
    } }),
  old('30 .git there, no git on PATH', (w) => { mkdirSync(at(w, '.git')); noGit(w); }, { U: moved({ lines: [...KIT_LINES, REMOVED, G4] }) }),
  // ----- cannot write, or somebody else is
  old('31 the project folder is read-only', (w) => lock(w.root, 0o555), { U: refusedAs(U, R10((w) => w.root), R10_FIX((w) => w.root)) }, readOnly),
  old('32 .ledger/ is read-only', (w) => lock(at(w, '.ledger'), 0o555), { U: refusedAs(U, R10((w) => at(w, '.ledger')), R10_FIX((w) => at(w, '.ledger'))), H: quiet }, readOnly),
  old('33a settings.json is read-only', (w) => lock(settingsFile(w), 0o444), {
    U: refusedAs(U, just('.claude/settings.json cannot be written (EACCES); nothing was written'), R10_FIX(settingsFile)),
  }, readOnly),
  old('33b settings.json is not JSON', (w) => writeFileSync(settingsFile(w), '{ not json\n'), {
    U: refusedAs(U, () => '\\.claude/settings\\.json is not valid JSON \\(.*\\); nothing was written', just('repair the file, then run upgrade again')), H: null, D: null,
  }),
  old('34 a live lock', (w) => { holdLock(w); w.typed = { env: { LDGR_LOCK_WAIT_MS: '200' } }; }, { U: refusedAs(U, R11, R11_FIX) }),
  // ----- ours, edited
  old('35 the copy is edited, its header kept', (w) => appendFileSync(at(w, '.ledger', 'ldgr.mjs'), '// mine\n'), { U: M }),
  old('36 the copy has not our header', (w) => writeFileSync(at(w, '.ledger', 'ldgr.mjs'), '// mine\n'), { U: moved({ lines: [...KIT_LINES, K1], keeps: true }), H: quiet }),
  old('37 the copy says 9.0.0', (w) => writeFileSync(at(w, '.ledger', 'ldgr.mjs'), '// ldgr 9.0.0\n'), { U: refusedAs(U, R3, R3_FIX), H: quiet }),
  old('38 one hook is edited', (w) => {
    const all = settings(w);
    all.hooks.Stop[0].hooks[0].command += ' # mine';
    writeFileSync(settingsFile(w), `${JSON.stringify(all, null, 2)}\n`);
  }, {
    U: async (w) => {
      const edited = reports(w, 'Stop'), count = () => Object.values(settings(w).hooks).flat().flatMap((g) => g.hooks).length, before = count();
      await moved({ lines: [SETTINGS_LINE(5), GUARD_LINE, SKILL_LINE, REMOVED, K2], may: [/^still naming \.ledger\/: \.claude\/settings\.json /] })(w);
      assert.equal(count(), before, 'no hook was added');
      assert.deepEqual(reports(w, 'Stop'), edited);
    },
  }),
  old('39a the guard is edited', (w) => appendFileSync(guardFile(w), '// mine\n'), {
    U: async (w) => {
      const mine = text(guardFile(w));
      await moved({ lines: [SETTINGS_LINE(6), SKILL_LINE, REMOVED, K3('; check that it guards .ldgr/')] })(w);
      assert.equal(text(guardFile(w)), mine);
    },
  }),
  old('39b an edited guard that does not know .ldgr/', (w) => writeFileSync(guardFile(w), `${OLD_GUARD}// mine\n`), {
    U: async (w) => {
      const mine = text(guardFile(w));
      await moved({ lines: [SETTINGS_LINE(6), ASIDE('guard.yours.mjs'), SKILL_LINE, REMOVED] })(w);
      assert.equal(text(asideFile(w, 'guard.yours.mjs')), mine, 'theirs is kept');
      assert.equal(text(guardFile(w)), readFileSync(join(KIT, 'template', 'claude', 'guard.mjs'), 'utf8'), 'the new one is in place');
    },
  }),
  old('39c the same, moved by hand', (w) => { writeFileSync(guardFile(w), `${OLD_GUARD}// mine\n`); movedByHand(w); }, {
    U: F({ lines: [SETTINGS_LINE(6), ASIDE('guard.yours.mjs'), SKILL_LINE, REMOVED] }), I: HELD, H: quiet, D: openD,
  }),
  old('39d the same, with a guard.yours.mjs of theirs there already', (w) => {
    writeFileSync(guardFile(w), `${OLD_GUARD}// mine\n`);
    writeFileSync(asideFile(w, 'guard.yours.mjs'), '// older\n');
  }, {
    U: async (w) => {
      const mine = text(guardFile(w));
      await moved({ lines: [SETTINGS_LINE(6), ASIDE('guard.yours-2.mjs'), SKILL_LINE, REMOVED] })(w);
      assert.equal(text(asideFile(w, 'guard.yours.mjs')), '// older\n');
      assert.equal(text(asideFile(w, 'guard.yours-2.mjs')), mine);
    },
  }),
  old('39e a guard that only mentions .ldgr in a comment', (w) => writeFileSync(guardFile(w), `${OLD_GUARD}// .ldgr later\n`), {
    U: moved({ lines: [SETTINGS_LINE(6), ASIDE('guard.yours.mjs'), SKILL_LINE, REMOVED] }),
  }),
  old('40 the skill is edited', (w) => appendFileSync(skillFile(w), '\nmine\n'), {
    U: async (w) => {
      const mine = text(skillFile(w));
      await moved({ lines: [SETTINGS_LINE(6), GUARD_LINE, REMOVED, K4], may: [/^still naming \.ledger\/: \.claude\/skills\/ldgr\/SKILL\.md /] })(w);
      assert.equal(text(skillFile(w)), mine);
    },
  }),
  old('41 AGENTS.md and CLAUDE.md name .ledger/', (w) => {
    writeFileSync(at(w, 'AGENTS.md'), '# Working in this project\n\nThis project keeps its work in a ledger. Run `node .ledger/ldgr.mjs` from the project folder.\n\nNever edit `.ledger/ledger.jsonl`.\n');
    writeFileSync(at(w, 'CLAUDE.md'), '# Notes\n\nmine\nRun `node .ledger/ldgr.mjs go` first.\n');
  }, {
    U: async (w) => {
      const mine = () => [text(at(w, 'AGENTS.md')), text(at(w, 'CLAUDE.md'))], before = mine();
      await moved({
        lines: [...KIT_LINES, REMOVED, () => 'still naming .ledger/: AGENTS.md lines 3, 5; CLAUDE.md line 4'],
        tail: [() => 'In AGENTS.md, replace the line that starts "This project keeps its work in a ledger" with:', () => new RegExp(`^ *${escaped(pointer())}$`)],
      })(w);
      assert.deepEqual(mine(), before);
    },
  }),
  // ----- where the program is
  old('42a run from the copy', (w) => { w.tool = at(w, '.ledger', 'ldgr.mjs'); writeFileSync(w.tool, PROGRAM); }, {
    U: async (w) => {
      await refusedAs(U, R1, R1_FIX)(w);
      w.tool = undefined;
      await M(w);
    },
    I: async (w) => { w.tool = undefined; await R13(w); },
  }),
  old('42b run from the copy through a linked .ledger', async (w) => { await linkedAway(w); w.tool = at(w, '.ledger', 'ldgr.mjs'); writeFileSync(w.tool, PROGRAM); },
    { U: refusedAs(U, R1, R1_FIX), I: async (w) => { w.tool = undefined; await R13(w); } }),
  old('42c run from the copy, none installed', (w) => { rmSync(dirname(w.home), { recursive: true }); w.tool = at(w, '.ledger', 'ldgr.mjs'); writeFileSync(w.tool, PROGRAM); w.goFile = w.tool; },
    { U: refusedAs(U, R1, (w) => `node ${escaped(q(w.tool))} install\n *then: node ${escaped(q(w.home))} upgrade --project ${escaped(q(w.root))}`), I: R13_NONE }),
  old('43 none installed', (w) => { noProgram(w); w.goFile = at(w, '.ledger', 'ldgr.mjs'); }, { U: refusedAs(U, R2_GONE, R2_FIX), I: R13_NONE }),
  installHas('#!/usr/bin/env node\n// ldgr 2.0.0\n', `is 2.0.0, older than this ${VERSION}`, ''),
  installHas('// not ours\n', 'is not a copy of this tool', 'move it away, then '),
  old('45 the user\'s folder, which holds the install', (w) => relocate(w, w.user),
    { U: refusedAs(U, R7, R7_FIX), I: says(I, /where the program is installed/) }),
  old('46 the project is inside a .ldgr/', (w) => relocate(w, join(w.base, 'outer', '.ldgr', 'play', 'app')),
    { U: refusedAs(U, R8, READ_ON), I: IN_LEDGER, H: null, D: null }),
  // ----- the ledger
  unreadable('47a a half line', (w) => appendFileSync(ledger(w), '{"kind":'), false),
  unreadable('47b the pin is lost', (w) => unlinkSync(`${ledger(w)}.head`), true),
  unreadable('47c the pin is one line behind', async (w) => {
    const r = await w.ldgr(['note', w.started.task, 'cut off', '--who', 'zed'], { file: at(w, '.ledger', 'ldgr.mjs'), env: { NODE_OPTIONS: PRELOAD, LDGR_STOP: 'pin' } });
    assert.equal(r.signal, 'SIGKILL', r.out);
  }, false),
  unreadable('47d the last line is edited', (w) => writeFileSync(ledger(w), text(ledger(w)).replace(/"kind":([^\n]*\n)$/, '"kind": $1')), true),
  old('48 a waiting task\'s proof is a file in .ledger/', async (w) => {
    const file = at(w, '.ledger', 'ldgr.mjs');
    okay(await w.ldgr(['task', 'Two', '--accept', 'ok', '--step', 'a'], { file }));
    w.waiting = lastTask(ledger(w));
    w.wrote = true;
    writeFileSync(at(w, '.ledger', 'proof.txt'), 'seen\n');
    for (const args of [['start', w.waiting], ['step', w.waiting, '1'], ['done', w.waiting, '--evidence', 'file:.ledger/proof.txt']]) okay(await w.ldgr([...args, '--who', 'pru'], { file }));
  }, {
    U: async (w) => {
      await M(w);
      okay(await w.ldgr(['verdict', w.waiting, '--result', 'pass', '--who', 'vera', '--evidence', 'file:.ledger/proof.txt']));
      w.grew = true;
    },
  }),
  // ----- where it is typed
  old('49 typed inside .ledger/', (w) => { w.typed = { cwd: at(w, '.ledger') }; w.upgrade = ['upgrade']; }, {
    U: moved({ then: async (w) => { okay(await w.ldgr(['go'], { cwd: at(w, '.ldgr') })); } }),
    // The card says R13 here. From inside a ledger's folder init names that folder, and is refused as it is today.
    I: IN_LEDGER,
    H: null, D: null,
  }),
  old('50 a deleted folder, the project named whole', (w) => inGone(w, ['--project', w.root]), {
    // The hooks now run the installed program, which needs no folder to be in: its report is taken from a deleted one too.
    U: moved({ again: ['G', 'D'], then: rep }),
    // Before the move the hooks run the old copy, which cannot start from a deleted folder: the card says it reports here.
    H: quiet, D: null,
  }),
  nowhere('no --project', []),
  nowhere('a relative --project', ['--project', join('..', 'my app')]),
];

// ---------- cases outside the table ----------

/** A command started while somebody else holds the lock, and seen to be waiting for it. */
async function waiting(w, args) {
  holdLock(w);
  const seen = join(w.base, 'seen');
  const done = w.ldgr(args, { env: { NODE_OPTIONS: PRELOAD, LDGR_SEEN: seen, LDGR_LOCK_WAIT_MS: '20000' } });
  let ended = null;
  done.then((r) => { ended = r; });
  while (!existsSync(seen) && !ended) await new Promise((r) => { setTimeout(r, 20); });
  assert.ok(!ended, `it did not wait: ${ended?.out}`);
  return { done };
}

const OUTSIDE = {
  async 'a writer that waits while the folder moves writes nothing'() {
    const w = await copyOf('old'), before = ledgers(w.base);
    const { done } = await waiting(w, ['note', 'T1', 'late', '--who', 'zed']);
    movedByHand(w);
    const r = await done;
    assert.equal(r.code, 1, r.out);
    assert.equal(r.stdout, R12);
    assert.ok(!there(at(w, '.ledger')), 'no .ledger/ is made again');
    assert.deepEqual(ledgers(w.base), before);
  },
  async 'a second upgrade that waits writes nothing, and typed again finds it moved'() {
    const w = await copyOf('old'), before = ledgers(w.base);
    const { done } = await waiting(w, ['upgrade', '--project', w.root]);
    // What the first upgrade did while this one waited.
    unlinkSync(at(w, '.ledger', 'ldgr.mjs'));
    movedByHand(w);
    const r = await done;
    assert.equal(r.code, 1, r.out);
    assert.equal(r.stdout, R12);
    assert.ok(!there(at(w, '.ledger')));
    unlinkSync(at(w, '.ldgr', 'ledger.jsonl.lock'));
    await B(w);
    assert.deepEqual(ledgers(w.base), before);
  },
  ...Object.fromEntries([['hooks', '13'], ['kit', '14'], ['renamed', '15'], ['copy', '16']].map(([point, n]) => [`half way as row ${n}, claude on and module on add no second set of hooks`, async () => {
    const w = await copyOf('old');
    await stop[point](w);
    for (const args of [['claude', 'on'], ['module', 'on', 'journey', '--who', 'owner']]) okay(await w.ldgr([...args, '--project', w.root]));
    for (const event of ['PostToolUse', 'PostToolUseFailure', 'SubagentStop', 'Stop', 'SessionEnd']) assert.equal(hooks(w, event).length, 1, `${event}: ${hooks(w, event).join('\n')}`);
    assert.equal(hooks(w, 'PreToolUse').length, 2);
  }])),
  async 'moved and not committed, a lost pin is adopted against the committed copy'() {
    for (const cut of [false, true]) {
      const w = await copyOf('old');
      repository(w);
      await moved({ lines: [...KIT_LINES, REMOVED, ...G1], again: [] })(w);
      const file = at(w, '.ldgr', 'ledger.jsonl');
      unlinkSync(`${file}.head`);
      if (cut) writeFileSync(file, text(file).replace(/[^\n]*\n$/, ''));
      const r = await w.ldgr(['pin-head', '--adopt', '--project', w.root]);
      if (cut) { assert.equal(r.code, 1, r.out); assert.match(r.out, /history was rewritten/); } else { okay(r); assert.match(r.out, /they continue the copy committed in git/); }
    }
  },
  async 'the way back: moved back by hand, everything works, and upgrade moves it again'() {
    const w = await copyOf('old'), before = ledgers(w.base);
    await moved({ again: [] })(w);
    okay(await w.sh(`mv ${q(at(w, '.ldgr'))} ${q(at(w, '.ledger'))}`));
    for (const command of ['go', 'check']) okay(await w.ldgr([command, '--project', w.root]));
    await rep(w);
    await blk(w);
    await moved({ lines: [], again: ['G', 'D'] })(w);
    assert.deepEqual(ledgers(w.base), before);
  },
  async 'a copy that cannot be removed: what is left is said, and upgrade again finishes'() {
    const w = await copyOf('old'), before = ledgers(w.base);
    const r = await U(w, { env: { NODE_OPTIONS: PRELOAD, LDGR_REFUSE: 'copy' } });
    assert.equal(r.code, 1, r.out);
    assert.match(r.out, /\.ldgr\/ldgr\.mjs/);
    assert.ok(!there(at(w, '.ledger')) && existsSync(at(w, '.ldgr', 'ldgr.mjs')), 'it moved, and the copy is left');
    assert.deepEqual(ledgers(w.base), before);
    await F()(w);
  },
  async 'a rename the system refuses leaves the ledger where it was, and all of it working'() {
    const w = await copyOf('old'), before = ledgers(w.base);
    const r = await U(w, { env: { NODE_OPTIONS: PRELOAD, LDGR_REFUSE: 'rename' } });
    assert.equal(r.code, 1, r.out);
    assert.equal(r.stdout, `refused: ${at(w, '.ledger')} could not be moved (EBUSY); it is where it was\n  fix: it is read as it is through 3.x\n`);
    assert.ok(there(at(w, '.ledger')) && !there(at(w, '.ldgr')));
    assert.ok(!there(at(w, '.ledger', 'ledger.jsonl.lock')), 'no lock is left');
    assert.deepEqual(ledgers(w.base), before);
    await ok(w); await rep(w); await blk(w);
    await moved({ lines: [REMOVED], again: ['G', 'D'] })(w);
  },
  async 'init from a deleted folder, the new project named whole, goes through and says where it is'() {
    const w = await copyOf('nothing');
    const r = okay(await w.ldgr(['init', '--yes', '--project', w.root], { gone: true }));
    assert.ok(r.stdout.includes(`cd ${q(w.root)}`) && existsSync(at(w, '.ldgr', 'ledger.jsonl')), r.out);
  },
  async 'a change made to the settings while upgrade waits for the lock is kept'() {
    const w = await copyOf('old');
    const { done } = await waiting(w, ['upgrade', '--project', w.root]);
    const mine = { allow: ['Bash(ls)'] };
    writeFileSync(settingsFile(w), `${JSON.stringify({ ...settings(w), permissions: mine }, null, 2)}\n`);
    unlinkSync(at(w, '.ledger', 'ledger.jsonl.lock'));
    const r = okay(await done);
    assert.deepEqual(settings(w).permissions, mine, r.out);
    assert.ok(!reports(w, 'Stop')[0].includes('.ledger/'), r.out);
  },
  async 'R2 with none installed: its fix typed, the move goes through'() {
    const w = await copyOf('old');
    noProgram(w);
    const r = await refusedAs(U, R2_GONE, R2_FIX)(w);
    okay(await w.sh(printed(r, 'in your own terminal: '), { env: { NODE_OPTIONS: TTY } }));
    w.tool = undefined;
    await M(w);
  },
};

// ---------- git treats every file at its new path as it did at the old one, or nothing is changed ----------

const inTop = (w, path) => join(w.repo ?? w.root, path);
const addRule = (file, line) => { mkdirSync(dirname(file), { recursive: true }); appendFileSync(file, `${existsSync(file) && !/(^|\n)$/.test(text(file)) ? '\n' : ''}${line}\n`); };
const AGAIN = (w) => `node ${q(w.home)} upgrade --project ${q(w.root)}`;
const BY_HAND = 'settle it by hand, so that git treats both names alike';
const ONCE = ' once your rules for .ledger/ are said again for .ldgr/';
/** What a refusal over git says to add, exactly as printed: [file, lines] for each file. */
function toAdd(out) {
  const lines = out.split('\n');
  return lines.flatMap((l, i) => {
    const m = /^ {2}(?:fix: add|and) (?:this line|these (\d+) lines) at the end of (.*):$/.exec(l);
    return m ? [[m[2], lines.slice(i + 1, i + 1 + Number(m[1] ?? 1))]] : [];
  });
}
const typeIn = (add) => { for (const [to, words] of add) for (const line of words) addRule(to, line); };
const fixOf = (add) => add.map(([to, words], i) => `${i ? '  and' : '  fix: add'} ${words.length > 1 ? `these ${words.length} lines` : 'this line'} at the end of ${to}:\n${words.join('\n')}`).join('\n');
/** `upgrade` refused over git: these words and nothing changed. */
async function refusedOver(w, { file, why, once = '', fix, way = U }) {
  const before = snapshot(w.base), r = await way(w);
  assert.equal(r.stdout, `refused: git would treat .ldgr/${file} differently from .ledger/${file}${once} (${why}); nothing was changed\n${fix}\n  then: ${AGAIN(w)}\n`, r.out);
  assert.equal(r.code, 1);
  assert.deepEqual(snapshot(w.base), before, 'nothing was changed');
  return r;
}
const decides = (w, rule, source, line, path) => `the rule "${rule}" at ${source.startsWith('/') ? source : inTop(w, source)} line ${line} decides ${path}`;
/** Refused with lines to add, then each added where it says. */
async function refusedThenTyped(w, { file, rule, source, line, only, add, attrs, way }) {
  const full = add.map(([to, words]) => [to.startsWith('/') ? to : inTop(w, to), words.split('\n')]);
  const why = `${attrs ? `their attributes differ (${attrs}): ` : ''}${decides(w, rule, source, line, `${only}/${file}`)}`;
  await refusedOver(w, { file, why, fix: fixOf(full), way });
  typeIn(full);
}
const byHand = (w, how) => refusedOver(w, { ...how, fix: `  fix: ${BY_HAND}` });
/** What the words after a move say to commit by hand. */
const alsoBy = (files) => `also commit, by hand and after a look, what held changes of your own before upgrade: ${files}`;
/** Everything git says of each file of a folder, and of some files outside it: ignored or not, and its attributes. Git itself, asked in
 *  the project, so that the program's own reading of it is not believed. */
function treatment(w, folder, outside = []) {
  const inside = filesUnder(at(w, folder)).filter((f) => !/lock|now\.json|^ldgr\.mjs$/.test(f));
  const paths = [...inside.map((f) => `${folder}/${f}`), ...outside];
  const git = (args) => String(spawnSync('git', ['-C', w.root, ...args, '-z', '--stdin'], { env: w.env, input: paths.map((p) => `${p}\0`).join(''), encoding: 'utf8' }).stdout).split('\0');
  const ignored = new Set(git(['check-ignore', '--no-index'])), attrs = git(['check-attr', '-a']);
  const of = (path) => [ignored.has(path) ? 'ignored' : 'seen',
    ...attrs.flatMap((a, i) => (i % 3 === 0 && a === path ? [`${attrs[i + 1]}=${attrs[i + 2]}`] : [])).sort()].join(' ');
  return Object.fromEntries([...inside.map((f) => [f, of(`${folder}/${f}`)]), ...outside.map((f) => [f, of(f)])]);
}
/** `upgrade` moves it; the line it prints, if any, is let through by the guard and works as typed. */
async function typedMove(w) {
  const r = okay(await U(w));
  const command = r.stdout.split('\n').find((l) => l.startsWith('  cd '))?.trim();
  if (command) {
    const [guard] = hooks(w, 'PreToolUse').filter((c) => c.includes('guard.mjs'));
    okay(await w.sh(guard, { env: { CLAUDE_PROJECT_DIR: w.root }, input: JSON.stringify({ tool_name: 'Bash', tool_input: { command }, cwd: w.root }) }));
    okay(await w.sh(command));
  }
  return { r, command };
}
const listed = (w, ...args) => w.git(...args).split('\n').filter(Boolean).sort();
/** What git holds of the two folders, in the index and in the last commit, each as the path inside the folder. */
const heldIn = (w, folder) => listed(w, '-C', w.root, 'ls-files', '--', folder).map((f) => f.slice(folder.length + 1));
const committed = (w, folder) => listed(w, '-C', w.root, 'ls-tree', '-r', '--name-only', 'HEAD', '--', folder).map((f) => f.slice(folder.length + 1));
const ignoredNow = (w, path) => spawnSync('git', ['-C', w.root, 'check-ignore', '-q', path], { env: w.env }).status === 0;

/** A committed project with a private file in .ledger/ that a rule keeps out of git. */
async function secret({ sub = false, to = '.gitignore', rule = '.ledger/token.env', global: everywhere = false } = {}) {
  const w = await copyOf('old');
  put(at(w, '.ledger', 'token.env'), 'TOKEN=abc\n');
  repository(w, { sub, commit: false });
  const file = everywhere ? join(w.user, '.config', 'git', 'ignore') : inTop(w, to);
  addRule(file, rule);
  w.git('add', '-A');
  w.git('commit', '-qm', 'as it was');
  return { w, file };
}
async function neverHeld(w, path = '.ldgr/token.env') {
  assert.ok(existsSync(at(w, path)) && ignoredNow(w, path), `${path} is there, and ignored`);
  assert.equal(w.git('log', '--all', '--format=%H', '--', path), '', `${path} was never committed`);
}
const named = [
  ['the root .gitignore', {}, '.gitignore', 2, '.ledger/token.env', '.ldgr/token.env'],
  ['.git/info/exclude', { to: '.git/info/exclude' }, null, null, '.ledger/token.env', '.ldgr/token.env'],
  ['the user\'s own ignore file', { global: true }, null, 1, '.ledger/token.env', '.ldgr/token.env'],
  ['a .gitignore above a project in a subfolder', { sub: true, rule: 'sub/.ledger/token.env' }, '.gitignore', 2, 'sub/.ledger/token.env', 'sub/.ldgr/token.env'],
  ['a .gitignore beside a project in a subfolder', { sub: true, to: 'sub/.gitignore' }, 'sub/.gitignore', 1, '.ledger/token.env', '.ldgr/token.env'],
  ['a pattern', { rule: '/.ledger/*.env' }, '.gitignore', 2, '/.ledger/*.env', '/.ldgr/*.env'],
];
const GIT = Object.fromEntries(named.map(([name, how, , n, rule, add]) => [`F1 a private file kept out by ${name}: refused, then its line typed`, async () => {
  const { w, file } = await secret(how);
  const line = n ?? text(file).split('\n').indexOf(rule) + 1;
  await refusedThenTyped(w, { file: 'token.env', rule, source: file, line, only: '.ledger', add: [[file, add]] });
  const { command } = await typedMove(w);
  assert.ok(command, 'git held the ledger, so there is a line to commit');
  await neverHeld(w);
}]));

Object.assign(GIT, {
  async 'F1 a rule in a .gitignore inside .ledger/ moves along, and nothing is refused'() {
    const w = await copyOf('old');
    put(at(w, '.ledger', 'token.env'), 'TOKEN=abc\n');
    put(at(w, '.ledger', 'keep.env'), 'shared\n');
    addRule(at(w, '.ledger', '.gitignore'), 'token.env\n!keep.env');
    repository(w, { commit: false });
    addRule(at(w, '.gitignore'), '*.env');
    w.git('add', '-A');
    w.git('commit', '-qm', 'as it was');
    await typedMove(w);
    await neverHeld(w);
    assert.ok(committed(w, '.ldgr').includes('keep.env'), 'what was shared still is');
  },
  async 'F1 moved by hand, the same rule is judged before the move is finished'() {
    const { w, file } = await secret();
    movedByHand(w);
    await refusedThenTyped(w, { file: 'token.env', rule: '.ledger/token.env', source: file, line: 2, only: '.ledger', add: [[file, '.ldgr/token.env']] });
    await typedMove(w);
    await neverHeld(w);
  },
  async 'F2 the ledger ignored by name, the rest committed: refused, then nothing leaves git'() {
    const w = await copyOf('old');
    repository(w, { commit: false });
    addRule(at(w, '.gitignore'), '.ledger/ledger.jsonl*');
    w.git('add', '-A');
    w.git('commit', '-qm', 'as it was');
    const held = heldIn(w, '.ledger').filter((f) => f !== 'ldgr.mjs');
    assert.ok(held.includes('config.yaml') && !held.includes('ledger.jsonl'));
    await refusedThenTyped(w, { file: 'ledger.jsonl', rule: '.ledger/ledger.jsonl*', source: '.gitignore', line: 2, only: '.ledger', add: [['.gitignore', '.ldgr/ledger.jsonl*']] });
    const { r } = await typedMove(w);
    assert.match(r.stdout, /^git holds files of \.ledger\/ until you commit the move:$/m);
    assert.doesNotMatch(r.stdout, /git ignored \.ledger\//);
    assert.deepEqual(committed(w, '.ldgr'), held);
    assert.deepEqual(committed(w, '.ledger'), []);
    await neverHeld(w, '.ldgr/ledger.jsonl');
  },
  async 'F2 the folder ignored but the rules added by force: they stay in git'() {
    const w = await copyOf('old');
    repository(w, { ignore: true, commit: false });
    w.git('add', '-A');
    w.git('add', '-f', '.ledger/config.yaml', '.ledger/contract');
    w.git('commit', '-qm', 'as it was');
    const held = heldIn(w, '.ledger');
    const { command } = await typedMove(w);
    assert.match(command, / && git add -f /);
    assert.deepEqual(committed(w, '.ldgr'), held);
    assert.equal(w.git('status', '--porcelain', '--untracked-files=all'), '', 'the tree is clean');
    await neverHeld(w, '.ldgr/ledger.jsonl');
  },
  async 'F2 a file added by force past a rule for its kind stays in git'() {
    const w = await copyOf('old');
    put(at(w, '.ledger', 'run.log'), 'kept on purpose\n');
    repository(w, { commit: false });
    addRule(at(w, '.gitignore'), '*.log');
    w.git('add', '-A');
    w.git('add', '-f', '.ledger/run.log');
    w.git('commit', '-qm', 'as it was');
    await typedMove(w);
    assert.ok(committed(w, '.ldgr').includes('run.log'));
  },
  async 'F3 an attribute rule on .ledger/: refused, then the filter still works'() {
    const w = await copyOf('old');
    repository(w, { commit: false });
    w.git('config', 'filter.enc.clean', 'base64');
    w.git('config', 'filter.enc.smudge', 'base64 -d');
    put(at(w, '.gitattributes'), '.ledger/** filter=enc\n');
    w.git('add', '-A');
    w.git('commit', '-qm', 'as it was');
    await refusedThenTyped(w, { file: 'ledger.jsonl', rule: '.ledger/** filter=enc', source: '.gitattributes', line: 1, only: '.ledger', add: [['.gitattributes', '.ldgr/** filter=enc']], attrs: 'filter' });
    const { r } = await typedMove(w);
    assert.ok(r.stdout.includes(alsoBy('.gitattributes')), r.out);
    assert.doesNotMatch(w.git('show', 'HEAD:.ldgr/ledger.jsonl'), /"kind"/, 'it is not stored in the clear');
    assert.equal(w.git('status', '--porcelain', '--untracked-files=all'), ' M .gitattributes\n', 'all but the line they added');
  },
  ...Object.fromEntries([
    ['in .git/info/attributes', '.git/info/attributes', '.ledger/ledger.jsonl merge=union', '.ldgr/ledger.jsonl merge=union'],
    ['by a macro', '.gitattributes', '[attr]secret filter=enc diff=enc\n.ledger/*.yaml secret', '.ldgr/*.yaml secret'],
    ['that takes an attribute away', '.gitattributes', '* diff\n.ledger/* -diff', '.ldgr/* -diff'],
  ].map(([name, to, rules, add]) => [`F3 an attribute ${name}: refused, then its line typed`, async () => {
    const w = await copyOf('old');
    repository(w, { commit: false });
    addRule(at(w, to), rules);
    const before = snapshot(w.base), r = await U(w);
    assert.equal(r.code, 1, r.out);
    assert.match(r.stdout, new RegExp(`\\(their attributes differ \\([^)]+\\): the rule "${escaped(rules.split('\n').at(-1))}" at ${escaped(at(w, to))} line ${rules.split('\n').length} decides \\.ledger/`), r.out);
    assert.deepEqual(toAdd(r.stdout), [[at(w, to), [add]]], r.out);
    assert.deepEqual(snapshot(w.base), before, 'nothing was changed');
    typeIn(toAdd(r.stdout));
    await typedMove(w);
  }])),
  async 'two rules at once: both lines are printed, and one typing of upgrade after them moves it'() {
    const { w, file } = await secret();
    addRule(at(w, '.gitattributes'), '.ledger/*.yaml -diff');
    w.git('add', '-A');
    w.git('commit', '-qm', 'and an attribute');
    const before = snapshot(w.base), r = await U(w);
    assert.equal(r.code, 1, r.out);
    const add = [[file, ['.ldgr/token.env']], [at(w, '.gitattributes'), ['.ldgr/*.yaml -diff']]];
    assert.ok(r.stdout.includes(`; nothing was changed\n${fixOf(add)}\n  then: ${AGAIN(w)}\n`), r.out);
    assert.deepEqual(snapshot(w.base), before, 'nothing was changed');
    typeIn(add);
    await typedMove(w);
    await neverHeld(w);
  },
  async 'F3 an attribute rule that reaches both paths is no reason to stop'() {
    const w = await copyOf('old');
    repository(w, { commit: false });
    put(at(w, '.gitattributes'), '* text=auto\n*.jsonl merge=union\n');
    w.git('add', '-A');
    w.git('commit', '-qm', 'as it was');
    await typedMove(w);
  },
  async 'upgrade takes back its own ignore line when git has come to hold the old folder'() {
    const w = await copyOf('old');
    repository(w);
    addRule(at(w, '.git', 'info', 'exclude'), '/.ldgr/');
    const { r } = await typedMove(w);
    assert.match(r.stdout, /^took \/\.ldgr\/ out of .*info\/exclude: /m);
    assert.ok(committed(w, '.ldgr').includes('ledger.jsonl'));
  },
  async 'files with odd names are judged and committed like any other'() {
    const w = await copyOf('old');
    const names = [':colon', '[x] *.md', '-dash', 'é "q".md', '!bang', '#hash'];
    for (const name of names) put(at(w, '.ledger', 'cards', name), `${name}\n`);
    repository(w);
    put(at(w, '.ledger', 'cards', ':(mine) *'), 'never added\n');
    await typedMove(w);
    const held = committed(w, '.ldgr');
    assert.ok(!held.includes('cards/:(mine) *'), String(held));
    assert.deepEqual(heldIn(w, '.ldgr'), held);
    assert.equal(w.git('status', '--porcelain', '--untracked-files=all').trim().split('\n').length, 1, 'only theirs is left');
  },
  async 'a committed link called .ledger: the line works'() {
    const w = await copyOf('old');
    await linkedAway(w);
    repository(w);
    const { command } = await typedMove(w);
    assert.ok(command);
    assert.deepEqual(listed(w, '-C', w.root, 'ls-tree', '--name-only', 'HEAD', '--', '.ledger', '.ldgr'), ['.ldgr']);
  },
  async 'a large folder is judged in one go'() {
    const w = await copyOf('old');
    for (let i = 0; i < 3000; i++) put(at(w, '.ledger', 'cards', `${String(i).padStart(4, '0')}-${'x'.repeat(200)}.md`), `${i}\n`);
    repository(w);
    const started = Date.now();
    await typedMove(w);
    assert.ok(Date.now() - started < 25000, `${Date.now() - started} ms`);
    assert.equal(w.git('status', '--porcelain', '--untracked-files=all'), '');
  },

  // ---------- F4: the line it prints works as typed, and adds nothing git did not hold ----------

  async 'F4 added and never committed: the line works'() {
    const w = await copyOf('old');
    repository(w, { commit: false });
    w.git('add', '-A');
    const held = heldIn(w, '.ledger').filter((f) => f !== 'ldgr.mjs');
    assert.ok((await typedMove(w)).command);
    assert.deepEqual(committed(w, '.ldgr'), held);
  },
  async 'F4 added on top of earlier commits, never committed itself: the line works'() {
    const w = await copyOf('old');
    repository(w, { commit: false });
    w.git('add', '.gitignore');
    w.git('commit', '-qm', 'the rest');
    w.git('add', '-A');
    const held = heldIn(w, '.ledger').filter((f) => f !== 'ldgr.mjs');
    await typedMove(w);
    assert.deepEqual(committed(w, '.ldgr'), held);
  },
  async 'F4 partly staged: what git does not hold stays out, and is said'() {
    const w = await copyOf('old');
    repository(w, { commit: false });
    w.git('add', '.gitignore', '.claude', '.ledger/config.yaml', '.ledger/contract');
    const held = heldIn(w, '.ledger');
    const { r, command } = await typedMove(w);
    assert.ok(command);
    assert.match(r.stdout, /^left out of that line, as git did not hold them: .*\.ldgr\/ledger\.jsonl/m);
    assert.match(r.stdout, /^git holds files of \.ledger\/ /m);
    assert.deepEqual(committed(w, '.ldgr'), held);
    assert.deepEqual(heldIn(w, '.ldgr'), held);
  },
  async 'F4 committed, with a file of theirs that was never added: it stays out, and is said'() {
    const w = await copyOf('old');
    repository(w);
    put(at(w, '.ledger', 'my notes.txt'), 'mine\n');
    put(at(w, '.ledger', 'drafts', 'a b.md'), 'mine\n');
    const held = heldIn(w, '.ledger').filter((f) => f !== 'ldgr.mjs');
    const { r } = await typedMove(w);
    assert.match(r.stdout, /^left out of that line, as git did not hold them: \.ldgr\/drafts, \.ldgr\/my notes\.txt$/m);
    assert.deepEqual(committed(w, '.ldgr'), held);
    assert.deepEqual(heldIn(w, '.ldgr'), held);
  },
  async 'F4 committed, then changed and partly staged again: the line works'() {
    const w = await copyOf('old');
    repository(w);
    put(at(w, '.ledger', 'cards', 'a.md'), 'one\n');
    w.git('add', '.ledger/cards/a.md');
    appendFileSync(at(w, '.ledger', 'cards', 'a.md'), 'two\n');
    await typedMove(w);
    assert.equal(w.git('show', 'HEAD:.ldgr/cards/a.md'), 'one\ntwo\n');
    assert.equal(w.git('status', '--porcelain', '--untracked-files=all'), '');
  },
  async 'F4 moved by hand and added, not yet committed: the line works'() {
    const w = await copyOf('old');
    repository(w);
    movedByHand(w);
    w.git('add', '-A', '.ledger', '.ldgr');
    await typedMove(w);
    assert.deepEqual(committed(w, '.ledger'), []);
    assert.ok(committed(w, '.ldgr').includes('ledger.jsonl'));
  },
  async 'F4 moved by hand and added, all of it by force, no kit in git: the line adds nothing else'() {
    const w = await copyOf('old');
    repository(w, { commit: false });
    addRule(at(w, '.gitignore'), '.ledger/\n.claude/');
    w.git('add', '-A');
    w.git('add', '-f', '.ledger/config.yaml');
    w.git('commit', '-qm', 'as it was');
    movedByHand(w);
    w.git('add', '-f', '.ldgr/config.yaml');
    w.git('add', '-A', '.ledger');
    put(at(w, 'secret.txt'), 'TOKEN=abc\n');
    const { command } = await typedMove(w);
    assert.doesNotMatch(command, /git add -A +&&/);
    assert.deepEqual(committed(w, '.ldgr'), ['config.yaml']);
    assert.equal(w.git('log', '--all', '--format=%H', '--', 'secret.txt'), '', 'nothing else was added');
  },
  async 'F1 a rule that names neither folder: by hand'() {
    const { w, file } = await secret({ rule: '.led*/token.env' });
    await byHand(w, { file: 'token.env', why: decides(w, '.led*/token.env', file, 2, '.ledger/token.env') });
    addRule(file, '.ldgr/token.env');
    await typedMove(w);
    await neverHeld(w);
  },
  async 'F3 an attribute rule that names neither folder: by hand'() {
    const w = await copyOf('old');
    repository(w, { commit: false });
    put(at(w, '.gitattributes'), '/.led*/*.jsonl merge=union\n');
    await byHand(w, { file: 'ledger.jsonl', why: `their attributes differ (merge): ${decides(w, '/.led*/*.jsonl merge=union', '.gitattributes', 1, '.ledger/ledger.jsonl')}` });
    addRule(at(w, '.gitattributes'), '/.ldgr/ledger.jsonl merge=union');
    await typedMove(w);
  },
  async 'a git worktree as the project is judged the same way'() {
    const w = await copyOf('old');
    const main = join(w.base, 'main');
    mkdirSync(main);
    const git = (...args) => w.git('-C', main, ...args);
    git('init', '-q');
    git('commit', '-qm', 'first', '--allow-empty');
    const tree = join(w.base, 'tree');
    git('worktree', 'add', '-q', tree);
    for (const name of ['.ledger', '.claude']) renameSync(join(w.root, name), join(tree, name));
    w.root = tree;
    addRule(join(main, '.git', 'info', 'exclude'), '.ledger/ledger.jsonl*');
    w.git('add', '-A');
    w.git('commit', '-qm', 'as it was');
    const r = await U(w);
    assert.equal(r.code, 1, r.out);
    assert.deepEqual(toAdd(r.stdout), [[realpathSync(join(main, '.git', 'info', 'exclude')), ['.ldgr/ledger.jsonl*']]], r.out);
    typeIn(toAdd(r.stdout));
    await typedMove(w);
    await neverHeld(w, '.ldgr/ledger.jsonl');
  },
  async 'F4 nothing of it in git: no line to commit'() {
    const w = await copyOf('old');
    repository(w, { commit: false });
    w.git('add', '.gitignore');
    w.git('commit', '-qm', 'the rest');
    assert.equal((await typedMove(w)).command, undefined);
    assert.deepEqual(heldIn(w, '.ldgr'), []);
  },

  // ---------- F6, F7 and the way back ----------

  ...Object.fromEntries([['a copy too old for .ldgr/ behind a linked .ledger', linkedAway, '// ldgr 2.0.0\n'], ['a copy that is not ours', null, '// mine\n']]
    .map(([name, link, body]) => [`F6 ${name}: what claude on writes afterwards names a program that works`, async () => {
      const w = await copyOf('old');
      await link?.(w);
      writeFileSync(at(w, '.ledger', 'ldgr.mjs'), body);
      okay(await U(w));
      unlinkSync(skillFile(w));
      const on = okay(await w.ldgr(['claude', 'on', '--project', w.root]));
      okay(await w.ldgr(['module', 'on', 'journey', '--who', 'owner', '--project', w.root]));
      const go = okay(await w.ldgr(['go', '--project', w.root]));
      for (const written of [text(skillFile(w)), on.stdout, go.stdout]) assert.doesNotMatch(written, /(node |CLAUDE_PROJECT_DIR\/)['"]?\.ldgr\/ldgr\.mjs/);
      assert.ok(text(skillFile(w)).includes('`node ~/.ldgr/ldgr.mjs`'));
      okay(await w.sh('node ~/.ldgr/ldgr.mjs go'));
    }])),
  ...Object.fromEntries([['removed just before this one removes it', 'gone'], ['removed just before this one reads it', 'vanished']]
    .map(([name, how]) => [`F7 the copy ${name}: no failure`, async () => {
      const w = await copyOf('old');
      movedByHand(w);
      const r = okay(await U(w, { env: { NODE_OPTIONS: PRELOAD, LDGR_REFUSE: how } }));
      assert.doesNotMatch(r.out, /could not be removed|not a copy/);
      assert.ok(!there(at(w, '.ldgr', 'ldgr.mjs')));
    }])),
  async 'F7 the folder moved while this one read it: it says so, and nothing more'() {
    const w = await copyOf('old'), before = ledgers(w.base);
    const r = await U(w, { env: { NODE_OPTIONS: PRELOAD, LDGR_REFUSE: 'away' } });
    assert.equal(r.code, 1, r.out);
    assert.equal(r.stdout, R12);
    assert.deepEqual(ledgers(w.base), before);
    await F({ lines: [...KIT_LINES, REMOVED] })(w);
  },
  async 'the way back: the line said for the program works'() {
    const w = await copyOf('old');
    const r = okay(await U(w));
    okay(await w.sh(printed(r, 'to go back, a person types: ')));
    okay(await w.sh(printed(r, 'reads \\.ledger/ too: ')));
  },
});

// ---------- the fix is the user's own rules said again, tried before it is printed: one round, or it says by hand ----------

/** A committed project with these rules in the .gitignore at the top of the repo, or beside a project in a subfolder. */
async function ruled(rules, { sub = false } = {}) {
  const w = await copyOf('old');
  put(at(w, '.ledger', 'token.env'), 'TOKEN=abc\n');
  put(at(w, '.ledger', 'mine', 'notes.md'), 'mine\n');
  repository(w, { sub, commit: false });
  addRule(at(w, '.gitignore'), rules);
  w.git('add', '-A');
  w.git('commit', '-qm', 'as it was', '--allow-empty');
  return w;
}
/** Refused once, what it prints added, and typed again it moves: git then says of every file what it said before. */
async function oneRound(w, add) {
  const before = treatment(w, '.ledger'), first = await U(w);
  assert.equal(first.code, 1, first.out);
  assert.deepEqual(toAdd(first.stdout).map(([, words]) => words), add, first.out);
  typeIn(toAdd(first.stdout));
  await typedMove(w);
  const after = treatment(w, '.ldgr');
  assert.deepEqual(Object.fromEntries(Object.keys(before).map((f) => [f, after[f]])), before);
}
const KEPT_PARTS = [
  ['a folder ignored but for a part of it', '.ledger/*\n!.ledger/contract/', ['.ldgr/*', '!.ldgr/contract/']],
  ['every dot file ignored, the folder kept', '.*\n!.gitignore\n!.ledger/\n!.ledger/**', ['!.ldgr/', '!.ldgr/**']],
  ['a list of what is kept, the folder on it', '/*\n!/.ledger\n!/.gitignore', ['!/.ldgr']],
  ['two levels', '.ledger/*\n!.ledger/mine/', ['.ldgr/*', '!.ldgr/mine/']],
];
for (const [name, rules, add] of KEPT_PARTS) {
  for (const sub of [false, true]) GIT[`N1 ${name}${sub ? ', in a subfolder' : ''}: one round`] = async () => oneRound(await ruled(rules, { sub }), [add]);
}

Object.assign(GIT, {
  async 'N1 a later rule that does not name the folder decides: by hand'() {
    const w = await ruled('.ledger/*\n!*.yaml');
    await byHand(w, { file: 'config.yaml', once: ONCE, why: decides(w, '!*.yaml', '.gitignore', 3, '.ledger/config.yaml') });
  },
  async 'N1 only part of the rules said again already: nothing is guessed'() {
    const w = await ruled('.ledger/*\n!.ledger/contract/\n!.ldgr/contract/');
    const r = await U(w);
    assert.equal(r.code, 1, r.out);
    assert.ok(r.stdout.endsWith(`  fix: ${BY_HAND}\n  then: ${AGAIN(w)}\n`), r.out);
  },
  async 'N1 a rule already said for the new name is not printed again'() {
    await oneRound(await ruled('.ledger/token.env\n.ledger/mine/\n.ldgr/token.env'), [['.ldgr/mine/']]);
  },
  async 'N1 both rules already there: it moves at once'() {
    const w = await ruled('.ledger/token.env\n.ldgr/token.env');
    await typedMove(w);
    await neverHeld(w);
  },
  async 'N1 many rules: the count, and every one, in their order, without the comments'() {
    const rules = ['# about .ledger/', '.ledger/*', '!.ledger/contract/', '!.ledger/cards/', '.ledger/cards/*.tmp', '!.ledger/config.yaml', 'my.ledger-notes'];
    const w = await ruled(rules.join('\n'));
    await oneRound(w, [rules.slice(1, 6).map((r) => r.replace('.ledger', '.ldgr'))]);
  },
  async 'a relative core.excludesFile is read as git reads it'() {
    for (const sub of [false, true]) {
      const w = await ruled('nothing', { sub });
      put(inTop(w, 'my-ignore'), `${sub ? 'sub/' : ''}.ledger/token.env\n`);
      w.git('config', 'core.excludesFile', 'my-ignore');
      await refusedThenTyped(w, { file: 'token.env', rule: `${sub ? 'sub/' : ''}.ledger/token.env`, source: 'my-ignore', line: 1, only: '.ledger',
        add: [['my-ignore', `${sub ? 'sub/' : ''}.ldgr/token.env`]] });
      await typedMove(w);
      assert.match(treatment(w, '.ldgr')['token.env'], /^ignored/);
    }
  },
  async 'an absolute core.excludesFile gets the line'() {
    const w = await ruled('nothing'), file = join(w.base, 'ignore of mine');
    put(file, '.ledger/token.env\n');
    w.git('config', '--global', 'core.excludesFile', file);
    await oneRound(w, [['.ldgr/token.env']]);
    assert.equal(text(file), '.ledger/token.env\n.ldgr/token.env\n');
  },
  async 'one file that git reads twice is printed once'() {
    const w = await ruled('.ledger/token.env');
    w.git('config', 'core.excludesFile', '.gitignore');
    await oneRound(w, [['.ldgr/token.env']]);
  },
  async 'a relative core.attributesFile is read as git reads it'() {
    const w = await ruled('nothing');
    put(at(w, 'my-attributes'), '.ledger/*.yaml -diff\n');
    w.git('config', 'core.attributesFile', 'my-attributes');
    await oneRound(w, [['.ldgr/*.yaml -diff']]);
  },
  async 'rules read from a file inside .ledger/ would be lost: by hand'() {
    const w = await ruled('nothing');
    put(at(w, '.ledger', 'ignore-here'), '*.env\n');
    w.git('config', 'core.excludesFile', '.ledger/ignore-here');
    const before = snapshot(w.base), r = await U(w);
    assert.equal(r.code, 1, r.out);
    assert.equal(r.stdout, `refused: git reads rules from ${at(w, '.ledger', 'ignore-here')}, which would move with the folder; nothing was changed\n  fix: ${BY_HAND}\n  then: ${AGAIN(w)}\n`);
    assert.deepEqual(snapshot(w.base), before);
  },

  // ---------- the printed commit line holds no change of the user's own ----------

  ...Object.fromEntries([['changed', false], ['changed and staged in part', true]].map(([name, staged]) => [`N2 settings.json and .gitignore ${name} before upgrade: left out, and named`, async () => {
    const w = await copyOf('old');
    repository(w);
    const mine = () => { const all = settings(w); all.env = { TOKEN: 'abc' }; writeFileSync(settingsFile(w), `${JSON.stringify(all, null, 2)}\n`); };
    mine();
    addRule(at(w, '.gitignore'), '.ldgr/token.env\nmine-too');
    if (staged) { w.git('add', '.claude/settings.json'); appendFileSync(settingsFile(w), '\n'); }
    const was = w.git('show', 'HEAD:.gitignore');
    const { r, command } = await typedMove(w);
    assert.ok(r.stdout.includes(alsoBy('.claude/settings.json, .gitignore')), r.out);
    assert.doesNotMatch(command, /settings\.json|\.gitignore/);
    assert.doesNotMatch(w.git('show', 'HEAD:.claude/settings.json'), /TOKEN/);
    assert.equal(w.git('show', 'HEAD:.gitignore'), was);
    assert.match(w.git('show', 'HEAD:.claude/skills/ldgr/SKILL.md'), /~\/\.ldgr\/ldgr\.mjs/);
  }])),
  async 'N2 an edited guard that is put aside is not committed over'() {
    const w = await copyOf('old');
    repository(w);
    appendFileSync(guardFile(w), '// TOKEN=abc\n');
    oldGuard(w);
    appendFileSync(guardFile(w), '// TOKEN=abc\n');
    const { r, command } = await typedMove(w);
    assert.ok(r.stdout.includes(alsoBy('.claude/skills/ldgr/guard.mjs')), r.out);
    assert.doesNotMatch(command, /guard\.mjs/);
  },
  ...Object.fromEntries(['kit', 'hooks', 'renamed'].map((point) => [`N2 stopped at "${point}": what the stopped run changed is still its own, and is committed`, async () => {
    const w = await copyOf('old');
    if (point === 'hooks') oldGuard(w);
    repository(w);
    await stopped(w, point);
    const { r, command } = await typedMove(w);
    assert.match(command, /\.claude\/settings\.json/);
    assert.doesNotMatch(r.stdout, /changes of your own/);
    assert.equal(w.git('status', '--porcelain', '--untracked-files=all'), '', 'the tree is clean');
  }])),

  // ---------- N3: nothing is done while git is part way through something ----------

  ...Object.fromEntries([['merge', ['merge', 'side']], ['cherry-pick', ['cherry-pick', 'side']], ['rebase', ['rebase', 'side']], ['revert', ['revert', '--no-edit', 'HEAD~1']],
    ['cherry-pick', ['cherry-pick', 'side~1', 'side'], 'a row of cherry-picks, the first one committed'], ['conflict', ['stash', 'pop'], 'a stash that did not go back']]
    .map(([what, command, name = `a ${what}`]) => [`N3 ${name} under way: refused before anything`, async () => {
      const w = await copyOf('old');
      repository(w);
      const commit = (words) => { put(at(w, 'other.txt'), `${words}\n`); w.git('add', 'other.txt'); w.git('commit', '-qm', words); };
      const main = w.git('branch', '--show-current').trim();
      commit('one');
      w.git('checkout', '-qb', 'side');
      commit('two');
      commit('three');
      w.git('checkout', '-q', main);
      if (what === 'conflict') { put(at(w, 'other.txt'), 'kept aside\n'); w.git('stash', '-q'); }
      commit('four');
      const run = (args) => spawnSync('git', ['-C', w.root, ...args], { env: w.env, encoding: 'utf8' });
      assert.notEqual(run(command).status, 0, `${command.join(' ')} ran into nothing`);
      if (name.startsWith('a row')) { put(at(w, 'other.txt'), 'both\n'); w.git('add', 'other.txt'); w.git('commit', '-qm', 'resolved'); }
      const words = what === 'conflict' ? ['files in this repository are in conflict', 'resolve the conflicts'] : [`a ${what} is under way in this repository`, `finish or abort the ${what} first`];
      await refusedAs(U, () => escaped(`${words[0]}; nothing was changed`), () => escaped(`${words[1]}, then run upgrade again`))(w);
      if (what === 'conflict') w.git('checkout', '-f', 'HEAD', '--', 'other.txt');
      else w.git(command[0], '--abort');
      await typedMove(w);
    }])),

  // ---------- nothing is left in the temp folder ----------

  ...Object.fromEntries([['while git is asked', 'judging', 'ldgr-git-'], ['while its guard is asked', 'probe', 'ldgr-guard-']].map(([name, point, left]) => [`killed ${name}: the next run clears what was left`, async () => {
    const w = await copyOf('old');
    if (point === 'probe') { oldGuard(w); appendFileSync(guardFile(w), '// mine\n'); }
    repository(w);
    const temp = join(w.base, 'temp');
    mkdirSync(temp);
    w.env.TMPDIR = temp;
    await stopped(w, point);
    assert.ok(readdirSync(temp).some((f) => f.startsWith(left)), String(readdirSync(temp)));
    okay(await U(w));
    assert.deepEqual(readdirSync(temp), []);
  }])),
  async 'a run that fails over git leaves nothing in the temp folder'() {
    for (const [how, rules] of [['scratch', 'nothing'], [undefined, '.ledger/token.env'], [undefined, '.led*/token.env']]) {
      const w = await ruled(rules), temp = join(w.base, 'temp');
      mkdirSync(temp);
      const r = await U(w, { env: { TMPDIR: temp, ...(how ? { NODE_OPTIONS: PRELOAD, LDGR_REFUSE: how } : {}) } });
      assert.equal(r.code, 1, r.out);
      assert.ok(there(at(w, '.ledger')), 'nothing moved');
      assert.deepEqual(readdirSync(temp), []);
    }
  },

  // ---------- any rules at all ----------

  ...Object.fromEntries([1, 2, 3, 4].map((seed) => [`random rules ${seed}: one round or by hand, and no file is treated differently`, () => manyRules(seed, 40)])),
});

/** Numbers that come out the same for the same seed. */
function dice(seed) {
  let n = seed;
  const next = () => { n = (n + 0x6D2B79F5) | 0; let t = Math.imul(n ^ (n >>> 15), 1 | n); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const below = (k) => Math.floor(next() * k);
  return { below, chance: (p) => next() < p, pick: (list) => list[below(list.length)] };
}
const IGNORES = ['.ledger/', '.ledger', '/.ledger/', '.ledger/*', '/.ledger/*', '.ledger/**', '**/.ledger/cards/', '!.ledger/', '!.ledger/**', '!.ledger/contract/', '!.ledger/mine/',
  '.ledger/*.env', '!.ledger/mine/x.env', '.ledger/mine/*', '.ledger/ledger.jsonl*', '!.ledger/cards/*.md', '!/.ledger', '*.env', '*.log', '.*', '!.gitignore', '/*', '!/.gitignore',
  '!*.yaml', '*.yaml', '!*.md', '!*.env', 'contract/', 'mine', '.ldgr/', '.led*/mine/', '.led*/token.env', '*.ledger', 'my.ledger-old/'];
const ATTRIBUTES = ['.ledger/** filter=enc', '.ledger/*.yaml -diff', '.ledger/ledger.jsonl merge=union', '.ledger/cards/* text eol=lf', '.ledger/mine/** !filter', '.ledger/** -text',
  '* text=auto', '*.jsonl merge=union', '*.md diff=markdown', '.led*/*.env -text', '[attr]secret filter=enc diff=enc', '.ledger/*.env secret'];
/** Rules that saying the folder's rules again cannot answer: one that reaches it without naming it, or a later wide one. */
const HARD = ['.led*/token.env', '.led*/mine/', '.ldgr/*.log', '.ledger/*\n!*.yaml', '.ledger/**\n!*.md', '.ledger/*.env\n!x.env'];
const OUTSIDE_FILES = ['other.env', 'a.log', 'x.ledger', 'app/.ledgers/z', 'notes.md', 'my.ledger-old/a'];

/** One project with rules thrown at it, in every file git reads them from; then `upgrade`, and what it prints typed in. */
async function thrown(roll) {
  const sub = roll.chance(0.25), w = await copyOf('bare');
  for (const f of ['token.env', 'run.log', 'mine/x.env', 'mine/notes.md', 'cards/a.md', 'contract/c.md']) put(at(w, '.ledger', f), `${f}\n`);
  repository(w, { sub, commit: false });
  for (const f of OUTSIDE_FILES) put(at(w, f), 'x\n');
  const relativeTo = roll.chance(0.3);
  if (relativeTo) w.git('config', 'core.excludesFile', 'my-ignore');
  const places = [[inTop(w, '.gitignore'), 6, IGNORES], [inTop(w, '.git/info/exclude'), 1, IGNORES],
    [relativeTo ? inTop(w, 'my-ignore') : join(w.user, '.config', 'git', 'ignore'), 1, IGNORES], [at(w, '.gitignore'), sub ? 2 : 0, IGNORES],
    [at(w, '.ledger', '.gitignore'), 1, ['*.env', '!x.env', 'mine/', '!notes.md']],
    [inTop(w, '.gitattributes'), 2, ATTRIBUTES], [inTop(w, '.git/info/attributes'), 1, ATTRIBUTES], [join(w.user, '.config', 'git', 'attributes'), 1, ATTRIBUTES]];
  const wanted = roll.chance(0.7);
  for (const [file, most, pool] of places) {
    const lines = Array.from({ length: most && roll.chance(file.endsWith('.gitignore') ? 0.8 : 0.25) && (wanted || pool === IGNORES) ? 1 + roll.below(most) : 0 }, () => {
      const rule = roll.pick(pool);
      return sub && file === inTop(w, '.gitignore') && rule.includes('.ledger/') && roll.chance(0.6) ? rule.replace(/\/?\.ledger\//, (m) => `${m.startsWith('/') ? '/' : ''}sub/.ledger/`) : rule;
    });
    for (const line of lines) addRule(file, line);
  }
  if (roll.chance(0.4)) addRule(inTop(w, '.gitignore'), roll.pick(HARD));
  const state = roll.pick(['committed', 'committed', 'added', 'untracked']);
  if (state !== 'untracked') w.git('add', '-A');
  if (state === 'committed') w.git('commit', '-qm', 'as it was', '--allow-empty');
  return { w, rules: () => places.filter(([file]) => existsSync(file)).map(([file]) => `${file}:\n${text(file)}`).join('') };
}

async function oneThrow(roll) {
  const { w, rules } = await thrown(roll), before = treatment(w, '.ledger', OUTSIDE_FILES), told = () => `\n${rules()}`;
  let r = await U(w), ended = 'at once';
  if (r.code !== 0) {
    assert.match(r.stdout, /^refused: git would treat /, `${r.out}${told()}`);
    const by = r.stdout.includes(BY_HAND), add = toAdd(r.stdout);
    assert.equal(add.length === 0, by, `lines to add, or by hand: ${r.out}${told()}`);
    typeIn(add);
    r = await U(w);
    ended = by ? 'by hand' : 'one round';
    if (by) assert.ok(r.code === 1 && r.stdout.includes(BY_HAND) && there(at(w, '.ledger')), `${r.out}${told()}`);
    else assert.equal(r.code, 0, `one round was not enough: ${r.out}${told()}`);
  }
  if (r.code === 0) {
    const command = r.stdout.split('\n').find((l) => l.startsWith('  cd '))?.trim();
    if (command) okay(await w.sh(command));
    const after = treatment(w, '.ldgr', OUTSIDE_FILES);
    assert.deepEqual(Object.fromEntries(Object.keys(before).map((f) => [f, after[f]])), before, `a file is treated differently${told()}`);
  }
  return ended;
}

async function manyRules(seed, count) {
  const roll = dice(seed), seeds = Array.from({ length: count }, () => roll.below(2 ** 30)), ended = {};
  for (let i = 0; i < count; i += 6) {
    for (const how of await Promise.all(seeds.slice(i, i + 6).map((n) => oneThrow(dice(n)).catch((e) => { e.message = `throw ${n}: ${e.message}`; throw e; })))) ended[how] = (ended[how] ?? 0) + 1;
  }
  // The rules are only worth something if every end is met.
  assert.ok(['at once', 'one round', 'by hand'].every((how) => ended[how] >= 2), JSON.stringify(ended));
}

/** One way into one state, on a copy of its own. No ledger or pin changes, by the setting up or by the way, save where a row writes a
 *  line of its own (`wrote`) or a way does (`grew`). */
async function one({ from, set, ways }, way) {
  const w = await copyOf(from), start = ledgers(w.base);
  await set?.(w);
  const before = ledgers(w.base);
  if (!w.wrote && from !== 'nothing') assert.deepEqual(before, start, 'setting the state up changed no ledger');
  await ways[way](w);
  if (!w.grew) assert.deepEqual(ledgers(w.base), before, 'the ledger and its pin are the same bytes');
}

// ---------- AGENTS.md: after the move, no line LDGR itself wrote sends an agent to the old place ----------

const agents = (w) => at(w, 'AGENTS.md');
/** A file's bytes, one a character, so that nothing a person wrote is read as something else. */
const bytes = (file) => readFileSync(file, 'latin1');
const write = (file, data) => writeFileSync(file, data, 'latin1');
/** What 2.0.0's two lines become: written out here, so that the program's own list of them is not believed. */
const renamed = (was) => was.replace(/This project keeps its work in a ledger\. Where you read `ldgr`, run `node \.ledger\/ldgr\.mjs`[^\r\n]*/, () => pointer())
  .replace('Never edit `.ledger/ledger.jsonl`', 'Never edit `.ldgr/ledger.jsonl`');
const changedLine = (n, file = 'AGENTS.md') => `${file}: ${n} ${n === 1 ? 'line now names' : 'lines now name'} .ldgr/`;
const saidLines = (r) => r.stdout.split('\n');
const OFFER = 'In AGENTS.md, replace the line that starts "This project keeps its work in a ledger" with:';
/** The way back, typed as printed: no old AGENTS.md is offered, as the program it names is gone, and a cleared agent can do what it says. */
async function back(w, r) {
  assert.doesNotMatch(r.stdout, /checkout/);
  okay(await w.sh(printed(r, 'to go back, a person types: '), { cwd: w.base }));
  assert.ok(there(at(w, '.ledger')));
  const says = /run `(node [^`]+)`/.exec(bytes(agents(w)))[1];
  okay(await w.sh(`${says} check`, { cwd: w.dir }));
}
const KEEPS = /^AGENTS\.md keeps its new lines/m;

/** A 2.0.0 project, its AGENTS.md changed by `edit`, moved. Every other byte of the file is as it was. */
async function told(edit = (was) => was, { git = false, want = renamed } = {}) {
  const w = await copyOf('two');
  if (git) repository(w);
  write(agents(w), edit(bytes(agents(w))));
  const was = bytes(agents(w)), r = okay(await U(w));
  assert.equal(bytes(agents(w)), want(was), r.out);
  return { w, r, was };
}
const untouched = async (w, way) => {
  const before = [bytes(agents(w)), lstatSync(agents(w)).mode, lstatSync(agents(w)).isSymbolicLink()], r = await way(w);
  assert.deepEqual([bytes(agents(w)), lstatSync(agents(w)).mode, lstatSync(agents(w)).isSymbolicLink()], before, r.out);
  return r;
};
/** It could not be written, so it is said as before the change: the lines, and the line to paste. */
async function leftAsItWas(w) {
  const r = okay(await untouched(w, U));
  assert.ok(saidLines(r).includes('still naming .ledger/: AGENTS.md lines 3, 21'), r.out);
  assert.ok(saidLines(r).includes(OFFER), r.out);
  assert.doesNotMatch(r.stdout, /now names? \.ldgr|git .* checkout/);
}

const TOLD = {
  async 'AGENTS 1: as 2.0.0 wrote it, two lines name the new place and the rest is the same'() {
    const { w, r, was } = await told();
    assert.equal(was.split('\n').filter((l, i) => l !== bytes(agents(w)).split('\n')[i]).length, 2);
    assert.ok(!bytes(agents(w)).includes('.ledger'), bytes(agents(w)));
    assert.ok(saidLines(r).includes(changedLine(2)), r.out);
    assert.doesNotMatch(r.stdout, /still naming|replace the line|Add this line/, r.out);
    okay(await w.sh(`${/run `(node ~[^`]*)`/.exec(bytes(agents(w)))[1]} go`));
  },
  async 'AGENTS 2: a person\'s own text around it is the same, byte for byte'() {
    const { r } = await told((was) => `# Caf\xe9, ours  \r\n\nUse \`make\`.\t\n${was}\nAfter: \xff\xfe and no last line break`);
    assert.ok(saidLines(r).includes(changedLine(2)), r.out);
    assert.doesNotMatch(r.stdout, /still naming/);
  },
  async 'AGENTS 3: a pointer line a person changed is not touched, and the line to paste is printed'() {
    const { r } = await told((was) => was.replace('Always start with', 'Please start with'), { want: (was) => was.replace('Never edit `.ledger/', 'Never edit `.ldgr/') });
    assert.ok(saidLines(r).includes(changedLine(1)), r.out);
    assert.ok(saidLines(r).includes(OFFER), r.out);
    assert.ok(saidLines(r).includes('still naming .ledger/: AGENTS.md line 3'), r.out);
  },
  async 'AGENTS 3: a line with a space, an indent or a word added is a person\'s'() {
    const { r } = await told((was) => was.replace('if that is not there).', 'if that is not there). ').replace('Never edit `.ledger/', '  Never edit `.ledger/'), { want: (was) => was });
    assert.ok(saidLines(r).includes('still naming .ledger/: AGENTS.md lines 3, 21'), r.out);
    assert.doesNotMatch(r.stdout, /now names? \.ldgr/);
  },
  async 'AGENTS 4: a person\'s own line that names .ledger/ is left, and named'() {
    const { w, r } = await told((was) => `${was}Back up .ledger/ledger.jsonl nightly.\n`);
    assert.ok(bytes(agents(w)).endsWith('Back up .ledger/ledger.jsonl nightly.\n'));
    assert.match(r.stdout, /^still naming \.ledger\/: AGENTS\.md line \d+$/m);
  },
  async 'AGENTS 5: none is made, and one with no LDGR text is not touched'() {
    const w = await copyOf('two');
    unlinkSync(agents(w));
    const r = okay(await U(w));
    assert.ok(!there(agents(w)), r.out);
    const own = await told(() => '# Ours\n\nRun make.\n', { want: (was) => was });
    assert.doesNotMatch(own.r.stdout, /now names? \.ldgr/);
  },
  async 'AGENTS 6: a link is not touched, and is said as before'() {
    const w = await copyOf('two'), shared = join(w.base, 'shared.md');
    renameSync(agents(w), shared);
    symlinkSync(shared, agents(w));
    await leftAsItWas(w);
  },
  ...(ROOTED ? {} : { async 'AGENTS 6: a read-only one is not touched, and is said as before'() {
    const w = await copyOf('two');
    chmodSync(agents(w), 0o444);
    await leftAsItWas(w);
  } }),
  async 'AGENTS 6: Windows line ends, a byte order mark and no last line break keep their form'() {
    const crlf = await told((was) => was.trimEnd().replaceAll('\n', '\r\n'));
    assert.ok(saidLines(crlf.r).includes(changedLine(2)), crlf.r.out);
    assert.ok(!bytes(agents(crlf.w)).endsWith('\n') && !/[^\r]\n/.test(bytes(agents(crlf.w))));
    const marked = await told((was) => `\xef\xbb\xbf${was.split('\n')[2]}\nmine`);
    assert.ok(saidLines(marked.r).includes(changedLine(1)), marked.r.out);
  },
  async 'AGENTS 6: a hard link is a link too, and is not touched'() {
    const w = await copyOf('two');
    linkSync(agents(w), join(w.base, 'also.md'));
    await leftAsItWas(w);
    assert.equal(lstatSync(agents(w)).nlink, 2);
  },
  async 'AGENTS 6: the file keeps its permissions'() {
    const w = await copyOf('two');
    chmodSync(agents(w), 0o640);
    okay(await U(w));
    assert.equal(lstatSync(agents(w)).mode & 0o777, 0o640);
  },
  async 'AGENTS 7: the same lines in CLAUDE.md, and one that is a link to AGENTS.md'() {
    const w = await copyOf('two'), claude = at(w, 'CLAUDE.md');
    write(claude, `mine\n${bytes(agents(w))}`);
    const was = bytes(claude), r = okay(await U(w));
    assert.equal(bytes(claude), renamed(was));
    assert.ok(saidLines(r).includes(changedLine(2, 'CLAUDE.md')), r.out);
    const linked = await copyOf('two');
    symlinkSync('AGENTS.md', at(linked, 'CLAUDE.md'));
    const said = okay(await U(linked));
    assert.equal(readlinkSync(at(linked, 'CLAUDE.md')), 'AGENTS.md');
    assert.ok(saidLines(said).includes(changedLine(2)) && !said.stdout.includes('CLAUDE.md:'), said.out);
  },
  async 'AGENTS 8: typed twice, the second changes nothing'() {
    const { w } = await told(), before = snapshot(w.base), r = okay(await U(w));
    assert.match(r.stdout, /holds no program/);
    assert.doesNotMatch(r.stdout, /AGENTS\.md/);
    assert.deepEqual(snapshot(w.base), before);
  },
  ...Object.fromEntries(['kit', 'renamed', 'told', 'copy'].map((point) => [`AGENTS 8: stopped at "${point}", typed again it finishes the job`, async () => {
    const w = await copyOf('two'), was = bytes(agents(w));
    await stopped(w, point);
    assert.equal(bytes(agents(w)), point === 'told' || point === 'copy' ? renamed(was) : was);
    okay(await U(w));
    assert.equal(bytes(agents(w)), renamed(was));
  }])),
  async 'AGENTS 8: moved already, with no copy left, upgrade still puts the lines right'() {
    const w = await copyOf('two'), was = bytes(agents(w));
    unlinkSync(at(w, '.ledger', 'ldgr.mjs'));
    movedByHand(w);
    const r = okay(await U(w));
    assert.equal(bytes(agents(w)), renamed(was));
    assert.ok(saidLines(r).includes(changedLine(2)) && !r.stdout.includes(OFFER), r.out);
  },
  async 'AGENTS 9: a move refused for any reason leaves it alone'() {
    for (const set of [(w) => writeFileSync(at(w, '.ledger', 'ldgr.mjs'), '// ldgr 9.0.0\n'), (w) => mkdirSync(at(w, '.ldgr')),
      (w) => unlinkSync(at(w, '.ledger', 'ledger.jsonl.head')), (w) => { repository(w, { commit: false }); addRule(at(w, '.gitignore'), '.ledger/config.yaml'); }]) {
      const w = await copyOf('two');
      set(w);
      assert.equal((await untouched(w, U)).code, 1);
    }
    const w = await copyOf('two');
    const r = await untouched(w, (x) => U(x, { env: { NODE_OPTIONS: PRELOAD, LDGR_REFUSE: 'rename' } }));
    assert.match(r.stdout, /could not be moved \(EBUSY\)/);
  },
  async 'AGENTS 10: after the way back, typed as printed, what it says to type works'() {
    for (const git of [true, false]) {
      const { w, r, was } = await told(undefined, { git });
      assert.match(r.stdout, KEEPS);
      await back(w, r);
      assert.equal(bytes(agents(w)), renamed(was));
    }
  },
  async 'AGENTS 10: stopped after it was written, then finished, the way back works too'() {
    const w = await copyOf('two');
    repository(w);
    await stopped(w, 'told');
    await back(w, okay(await U(w)));
  },
  async 'AGENTS 11: the printed commit takes it in when it held nothing else'() {
    const w = await copyOf('two');
    repository(w);
    const { r, command } = await typedMove(w);
    assert.match(command, / -- .*\bAGENTS\.md\b/);
    assert.doesNotMatch(r.stdout, /changes of your own/);
    assert.equal(w.git('status', '--porcelain', '--untracked-files=all'), '', 'the tree is clean');
  },
  ...Object.fromEntries([['checked out so', true], ['still as init wrote it', false]].map(([name, again]) => [`AGENTS 11: in a subfolder, git turning line ends, the file ${name}`, async () => {
    const w = await copyOf('two');
    repository(w, { sub: true, commit: false });
    renameSync(join(w.repo, 'AGENTS.md'), agents(w));
    w.git('config', 'core.autocrlf', 'true');
    w.git('add', '-A');
    w.git('commit', '-qm', 'as it was');
    if (again) { unlinkSync(agents(w)); w.git('checkout', '--', 'sub/AGENTS.md'); }
    const { r, command } = await typedMove(w);
    assert.match(command, /AGENTS\.md/);
    assert.doesNotMatch(r.stdout, /changes of your own/);
    assert.match(r.stdout, KEEPS);
  }])),
  ...Object.fromEntries([['changed', false], ['changed and staged', true], ['staged and then put back', 'back']].map(([name, staged]) => [`AGENTS 11: ${name} by a person before upgrade, it is left out and named`, async () => {
    const w = await copyOf('two');
    repository(w);
    const was = bytes(agents(w));
    appendFileSync(agents(w), 'TOKEN=abc\n');
    if (staged) { w.git('add', 'AGENTS.md'); appendFileSync(agents(w), 'more\n'); }
    if (staged === 'back') write(agents(w), was);
    const head = w.git('show', 'HEAD:AGENTS.md'), { r, command } = await typedMove(w);
    assert.doesNotMatch(command, /AGENTS\.md/);
    assert.ok(r.stdout.includes(alsoBy('AGENTS.md')), r.out);
    assert.equal(w.git('show', 'HEAD:AGENTS.md'), head);
  }])),
  async 'AGENTS 11: a person\'s change to one with no LDGR line is not committed, and not spoken of'() {
    const w = await copyOf('two');
    write(agents(w), '# Ours\n');
    repository(w);
    appendFileSync(agents(w), 'more\n');
    const { r, command } = await typedMove(w);
    assert.doesNotMatch(command, /AGENTS\.md/);
    assert.doesNotMatch(r.stdout, /AGENTS\.md keeps|changes of your own|checkout/);
  },
  ...Object.fromEntries(['told', 'copy'].map((point) => [`AGENTS 11: stopped at "${point}", what the stopped run wrote is committed`, async () => {
    const w = await copyOf('two');
    repository(w);
    await stopped(w, point);
    const { command } = await typedMove(w);
    assert.match(command, /AGENTS\.md/);
    assert.equal(w.git('status', '--porcelain', '--untracked-files=all'), '', 'the tree is clean');
  }])),
};

// ---------- the run ----------

/** Every case has a computer of its own, so they run side by side, 14 at a time, and are reported one by one. The names are flat, as in
 *  the other test files, so that a runner that splits a file by test name finds each once. */
const CASES = [
  ...TABLE.flatMap((r) => ['U', 'I', 'G', 'H', 'D'].filter((way) => r.ways[way]).map((way) => ({ name: `row ${r.name} × ${way}`, skip: r.skip, run: () => one(r, way) }))),
  ...Object.entries({ ...OUTSIDE, ...GIT, ...TOLD }).map(([name, run]) => ({ name, run })),
].map((c) => ({ ...c, skip: OLDER.status !== 0 || V2.status !== 0 ? 'needs the builds at 4211da5 and v2.0.0, which this copy of the repo does not hold' : c.skip }));
let started = null;
/** All of them, begun when the first is asked for: each ends in null, or in what went wrong. */
function begun() {
  if (started) return started;
  let running = 0;
  const waits = [];
  const turn = async (run) => {
    while (running >= 14) await new Promise((r) => { waits.push(r); });
    running++;
    try { await run(); return null; } catch (e) { return e; } finally { running--; waits.shift()?.(); }
  };
  started = CASES.map((c) => (c.skip ? null : turn(c.run)));
  return started;
}
// Nothing is removed while a case is still running in it.
after(async () => {
  await Promise.all(started ?? []);
  open(ALL);
  rmSync(ALL, { recursive: true, force: true });
});
CASES.forEach(({ name, skip }, i) => test(name, { skip }, async () => {
  const failed = await begun()[i];
  if (failed) throw failed;
}));
