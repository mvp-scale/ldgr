// The sweep proves itself: each fault planted in a copy of the program is found, and the sweep goes on past it.
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { FORMS, sweep, verbsOf } from '../sim/sweep.mjs';
import { KIT, tmp } from './helpers.mjs';

/** The program under test with one fault in it: `before` stands in for a command, `after` follows what it did. */
function planted(t, { before = '', after = '' }, real = join(KIT, 'bin/ldgr.mjs')) {
  const bin = join(tmp(t), 'bin'); mkdirSync(bin);
  writeFileSync(join(bin, 'ldgr.mjs'), `import { readFileSync, writeFileSync } from 'node:fs';
const verb = process.argv[2], ledger = '.ldgr/ledger.jsonl';
${before}
await import(${JSON.stringify(pathToFileURL(real).href)});
${after}
`);
  return join(bin, 'ldgr.mjs');
}
const found = async (tool, only) => {
  const r = await sweep({ tool, only, noBack: true });
  return { ...r, has: (cause, where = () => true) => assert.ok(r.findings.some((f) => f.cause === cause && where(f)), r.text) };
};

test('a crash and a lost line are caught', async (t) => {
  const tool = planted(t, { before: `if (verb === 'ready') null.words;
if (verb === 'note') { writeFileSync(ledger, readFileSync(ledger, 'utf8').replace(/[^\\n]*\\n$/, '')); console.log('note recorded'); process.exit(0); }` });
  const r = await found(tool, ['ready', 'note', 'in hand']);
  r.has('crash text', (f) => f.verb === 'ready');
  r.has('the ledger was changed, not added to', (f) => f.verb === 'note');
});

test('a crash after done, while a state is set up, is a finding and the run goes on', async (t) => {
  const r = await found(planted(t, { after: `if (verb === 'done') null.words;` }), ['ready', 'passed']);
  r.has('crash text, setting up a state', (f) => f.state === 'passed');
  assert.match(r.text, /coverage/);
});

test('a half line left in the ledger is a finding, not the end of the run', async (t) => {
  const r = await found(planted(t, { after: `if (verb === 'source') writeFileSync(ledger, readFileSync(ledger, 'utf8').slice(0, -10));` }), ['source', 'in hand']);
  r.has('a half line left in the ledger', (f) => f.verb === 'source');
});

test('a note line that go prints and LDGR refuses is caught', async (t) => {
  const r = await found(planted(t, { after: `if (verb === 'go') console.log('  a note: ldgr note T1 "what is done" --final');` }), ['go', 'in hand']);
  r.has('a printed line is refused', (f) => f.cmd.includes('--final'));
});

test('a next: line that a taken command prints and LDGR refuses is caught', async (t) => {
  const r = await found(planted(t, { after: `if (verb === 'lesson' && !process.exitCode) console.log('next: ldgr note T1 "what is done" --final');` }), ['lesson', 'in hand']);
  r.has('a printed line is refused', (f) => f.cmd.includes('--final') && f.setup.some((l) => l.includes('the answer prints')));
});

test('a fix that names a command there is not is caught', async (t) => {
  const r = await found(planted(t, { after: `if (verb === 'drop' && process.exitCode) console.log('  fix: ldgr frobnicate T1');` }), ['drop', 'passed']);
  r.has('a printed line names a command LDGR has not', (f) => f.verb === 'frobnicate');
});

test('the chain check switched off is caught by what go no longer says', async (t) => {
  const copy = tmp(t);
  for (const name of ['bin', 'core', 'modules', 'template', 'console', 'adapters', 'dist', 'package.json']) cpSync(join(KIT, name), join(copy, name), { recursive: true });
  symlinkSync(join(KIT, 'node_modules'), join(copy, 'node_modules'));
  const engine = join(copy, 'core/engine.mjs'), was = readFileSync(engine, 'utf8'), off = was.replace("bad('chain-broken', `line ${l.id} does not", "void ('chain-broken', `line ${l.id} does not");
  assert.notEqual(off, was);
  writeFileSync(engine, off);
  const r = await found(join(copy, 'bin/ldgr.mjs'), ['go', 'a line changed by hand']);
  r.has('damaged: go is silent about it', (f) => f.state === 'a line changed by hand');
});

test('every command has a right form, and one with none is said', async () => {
  assert.deepEqual(verbsOf().filter((v) => !FORMS[v]), []);
  assert.ok(verbsOf('Others\n  brand-new    does something\n').includes('brand-new'));
  const r = await sweep({ only: ['ready', 'in hand'], noBack: true, forms: {} });
  assert.ok(r.findings.some((f) => f.cause === 'no right form in sim/sweep.mjs' && f.verb === 'ready'), r.text);
});
