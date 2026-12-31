// `ldgr install`: puts this tool in the user's home once, for every project. The 26 cases of .ldgr/cards/install.md, in its order.
// Every call sets HOME (and LDGR_HOME where a case needs it) to a temp folder: the real home is never touched.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, symlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { KIT, atTerminal, project, run, tmp } from './helpers.mjs';

const pkg = JSON.parse(readFileSync(join(KIT, 'package.json'), 'utf8')).version;
/** The one-file tool the install copies: the build in dist/, which the captain rebuilds once the parts are joined. */
const TOOL_PATH = join(KIT, 'dist', 'ldgr.mjs');
const built = readFileSync(TOOL_PATH, 'utf8');
const old = (v) => `// ldgr ${v}\nconsole.log('an older tool');\n`;

/** A fresh home folder H: the user's own folder with HOME set to it, and H = LDGR_HOME when `named` (a path inside it). */
function setup(t, { named = false } = {}) {
  const user = tmp(t);
  const home = named ? join(user, 'shared', 'ldgr-home') : join(user, '.ldgr');
  return { user, home, env: { HOME: user, LDGR_HOME: named ? home : '' } };
}
/** Typed at the owner's terminal (a stand-in terminal, see tty.mjs). */
const owner = (args, { env, cwd } = {}) => run(['install', ...args], { env: { ...env, ...atTerminal([]) }, cwd });
/** Typed with no terminal, as an agent types it. */
const agent = (args, { env, cwd } = {}) => run(['install', ...args], { env, cwd });

test('1 no home yet: installs the one file, 755, and says where', (t) => {
  const { home, env } = setup(t);
  const r = owner([], { env });
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, new RegExp(`${pkg.replaceAll('.', '\\.')} is installed: ${home}/ldgr\\.mjs`));
  assert.match(r.out, new RegExp(`next: in your project's folder, node ${home}/ldgr\\.mjs init`));
  assert.deepEqual(readFileSync(join(home, 'ldgr.mjs'), 'utf8'), built);
  assert.equal(lstatSync(join(home, 'ldgr.mjs')).mode & 0o777, 0o755);
  assert.equal(existsSync(join(home, 'ldgr.before.mjs')), false);
});

test('2 the same program already there: nothing written, no ldgr.before.mjs; also from inside the home', (t) => {
  const { home, env } = setup(t);
  assert.equal(owner([], { env }).code, 0);
  const r = owner([], { env, cwd: home });
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /already/);
  assert.equal(existsSync(join(home, 'ldgr.before.mjs')), false);
});

test('3 an older one there, and a file of the user’s: old one kept as ldgr.before.mjs, the user’s file kept', (t) => {
  const { home, env } = setup(t);
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'ldgr.mjs'), old('2.0.0'));
  writeFileSync(join(home, 'notes.txt'), 'mine');
  const r = owner([], { env });
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, new RegExp(`2\\.0\\.0 -> ${pkg.replaceAll('.', '\\.')}: ${home}/ldgr\\.mjs`));
  assert.match(r.out, new RegExp(`the one before is kept; to go back: mv ${home}/ldgr\\.before\\.mjs ${home}/ldgr\\.mjs`));
  assert.equal(readFileSync(join(home, 'ldgr.before.mjs'), 'utf8'), old('2.0.0'));
  assert.equal(readFileSync(join(home, 'notes.txt'), 'utf8'), 'mine');
  assert.deepEqual(readFileSync(join(home, 'ldgr.mjs'), 'utf8'), built);
});

test('4 same number, other bytes: replaced; only the last one before is kept', (t) => {
  const { home, env } = setup(t);
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'ldgr.mjs'), `// ldgr ${pkg}\nconsole.log('edited');\n`);
  writeFileSync(join(home, 'ldgr.before.mjs'), old('1.0.0'));
  const r = owner([], { env });
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(readFileSync(join(home, 'ldgr.mjs'), 'utf8'), built);
  assert.equal(readFileSync(join(home, 'ldgr.before.mjs'), 'utf8'), `// ldgr ${pkg}\nconsole.log('edited');\n`);
});

test('5 the home is a link to a folder: installs in that folder', (t) => {
  const { user, env } = setup(t);
  const target = join(user, 'elsewhere');
  mkdirSync(target);
  mkdirSync(join(user, 'shared'), { recursive: true });
  symlinkSync(target, join(user, 'linked'));
  const linked = { ...env, LDGR_HOME: join(user, 'linked') };
  const r = owner([], { env: linked });
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(readFileSync(join(target, 'ldgr.mjs'), 'utf8'), built);
});

test('6 typed inside a project whose ledger reads: installs, and the project is not touched', (t) => {
  const { env } = setup(t);
  const p = project(t);
  const before = readFileSync(p.ledger, 'utf8');
  const r = owner([], { env, cwd: p.dir });
  assert.equal(r.code, 0, r.out);
  assert.equal(readFileSync(p.ledger, 'utf8'), before);
});

test('7 LDGR_HOME empty, at a terminal: installs in HOME/.ldgr', (t) => {
  const { user, env } = setup(t);
  const r = owner([], { env: { HOME: user, LDGR_HOME: '' } });
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(readFileSync(join(user, '.ldgr', 'ldgr.mjs'), 'utf8'), built);
});

test('8 the same again, from inside HOME/.ldgr: already', (t) => {
  const { user, env } = setup(t);
  owner([], { env: { HOME: user, LDGR_HOME: '' } });
  const r = owner([], { env: { HOME: user, LDGR_HOME: '' }, cwd: join(user, '.ldgr') });
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, /already/);
});

const refused = (r, text, { said = true } = {}) => {
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, text);
  if (said) assert.match(r.out, /nothing was changed/);
};

test('9 a newer one there, and one before it: refused, and the way back is named', (t) => {
  const { home, env } = setup(t);
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'ldgr.mjs'), old('99.0.0'));
  writeFileSync(join(home, 'ldgr.before.mjs'), old('2.0.0'));
  const r = owner([], { env });
  refused(r, /99\.0\.0 is installed, which is newer than this /);
  assert.match(r.out, new RegExp(`mv ${home}/ldgr\\.before\\.mjs ${home}/ldgr\\.mjs`));
  assert.equal(readFileSync(join(home, 'ldgr.mjs'), 'utf8'), old('99.0.0'));
});

test('10 a newer one there, none before: refused, install with the newer tool', (t) => {
  const { home, env } = setup(t);
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'ldgr.mjs'), old('99.0.0'));
  const r = owner([], { env });
  refused(r, /99\.0\.0 is installed, which is newer than this /);
  assert.match(r.out, /install with the newer tool/);
});

test('11 ldgr.mjs is not a copy of this tool: refused, move it away first', (t) => {
  const { home, env } = setup(t);
  mkdirSync(home, { recursive: true });
  writeFileSync(join(home, 'ldgr.mjs'), "console.log('mine');\n");
  const r = owner([], { env });
  refused(r, /is not a copy of this tool/);
  assert.match(r.out, /move it away first/);
});

for (const [n, make, words] of [
  ['12', (h) => mkdirSync(join(h, 'ldgr.mjs'), { recursive: true }), /ldgr\.mjs is a folder, not a file/],
  ['13', (h, u) => { writeFileSync(join(u, 'real.mjs'), old('2.0.0')); symlinkSync(join(u, 'real.mjs'), join(h, 'ldgr.mjs')); }, /ldgr\.mjs is a link, not a file/],
  ['14', (h) => mkdirSync(join(h, 'ldgr.before.mjs'), { recursive: true }), /ldgr\.before\.mjs is a folder, not a file/],
]) {
  test(`${n} a folder or a link where the program goes: refused, what it leads to stays as it was`, (t) => {
    const { user, home, env } = setup(t);
    mkdirSync(home, { recursive: true });
    if (n === '14') writeFileSync(join(home, 'ldgr.mjs'), old('2.0.0'));
    make(home, user);
    const before = n === '13' ? readFileSync(join(user, 'real.mjs'), 'utf8') : null;
    const r = owner([], { env });
    refused(r, words);
    if (n === '13') { assert.equal(readFileSync(join(user, 'real.mjs'), 'utf8'), before); assert.equal(readlinkSync(join(home, 'ldgr.mjs')), join(user, 'real.mjs')); }
  });
}

test('15 the home is a file: refused, name another place', (t) => {
  const user = tmp(t);
  const file = join(user, 'not-a-folder');
  writeFileSync(file, 'x');
  const r = agent([], { env: { HOME: user, LDGR_HOME: file } });
  refused(r, /is not a folder, so it cannot be the shared install/);
  assert.match(r.out, /name another place with LDGR_HOME/);
});

test('16 the home is a link to nothing: refused', (t) => {
  const user = tmp(t);
  symlinkSync(join(user, 'nowhere'), join(user, 'shared'));
  const r = agent([], { env: { HOME: user, LDGR_HOME: join(user, 'shared') } });
  refused(r, /is a link that leads nowhere/);
});

for (const file of ['ledger.jsonl', 'ledger.jsonl.head', 'config.yaml']) {
  test(`17 the home holds ${file}: refused`, (t) => {
    const { home, env } = setup(t, { named: true });
    mkdirSync(home, { recursive: true });
    writeFileSync(join(home, file), '');
    refused(agent([], { env }), /holds a project, so it cannot be the shared install/);
  });
}

test('18 the home is inside a .ldgr/ or a .ledger/: refused', (t) => {
  const user = tmp(t);
  for (const dir of ['.ldgr', '.ledger']) {
    const home = join(user, dir, 'shared');
    const r = agent([], { env: { HOME: user, LDGR_HOME: home } });
    refused(r, /is inside a ledger's folder, so it cannot be the shared install/);
  }
});

test('19 typed in a project whose ledger ends in half a line, or named with --project: refused, the fix is the tool’s own path', (t) => {
  const { env } = setup(t);
  const p = project(t);
  appendFileSync(p.ledger, '{"half":');
  const r = owner([], { env, cwd: p.dir });
  refused(r, /this version cannot read the ledger in /, { said: false });
  assert.match(r.out, /or: install from a folder outside that project/);
  const fix = /node (\S+) pin-head --project (\S+)$/m.exec(r.out);
  assert.ok(fix, r.out);
  assert.equal(run(['pin-head', '--project', fix[2]], { cli: fix[1] }).code, 0);
  assert.equal(owner([], { env, cwd: p.dir }).code, 0);
  // Named with --project, the same refusal. From a folder outside that project it installs.
  // A home that already holds this very program says so and stops before it reads any project (step 3 of the card).
  appendFileSync(p.ledger, '{"half":');
  const fresh = { HOME: tmp(t), LDGR_HOME: '' };
  const named = owner(['--project', p.dir], { env: fresh });
  refused(named, /this version cannot read the ledger in /, { said: false });
  assert.equal(owner([], { env: fresh, cwd: tmp(t) }).code, 0);
});

test('20 typed in a folder with a damaged .ldgr/: refused with the same way out', (t) => {
  const { env } = setup(t);
  const root = tmp(t);
  mkdirSync(join(root, '.ldgr', 'v0'), { recursive: true });
  writeFileSync(join(root, '.ldgr', 'ledger.jsonl'), '');
  const r = owner([], { env, cwd: root });
  refused(r, /the project here cannot be read, so nothing was installed/, { said: false });
  assert.match(r.out, /or: install from a folder outside that project/);
});

test('21 --project names a folder with no project: refused as in 20', (t) => {
  const { env } = setup(t);
  const empty = tmp(t);
  const r = owner(['--project', empty], { env });
  refused(r, /the project here cannot be read, so nothing was installed/, { said: false });
  assert.match(r.out, /or: install from a folder outside that project/);
});

test('22 no terminal and no LDGR_HOME: refused, nothing written', (t) => {
  const { home, env } = setup(t);
  const r = agent([], { env: { HOME: env.HOME, LDGR_HOME: '' } });
  refused(r, /the shared install is changed only from a terminal/, { said: false });
  assert.equal(existsSync(join(home, 'ldgr.mjs')), false);
});

test('23 no terminal and LDGR_HOME naming the user’s own .ldgr, as it is, with /x/../ or through a link: refused as in 22', (t) => {
  const { user } = setup(t);
  const real = join(user, '.ldgr');
  mkdirSync(real, { recursive: true });
  mkdirSync(join(user, 'x'), { recursive: true });
  symlinkSync(real, join(user, 'link'));
  for (const named of [real, `${user}/x/../.ldgr`, join(user, 'link')]) {
    refused(agent([], { env: { HOME: user, LDGR_HOME: named } }), /the shared install is changed only from a terminal/, { said: false });
  }
  assert.equal(existsSync(join(real, 'ldgr.mjs')), false);
});

test('24 LDGR_HOME not a full path: refused', (t) => {
  const { user } = setup(t);
  const r = owner([], { env: { HOME: user, LDGR_HOME: 'relative/home' } });
  refused(r, /LDGR_HOME is "relative\/home", which is not a full path/, { said: false });
});

test('25 install now, install --yes: usage errors, exit 2', (t) => {
  const { env } = setup(t);
  const now = owner(['now'], { env });
  assert.equal(now.code, 2, now.out);
  assert.match(now.out, /install takes no "now"/);
  assert.match(now.out, /it goes to ~\/\.ldgr, or where LDGR_HOME says/);
  const yes = owner(['--yes'], { env });
  assert.equal(yes.code, 2, yes.out);
  assert.match(yes.out, /install does not take --yes/);
});

test('26 the home cannot be written: refused with the system’s reason', (t) => {
  if (process.getuid?.() === 0) return; // root writes anywhere; the case needs a folder nobody may write
  const { home, env } = setup(t, { named: true });
  mkdirSync(home, { recursive: true });
  chmodSync(home, 0o555);
  let r;
  try { r = owner([], { env }); } finally { chmodSync(home, 0o755); }
  refused(r, /cannot open .*EACCES/, { said: false });
});

test('27 a home with a space in its name: every command it prints runs as printed', (t) => {
  const user = tmp(t), home = join(user, 'my home'), env = { HOME: user, LDGR_HOME: home }, file = join(home, 'ldgr.mjs'), before = join(home, 'ldgr.before.mjs');
  const typed = (line) => spawnSync('sh', ['-c', line], { cwd: user, encoding: 'utf8', env: { ...process.env, ...env } });
  const first = owner([], { env }), next = /next: .*?, (node .*)$/m.exec(first.out)[1];
  assert.equal(typed(next.replace(/ init$/, ' help')).status, 0, next);
  writeFileSync(file, old('2.0.0'));
  const back = /to go back: (mv .*)$/m.exec(owner([], { env }).out)[1];
  assert.equal(typed(back).status, 0, back);
  assert.equal(readFileSync(file, 'utf8'), old('2.0.0'));
  writeFileSync(before, old('2.0.0')); writeFileSync(file, old('99.0.0'));
  const fix = /to go back to the one before it: (mv .*)$/m.exec(owner([], { env }).out)[1];
  assert.equal(typed(fix).status, 0, fix);
});
