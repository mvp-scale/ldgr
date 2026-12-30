// The one-file tool a project gets: built from this source, needing nothing but Node, and live.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bundle } from '../scripts/bundle.mjs';
import { CONSOLE } from '../core/assets.mjs';
import { KIT, tmp } from './helpers.mjs';

const BUILT = join(KIT, 'dist', 'ldgr.mjs');
/** Runs a tool with nothing on the PATH and no other folder to lean on. */
const node = (cwd, file, ...args) => { const r = spawnSync(process.execPath, [file, ...args], { cwd, encoding: 'utf8', timeout: 30000, env: { HOME: cwd, LDGR_WHO: 'ana' } }); return { code: r.status, out: r.stdout + r.stderr }; };
const ok = (r) => { assert.equal(r.code, 0, r.out); return r.out; };
/** A project set up by a copy of the tool that is then deleted, so only what init left behind is used. */
function installed(t) {
  const base = tmp(t), dir = join(base, 'app'), first = join(base, 'downloaded.mjs');
  copyFileSync(BUILT, first);
  ok(node(base, first, 'init', '--yes', '--project', dir));
  rmSync(first);
  return { base, dir, own: (...a) => node(dir, '.ledger/ldgr.mjs', ...a) };
}

test('the built tool is what this source builds, to the byte', async () => {
  assert.ok((await bundle()) === readFileSync(BUILT, 'utf8'), 'dist/ldgr.mjs is behind the source: npm run bundle');
});

test('it is readable, carries the licence of what it includes, and names no folder it was built in', () => {
  const s = readFileSync(BUILT, 'utf8');
  assert.match(s, /^#!\/usr\/bin\/env node\n\/\/ ldgr \d+\.\d+\.\d+\n/);
  assert.match(s, /Copyright Eemeli Aro/);
  assert.ok(!s.includes(KIT));
  assert.ok(Math.max(...s.split('\n').map((l) => l.length)) < 3000, 'not squeezed onto a few lines');
});

test('init leaves a project that runs by itself: the folder holds the tool, the record, the settings and the rules', (t) => {
  const p = installed(t);
  assert.deepEqual(readdirSync(join(p.dir, '.ledger')).sort(), ['.gitattributes', '.gitignore', 'config.yaml', 'contract', 'ldgr.mjs', 'ledger.jsonl', 'ledger.jsonl.head']);
  ok(p.own('task', 'First', '--accept', 'it works', '--step', 'a', '--step', 'b'));
  assert.match(ok(p.own('go')), /T1 \[ready\] First/);
  assert.match(ok(p.own('check')), /contract intact/);
  assert.match(readFileSync(join(p.dir, 'AGENTS.md'), 'utf8'), /run `node \.ledger\/ldgr\.mjs`/);
});

test('it can begin from inside the project: a .ledger holding only the tool is ready for init, anything else is not', (t) => {
  const dir = tmp(t);
  mkdirSync(join(dir, '.ledger'));
  copyFileSync(BUILT, join(dir, '.ledger', 'ldgr.mjs'));
  writeFileSync(join(dir, '.ledger', 'mine.txt'), 'x');
  assert.match(node(dir, '.ledger/ldgr.mjs', 'init', '--yes').out, /already exists; nothing was changed/);
  rmSync(join(dir, '.ledger', 'mine.txt'));
  ok(node(dir, '.ledger/ldgr.mjs', 'init', '--yes'));
  assert.match(ok(node(dir, '.ledger/ldgr.mjs', 'check')), /contract intact/);
  const other = join(dir, 'other');
  mkdirSync(join(other, '.ledger'), { recursive: true });
  writeFileSync(join(other, '.ledger', 'ldgr.mjs'), 'something else');
  assert.match(node(other, BUILT, 'init', '--yes').out, /already exists; nothing was changed/);
});

test('the console comes out of the one file whole, and an open page hears of a new entry', { timeout: 20000 }, async (t) => {
  const p = installed(t);
  const child = spawn(process.execPath, ['.ledger/ldgr.mjs', 'serve', '--port', '0'], { cwd: p.dir, env: { HOME: p.dir } });
  t.after(() => child.kill());
  const url = await new Promise((done, fail) => { child.stdout.on('data', (d) => { const m = /http:\/\/127\.0\.0\.1:\d+/.exec(d); if (m) done(m[0]); }); child.on('exit', (c) => fail(new Error(`exited ${c}`))); });
  assert.equal(await (await fetch(url)).text(), CONSOLE.read('index.html'));
  for (const name of CONSOLE.names()) assert.equal(await (await fetch(`${url}/console/${name}`)).text(), CONSOLE.read(name), name);
  const events = (await fetch(`${url}/api/events`)).body.getReader();
  let heard = '';
  const until = async (what) => { while (!heard.includes(what)) { const { value, done } = await events.read(); assert.ok(!done); heard += new TextDecoder().decode(value); } };
  await until('event: heartbeat');
  ok(p.own('task', 'Seen at once', '--accept', 'ok'));
  await until('event: change');
  await events.cancel();
  assert.equal((await (await fetch(`${url}/api/state`)).json()).tasks[0].title, 'Seen at once');
});

test('upgrade changes the tool and nothing else, never goes backwards, and refuses what it cannot read', (t) => {
  const p = installed(t), at = (f) => join(p.dir, '.ledger', f), tool = readFileSync(BUILT, 'utf8');
  const version = /\/\/ ldgr (\S+)/.exec(tool)[1];
  const as = (v) => tool.replace(`// ldgr ${version}\n`, `// ldgr ${v}\n`);
  ok(p.own('task', 'Kept', '--accept', 'ok'));
  const data = () => ['ledger.jsonl', 'ledger.jsonl.head', 'config.yaml', 'contract/v1.0/release.yaml'].map((f) => readFileSync(at(f), 'utf8'));
  const before = data(), up = () => node(p.base, BUILT, 'upgrade', '--project', p.dir);
  assert.match(ok(up()), /already/);
  writeFileSync(at('ldgr.mjs'), as('0.9.0'));
  rmSync(at('.gitattributes'));
  assert.match(ok(up()), new RegExp(`0\\.9\\.0 -> ${version}`));
  assert.equal(readFileSync(at('ldgr.mjs'), 'utf8'), tool);
  assert.ok(existsSync(at('.gitattributes')));
  assert.deepEqual(data(), before);
  writeFileSync(at('ldgr.mjs'), as('99.0.0'));
  assert.match(up().out, /newer than this/);
  assert.equal(readFileSync(at('ldgr.mjs'), 'utf8'), as('99.0.0'));
  writeFileSync(at('ldgr.mjs'), 'not ours');
  assert.match(up().out, /not a copy of this tool/);
  writeFileSync(at('ldgr.mjs'), as('0.9.0'));
  writeFileSync(at('ledger.jsonl'), before[0].replace('Kept', 'Lost'));
  assert.match(up().out, /cannot read the ledger, so nothing was changed/);
  assert.equal(readFileSync(at('ldgr.mjs'), 'utf8'), as('0.9.0'));
  writeFileSync(at('ledger.jsonl'), before[0]);
  ok(up());
  assert.match(p.own('upgrade').out, /project's own copy/);
});
