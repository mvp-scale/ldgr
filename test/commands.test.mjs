// Every command the kit tells someone to type is run for real, through a shell: the console's hints, README.md and AGENTS.md.
import { ledgerIn } from './folder.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { view } from '../core/view.mjs';
import * as store from '../core/store.mjs';
import { PAGES, brokenPage, renderDrawer, renderPage } from '../console/render.js';
import { STEPS } from '../console/pages/how.js';
import { CLI, KIT, faulty, fillDraft, project, run, tmp, atTerminal } from './helpers.mjs';

const unescape = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
/** Every command a page shows: an agent's as `ldgr ...`, and the owner's as they type it in their own terminal. */
const hintsIn = (html) => [...html.matchAll(/<code(?: class="copy")?>((?:ldgr|node \S*ldgr\.mjs) [^<]*)<\/code>/g)].map((m) => unescape(m[1]).replace(/^node \S*ldgr\.mjs /, 'ldgr '));
const UI = () => ({ now: Date.now(), open: {}, filter: {}, q: '', waveOpen: ['W1'], actOpen: [], tlOpen: [] });

/** A shell in which `ldgr` is this kit's command. */
const sh = (command, cwd, env = {}) => spawnSync('sh', ['-c', `ldgr() { "${process.execPath}" "${CLI}" "$@"; }\n${command}`], { cwd, encoding: 'utf8', timeout: 30000, env: { ...process.env, LDGR_WHO: '', ...env } });

function samples(dir) {
  writeFileSync(join(dir, 'saved-page.html'), '<p>a page</p>');
  writeFileSync(join(dir, 'page.html'), '<p>another page</p>');
  writeFileSync(join(dir, 'notes.txt'), 'notes\n');
  writeFileSync(join(dir, 'check.mjs'), 'console.log("{}")\n');
  mkdirSync(join(dir, 'checks'), { recursive: true });
  writeFileSync(join(dir, 'checks', 'count.mjs'), 'console.log("{\\"n\\":1}")\n');
}

/** Runs a command in a copy of the project, so one command's effect never helps or hurts the next. */
function inCopy(t, from, command) {
  const dir = join(tmp(t), 'p');
  cpSync(from, dir, { recursive: true });
  const r = sh(command, dir, atTerminal());      // the owner is at the keyboard for the commands that are theirs
  return { dir, code: r.status, out: `${r.stdout}${r.stderr}` };
}

const hintsOf = (dir) => {
  const S = view(store.openProject(dir));
  const pages = Object.keys(PAGES).map((page) => renderPage(S, page, UI()));
  const drawers = (S.modules.journey?.stages ?? []).flatMap((s) => s.domains).flatMap((d) => d.capabilities).map((c) => renderDrawer(S, { cap: c.id }, UI()));
  return new Set([...pages, ...drawers].flatMap(hintsIn));
};

test('every hint the console shows runs as written', (t) => {
  // Empty, with no journey released yet: every empty state there is.
  const fresh = project(t, { runs: 'people,agents,jobs,paid-models', recheck: 'yes', research: 'yes', journey: 'yes' });
  // A released journey, an empty wave and work in hand: the hints that name a wave, a capability or a task.
  const busy = project(t, { runs: 'agents,jobs,paid-models', recheck: 'yes', journey: 'yes' });
  fillDraft(busy.dir);
  busy.owner('release', '--by', 'owner');
  busy.ok('wave', '--title', 'Empty wave', '--goal', 'something');
  busy.task('In hand');
  busy.ok('start', 'T1');
  // Work with a claim that nothing has replayed yet.
  const claimed = project(t, { runs: 'agents', recheck: 'yes' });
  writeFileSync(join(claimed.dir, 'check.mjs'), 'console.log("{}")\n');
  claimed.task('Claimed', '--rerun', 'node check.mjs');
  claimed.ok('start', 'T1', '--who', 'ana');
  claimed.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:x');
  // Modules off: the hint that turns one on.
  const bare = project(t, { runs: 'people' });

  let ran = 0;
  const seen = new Set();
  for (const p of [fresh, busy, claimed, bare]) {
    p.key();
    samples(p.dir);
    for (const hint of hintsOf(p.dir)) {
      seen.add(hint.split(' ')[1]);
      if (hint.startsWith('ldgr release')) continue;      // needs a filled draft first: run below
      const r = inCopy(t, p.dir, hint);
      assert.equal(r.code, 0, `${hint}\n${r.out}`);
      ran++;
    }
  }
  const drafted = inCopy(t, busy.dir, 'ldgr draft');
  assert.equal(drafted.code, 0, drafted.out);
  const released = sh('ldgr release --by owner', drafted.dir, atTerminal());
  assert.equal(released.status, 0, `${released.stdout}${released.stderr}`);
  const first = inCopy(t, fresh.dir, 'ldgr draft');
  fillDraft(first.dir);
  assert.equal(sh('ldgr release --by owner', first.dir, atTerminal()).status, 0);

  for (const verb of ['task', 'wave', 'run', 'cost', 'lesson', 'assumption', 'source', 'decision', 'draft', 'release', 'module', 'verify-all']) assert.ok(seen.has(verb), `${verb} is hinted somewhere`);
  assert.ok(ran > 20, `${ran}`);
});

test('the commands on the broken-ledger page repair a real crash', (t) => {
  const p = project(t);
  p.task();
  assert.equal(p.call(['note', 'T1', 'x'], { env: faulty('crash:1') }).code, 9);
  const hints = hintsIn(brokenPage(view(store.openProject(p.dir))));
  assert.deepEqual(hints, ['ldgr check', 'ldgr pin-head']);
  assert.equal(sh('ldgr check', p.dir).status, 1);
  assert.equal(sh('ldgr pin-head', p.dir).status, 0);
  assert.equal(sh('ldgr check', p.dir).status, 0);
});

test('the hint shown when the server is gone starts it', async (t) => {
  const app = readFileSync(join(KIT, 'console', 'app.js'), 'utf8');
  assert.deepEqual([...app.matchAll(/<code>(ldgr [^<]*)<\/code>/g)].map((m) => m[1]), ['ldgr serve']);
  const p = project(t);
  // On any free port: the documented one may be in use by the owner.
  const child = spawn(process.execPath, [CLI, 'serve', '--port', '0'], { cwd: p.dir });
  t.after(() => child.kill());
  const said = await new Promise((done) => { child.stdout.on('data', (d) => done(String(d))); child.on('close', () => done('closed')); });
  assert.match(said, /console: http:\/\/127\.0\.0\.1:\d+/);
});

test('the How it works story is true: its commands run in order, and its task shows what the page says', (t) => {
  const p = project(t, { runs: 'agents' });
  for (const step of STEPS) {
    for (const command of step.type) {
      const r = sh(command, p.dir);
      assert.equal(r.status, 0, `${step.id}: ${command}\n${r.stdout}${r.stderr}`);
      assert.doesNotMatch(r.stdout, /warned:/, `${step.id}: ${command}\n${r.stdout}`);
    }
    for (const command of step.read) {
      const before = p.lines().length, r = sh(command, p.dir);
      assert.equal(r.status, 0, `${step.id}: ${command}\n${r.stdout}${r.stderr}`);
      assert.equal(p.lines().length, before, `${command} only reads`);
    }
    // The record on the page is the line in the file, less the two fields the tool works out.
    const { ts, prev, ...stored } = p.lines().at(step.key - step.type.length);
    assert.ok(ts && prev);
    assert.deepEqual(stored, step.record, step.id);
    const task = view(store.openProject(p.dir)).tasks[0];
    assert.deepEqual([task.label, task.tone], [step.label, step.tone], step.id);
    const html = renderPage(view(store.openProject(p.dir)), 'how', { how: STEPS.indexOf(step) });
    assert.ok(html.includes(step.label) && [...step.type, ...step.read].every((c) => unescape(html.replace(/<[^>]*>/g, '')).includes(c)), step.id);
    for (const [k, v] of Object.entries(step.record)) assert.ok(unescape(html.replace(/<[^>]*>/g, '')).includes(`"${k}": ${JSON.stringify(v)}`), `${step.id}: ${k}`);
  }
});

// ---------- the written instructions ----------

const blocks = (text) => [...text.matchAll(/```bash\n([\s\S]*?)```/g)].map((m) => m[1].split('\n').map((l) => l.replace(/\s+#.*$/, '').trim()).filter(Boolean));
const inline = (text) => [...text.replace(/```[\s\S]*?```/g, '').matchAll(/`(ldgr [^`]+)`/g)].map((m) => m[1]);

test('the README\'s first steps work, typed as written', (t) => {
  const first = blocks(readFileSync(join(KIT, 'README.md'), 'utf8')).slice(0, 2).flat();
  const home = tmp(t);
  // The clone is this folder, the shorthand is a function here, and the console would never end.
  const steps = first.filter((l) => !l.startsWith('git clone') && !l.endsWith(' serve') && !l.startsWith('alias '))
    .map((l) => l.replace('ldgr/dist/ldgr.mjs', `"${join(KIT, 'dist', 'ldgr.mjs')}"`).replace('ldgr.mjs init', 'ldgr.mjs init --yes').replaceAll('~/', '"$HOME"/'));
  assert.ok(first.some((l) => l === "alias ldgr='node ~/.ldgr/ldgr.mjs'") && steps.length >= 7, String(steps));
  const script = ['set -e', 'ldgr() { node "$HOME"/.ldgr/ldgr.mjs "$@"; }', ...steps].join('\n');
  // The install is the reader's own, into their own home, so it is typed at a terminal.
  const r = spawnSync('sh', ['-c', script], { cwd: home, encoding: 'utf8', timeout: 30000, env: { ...process.env, HOME: home, LDGR_HOME: '', LDGR_WHO: '', ...atTerminal() } });
  assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
  assert.match(r.stdout, /T1 verdict recorded/);
});

/** Verbs that are whole commands without arguments. */
const BARE = ['go', 'ready', 'check', 'verify-all', 'draft', 'help'];

/** What a project needs to be in for a documented command to make sense, by the command. */
function setUp(verb, p, command) {
  const started = () => p.ok('start', 'T7', '--who', 'ana');
  const stepped = () => { started(); p.ok('step', 'T7', '1', '--who', 'ana'); p.ok('step', 'T7', '2', '--who', 'ana'); };
  const completed = () => { stepped(); p.ok('done', 'T7', '--who', 'ana', '--evidence', 'test:a', '--evidence', 'validate:r'); };
  if (['step', 'note', 'block', 'done', 'handoff'].includes(verb)) stepped();
  if (verb === 'step') { p.ok('block', 'T7', 'x', '--who', 'ana'); p.ok('task', 'x', '--accept', 'y', '--step', 'a', '--step', 'b'); p.ok('start', 'T8', '--who', 'ana'); return command.replace('T7', 'T8'); }
  if (verb === 'verdict') completed();
  if (verb === 'answer') { stepped(); p.ok('block', 'T7', 'x', '--who', 'ana'); }
  if (command.includes('--from T7')) started();
  if (verb === 'postmortem') { completed(); p.ok('verdict', 'T7', '--result', 'fail', '--who', 'ben', '--evidence', 'test:a'); }
  if (verb === 'ceremony') { completed(); p.ok('verdict', 'T7', '--result', 'pass', '--who', 'ben', '--evidence', 'test:a'); }
  if (command.includes('G1')) p.ok('goal', 'x', '--measure', 'y', '--target', '0 of 1');
  if (command.includes('--from K1')) p.ok('lesson', 'x', '--pattern', 'y');
  if (command.includes('--approves database')) p.ok('decision', 'x', '--pick', 'Postgres', '--area', 'database', '--evidence', 'url:https://example.org/x');
  if (verb === 'cost') p.ok('plan', '--est', '2.50', '--task', 'T7');
  if (verb === 'release' && command.includes('v1.0')) {
    // A project from before releases were recorded: v1.0 is marked released and the ledger does not hold it.
    store.createEmptyLedger(store.openProject(p.dir));
    return command;
  }
  if (verb === 'release') p.ok('draft');
  if (verb === 'decision' && command.includes('--rule')) {
    for (let i = 0; i < 3; i++) p.ok('task', 'x'.repeat(61), '--accept', 'ok');
    const lines = p.lines().filter((l) => l.kind === 'warning').map((l) => `--evidence line:${l.id}`);
    return command.replace(/--evidence line:\S+( \.\.\.)?/, lines.join(' '));
  }
  return command;
}

const fill = (command, verb) => command
  .replace(/--who <you>/g, verb === 'verdict' ? '--who ben' : '--who ana')
  .replace(/<you>|<who>/g, 'ana').replace(/<sha>/g, 'abc123').replace(/<receipt>/g, 'r1').replace(/<cause>/g, 'skill').replace(/<tag>/g, 'tag1')
  .replace(/<word>/g, 'word').replace(/<url or hash>/g, 'h1').replace(/<url>/g, 'https://example.org/x').replace(/<path>/g, 'page.html').replace(/<file>/g, 'a.test.js')
  .replace(/--vendor <name>/g, '--vendor acme').replace(/--rule <name>/g, '--rule title-too-long').replace(/--evidence line:<id>/g, '--evidence line:L0')
  .replace(/release v<n>/g, 'release v1.1').replace(/module on\|off <id>/g, 'module off sources').replace(/module on <name>/g, 'module on sources').replace(/brief <id>/g, 'brief T7').replace(/--order <id>/g, '--order T7')
  .replace(/--result pass\|fail/g, '--result pass').replace(/--type <?decision\|access\|dependency\|defect\|unknown>?/g, '--type decision').replace(/--resolution retry\|pooled/g, '--resolution retry').replace(/--evidence type:ref/g, '--evidence test:a')
  .replace(/\[word\]/g, 'word').replace(/<usd\|none>/g, '50');

test('every command in AGENTS.md, README.md and docs/ runs', (t) => {
  const base = project(t, { runs: 'agents,jobs,paid-models', recheck: 'yes', research: 'yes', flags: ['--budget', '100'] });
  samples(base.dir);
  base.ok('goal', 'It works', '--measure', 'failed runs', '--target', '0 of 10');
  base.key();
  base.ok('standards', '--start', 'base');
  base.ok('wave', '--title', 'First', '--goal', 'something');
  for (let i = 1; i <= 6; i++) base.ok('task', `task ${i}`, '--accept', 'ok');
  base.ok('task', 'The one', '--accept', 'it works', '--step', 'a', '--step', 'b', '--wave', 'W1');

  const docs = ['AGENTS.md', 'README.md', 'docs/commands.md', 'docs/reference.md'].map((f) => readFileSync(join(KIT, f), 'utf8'));
  const written = [...blocks(docs[0]).flat(), ...inline(docs[0]), ...blocks(docs[1]).slice(2).flat(), ...inline(docs[1]), ...inline(docs[2]), ...blocks(docs[3]).flat(), ...inline(docs[3])];
  const commands = [...new Set(written.filter((c) => c.startsWith('ldgr ') && !c.includes('<verb>')))];
  assert.ok(commands.length > 30, `${commands.length}`);
  const help = run(['help', 'all', '--project', base.dir]).out;
  for (const doc of commands) {
    const verb = doc.split(' ')[1];
    if (['install', 'init', 'serve', 'upgrade'].includes(verb)) continue;                // run by the first-steps test and the server tests
    // A verb named on its own, as in a table of which verb to use, is not a command to type: it has only to exist.
    if (doc === `ldgr ${verb}` && !BARE.includes(verb)) { assert.match(help, new RegExp(`^ {2}${verb}\\b`, 'm'), doc); continue; }
    const dir = join(tmp(t), 'p');
    cpSync(base.dir, dir, { recursive: true });
    const p = {
      dir,
      ok(...args) { const r = run([...args, '--project', dir]); assert.equal(r.code, 0, `setting up "${doc}": ${args.join(' ')}\n${r.out}`); },
      lines: () => readFileSync(join(ledgerIn(dir), 'ledger.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)),
    };
    if (doc === 'ldgr foundation yes') p.ok('foundation', 'pitch', 'Riders lose no time');      // the owner's yes needs something to say it to
    const command = setUp(verb, p, fill(doc, verb));
    const r = sh(command, dir, atTerminal());
    const fine = verb === 'has-source' ? [0, 1] : [0];
    assert.ok(fine.includes(r.status), `${doc}\n  ran: ${command}\n${r.stdout}${r.stderr}`);
  }
});
