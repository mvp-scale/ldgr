// No test and no simulation can reach the home of the person who runs it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { KIT } from './helpers.mjs';

const OWN = join(KIT, 'test', 'own-home.mjs');
const files = ['test', 'test/harness', 'sim', 'sim/team', 'sim/planted'].flatMap((d) => readdirSync(join(KIT, d)).filter((f) => f.endsWith('.mjs')).map((f) => join(KIT, d, f)));
const importsOf = (file) => [...readFileSync(file, 'utf8').matchAll(/(?:from|import) '(\.[^']+)'/g)].map((m) => resolve(dirname(file), m[1])).filter(existsSync);
const reaches = (file, seen = new Set()) => file === OWN || (!seen.has(file) && seen.add(file) && importsOf(file).some((f) => reaches(f, seen)));

test('every test, simulation and harness that starts a process has a home of its own', () => {
  const starts = files.filter((f) => /node:child_process/.test(readFileSync(f, 'utf8')));
  assert.ok(starts.length > 20, `${starts.length}`);
  assert.deepEqual(starts.filter((f) => !reaches(f)).map((f) => f.slice(KIT.length + 1)), []);
});

test('the made-up home takes the place of the person\'s own, named or not, and one already made up is kept', () => {
  const home = (LDGR_HOME) => spawnSync(process.execPath, [`--import=${pathToFileURL(OWN).href}`, '-p', 'process.env.LDGR_HOME'], { encoding: 'utf8', env: { ...process.env, LDGR_HOME } }).stdout.trim();
  // The person's own home may itself be in the temp folder.
  for (const theirs of ['', join(homedir(), '.ldgr'), join(tmpdir(), 'somebody', '.ldgr')]) assert.match(home(theirs), /ldgr-no-home-\d+$/, theirs);
  assert.equal(home(join(tmpdir(), 'ldgr-no-home-7')), join(tmpdir(), 'ldgr-no-home-7'));
});
