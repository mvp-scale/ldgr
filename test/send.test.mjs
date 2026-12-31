// A task can carry its card and who to send, with why. The brief names the card; the planner's screen says who to send for each task that is
// ready, and says "not said" when nobody was named. LDGR never picks an agent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { project, run } from './helpers.mjs';

const CARD = 'notes/split.md';
const SEND = 'H1: small, every case is in the card';

/** A project with one wave; `flags` decide what T1 carries. */
function made(t, flags = []) {
  const p = project(t);
  p.ok('module', 'off', 'standards');
  p.file(CARD, '# Split\n');
  p.ok('wave', 'W1', '--title', 'One', '--goal', 'it works');
  p.ok('task', 'T1', 'Split a bill', '--accept', 'ok', '--step', 'a', '--wave', 'W1', ...flags);
  return p;
}
const planner = (p, ...args) => p.ok('go', ...args);
const sendRows = (out) => out.split('\n').filter((l) => /^ {4}send[ :]/.test(l));

test('filed with both: the brief has both rows, the planner has the send row, and the lead and a worker print the same', (t) => {
  const p = made(t, ['--card', CARD, '--send', SEND]);
  const q = made(t);
  const b = p.ok('brief', 'T1');
  assert.match(b, new RegExp(`^card +${CARD}$`, 'm'));
  assert.match(b, new RegExp(`^send +${SEND.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm'));
  assert.deepEqual(sendRows(planner(p, 'W1')), [`    send ${SEND}`]);
  assert.deepEqual(sendRows(planner(p, 'all')), [`    send ${SEND}`]);
  assert.equal(planner(p), planner(q), 'the lead sees the same with or without');
  assert.equal(p.ok('go', '--who', 'ben'), q.ok('go', '--who', 'ben'), 'a worker sees the same with or without');
  assert.doesNotMatch(p.ok('go', '--who', 'ben'), /send|notes\/split/);
});

test('filed with one, or none: "send: not said" on the planner screen, and nothing about it anywhere else', (t) => {
  const one = made(t, ['--card', CARD]);
  assert.deepEqual(sendRows(planner(one, 'all')), ['    send: not said']);
  assert.match(one.ok('brief', 'T1'), /^card +notes\/split\.md$/m);
  assert.doesNotMatch(one.ok('brief', 'T1'), /^send /m);
  const none = made(t);
  assert.deepEqual(sendRows(planner(none, 'all')), ['    send: not said']);
  assert.doesNotMatch(none.ok('brief', 'T1'), /card|send/);
  assert.doesNotMatch(none.ok('go', '--who', 'ben'), /not said/);
});

test('a task that is not ready has no send row; a failed task to be tried again has one', (t) => {
  const p = made(t, ['--card', CARD, '--send', SEND]);
  p.ok('task', 'T2', 'Waits', '--accept', 'ok', '--step', 'a', '--needs', 'T1', '--wave', 'W1');
  assert.deepEqual(sendRows(planner(p, 'all')), [`    send ${SEND}`], 'T2 waits for T1: only T1 has a row');
  p.ok('start', 'T1', '--who', 'ben');
  assert.deepEqual(sendRows(planner(p, 'all')), [], 'in hand: no row');
  p.ok('step', 'T1', '1', '--who', 'ben'); p.ok('done', 'T1', '--who', 'ben', '--evidence', `test:${CARD}`);
  assert.deepEqual(sendRows(planner(p, 'all')), [], 'to grade: no row');
  p.ok('verdict', 'T1', '--result', 'fail', '--who', 'cap', '--evidence', `test:${CARD}`, '1');
  assert.deepEqual(sendRows(planner(p, 'all')), [], 'failed and not explained: no row');
  p.ok('postmortem', 'T1', '--cause', 'split', '--resolution', 'retry', '--who', 'cap', '--evidence', `test:${CARD}`, 'a rounding bug');
  assert.deepEqual(sendRows(planner(p, 'all')), [`    send ${SEND}`], 'failed, to be tried again: it has one');
});

test('a refused card or send writes nothing, and says the fix', (t) => {
  const p = made(t);
  mkdirSync(join(p.dir, 'notes', 'folder.d'), { recursive: true });
  const before = p.read();
  const cases = [
    [['--card', 'gone.md'], /the card gone\.md is not there[\s\S]*write it first, or name it by its path from the project's folder/],
    [['--card', '../x.md'], /the card is outside the project[\s\S]*keep it in the project, so whoever is sent can read it/],
    [['--card', 'notes/../../x.md'], /the card is outside the project/],
    [['--card', '/etc/x'], /the card is outside the project/],
    [['--card', 'notes/folder.d'], /the card notes\/folder\.d is a folder[\s\S]*name the file/],
    [['--send', 'H1'], /--send says who and why[\s\S]*--send "H1: small, every case is in the card"/],
    [['--send', ': nobody named'], /--send says who and why/],
    [['--send', 'H1:'], /--send says who and why/],
    [['--send', 'ABCDEFGHIJKLMNOPQRSTU: why'], /--send says who and why/],
    [['--send', `H1: ${'word '.repeat(30)}`], /send is \d+ characters, limit 110/],
  ];
  for (const [flags, said] of cases) {
    const out = p.no('task', 'T2', 'Other', '--accept', 'ok', '--step', 'a', '--wave', 'W1', ...flags);
    assert.match(out, said, flags.join(' '));
  }
  assert.equal(p.read(), before, 'nothing was written');
});

test('a card deleted later: the ledger still replays and the brief still names it', (t) => {
  const p = made(t, ['--card', CARD, '--send', SEND]);
  rmSync(join(p.dir, CARD));
  assert.match(p.ok('check'), /ledger replays/);
  assert.match(p.ok('brief', 'T1'), /^card +notes\/split\.md$/m);
});

test('thirty ready tasks with long send lines: over the limit, the send lines go first and no task row is lost for them', (t) => {
  const make = (withSend) => {
    const p = project(t);
    p.ok('module', 'off', 'standards');
    p.file(CARD, '# Split\n');
    p.ok('wave', 'W1', '--title', 'One', '--goal', 'it works');
    for (let i = 1; i <= 30; i++) {
      const send = withSend ? ['--card', CARD, '--send', `H${i}: ${'a long reason that goes on and on '.repeat(2).trim()}`] : [];
      p.ok('task', `T${i}`, `Task number ${i}`, '--accept', 'ok', '--step', 'a', '--wave', 'W1', ...send);
    }
    return p;
  };
  const taskRows = (out) => out.split('\n').filter((l) => /^  T\d+ \[/.test(l));
  const withSend = planner(make(true), 'W1'), without = planner(make(false), 'W1');
  assert.ok(withSend.length <= 1200 * 4, `${withSend.length} characters`);
  assert.ok(taskRows(withSend).length >= taskRows(without).length, `${taskRows(withSend).length} task rows with send, ${taskRows(without).length} without`);
  assert.deepEqual(taskRows(withSend), taskRows(without), 'the send lines were the ones left out');
});

test('a line break or a control character in --send or --card is cleaned as the other wrapped rows are', (t) => {
  const p = made(t);
  p.file('notes/a\u0007b\nc.md', '# Split\n');
  const flags = ['--why', 'a\u0007b\nc', '--send', 'H1: a\u0007b\nc', '--card', 'notes/a\u0007b\nc.md'];
  p.ok('task', 'T2', 'Mixed', '--accept', 'ok', '--step', 'a', '--wave', 'W1', ...flags);
  const b = p.ok('brief', 'T2');
  assert.match(b, /^send {5}H1: ab c$/m, 'the line break reads as a space, the control character is gone');
  assert.match(b, /^card {5}notes\/ab c\.md$/m);
  assert.match(b, /^why {6}ab\nc$/m, 'why keeps its own line break, as it always did');
  assert.match(p.read(), /"card":"notes\/a\\u0007b\\nc\.md"/, 'the ledger keeps the text as typed');
});

test('a card that links out of the project is refused as outside it; a link that stays inside, and a project reached by a link, still work', (t) => {
  const p = made(t);
  const outside = mkdtempSync(join(tmpdir(), 'ldgr-out-'));
  writeFileSync(join(outside, 'x.md'), '# outside\n');
  symlinkSync(join(outside, 'x.md'), join(p.dir, 'notes', 'linked.md'));
  symlinkSync(outside, join(p.dir, 'notes', 'linkdir'));
  symlinkSync(join(p.dir, 'notes', 'split.md'), join(p.dir, 'notes', 'alias.md'));
  const before = p.read();
  assert.match(p.no('task', 'T2', 'Linked', '--accept', 'ok', '--step', 'a', '--wave', 'W1', '--card', 'notes/linked.md'), /the card is outside the project/);
  assert.match(p.no('task', 'T2', 'Linked', '--accept', 'ok', '--step', 'a', '--wave', 'W1', '--card', 'notes/linkdir/x.md'), /the card is outside the project/);
  assert.equal(p.read(), before, 'nothing was written');
  p.ok('task', 'T2', 'Inside', '--accept', 'ok', '--step', 'a', '--wave', 'W1', '--card', 'notes/alias.md');
  const via = join(tmpdir(), `ldgr-link-${Date.now()}`);
  symlinkSync(p.dir, via);
  const r = run(['task', 'T3', 'Through', '--accept', 'ok', '--step', 'a', '--wave', 'W1', '--card', 'notes/split.md', '--project', via]);
  assert.equal(r.code, 0, r.out);
  rmSync(via);
});

test('a 100-character card path and a 103-character why are read in full in the brief', (t) => {
  const p = made(t);
  const path = `notes/${'d'.repeat(100 - 'notes/'.length - 3)}.md`;
  const why = `${'w'.repeat(51)} ${'x'.repeat(51)}`;
  assert.equal(why.length, 103);
  mkdirSync(join(p.dir, 'notes'), { recursive: true });
  writeFileSync(join(p.dir, path), '# Long\n');
  p.ok('task', 'T2', 'Long', '--accept', 'ok', '--step', 'a', '--wave', 'W1', '--card', path, '--send', `H1: ${why}`);
  const cat = (b) => b.replace(/\s+/g, '');
  const b = p.ok('brief', 'T2');
  assert.ok(cat(b).includes(cat(`card     ${path}`)), 'the whole path is in the brief');
  assert.ok(cat(b).includes(cat(`send     H1: ${why}`)), 'the whole why is in the brief');
});
