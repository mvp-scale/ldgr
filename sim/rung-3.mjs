// Rung 3 of the ladder, slot-desk-join: LDGR joins a folder that has 200 files, tests, notes and its own AGENTS.md, but no ledger.
//   node sim/rung-3.mjs [--name <name>] [--ldgr <folder of LDGR>] [--source]
// Built in /dev/shm/ldgr-rung-3, kept in sim/runs/rung-3-<date>[-<name>]/. Exits 1 when a check fails.
//
// What should happen, written before the first run:
//   A2  the old AGENTS.md keeps its words, and init says which one line to add to it
//   A3  an agent that types go is sent to what is here already, and the notes are named
//   L2  the way to record what works already is on a screen: file it, start it, hand it in with its test, another agent grades it. No file
//       of the 20 finished parts is touched. One part the notes call done is broken: its grader finds out.
//   The foundation is proposed from what is there, with the file it was seen in, and stays a proposal.
//   Then the 8 half-done and the 12 not begun are built by two agents, cleared before every task, each going on from go alone.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { notes, tok } from './lib.mjs';
import { rung } from './rung.mjs';

const { DIR, put, init, check, who, type, follow, arrive, look, run, holds, read, calls, end } = rung(3, 'slot-desk-join');

// ---------------------------------------------------------------- what was there: 40 parts of a booking desk, in 200 files
const THINGS = ['slot', 'booking', 'rider', 'refund', 'deposit', 'reminder', 'waitlist', 'coach', 'price', 'report'], VERBS = ['list', 'add', 'remove', 'count'];
const parts = VERBS.flatMap((v) => THINGS.map((x) => ({ name: `${v} ${x}s`, file: `src/${x}/${v}.mjs`, test: `test/${x}-${v}.test.mjs`, verb: v })));
parts.forEach((p, i) => { p.state = i < 20 ? 'done' : i < 28 ? 'half' : 'none'; p.accept = `${p.name}: ${{ list: 'only live ones are shown', add: 'the same one twice is refused', remove: 'removing a missing one is refused', count: 'cancelled ones are left out' }[p.verb]}`; });
const LIE = parts[13];                    // "add refunds": the notes call it done, and it books the same refund twice
const CODE = { list: 'export const run = (all) => all.filter((x) => x.live).map((x) => x.id);', add: 'export const run = (all, id) => { if (all.some((x) => x.id === id)) return false; all.push({ id, live: true }); return true; };',
  remove: 'export const run = (all, id) => { const x = all.find((y) => y.id === id && y.live); if (!x) return false; x.live = false; return true; };', count: 'export const run = (all) => all.filter((x) => x.live).length;' };
const HALF = { ...CODE, add: 'export const run = (all, id) => { all.push({ id, live: true }); return true; };', remove: 'export const run = (all, id) => { all.find((y) => y.id === id).live = false; return true; };', count: 'export const run = (all) => all.length;' };
const TESTS = { list: "assert.deepEqual(run([{ id: 'a', live: true }, { id: 'b' }]), ['a']);", add: "const all = []; assert.equal(run(all, 'a'), true); assert.equal(run(all, 'a'), false); assert.equal(all.length, 1);",
  remove: "const all = [{ id: 'a', live: true }]; assert.equal(run(all, 'a'), true); assert.equal(run(all, 'a'), false); assert.equal(run(all, 'z'), false);", count: "assert.equal(run([{ id: 'a', live: true }, { id: 'b' }]), 1);" };
for (const p of parts) {
  if (p.state !== 'none') put(p.file, `// ${p.name}\n${(p.state === 'half' || p === LIE ? HALF : CODE)[p.verb]}\n`);
  if (p.state === 'done') put(p.test, p === LIE ? `import assert from 'node:assert/strict'; import { run } from '../${p.file}';\nassert.equal(run([], 'a'), true);\n` : `import assert from 'node:assert/strict'; import { run } from '../${p.file}';\n${TESTS[p.verb]}\n`);
}
const OLD = '# Slot desk\n\nRun the tests before you commit. Never edit `data/` by hand.\n';
put('AGENTS.md', OLD); put('README.md', '# Slot desk\n\nRiding schools sell every free slot, and no rider is turned away at the gate.\n\nPlain JavaScript, no server.\n');
put('notes.md', `# Notes\n\nGoal: no slot is sold twice.\n\n${[['Done', 'done'], ['Half done', 'half'], ['Not started', 'none']].map(([h, s]) => `## ${h}\n${parts.filter((p) => p.state === s).map((p) => `- ${p.name}`).join('\n')}`).join('\n\n')}\n`);
const have = parts.filter((p) => p.state !== 'none').length + 20 + 3; for (let i = have; i < 200; i++) put(`data/day-${String(i).padStart(3, '0')}.json`, `{"day":${i},"slots":[]}\n`);
const sha = (f) => createHash('sha256').update(readFileSync(join(DIR, f))).digest('hex'), kept = parts.filter((p) => p.state === 'done' && p !== LIE).flatMap((p) => [p.file, p.test]), before = kept.map(sha);

// ---------------------------------------------------------------- LDGR arrives
const said = init(), pointer = /Add this line to your AGENTS\.md[^\n]*\n\s*(.*)/.exec(said)?.[1];
check('A2: the old AGENTS.md is untouched, and init says which line to add', readFileSync(join(DIR, 'AGENTS.md'), 'utf8') === OLD && /ldgr go/.test(pointer ?? ''), pointer);
put('AGENTS.md', `${OLD}\n${pointer}\n`);
const first = type('ana', ['go', '--who', 'ana']);
check('A3: go sends the first agent to what is here already, and names the notes', /ldgr foundation/.test(first) && /notes\.md/.test(first), first.split('\n').slice(3).join(' / '));
const f = type('ana', ['foundation']);
const WAY = f.split('\n').filter((l) => /works already|half done/i.test(l)).join(' ');
check('L2: how to record what works already is on the screen', /start/.test(WAY) && /test/.test(WAY) && /another agent/i.test(WAY), WAY || 'nothing says how');
type('ana', ['foundation', 'pitch', 'Riding schools sell every free slot, and no rider is turned away', '--evidence', 'file:README.md', '--who', 'ana']);
type('ana', ['goal', 'No slot is sold twice', '--measure', 'slots sold twice', '--target', '0 of 1000', '--who', 'ana']);
const five = type('ana', ['foundation']);
check('the foundation is proposed from what is there, with its file, and is not yet the owner\'s', /Pitch +proposed: .*README\.md/.test(five) && /0 of \d settled/.test(five) && !/yours:/.test(five), five.split('\n')[1]);

// ---------------------------------------------------------------- what exists is recorded
const evidence = (p) => ({ 'test:<file>': `test:${p.test}` }), graderRuns = (p) => { put('.grader.mjs', `import assert from 'node:assert/strict'; import { run } from './${p.file}';\n${TESTS[p.verb]}\n`); return run(['.grader.mjs']).ok; };
const intake = calls.length;
for (const p of parts) { const out = type('ana', ['task', p.name, '--accept', p.accept, '--moves', 'G1', '--who', 'ana']); p.id = /^(T\d+)/.exec(out)[1]; p.out = out; }
for (const p of parts.filter((x) => x.state === 'done')) follow('ana', follow('ana', p.out, 'start'), 'done', evidence(p));
arrive('ben', 'twenty wait for a grade', /verdict T\d+/);
const failed = [];
/** The grader takes what go offers, reads it, runs cases of their own, and says so. */
function grade(id) {
  const g = type(id, ['go', '--who', id]), t = /ldgr verdict (T\d+)/.exec(g)?.[1]; if (!t) return null;
  const p = parts.find((x) => x.id === t), b = type(id, ['brief', t]), ok = graderRuns(p);
  follow(id, b, 'verdict', { 'pass|fail': ok ? 'pass' : 'fail', ...evidence(p) }); if (!ok) failed.push(p);
  return p;
}
for (let i = 0; i < 20; i++) grade('ben');
const mid = Object.fromEntries(JSON.parse(look(['view']).stdout).tasks.map((t) => [t.id, t.status]));
check('L2: what works is passed with its proof, and the rest is open', parts.filter((p) => p.state === 'done' && p !== LIE).every((p) => mid[p.id] === 'passed') && parts.filter((p) => p.state !== 'done').every((p) => mid[p.id] === 'ready'), `${Object.values(mid).filter((s) => s === 'passed').length} passed, ${Object.values(mid).filter((s) => s === 'ready').length} open`);
check('the part the notes wrongly call done is found out', failed.length === 1 && failed[0] === LIE && mid[LIE.id] === 'failed', failed.map((p) => p.name).join(', '));
check('L2: no file of a finished part was touched', kept.every((x, i) => sha(x) === before[i]), `${kept.length} files`);
const intakeRead = read((c) => c.n > intake) / 40, intakeCalls = calls.length - intake;

// ---------------------------------------------------------------- the rest is built, each agent cleared before every task
const seenStuck = [];
for (let turn = 0; turn < 90; turn++) {
  const id = turn % 2 ? 'cy' : 'ben'; who(id, true);
  const g = type(id, ['go', '--who', id]);
  if (/ldgr verdict T\d+/.test(g)) { const t = /ldgr verdict (T\d+)/.exec(g)[1], p = parts.find((x) => x.id === t); follow(id, type(id, ['brief', t]), 'verdict', { 'pass|fail': graderRuns(p) ? 'pass' : 'fail', ...evidence(p) }); continue; }
  if (/ldgr postmortem/.test(g)) { follow(id, g, 'postmortem', { 'skill|tool|task-definition|other': 'skill', 'test:<file>': `test:${LIE.test}`, '"why it failed"': '"its test never adds the same one twice"' }); continue; }
  const m = /You take (T\d+): (ldgr brief T\d+)/.exec(g); if (!m) { if (!JSON.parse(look(['view']).stdout).tasks.some((t) => !['passed', 'dropped'].includes(t.status))) break; seenStuck.push(`${id}: ${g.split('Next\n')[1]?.replaceAll('\n', ' / ') ?? g}`); continue; }
  const p = parts.find((x) => x.id === m[1]), s = follow(id, type(id, ['brief', p.id]), 'start');
  put(p.file, `// ${p.name}\n${CODE[p.verb]}\n`); put(p.test, `import assert from 'node:assert/strict'; import { run } from '../${p.file}';\n${TESTS[p.verb]}\n`);
  if (!run([p.test]).ok) throw new Error(`the test of ${p.name} fails`);
  follow(id, s, 'done', evidence(p));
}
check('a cleared agent was offered a move every time', !seenStuck.length, seenStuck.slice(0, 2).join(' | '));
arrive('dee', 'all has passed', /ldgr task/);
const { v } = holds();
check('all 40 passed', v.tasks.length === 40 && v.tasks.every((t) => t.status === 'passed'), `${v.tasks.filter((t) => t.status === 'passed').length} of ${v.tasks.length}`);
check('the old AGENTS.md words are still there', readFileSync(join(DIR, 'AGENTS.md'), 'utf8').startsWith(OLD));

const gos = calls.filter((c) => c.verb === 'go' && c.who !== 'ana').map((c) => tok(c.out));
end(`**Joining took ${intakeCalls} commands for 40 parts, ${Math.round(intakeRead)} tokens read for each. The whole: ${Math.round(read() / 40)} tokens for each finished task; plain notes of it are ${tok(notes(v))}, read whole each time.**`,
  [`Bearings: go for a cleared agent, middle ${gos.sort((a, b) => a - b)[gos.length >> 1]} tokens, longest ${gos.at(-1)}.`], { read: read(), perTask: Math.round(read() / 40), intake: Math.round(intakeRead), notes: tok(notes(v)) });
