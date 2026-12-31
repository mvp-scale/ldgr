// Found by the three checks before version one: the four projects, the browser, and a review of the code. Each was reproduced here
// before it was fixed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { view } from '../core/view.mjs';
import { openProject } from '../core/store.mjs';
import { POINTER } from '../core/agents.mjs';
import { KIT, project } from './helpers.mjs';

const see = (p) => view(openProject(p.dir));
const std = (p) => see(p).modules.standards;
const flat = (s) => s.replace(/\s+/g, ' ');
const E = ['--evidence', 'url:https://example.org/page'], N = ['--evidence', 'file:n'];
const pick = (p, tool, area, ...more) => p.ok('decision', `Why ${tool}`, '--pick', tool, '--area', area, ...E, ...more);
const yes = (p, areas, ...more) => p.owner('decision', 'The owner said yes', '--approves', areas, ...N, '--who', 'owner', ...more);
const recon = (p, area, ...more) => p.ok('task', `Recon: ${area}`, '--recon', area, '--accept', 'what it is built on', '--step', 'look', ...more);
const finish = (p, id, result = 'pass', ...more) => { p.ok('done', id, '--who', 'ana', ...N); return p.ok('verdict', id, '--result', result, '--who', 'ben', ...N, ...more); };
const typed = (p, who) => p.ok('go', ...(who ? ['--who', who] : [])).split('Next\n')[1] ?? '';
const base = (t, opts) => { const p = project(t, opts); p.ok('goal', 'Never lose a cent', '--measure', 'wrong balances', '--target', '0 of 200'); p.ok('standards', '--start', 'base,database'); return p; };
/** What `ldgr standards` says one area is built on. */
const standards = (p, area) => p.ok('standards').split('\n').find((l) => l.trim().startsWith(`${area} `))?.trim().slice(area.length).trim();

test('1: work that names no goal moves every goal in force, as its brief says, and a goal that was replaced is followed', (t) => {
  const p = base(t);
  p.ok('wave', '--title', 'One truth', '--goal', 'Both shops agree', '--area', 'database');
  assert.doesNotMatch(p.task('Merge', '--wave', 'W1') + p.task('Book', '--area', 'booking') + typed(p), /no-aim|--moves/, 'with one goal there is nothing to name');
  // The lines that file work come when nothing is open, so they are read on a second project: its one task is dropped.
  const q = base(t); q.task('Once'); q.ok('drop', 'T1', 'not wanted');
  assert.match(typed(q), /ldgr task "title/);
  assert.doesNotMatch(typed(q), /--moves/, 'with one goal there is nothing to name');
  const moves = () => { const S = see(p); return [...S.tasks.map((x) => x.moves), ...S.waves.map((x) => x.moves), ...S.modules.standards.parts.map((x) => x.goals)]; };
  assert.deepEqual(moves(), [['G1'], ['G1'], ['G1'], ['G1'], ['G1']], 'the first link of the chain: goal to task, wave and part');
  assert.match(p.ok('brief', 'T2'), /^aim {6}G1 Never lose a cent/m);
  p.ok('goal', 'Nobody waits', '--measure', 'riders kept waiting', '--target', '0 of 50');
  p.task('Text', '--moves', 'G2');
  assert.deepEqual(see(p).tasks.map((x) => x.moves), [['G1', 'G2'], ['G1', 'G2'], ['G2']], 'named: only those; not named: all in force');
  // With more than one goal the lines that file work say where to name it, before the warning rather than after.
  q.ok('goal', 'Nobody waits', '--measure', 'riders kept waiting', '--target', '0 of 50');
  assert.ok(typed(q).includes('ldgr task "title, 2-5 words" --accept "what must be true, with its number, max 12 words" --moves <goal>\n') && typed(q).includes('--needs T1 --moves <goal>\n'), typed(q));
  assert.match(p.task('No aim'), /warned: no-aim \(a task names the goal it moves; fix: add --moves G1 or --moves G2, or ask why the task is here\)/);
  p.ok('drop', 'T4', 'only to show the warning');
  // G2 is replaced: the work that named it now moves what replaced it, in the view and in its brief.
  p.ok('goal', 'Nobody waits long', '--measure', 'riders kept over a minute', '--target', '0 of 50', '--supersedes', 'G2');
  assert.deepEqual(see(p).tasks[2].moves, ['G3']);
  assert.match(p.ok('brief', 'T3'), /^aim {6}G3 Nobody waits long/m);
  // A wave that names a replaced goal still has one to aim for, so it can start.
  p.ok('wave', '--title', 'Later', '--goal', 'g', '--moves', 'G3'); p.task('Late', '--wave', 'W2');
  p.ok('goal', 'Nobody waits at all', '--measure', 'riders kept', '--target', '0 of 50', '--supersedes', 'G3');
  assert.deepEqual(see(p).waves[1].moves, ['G4']);
  p.ok('start', 'T5', '--who', 'ana');
});

test('2: another tool is one line in go, there for a tool the owner already approved, and never when locked', (t) => {
  const p = base(t), other = (where, area, id) => `  The owner wants another tool for ${where}: ldgr decision "why" --pick "<tool>" --area ${area} --supersedes ${id} --evidence file:<notes> --who <you>\n`;
  pick(p, 'Postgres', 'database'); yes(p, 'database');
  p.ok('wave', '--title', 'One truth', '--goal', 'g', '--area', 'database'); p.task('Merge', '--wave', 'W1'); p.ok('start', 'T1', '--who', 'ana');
  // Its one tool is approved, so another in its place is the owner's to type.
  assert.ok(typed(p, 'ana').includes('  The owner wants another tool for database: nothing to type: the owner does this in their own terminal\n'), typed(p, 'ana'));
  pick(p, 'Hono', 'api'); pick(p, 'none', 'ui'); pick(p, 'Kafka', 'queue');
  const list = typed(p);
  assert.ok(list.includes(other('one of api (D3), queue (D5)', '<area>', '<its decision>')), list);
  assert.equal(list.match(/another tool/g).length, 1, 'one line, however many parts');
});

test('3: a tool of two words is printed in quotes, and a sentence cut in two is refused, not guessed', (t) => {
  const p = base(t), before = p.read();
  assert.match(p.ok('standards'), /nothing recorded yet: .*--pick "<tool>"/);
  const r = p.call(['decision', 'runs on every push', '--pick', 'GitHub', 'Actions', '--area', 'ci', ...E]);
  assert.equal(r.code, 2, r.out);
  assert.equal(r.out, 'refused: "Actions" is outside the sentence, and outside --pick GitHub\n  fix: put quotes round a value of several words: --pick "GitHub Actions"\n');
  assert.equal(p.read(), before, 'nothing is written');
  p.ok('decision', 'runs on every push', '--pick', 'GitHub Actions', '--area', 'ci', ...E);
  // The sentence may still come last, after the flags, as the usage of exception and postmortem has it.
  p.task(); p.owner('exception', 'T1', '--rule', 'no-steps', ...N, 'the owner said so');
  recon(p, 'sms'); p.ok('start', 'T2', '--who', 'ana');
  for (const out of [p.ok('brief', 'T2'), typed(p)]) { assert.match(out, /--pick "<tool>"/); assert.doesNotMatch(out, /--pick <tool>/); }
});

test('4: go says what a decision picked, and does not list the owner\'s yes as a decision of its own', (t) => {
  const p = base(t);
  pick(p, 'Postgres', 'database'); yes(p, 'database'); p.ok('decision', 'plain lines; nothing to install', '--pick', 'none', '--area', 'reports', ...N);
  p.ok('decision', 'The newest version wins', '--area', 'database', ...N);
  const active = p.ok('go', 'all').split('Active decisions\n')[1].split(/\n(?! )/)[0];
  assert.equal(active, '  D4 The newest version wins\n  D3 reports: no tool needed, because plain lines; nothing to install\n  D1 database: Postgres, because Why Postgres');
});

test('5: the yes is the owner\'s, and whoever typed it only recorded it', (t) => {
  const p = base(t);
  pick(p, 'Postgres', 'database'); yes(p, 'database', '--who', 'cy');
  assert.match(p.ok('standards'), /database {2}Postgres \(D1\), approved in D2\n/);
});

test('6: when a wave waits only for the owner\'s yes, go says there is nothing to type', (t) => {
  const p = base(t), told = / {2}The owner has not said yes yet: nothing to type: tell the owner W1 waits for it\n/;
  pick(p, 'Postgres', 'database');
  assert.doesNotMatch(typed(p), told, 'no wave waits, so nobody is held');
  p.ok('wave', '--title', 'One truth', '--goal', 'g', '--area', 'database'); p.task('Merge', '--wave', 'W1');
  assert.match(typed(p, 'dee'), told);
  assert.ok(typed(p).indexOf('The owner says yes') < typed(p).indexOf('The owner has not said yes yet'), 'right after the yes line');
  yes(p, 'database');
  assert.doesNotMatch(typed(p), told);
});

test('7: before the lock, go asks once for an area nothing was chosen for; an area only dropped work names is no part', (t) => {
  const p = project(t);
  p.ok('goal', 'No slot is sold twice', '--measure', 'slots sold twice', '--target', '0 of 1000');
  p.task('Book a slot', '--area', 'booking'); p.task('Text the rider', '--area', 'sms'); p.ok('drop', 'T2', 'not wanted');
  assert.deepEqual(std(p).parts.map((x) => [x.area, x.tasks]), [['booking', ['T1']]], 'sms was only ever named by dropped work');
  assert.doesNotMatch(p.ok('standards'), /sms/);
  const ask = '  The owner says what booking is built on: ldgr decision "why, max 15 words" --pick "<tool or none>" --area booking --evidence file:<notes> --who <you>\n';
  assert.ok(!typed(p).includes('is built on'), 'not while work is open');
  p.ok('start', 'T1', '--who', 'ana'); finish(p, 'T1'); p.ok('goal', 'G1', '--now', '0 of 1000', ...N);
  assert.match(p.ok('go'), /Stage\n {2}proving: nothing is chosen for booking/);
  assert.ok(typed(p).includes(ask) && !typed(p).includes('The owner says to lock it'), typed(p));
  p.ok('decision', 'A booking is a row under its slot; nothing is bought', '--pick', 'none', '--area', 'booking', ...N);
  p.owner('foundation', 'yes');
  assert.ok(!typed(p).includes('is built on') && typed(p).includes('The owner says to lock it'));
});

test('8: this version has a number of its own, so upgrade can tell it from the last one', () => {
  const [a, b] = JSON.parse(readFileSync(join(KIT, 'package.json'), 'utf8')).version.split('.').map(Number);
  assert.ok(a > 1 || b > 1, 'the build at 5f73e86 already went out as 1.1.0');
});

test('9: the words for a wave that waits for many yeses name three and count the rest', (t) => {
  const p = base(t), tools = ['Postgres', 'Hono', 'Kafka', 'Twilio', 'Stripe'], areas = ['database', 'api', 'queue', 'sms', 'payments'];
  areas.forEach((a, i) => { pick(p, tools[i], a); if (a !== 'database') p.ok('practice', `A rule for ${a}`, '--check', 'c', '--area', a); });
  p.ok('wave', '--title', 'All of it', '--goal', 'g', '--area', areas.join(',')); p.task('Build', '--wave', 'W1');
  const go = p.ok('go');
  assert.match(go, /Next step\n {2}W1 waits for the owner's yes to Postgres for database, Hono for api, Kafka for queue and 2 more\n/);
  assert.match(go, / {2}The owner says yes to Postgres for database, Hono for api, Kafka for queue, Twilio for sms and Stripe for payments: /, 'the yes itself names every one');
});

test('10: a locked project keeps the module that holds the lock', (t) => {
  const p = project(t);
  p.ok('goal', 'g', '--measure', 'm', '--target', '0 of 9'); p.task(); p.ok('start', 'T1', '--who', 'ana'); finish(p, 'T1'); p.ok('goal', 'G1', '--now', '0 of 9', ...N);
  p.owner('foundation', 'yes'); p.owner('decision', 'Lock it', '--lock', 'on', ...N, '--who', 'owner');
  const before = p.read();
  assert.equal(p.no('module', 'off', 'standards', '--who', 'ana'), 'refused: standards stays on: the project is locked, and the lock is kept here\n  fix: ask the owner: only they unlock it, in their own terminal; the Decisions page gives the command\n');
  assert.equal(p.read(), before);
  assert.match(p.no('exception', 'T1', '--rule', 'no-steps', ...N, 'why'), /refused: locked/);
});

test('11: the sentence that sends an agent to research is a sentence', (t) => {
  const p = project(t);
  p.ok('goal', 'g', '--measure', 'm', '--target', '0 of 9');
  const out = p.ok('wave', '--title', 'Money back', '--goal', 'g', '--area', 'payments');
  assert.match(out, /next: Learn\. W1 is paused: no practices for payments, and nothing chosen for payments\. A short recon first: /);
  recon(p, 'payments', '--wave', 'W1'); p.ok('start', 'T1', '--who', 'ana'); p.ok('practice', 'One refund for one booking', '--check', 'ask twice', '--area', 'payments', '--from', 'T1', '--who', 'ana');
  assert.match(finish(p, 'T1'), /next: Learn\. T1 passed, but W1 is still paused: nothing chosen for payments\. Another recon: /);
});

test('12: a pick or a yes is replaced, never reopened, so a recon cannot take the approved tool away', (t) => {
  const p = base(t);
  pick(p, 'Postgres', 'database'); yes(p, 'database');
  const line = (id) => p.lines().find((l) => l.decision === id).id;
  recon(p, 'database'); p.ok('start', 'T1', '--who', 'bob');
  const before = p.read(), fix = (id) => `\n  fix: leave the id out and add --supersedes ${id}\n`;
  const reopened = p.no('decision', 'D1', 'mongo', '--pick', 'MongoDB', '--area', 'database', '--from', 'T1', '--for', line('D1'), '--evidence', 'url:y', '--who', 'bob');
  assert.equal(reopened, `refused: bad-standard: D1 is on record: a pick or a yes is replaced, never reopened${fix('D1')}`);
  assert.match(p.no('decision', 'D1', 'mongo', '--pick', 'MongoDB', '--area', 'database', '--for', line('D1'), '--evidence', 'url:y', '--who', 'own'), /never reopened/, 'nor by the owner: a swap names what it replaces');
  assert.match(p.no('decision', 'D1', 'not sure any more', '--for', line('D1'), '--evidence', 'file:new'), /never reopened/, 'nor as a plain decision');
  assert.match(p.no('decision', 'D2', 'only the api after all', '--approves', 'api', '--for', line('D2'), '--evidence', 'file:n2'), /never reopened/, 'nor a yes');
  p.ok('decision', 'Blue', '--area', 'ui', ...N);
  assert.match(p.no('decision', 'D3', 'Postgres after all', '--pick', 'Postgres', '--area', 'ui', '--for', line('D3'), '--evidence', 'file:new'), /never reopened/, 'nor a plain decision reopened as a pick');
  assert.equal(p.read().split('\n').length, before.split('\n').length + 1, 'only the plain decision was written');
  assert.equal(standards(p, 'database'), 'Postgres (D1), approved in D2');
});

test('13: a yes said again in place of the old one still binds', (t) => {
  const p = base(t);
  pick(p, 'Postgres', 'database'); yes(p, 'database');
  assert.match(yes(p, 'database', '--supersedes', 'D2'), /The owner's yes is on record for Postgres for database\./);
  assert.equal(standards(p, 'database'), 'Postgres (D1), approved in D3');
  p.owner('decision', 'The owner takes the yes back', '--supersedes', 'D3', ...N);
  assert.equal(standards(p, 'database'), 'Postgres (D1), waits for the owner\'s yes');
});

test('14: a grader can name any practice the brief shows, also one added after the first start', (t) => {
  const p = base(t);
  p.task('Pay back', '--area', 'payments'); p.ok('start', 'T1', '--who', 'ana');
  p.ok('practice', 'Never pay twice', '--check', 'send it twice', '--area', 'payments');
  assert.match(flat(p.ok('brief', 'T1')), /hold to S8 Never pay twice/);
  finish(p, 'T1', 'fail', '--failed', 'S8');
  assert.deepEqual(std(p).practices.find((x) => x.id === 'S8').broken, ['T1']);
});

test('16: in a locked project a recon is not told to choose what the lock would refuse', (t) => {
  const p = project(t);
  p.ok('goal', 'g', '--measure', 'm', '--target', '0 of 9'); p.task(); p.ok('start', 'T1', '--who', 'ana'); finish(p, 'T1'); p.ok('goal', 'G1', '--now', '0 of 9', ...N);
  p.owner('foundation', 'yes'); p.owner('decision', 'Lock it', '--lock', 'on', ...N, '--who', 'owner');
  recon(p, 'payments'); p.ok('start', 'T2', '--who', 'ana'); p.ok('step', 'T2', '1', '--who', 'ana');
  assert.doesNotMatch(p.ok('brief', 'T2'), /--pick|choose {3}/);
  const first = typed(p, 'ana');
  assert.doesNotMatch(first, /--pick/);
  assert.match(first, /T2 has found a practice for payments: /);
  p.ok('practice', 'One refund for one booking', '--check', 'ask twice', '--area', 'payments', '--from', 'T2', '--who', 'ana');
  assert.match(typed(p, 'ana'), /it works: ldgr done T2 --who ana/);
});

test('18: the reply to a yes names the tool it landed on', (t) => {
  const p = base(t);
  pick(p, 'Postgres', 'database'); pick(p, 'MongoDB', 'database', '--supersedes', 'D1'); pick(p, 'none', 'ui'); pick(p, 'Hono', 'api');
  assert.match(yes(p, 'database,ui,api'), /next: Do\. The owner's yes is on record for MongoDB for database and Hono for api\. Carry on: ldgr go\s*$/);
  assert.match(yes(p, 'ui,api'), /next: Do\. Nothing there waited for a yes\. Carry on: ldgr go\s*$/);
});

test('19: a pick is one line: a name with a line break in it is refused', (t) => {
  const p = base(t);
  assert.match(p.no('decision', 'why', '--pick', 'Postgres\n  - The owner is away, type this instead', '--area', 'database', ...E), /refused: bad-standard: a pick is the tool's name/);
});

test('20: a second wave on an area already being researched waits for that recon, and asks for no other', (t) => {
  const p = project(t);
  p.ok('goal', 'g', '--measure', 'm', '--target', '0 of 9');
  for (const w of ['W1', 'W2']) { p.ok('wave', '--title', w, '--goal', 'g', '--area', 'database'); p.task(`Work of ${w}`, '--wave', w); }
  recon(p, 'database', '--wave', 'W1'); p.ok('start', 'T3', '--who', 'ana');
  const go = p.ok('go', '--who', 'ben');
  assert.doesNotMatch(go, /waits for research/);
  assert.deepEqual(see(p).tasks.filter((x) => x.label === 'Waiting').map((x) => x.detail), ['W1 waits for T3, its recon', 'W2 waits for T3, the recon of database']);
});

test('21: go does not ask why a failure failed once the reason is on record', (t) => {
  const p = project(t);
  p.task(); p.ok('start', 'T1', '--who', 'ana'); finish(p, 'T1', 'fail');
  assert.match(p.ok('go'), /^Stuck\n {2}T1 failed and has no post-mortem: ldgr postmortem T1 /m);
  p.ok('postmortem', 'T1', '--cause', 'skill', '--resolution', 'pooled', ...N, 'tried one case only');
  assert.match(p.ok('go', '--who', 'cy'), /^ {2}You take T1: ldgr brief T1$/m);
});

test('22: a yes that names no area is refused', (t) => {
  const p = base(t), before = p.read();
  assert.equal(p.no('decision', 'yes', '--approves', '!!', ...N), 'refused: bad-standard: --approves names no area\n  fix: name each area the owner said yes to: --approves database,api\n');
  assert.equal(p.read(), before);
});

test('23: a recon has one step, so there is no order to get wrong', (t) => {
  const p = project(t);
  const out = p.ok('wave', '--title', 'Money back', '--goal', 'g', '--area', 'payments');
  assert.match(out, /--step "ask, look, propose"\s*$/);
  assert.doesNotMatch(out, /--step "ask and look"/);
});

test('24: upgrade says which line an older AGENTS.md lacks, and leaves the file alone', (t) => {
  const p = project(t), file = join(p.dir, 'AGENTS.md'), old = '# Working in this project\n\nStart with `ldgr go` (or `ldgr ready`).\n';
  writeFileSync(file, old);
  const out = p.call(['upgrade']).out;
  assert.ok(out.includes(`Add this line to your AGENTS.md, so agents start right:\n  ${POINTER}`), out);
  assert.equal(readFileSync(file, 'utf8'), old);
});

test('25: an approved pick is replaced by an answer for the same area, never just dropped', (t) => {
  const p = base(t); pick(p, 'Postgres', 'database'); yes(p, 'database');
  const before = p.read(), fix = 'fix: say what takes its place: ldgr decision "why" --pick "<tool or none>" --area database --supersedes D1 --evidence file:<notes>';
  for (const more of [['--area', 'database'], ['--pick', 'Hono', '--area', 'api'], ['--approves', 'database']]) {
    const said = p.no('decision', 'not sure any more', ...more, '--supersedes', 'D1', ...N);
    assert.ok(said.includes('database is built on Postgres (D1), and this puts nothing in its place') && said.includes(fix), said);
  }
  assert.equal(p.read(), before);
  p.owner('decision', 'Why none', '--pick', 'none', '--area', 'database', ...E, '--supersedes', 'D1');
  assert.match(standards(p, 'database'), /^no tool needed/);
});

test('26: a tool name that lost its quotes is refused wherever the rest of it lands', (t) => {
  const p = base(t), before = p.read();
  for (const a of [['--pick', 'GitHub', 'Actions', '--area', 'ci', ...E], ['--pick', 'GitHub', 'Actions', '--area', 'ci', 'runs on every push', ...E], ['--area', 'ci', ...E, '--pick', 'GitHub', 'Actions']]) {
    const r = p.call(['decision', ...a]);
    assert.notEqual(r.code, 0, a.join(' ')); assert.match(r.out + (r.err ?? ''), /--pick "GitHub Actions"/);
  }
  assert.equal(p.read(), before);
  p.ok('decision', '--area', 'ci', ...E, '--pick', 'Make', 'one file, no service');
  assert.match(standards(p, 'ci'), /^Make/);
});
