// What a project is built on: one answer for each area (a tool, or none needed), proposed by a recon or filed by the owner, approved once,
// carried by every brief of that area, and held open at a wave's first start until it is there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { replay, serialise } from '../core/engine.mjs';
import { view } from '../core/view.mjs';
import { MODULES, openProject, readConfig } from '../core/store.mjs';
import { words } from '../modules/recheck.mjs';
import { TYPED, project } from './helpers.mjs';

const see = (p) => view(openProject(p.dir));
const std = (p) => see(p).modules.standards;
const part = (p, area) => std(p).parts.find((x) => x.area === area);
const flat = (s) => s.replace(/\s+/g, ' ');
const keys = (o) => Object.keys(o).sort().join(' ');
const E = ['--evidence', 'url:https://example.org/page'];
const pick = (p, tool, area, ...more) => p.ok('decision', `Why ${tool}`, '--pick', tool, '--area', area, ...E, ...more);
const yes = (p, areas, ...more) => p.owner('decision', 'The owner said yes', '--approves', areas, '--evidence', 'file:notes', '--who', 'owner', ...more);
const practice = (p, area, ...more) => p.ok('practice', `A rule for ${area}`, '--check', 'c', '--area', area, ...more);
const recon = (p, area, ...more) => p.ok('task', `Recon: ${area}`, '--recon', area, '--accept', 'what it is built on', '--step', 'look', ...more);
/** A goal, and practices for every task and for `database`: S1 to S5, then S6 and S7. */
const base = (t, opts) => { const p = project(t, opts); p.ok('goal', 'Never lose a cent', '--measure', 'wrong balances', '--target', '0 of 200'); p.ok('standards', '--start', 'base,database'); return p; };
const finish = (p, id, result = 'pass', grader = 'ben') => { p.ok('done', id, '--who', 'ana', '--evidence', 'file:n'); return p.ok('verdict', id, '--result', result, '--who', grader, '--evidence', 'file:n'); };
const typed = (p, who) => p.ok('go', ...(who ? ['--who', who] : [])).split('Next\n')[1];
/** Types a command exactly as the tool printed it. */
const type = (p, command) => p.ok(...words(command).slice(1));
const RECON = '--accept "one goal, then for each area a tool, its source and at most 7 practices" --step "ask, look, propose"';
const YES = `${TYPED} foundation yes`;
const rx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

test('a pick answers one area and says what it was chosen over; a second is refused naming the first, unless it replaces it', (t) => {
  const p = project(t);
  const out = p.ok('decision', 'Two shops write at once', '--pick', 'Postgres', '--area', 'Database', '--over', 'SQLite: one writer at a time', '--over', 'A spreadsheet: no rule can hold in it, ever', ...E);
  assert.match(out, /^D1 decision recorded/);
  assert.match(out, new RegExp(`next: Learn\\. database is now Postgres\\. It waits for the owner's yes, given in their own terminal\\. Carry on: ldgr go\\s*$`));
  const l = p.lines().find((x) => x.decision === 'D1');
  assert.deepEqual([l.pick, l.areas, l.over], ['Postgres', ['database'], ['SQLite: one writer at a time', 'A spreadsheet: no rule can hold in it, ever']]);
  assert.deepEqual(see(p).decisions[0].over, [{ name: 'SQLite', why: 'one writer at a time' }, { name: 'A spreadsheet', why: 'no rule can hold in it, ever' }], 'read whole, never split on commas');
  const before = p.read();
  assert.equal(p.no('decision', 'Lighter', '--pick', 'SQLite', '--area', 'database', ...E), 'refused: bad-standard: database is built on Postgres (D1)\n  fix: to change it, add --supersedes D1; a second tool for another need is another area\n');
  assert.equal(p.read(), before, 'nothing is written');
  p.ok('decision', 'Lighter', '--pick', 'SQLite', '--area', 'database', '--supersedes', 'D1', ...E);
  const [now, old] = see(p).decisions;
  assert.deepEqual([now.id, now.pick, now.replaces, now.replaced_by, old.superseded, old.replaced_by], ['D2', 'SQLite', ['D1'], null, true, 'D2']);
  pick(p, 'Redis', 'cache');
  assert.deepEqual(std(p).parts.map((x) => [x.area, x.state, x.id, x.pick, x.earlier]), [['cache', 'chosen', 'D3', 'Redis', []], ['database', 'chosen', 'D2', 'SQLite', ['D1']]], 'two tools for two needs are two areas');
  // A plain decision that replaces a pick leaves the area with no answer.
  p.ok('decision', 'Not sure a cache is needed at all', '--area', 'cache', '--supersedes', 'D3', '--evidence', 'file:n');
  assert.deepEqual((({ state, id, pick, earlier }) => ({ state, id, pick, earlier }))(part(p, 'cache')), { state: 'open', id: null, pick: null, earlier: ['D3'] });
  p.ok('check');
});

test('no tool needed is an answer: --pick none, with its reason, and it needs no yes', (t) => {
  const p = base(t), why = 'The rate is our own formula: nothing is bought or installed';
  assert.match(p.ok('decision', why, '--pick', 'NONE', '--area', 'formula', '--evidence', 'file:spec/kestrel.md'), /next: Learn\. formula needs no tool: on record\. Carry on: ldgr go\s*$/);
  assert.equal(p.lines().at(-1).pick, 'none');
  assert.deepEqual((({ state, id, pick, why, approved, evidence }) => ({ state, id, pick, why, approved, evidence }))(part(p, 'formula')),
    { state: 'none', id: 'D1', pick: null, why, approved: null, evidence: [{ type: 'file', ref: 'spec/kestrel.md' }] });
  p.task('Solve', '--area', 'formula');
  assert.match(p.ok('brief', 'T1'), /^built on formula: no tool needed \(D1\)\n {9}why: The rate is our own formula: nothing is bought or installed$/m);
  assert.doesNotMatch(p.ok('go'), /owner says yes|another tool/);
  assert.ok(!see(p).attention.some((a) => /stack/.test(a.why)));
  assert.match(p.ok('standards'), /\nBuilt on\n {2}formula {2}no tool needed \(D1\)\n/);
  practice(p, 'formula');
  assert.doesNotMatch(p.ok('wave', '--title', 'Rates', '--goal', 'Every rate is right', '--area', 'formula'), /next:/);
  p.task('In the wave', '--wave', 'W1'); p.ok('start', 'T2', '--who', 'ana');
  assert.match(p.no('decision', 'A sheet', '--pick', 'Excel', '--area', 'formula', ...E), /formula needs no tool \(D1\)\n {2}fix: to change it, add --supersedes D1;/);
  yes(p, 'formula');
  assert.equal(part(p, 'formula').approved, null, 'a yes to it is taken and changes nothing');
});

test('a wave waits at its first start until every area it touches has an answer and every tool its yes; a started wave is never judged again', (t) => {
  const p = base(t);
  practice(p, 'api');
  assert.match(p.ok('wave', '--title', 'Sync', '--goal', 'Both shops agree', '--area', 'database,api'),
    new RegExp(`next: Learn\\. W1 is paused: nothing chosen for database, api\\. A short recon first: ldgr task "Recon: database, api" --recon database,api --wave W1 ${rx(RECON)}\\s*$`));
  p.task('One', '--wave', 'W1'); p.task('Two', '--wave', 'W1', '--area', 'queue');
  const before = p.read();
  assert.equal(p.no('start', 'T1', '--who', 'ana'), `refused: wave-not-ready: W1 is paused: nothing chosen for database, api\n  fix: do a short recon: ldgr task "Recon: database, api" --recon database,api --wave W1 ${RECON}; to go anyway, the owner says so: ldgr exception T1 --rule wave-not-ready --evidence type:ref "why"\n`);
  assert.match(p.no('start', 'T2', '--who', 'ana'), /^refused: wave-not-ready: T2 is paused: no practices for queue, and nothing chosen for queue\n/);
  assert.equal(p.read(), before, 'nothing is written');
  assert.deepEqual((({ areas, gate, waits }) => ({ areas, gate, waits }))(see(p).waves[0]), { areas: ['database', 'api', 'queue'], gate: 'waiting', waits: ['no practices for queue', 'nothing chosen for database, api, queue'] });
  pick(p, 'Postgres', 'database'); pick(p, 'none', 'api'); pick(p, 'Kafka', 'queue'); practice(p, 'queue');
  assert.equal(p.no('start', 'T1', '--who', 'ana'), `refused: wave-not-ready: W1 is paused: no yes from the owner for database (Postgres)\n  fix: the owner says yes, in their own terminal: ${YES}; to go anyway, the owner says so: ldgr exception T1 --rule wave-not-ready --evidence type:ref "why"\n`);
  assert.match(p.no('start', 'T2', '--who', 'ana'), /^refused: wave-not-ready: T2 is paused: no yes from the owner for queue \(Kafka\)\n/);
  assert.deepEqual(see(p).waves[0].waits, ['no yes from the owner for database (Postgres), queue (Kafka)']);
  yes(p, 'database,queue');
  assert.equal(see(p).waves[0].gate, 'ready');
  p.ok('start', 'T1', '--who', 'ana');
  // Under way: a swap leaves a tool with no yes, and the wave's other work starts all the same.
  p.owner('decision', 'Why MySQL', '--pick', 'MySQL', '--area', 'database', ...E, '--supersedes', 'D1');
  p.ok('start', 'T2', '--who', 'cy');
  assert.deepEqual((({ gate, waits }) => ({ gate, waits }))(see(p).waves[0]), { gate: 'started', waits: [] });
  // Work outside a wave is never judged, and the owner's exception lets one task of a waiting wave through.
  p.task('Loose', '--area', 'sms'); p.ok('start', 'T3', '--who', 'di');
  p.ok('wave', '--title', 'Texts', '--goal', 'Riders are told', '--area', 'sms'); p.task('Text', '--wave', 'W2');
  assert.match(p.no('start', 'T4', '--who', 'eve'), /W2 is paused/);
  p.owner('exception', 'T4', '--rule', 'wave-not-ready', '--evidence', 'file:mail', 'a trial');
  p.ok('start', 'T4', '--who', 'eve');
  p.ok('check');
});

test('one recon names every bare area of a wave, and a pass with something still missing says so', (t) => {
  const p = base(t);
  p.ok('wave', '--title', 'Sync', '--goal', 'Both shops agree', '--area', 'api,queue'); p.task('Work', '--wave', 'W1');
  recon(p, 'api', '--wave', 'W1'); p.ok('start', 'T2', '--who', 'ana');
  practice(p, 'api', '--from', 'T2', '--who', 'ana'); pick(p, 'Hono', 'api', '--from', 'T2', '--who', 'ana');
  const out = finish(p, 'T2');
  assert.doesNotMatch(out, /can start/);
  assert.match(out, new RegExp(`next: Learn\\. T2 passed, but W1 is still paused: no practices for queue, and nothing chosen for queue, and no yes from the owner for api \\(Hono\\)\\. Another recon: ldgr task "Recon: queue" --recon queue --wave W1 ${rx(RECON)}\\s*$`));
  assert.match(p.no('start', 'T1', '--who', 'cy'), /W1 is paused: no practices for queue, and nothing chosen for queue, and no yes from the owner for api \(Hono\)/);
  recon(p, 'queue', '--wave', 'W1'); p.ok('start', 'T3', '--who', 'ana');
  practice(p, 'queue', '--from', 'T3', '--who', 'ana'); pick(p, 'none', 'queue', '--from', 'T3', '--who', 'ana');
  assert.match(finish(p, 'T3'), new RegExp(`next: Learn\\. What T3 proposed is now held\\. It waits for the owner's yes to Hono for api, given in their own terminal\\. Carry on: ldgr go\\s*$`));
  yes(p, 'api'); p.ok('start', 'T1', '--who', 'cy');
  // A list of areas too long for a title is named by its wave.
  const long = 'identity-and-access,notifications-and-reminders,payments-and-refunds';
  assert.match(p.ok('wave', '--title', 'Wide', '--goal', 'g', '--area', long), new RegExp(`A short recon first: ldgr task "Recon: W2" --recon ${long} --wave W2 `));
  // A recon that passes while another of its wave is still out sends the reader back to go.
  for (const area of ['identity-and-access', 'payments-and-refunds']) recon(p, area, '--wave', 'W2');
  p.ok('start', 'T4', '--who', 'ana');
  assert.match(finish(p, 'T4'), /next: Learn\. T4 passed\. W2 waits for T5, its recon: ldgr go\s*$/);
});

test('a pick from a task holds only when a different agent passes it, and is struck by a fail or a drop', (t) => {
  const p = base(t), row = (id) => see(p).decisions.find((d) => d.id === id);
  const propose = (tool, area, from, who = 'ana') => p.ok('decision', 'Two shops write at once', '--pick', tool, '--area', area, '--over', 'SQLite: one writer', ...E, '--from', from, '--who', who);
  recon(p, 'database');
  assert.match(p.no('decision', 'Early', '--pick', 'Postgres', '--area', 'database', ...E, '--from', 'T1'), /T1 is not in progress, so it cannot propose anything\n {2}fix: ldgr start T1 --who <you>/);
  p.ok('start', 'T1', '--who', 'ana');
  assert.match(propose('Postgres', 'database', 'T1', 'cy'), /^D1 decision recorded.*\nnext: Do\. It holds once a different agent passes T1\. What is still missing: ldgr go --who <you>\s*$/);
  assert.deepEqual((({ state, id, proposed }) => ({ state, id, proposed }))(part(p, 'database')), { state: 'open', id: null, proposed: ['D1'] });
  assert.deepEqual((({ from, proposed, superseded }) => ({ from, proposed, superseded }))(row('D1')), { from: 'T1', proposed: 'T1', superseded: false });
  assert.match(p.ok('go', 'all'), /Active decisions\n {2}none\n/, 'a proposal is not a decision yet');
  assert.match(flat(p.ok('brief', 'T1')), /proposes D1 database: Postgres, because Two shops write at once; not SQLite: one writer; source url:https:\/\/example\.org\/page/);
  assert.match(p.ok('standards'), /waiting for a grade\n {2}D1 database: Postgres, because .* \(T1\)/);
  assert.match(p.no('module', 'off', 'standards'), /T1/);
  p.ok('done', 'T1', '--who', 'ana', '--evidence', 'file:n');
  assert.match(p.no('verdict', 'T1', '--result', 'pass', '--who', 'Cy', '--evidence', 'file:n'), /self-verdict.*proposed/);
  p.ok('verdict', 'T1', '--result', 'fail', '--who', 'ben', '--evidence', 'file:n');
  assert.deepEqual((({ proposed, superseded }) => ({ proposed, superseded }))(row('D1')), { proposed: 'T1', superseded: true }, 'struck');
  assert.deepEqual((({ state, proposed, earlier }) => ({ state, proposed, earlier }))(part(p, 'database')), { state: 'open', proposed: [], earlier: [] });
  p.ok('postmortem', 'T1', '--cause', 'skill', '--resolution', 'retry', '--who', 'ana', '--evidence', 'file:n', 'the choice was not argued');
  p.ok('start', 'T1', '--who', 'ana'); propose('Postgres', 'database', 'T1'); finish(p, 'T1');
  assert.deepEqual((({ state, id, pick, from, proposed, over }) => ({ state, id, pick, from, proposed, over }))(part(p, 'database')),
    { state: 'chosen', id: 'D2', pick: 'Postgres', from: 'T1', proposed: [], over: [{ name: 'SQLite', why: 'one writer' }] });
  assert.equal(row('D2').proposed, null);
  recon(p, 'cache'); p.ok('start', 'T2', '--who', 'ana'); propose('Redis', 'cache', 'T2'); p.ok('drop', 'T2', 'not needed', '--who', 'ana');
  assert.deepEqual([row('D3').superseded, part(p, 'cache').state], [true, 'open']);
  // Two recons for one area: the first to pass holds, and the other's pick is struck.
  for (const id of ['T3', 'T4']) { recon(p, 'queue', '--why', `the look of ${id}`); p.ok('start', id, '--who', 'ana'); propose(id === 'T3' ? 'Kafka' : 'RabbitMQ', 'queue', id); p.ok('done', id, '--who', 'ana', '--evidence', 'file:n'); }
  for (const id of ['T3', 'T4']) p.ok('verdict', id, '--result', 'pass', '--who', 'ben', '--evidence', 'file:n');
  assert.deepEqual([part(p, 'queue').pick, part(p, 'queue').earlier, row('D5').superseded, row('D5').replaced_by], ['Kafka', [], true, 'D4']);
  p.ok('module', 'off', 'standards');
  p.ok('check');
});

test('one yes covers the parts of a wave and binds to the pick: a replaced pick has none, a changed practice changes nothing', (t) => {
  const p = base(t), by = (area) => part(p, area).approved?.id ?? null;
  pick(p, 'Postgres', 'database'); pick(p, 'Hono', 'api');
  const out = yes(p, 'database,api');
  assert.match(out, /next: Do\. The owner's yes is on record for Postgres for database and Hono for api\. Carry on: ldgr go\s*$/);
  assert.doesNotMatch(out, /No brief will show/);
  assert.deepEqual(p.lines().at(-1).approves, ['database', 'api']);
  assert.deepEqual((({ id, who }) => ({ id, who }))(part(p, 'database').approved), { id: 'D3', who: 'owner' });
  assert.ok(part(p, 'database').approved.ts);
  assert.equal(by('api'), 'D3');
  p.ok('practice', 'Indexes are named', '--check', 'c', '--area', 'database'); p.ok('practice', 'A change to a live table is rehearsed', '--check', 'c', '--area', 'database', '--supersedes', 'S6');
  assert.equal(by('database'), 'D3', 'a practice that changes does not touch the yes');
  yes(p, 'database');
  assert.equal(by('database'), 'D3', 'a second yes changes nothing');
  p.owner('decision', 'Why MySQL', '--pick', 'MySQL', '--area', 'database', ...E, '--supersedes', 'D1');
  assert.deepEqual([by('database'), by('api')], [null, 'D3'], 'the new pick has no yes');
  assert.equal(see(p).decisions.find((d) => d.id === 'D1').approved.id, 'D3', 'the replaced pick keeps the yes it had');
  p.owner('decision', 'The owner took it back', '--supersedes', 'D3', '--evidence', 'file:n');
  assert.equal(by('api'), null, 'superseding the yes takes it back');
});

test('a later wave on approved parts is not asked', (t) => {
  const p = base(t);
  pick(p, 'Postgres', 'database'); pick(p, 'none', 'ui'); p.ok('standards', '--start', 'ui'); yes(p, 'database');
  for (const [w, id] of [['W1', 'T1'], ['W2', 'T2']]) {
    assert.doesNotMatch(p.ok('wave', '--title', `Wave ${w}`, '--goal', 'g', '--area', 'database,ui'), /next:|recon|waits/);
    assert.match(p.task('Work', '--wave', w), new RegExp(`\\nnext: Learn\\. ldgr brief ${id}, then ldgr start ${id} --who <you>\\s*$`));
    assert.doesNotMatch(p.ok('go'), /waits for|owner says|\[waiting\]/);
    assert.equal(see(p).waves.at(-1).gate, 'ready');
    p.ok('start', id, '--who', 'ana');
  }
});

test('go never offers work its wave holds back: it prints one line for the wave, and the brief sends back to go', (t) => {
  const p = base(t), cmd = `ldgr task "Recon: database" --recon database --wave W1 ${RECON}`;
  p.ok('wave', 'W1', '--title', 'One truth', '--goal', 'Both shops agree after any outage', '--area', 'database');
  p.task('Read events', '--wave', 'W1'); p.task('Merge events', '--wave', 'W1'); p.task('Loose');
  const go = p.ok('go', '--who', 'ana'), list = go.split('Next\n')[1];
  assert.match(go, /Open tasks\n {2}T1 \[waiting\] Read events\n {2}T2 \[waiting\] Merge events\n {2}T3 \[ready\] Loose\n/);
  assert.match(go, /^ {2}You take T3: ldgr brief T3$/m);
  assert.match(list, /^ {2}You take T3: ldgr brief T3\n {2}W1 waits for research on database: /);
  assert.ok(list.includes(`  W1 waits for research on database: ${cmd}\n`), list);
  assert.doesNotMatch(list, /You take T[12]/);
  assert.match(p.ok('brief', 'T1'), /\nnext: Learn\. W1 waits for research on database: ldgr go\s*$/);
  const [t1] = see(p).tasks;
  assert.deepEqual([t1.status, t1.lane, t1.tone, t1.label, t1.detail, see(p).counts.ready], ['waiting', 'open', 'quiet', 'Waiting', 'W1 waits for research on database', 1]);
  p.ok('drop', 'T3', 'not needed');
  assert.match(p.ok('go'), /Next step\n {2}W1 waits for research on database\n/);
  assert.equal(see(p).counts.ready, 0);
  assert.ok(see(p).attention.some((a) => a.tone === 'info' && a.why === 'W1 waits for research on database' && a.href === '#/timeline/W1' && a.id === 'W1'));
  // Once its recon is filed the wave waits for that, and the recon is the work to take.
  assert.match(type(p, cmd), /^T4 task recorded.*\nnext: Learn\. ldgr brief T4, then ldgr start T4 --who <you>\s*$/);
  const then = p.ok('go');
  assert.match(then, /^Hand out next\n {2}T4 Recon: database: ldgr brief T4$/m);
  assert.match(typed(p, 'zed'), /^ {2}You take T4: ldgr brief T4\n/);
  assert.doesNotMatch(then, /waits for research/);
  assert.match(p.ok('brief', 'T1'), /\nnext: Learn\. W1 waits for T4, its recon: ldgr go\s*$/);
  assert.match(p.no('start', 'T1', '--who', 'ana'), /W1 is paused: nothing chosen for database\n {2}fix: T4 is its recon: ldgr brief T4; to go anyway, the owner says so: ldgr exception T1 /);
  assert.match(p.task('Third', '--wave', 'W1'), /\nnext: Learn\. W1 waits for T4, its recon: ldgr go\s*$/);
});

test('a recon in hand is told what is still missing, one thing at a time, and only then how to finish', (t) => {
  const p = project(t), mine = () => typed(p, 'ana'), from = '--from T2 --who ana';
  p.ok('wave', '--title', 'One', '--goal', 'g', '--area', 'database,ui'); p.task('Work', '--wave', 'W1');
  type(p, /W1 waits for research on database, ui: (ldgr task .*)$/m.exec(p.ok('go'))[1]);
  assert.match(p.ok('start', 'T2', '--who', 'ana'), /next: Learn\. ldgr brief T2 says what to ask, where to look and how to propose\. Close each step \(ldgr step T2 1 --who <you>\), then see what is still missing: ldgr go --who <you>\s*$/);
  const b = p.ok('brief', 'T2'), f = flat(b);
  assert.match(f, /recon Find what database, ui should aim for, be built on and hold to\. Do not start the work itself\. ask /);
  assert.match(f, /choose For each of database, ui: up to three options, one recommended, and the page that says so\. The owner picks the tool; you recommend\. Already in the code\? Record what is there, with the file as evidence\. propose ldgr decision "why this one, max 15 words" --pick "<tool>" --area <area> --over "<other>: why not, max 12 words" --evidence url:<page> --from T2 No tool needed: --pick none, and say why\. ldgr goal "what must be true, max 15 words" --measure "what is counted, max 8 words" --target "0 of 200" --from T2 ldgr practice "a rule, max 15 words" --check "how to test it, max 12 words" --area <area> --from T2, at most 7 To argue with one already held, add --supersedes and its id\. unknown /);
  for (const l of b.split('\n')) assert.ok(l.length <= 80 || l.startsWith('next:'), l);
  const only = (...lines) => { const said = mine(); assert.ok(said.startsWith(`  what must be true: ldgr brief T2\n  step closed: ldgr step T2 1 --who ana --sure <high|medium|low>\n${lines.map((l) => `  ${l}\n`).join('')}  a choice that touches a goal, the stack or another package: `), said); };
  only(`T2 has found the goal: ldgr goal "what must be true, max 15 words" --measure "what is counted, max 8 words" --target "0 of 200" ${from}`);
  assert.match(p.ok('goal', 'Never lose a cent', '--measure', 'wrong balances', '--target', '0 of 200', '--from', 'T2', '--who', 'ana'), /next: Do\. It holds once a different agent passes T2\. What is still missing: ldgr go --who <you>\s*$/);
  for (const area of ['database', 'ui']) {
    only(`T2 has found what ${area} is built on: ldgr decision "why this one, max 15 words" --pick "<tool>" --area ${area} --over "<other>: why not, max 12 words" --evidence url:<page> ${from}`,
      `T2 has found that ${area} needs no tool: ldgr decision "why none is needed, max 15 words" --pick none --area ${area} --evidence file:<notes> ${from}`);
    pick(p, area === 'ui' ? 'none' : 'Postgres', area, '--from', 'T2', '--who', 'ana');
    only(`T2 has found a practice for ${area}: ldgr practice "a rule an agent can follow, max 15 words" --check "how someone else tests it, max 12 words" --area ${area} ${from}`);
    assert.match(practice(p, area, '--from', 'T2', '--who', 'ana'), /next: Do\. It holds once a different agent passes T2\./);
  }
  only('it works: ldgr done T2 --who ana --evidence test:<file>');
  assert.match(finish(p, 'T2'), new RegExp(`next: Learn\\. What T2 proposed is now held\\. It waits for the owner's yes to Postgres for database, given in their own terminal\\. Carry on: ldgr go\\s*$`));
  assert.doesNotMatch(flat(p.ok('brief', 'T2')), /choose|--pick/, 'nothing is left to choose');
  // A recon of one area, with its steps closed.
  recon(p, 'sms'); p.ok('start', 'T3', '--who', 'ana'); p.ok('step', 'T3', '1', '--who', 'ana');
  p.ok('block', 'T3', 'which?', '--who', 'ana'); p.ok('answer', 'T3', 'the first', '--who', 'cy');
  assert.match(p.ok('start', 'T3', '--who', 'ana'), /how to propose\. Then see what is still missing: ldgr go --who <you>\s*$/);
  assert.match(flat(p.ok('brief', 'T3')), /recon Find what this area should aim for, be built on and hold to\..*choose For this area: up to three options.*--pick "<tool>" --area sms .*--area sms --from T3, at most 7/);
});

test('the owner\'s yes and another tool are each one line in go, and one yes line names every part', (t) => {
  const p = base(t), other = '  The owner wants another tool for one of database (D1), api (D2): ldgr decision "why" --pick "<tool>" --area <area> --supersedes <its decision> --evidence file:<notes> --who <you>\n';
  const stack = () => see(p).attention.filter((a) => /^The stack/.test(a.why));
  pick(p, 'Postgres', 'database'); pick(p, 'Hono', 'api'); pick(p, 'none', 'ui');
  const BY_OWNER = 'nothing to type: the owner does this in their own terminal';
  assert.ok(typed(p).includes(`  The owner says yes to Postgres for database and Hono for api: ${BY_OWNER}\n${other}  New work`), typed(p));
  pick(p, 'Kafka', 'queue');
  const list = typed(p, 'pam');
  assert.ok(list.includes(`  The owner says yes to Postgres for database, Hono for api and Kafka for queue: ${BY_OWNER}\n`), list);
  assert.equal(list.match(/The owner says yes/g).length, 1);
  assert.equal(list.match(/another tool/g).length, 1);
  assert.deepEqual(stack(), [{ type: 'Approve', tone: 'warn', why: 'The stack waits for the owner\'s yes: Postgres for database, Hono for api and Kafka for queue', href: '#/built', id: '', you: true }]);
  assert.match(p.ok('go'), /Needs the owner\n {2}The stack waits for the owner's yes: Postgres for database, Hono for api and Kafka for queue\n/);
  pick(p, 'Twilio', 'sms'); pick(p, 'Stripe', 'payments');
  assert.equal(stack()[0].why, 'The stack waits for the owner\'s yes: Postgres for database, Hono for api, Kafka for queue and 2 more');
  yes(p, 'database,api,queue,sms,payments');
  assert.doesNotMatch(p.ok('go'), /owner says yes|The stack/);
  assert.equal(typed(p).match(/another tool/g).length, 1, 'a swap is still one line away once the owner has said yes');
  assert.deepEqual(stack(), []);
});

test('a brief carries what its own areas are built on, why and what was turned down, and nothing for an area with no answer', (t) => {
  const p = base(t);
  p.ok('decision', 'Two shops write at once, and the rule must hold in the table', '--pick', 'Postgres', '--area', 'database', '--over', 'SQLite: one writer at a time', '--over', 'a spreadsheet: no rule can hold in it', ...E);
  p.ok('decision', 'Plain pages from the server; nothing to install', '--pick', 'none', '--area', 'ui', '--evidence', 'file:notes/pages.md');
  pick(p, 'Stripe', 'payments');
  p.ok('decision', 'Rows are never deleted', '--area', 'database', '--evidence', 'file:n');
  yes(p, 'database');
  p.task('Store', '--area', 'database,ui'); p.task('Charge', '--area', 'payments'); p.task('Text', '--area', 'sms'); p.task('Plain');
  const b = p.ok('brief', 'T1');
  assert.match(b, /\nbuilt on database: Postgres \(D1\)\n {9}why: Two shops write at once, and the rule must hold in the table\n {9}not SQLite: one writer at a time\n {9}not a spreadsheet: no rule can hold in it\nbuilt on ui: no tool needed \(D2\)\n {9}why: Plain pages from the server; nothing to install\ndecided {2}D4 Rows are never deleted\nhold to /);
  assert.doesNotMatch(b, /decided {2}D[1235]|Stripe/, 'a pick or a yes is not repeated as a decision, and another area\'s is not shown');
  assert.match(p.ok('brief', 'T2'), /^built on payments: Stripe \(D3\), not approved yet\n {9}why: Why Stripe$/m);
  for (const id of ['T3', 'T4']) assert.doesNotMatch(p.ok('brief', id), /built on|chosen/, id);
  for (const l of b.split('\n')) assert.ok(l.length <= 80, l);
  // A task draws its areas from its wave, as it does its practices.
  p.ok('wave', '--title', 'Pay', '--goal', 'g', '--area', 'payments'); p.task('In the wave', '--wave', 'W1');
  assert.match(p.ok('brief', 'T5'), /^built on payments: Stripe \(D3\), not approved yet$/m);
});

test('a swap with a task in hand is said in its brief, in next and in attention; a passed task keeps what it was built on', (t) => {
  const p = base(t), parts = (id) => see(p).tasks.find((x) => x.id === id).parts, warned = () => see(p).attention.filter((a) => /was started on/.test(a.why));
  pick(p, 'PayPal', 'payments'); yes(p, 'payments');
  for (const title of ['Refund', 'Charge', 'Later']) p.task(title, '--area', 'payments');
  p.ok('start', 'T1', '--who', 'ana'); finish(p, 'T1'); p.ok('start', 'T2', '--who', 'ana');
  const out = p.owner('decision', 'The shop has a Stripe account already', '--pick', 'Stripe', '--area', 'payments', '--over', 'PayPal: a refund takes five days', '--supersedes', 'D1', ...E, '--who', 'cy');
  assert.match(out, new RegExp(`next: Learn\\. payments is now Stripe\\. T2 started on PayPal: their briefs say so\\. It waits for the owner's yes, given in their own terminal\\. Carry on: ldgr go\\s*$`));
  assert.match(p.ok('brief', 'T2'), /^built on payments: Stripe \(D3\), not approved yet\n {9}why: The shop has a Stripe account already\n {9}not PayPal: a refund takes five days\n {9}Started on PayPal \(D1\): check the work against Stripe$/m);
  for (const id of ['T1', 'T3']) assert.doesNotMatch(p.ok('brief', id), /Started on/, id);
  assert.deepEqual(warned(), [{ type: 'Fix', tone: 'warn', why: 'T2 was started on PayPal, and payments is now Stripe', href: '#/task/T2', id: 'T2' }]);
  const old = [{ area: 'payments', id: 'D1', pick: 'PayPal', current: false }];
  assert.deepEqual([parts('T1'), parts('T2'), parts('T3')], [old, old, [{ area: 'payments', id: 'D3', pick: 'Stripe', current: true }]]);
  assert.deepEqual([part(p, 'payments').earlier, part(p, 'payments').approved], [['D1'], null]);
  // Started again, it is built on what is in force now.
  p.ok('block', 'T2', 'which account?', '--who', 'ana'); p.ok('answer', 'T2', 'the shop one', '--who', 'cy'); p.ok('start', 'T2', '--who', 'ana');
  assert.deepEqual([parts('T2')[0].current, warned()], [true, []]);
  assert.doesNotMatch(p.ok('brief', 'T2'), /Started on/);
  assert.deepEqual(parts('T1'), old, 'passed work keeps the pick it was built on');
  // No tool needed can replace a tool, and says the same.
  assert.match(p.owner('decision', 'Why none', '--pick', 'none', '--area', 'payments', ...E, '--supersedes', 'D3'), /next: Learn\. payments needs no tool: on record\. T2 started on Stripe: their briefs say so\. Carry on: ldgr go\s*$/);
  assert.match(p.ok('brief', 'T2'), /^built on payments: no tool needed \(D4\)\n {9}why: Why none\n {9}Started on Stripe \(D3\): it needs no tool now$/m);
  assert.deepEqual(warned().map((a) => a.why), ['T2 was started on Stripe, and payments now needs no tool']);
});

test('an approach takes up to three principles and briefs carry them', (t) => {
  const p = base(t), A = ['approach', 'Phone first', '--tests', 'test first', '--confidence', 'new', '--unknown', 'Do shops share one price list?'];
  assert.equal(p.no(...A, ...['a', 'b', 'c', 'd'].flatMap((x) => ['--principle', x])), 'refused: bad-standard: an approach has at most three principles\n  fix: keep the three that settle arguments; one that can be checked is a practice: ldgr practice "..." --check "..." --area all\n');
  p.ok(...A);
  assert.deepEqual(std(p).approach.principles, []);
  p.ok(...A, '--principle', 'Boring tools before clever ones', '--principle', 'The rider never waits on us');
  assert.deepEqual(std(p).approach.principles, ['Boring tools before clever ones', 'The rider never waits on us']);
  pick(p, 'Postgres', 'database'); p.task('Store', '--area', 'database'); p.task('Plain');
  assert.match(p.ok('brief', 'T1'), /\nunknown {2}Do shops share one price list\?\n {9}Not decided: do not guess; say what you assumed\.\nguide {4}Boring tools before clever ones\nguide {4}The rider never waits on us\nbuilt on database: Postgres \(D1\), not approved yet\n/);
  assert.match(p.ok('brief', 'T2'), /\nguide {4}Boring tools before clever ones\nguide {4}The rider never waits on us\nhold to /);
  assert.match(p.ok('standards'), /\nApproach\n {2}Phone first \(new: try it first\)\n {2}tests: test first\n {2}unknown: Do shops share one price list\?\n {2}principle: Boring tools before clever ones\n {2}principle: The rider never waits on us\n\nBuilt on\n {2}database {2}Postgres \(D1\), waits for the owner's yes\n\nPractices\n/);
});

test('a failed verdict may name a practice the task was held to, and the next brief says which', (t) => {
  const p = base(t), V = ['verdict', 'T1', '--who', 'ben', '--evidence', 'test:T1.check.mjs'];
  practice(p, 'ui');
  p.task('Store', '--area', 'database'); p.ok('start', 'T1', '--who', 'ana'); p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a');
  for (const id of ['S99', 'S8', 'x']) assert.equal(p.no(...V, '--result', 'fail', '--failed', id), `refused: bad-result: ${id} is not a criterion number, or a practice T1 was held to\n  fix: use 1 to 1, or an id from ldgr brief T1\n`);
  assert.equal(p.no(...V, '--result', 'pass', '--failed', 'S7'), 'refused: verdict-inconsistent: a pass names nothing broken\n  fix: use --result fail, or leave --failed S7 out\n');
  const odd = p.call([...V, '--result', 'fail', '--failed', '9']);
  assert.equal(odd.code, 2); assert.match(odd.out, /--failed names a criterion by number, 1 to 1/);
  const out = p.ok(...V, '--result', 'fail', '--failed', '1,S7', 'Two riders held the 10:00 slot');
  assert.doesNotMatch(out, /S7/, 'a verdict prints nothing new');
  const l = p.lines().find((x) => x.kind === 'verdict');
  assert.deepEqual([l.broke, l.criteria], [['S7'], [{ criterion: 'it works', result: 'fail' }]]);
  assert.match(p.ok('brief', 'T1'), /^failed {3}Two riders held the 10:00 slot\n {9}not met: 1\. it works\n {9}broke: S7 Rules that must hold live in the database$/m);
  const failure = () => see(p).failures[0];
  assert.deepEqual(failure(), { id: l.id, task: 'T1', ts: l.ts, who: 'ben', text: 'Two riders held the 10:00 slot', unmet: ['1. it works'], broke: ['S7'], evidence: [{ type: 'test', ref: 'T1.check.mjs' }], because: null });
  assert.deepEqual(std(p).practices.map((x) => x.broken).filter((x) => x.length), [['T1']]);
  p.ok('postmortem', 'T1', '--cause', 'skill', '--resolution', 'retry', '--who', 'ana', '--evidence', 'test:a', 'The check ran in the app, not in the table');
  const why = p.lines().find((x) => x.kind === 'postmortem');
  assert.deepEqual(failure().because, { id: why.id, ts: why.ts, who: 'ana', text: 'The check ran in the app, not in the table', cause: 'skill', resolution: 'retry' });
  // A second failure names nothing, and has no reason yet; the first keeps its own.
  p.ok('start', 'T1', '--who', 'ana'); p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a'); p.ok(...V, '--result', 'fail');
  assert.deepEqual(see(p).failures.map((x) => [x.broke, x.because?.cause ?? null]), [[[], null], [['S7'], 'skill']], 'newest first');
  assert.doesNotMatch(p.ok('brief', 'T1'), /broke:/);
});

test('a goal keeps the evidence behind its count, and every replaced record says what replaced it', (t) => {
  const p = project(t), by = (rows) => rows.map((r) => [r.id, r.replaced_by]);
  p.ok('goal', 'Riders book online', '--measure', 'bookings made online', '--target', '50 of 100 or more');
  assert.deepEqual((({ evidence, by, met }) => ({ evidence, by, met }))(std(p).goals[0]), { evidence: [], by: null, met: null });
  p.ok('goal', 'G1', '--now', '40 of 100', '--evidence', 'file:old.txt', '--who', 'sam');
  p.ok('goal', 'G1', '--now', '60 of 100', '--evidence', 'test:counts/calls.txt', '--who', 'rui');
  assert.deepEqual((({ now, evidence, by, met }) => ({ now, evidence, by, met }))(std(p).goals[0]), { now: '60 of 100', evidence: [{ type: 'test', ref: 'counts/calls.txt' }], by: 'rui', met: true });
  p.ok('goal', 'No phone call is needed', '--measure', 'bookings that needed a call', '--target', '5 of 100 or fewer', '--supersedes', 'G1');
  p.ok('practice', 'Round at each step', '--check', 'c', '--area', 'money'); p.ok('practice', 'Round once, at the end', '--check', 'c', '--area', 'money', '--supersedes', 'S1');
  p.ok('lesson', 'Refunds are rare', '--pattern', 'r'); p.ok('lesson', 'A refund sent twice paid twice', '--pattern', 'r', '--supersedes', 'K1');
  p.ok('assumption', 'Five minutes is enough'); p.ok('assumption', 'Ten minutes is enough', '--supersedes', 'A1');
  p.ok('decision', 'Flat fee', '--area', 'money', '--evidence', 'file:n'); p.ok('decision', 'Ten percent', '--area', 'money', '--evidence', 'file:n', '--supersedes', 'D1');
  const v = see(p), s = v.modules.standards, k = v.modules.knowledge;
  assert.deepEqual([by(s.goals), by(s.practices), by(k.lessons), by(k.assumptions), by(v.decisions)],
    [[['G1', 'G2'], ['G2', null]], [['S1', 'S2'], ['S2', null]], [['K2', null], ['K1', 'K2']], [['A2', null], ['A1', 'A2']], [['D2', null], ['D1', 'D2']]]);
  assert.deepEqual(v.decisions[0].replaces, ['D1']);
  // What a recon argues with is replaced only when it passes, and then says by what.
  recon(p, 'money'); p.ok('start', 'T1', '--who', 'ana');
  p.ok('practice', 'Whole cents only', '--check', 'c', '--area', 'money', '--supersedes', 'S2', '--from', 'T1', '--who', 'ana');
  assert.equal(std(p).practices[1].replaced_by, null);
  finish(p, 'T1');
  assert.deepEqual(by(std(p).practices), [['S1', 'S2'], ['S2', 'S3'], ['S3', null]]);
});

test('the view carries parts, and areas, goals and practices on every task and wave', (t) => {
  const p = base(t, { research: 'yes' }), page = 'https://www.postgresql.org/docs/17/mvcc.html', all = ['S1', 'S2', 'S3', 'S4', 'S5'];
  p.ok('decision', 'Two shops write at once', '--pick', 'Postgres', '--area', 'database', '--evidence', `url:${page}`, '--who', 'sam'); yes(p, 'database');
  p.ok('source', '--url', page, '--hash', 'abc', 'How writers queue'); p.ok('source', '--url', 'notes/shop.txt', '--hash', 'def');
  p.ok('wave', '--title', 'Book', '--goal', 'g', '--area', 'database', '--moves', 'G1');
  p.task('Store', '--wave', 'W1'); p.task('Draw', '--wave', 'W1', '--area', 'ui'); p.task('Text', '--area', 'sms', '--moves', 'G1'); p.task('Plain');
  practice(p, 'new-ground');
  const v = see(p), s = v.modules.standards, [t1, t2, t3, t4] = v.tasks, [w1] = v.waves;
  assert.equal(keys(s), 'approach goals lock parts practices stage');
  assert.equal(keys(s.parts[0]), 'approved area earlier evidence from goals id over pick practices proposed sources state tasks ts waits waves who why');
  assert.deepEqual(s.parts.map((x) => [x.area, x.state]), [['database', 'chosen'], ['sms', 'open'], ['ui', 'open']], 'in order; an area only practices name is not a part, and all never is');
  const { ts, approved, ...database } = s.parts[0];
  assert.deepEqual(database, { area: 'database', state: 'chosen', id: 'D1', pick: 'Postgres', why: 'Two shops write at once', over: [], evidence: [{ type: 'url', ref: page }], who: 'sam', from: null,
    proposed: [], earlier: [], goals: ['G1'], practices: ['S6', 'S7'], tasks: ['T1'], waves: ['W1'], waits: [], sources: [page] });
  assert.ok(ts && approved.ts);
  assert.deepEqual([approved.id, approved.who], ['D2', 'owner']);
  assert.deepEqual(s.parts[2], { area: 'ui', state: 'open', id: null, pick: null, why: '', over: [], evidence: [], who: null, ts: null, from: null, approved: null,
    proposed: [], earlier: [], goals: ['G1'], practices: [], tasks: ['T2'], waves: ['W1'], waits: ['W1'], sources: [] });
  assert.deepEqual((({ tasks, waves, waits, goals }) => ({ tasks, waves, waits, goals }))(s.parts[1]), { tasks: ['T3'], waves: [], waits: [], goals: ['G1'] });
  const shape = ({ areas, moves, practices, parts }) => ({ areas, moves, practices, parts });
  assert.deepEqual(shape(t1), { areas: ['database'], moves: ['G1'], practices: [...all, 'S6', 'S7'], parts: [{ area: 'database', id: 'D1', pick: 'Postgres', current: true }] });
  assert.deepEqual(shape(t2), { areas: ['ui'], moves: ['G1'], practices: all, parts: [{ area: 'ui', id: null, pick: null, current: true }] });
  assert.deepEqual(shape(t3), { areas: ['sms'], moves: ['G1'], practices: all, parts: [{ area: 'sms', id: null, pick: null, current: true }] });
  assert.deepEqual(shape(t4), { areas: [], moves: ['G1'], practices: all, parts: [] }, 'it names no goal, so it is held to the one in force, as its brief says');
  assert.deepEqual((({ areas, moves, practices, gate, waits }) => ({ areas, moves, practices, gate, waits }))(w1),
    { areas: ['database', 'ui'], moves: ['G1'], practices: [...all, 'S6', 'S7'], gate: 'ready', waits: ['no practices for ui', 'nothing chosen for ui'] });
  assert.deepEqual(v.attention.map((a) => [a.tone, a.why, a.href, a.id]), [['info', 'Part of W1 waits for research on ui', '#/timeline/W1', 'W1'], ['info', 'Goal G1 has never been measured: wrong balances', '#/goals', 'G1']]);
  assert.deepEqual([s.lock, v.exceptions, v.failures], [null, [], []]);
  assert.deepEqual(v.modules.sources.items.map((x) => [x.url, x.note]), [['notes/shop.txt', ''], [page, 'How writers queue']]);
  // The wave is answered, then started; a task keeps the practices it started with.
  pick(p, 'none', 'ui'); practice(p, 'ui');
  assert.deepEqual([see(p).waves[0].gate, see(p).waves[0].waits, part(p, 'ui').waits, part(p, 'ui').state], ['ready', [], [], 'none']);
  p.ok('start', 'T1', '--who', 'ana'); practice(p, 'database');
  assert.deepEqual([see(p).waves[0].gate, see(p).tasks[0].practices, part(p, 'database').practices], ['started', [...all, 'S6', 'S7'], ['S6', 'S7', 'S10']]);
  p.owner('exception', 'T1', '--rule', 'no-validation', '--evidence', 'file:notes/sandbox.md', '--who', 'owner', 'The sandbox is down today');
  const [x] = see(p).exceptions, l = p.lines().at(-1);
  assert.deepEqual(x, { id: l.id, task: 'T1', rule: 'no-validation', text: 'The sandbox is down today', who: 'owner', ts: l.ts, evidence: [{ type: 'file', ref: 'notes/sandbox.md' }], signed: true });
});

test('a ledger written before picks replays unchanged, and its unstarted wave is asked once', (t) => {
  const p = base(t), at = openProject(p.dir), opts = { modules: MODULES, enabled: readConfig(at).modules };
  // Lines as the tool wrote them before there were picks: chained, and never judged by today's rules.
  let text = readFileSync(p.ledger, 'utf8'), n = 0;
  const old = (kind, who, extra) => { text += `${serialise(replay(text, opts), { kind, who, ts: new Date(Date.now() + 1000 * ++n).toISOString(), text: extra.title ?? `${extra.task ?? ''} ${kind}`, ...extra })}\n`; };
  old('wave', 'pam', { wave: 'W1', title: 'One truth', goal: 'Both shops agree', areas: ['database'] });
  old('task', 'pam', { task: 'T1', title: 'Read events', acceptance: ['a broken line is reported'], wave: 'W1' });
  old('decision', 'pam', { decision: 'D1', text: 'The newest clock time wins', areas: ['database'], evidence: [{ type: 'file', ref: 'notes.md' }] });
  old('start', 'ana', { task: 'T1' });
  old('done', 'ana', { task: 'T1', evidence: [{ type: 'test', ref: 'a' }] });
  old('verdict', 'dee', { task: 'T1', result: 'pass', criteria: [{ criterion: 'a broken line is reported', result: 'pass' }], evidence: [{ type: 'test', ref: 'b' }] });
  old('aim', 'dee', { aim: 'G1', text: 'G1 is now 0 of 200', now: '0 of 200', evidence: [{ type: 'test', ref: 'count' }] });
  old('wave', 'pam', { wave: 'W2', title: 'Later', goal: 'More of the same', areas: ['database'] });
  old('task', 'pam', { task: 'T2', title: 'Merge events', acceptance: ['any order gives the same result'], wave: 'W2' });
  writeFileSync(p.ledger, text); rmSync(p.head);
  p.ok('pin-head', '--adopt'); p.ok('check');
  const v = see(p), [d] = v.decisions;
  assert.deepEqual([d.pick, d.over, d.from, d.proposed, d.approves, d.approved, d.replaces, d.replaced_by], [null, [], null, null, [], null, [], null]);
  assert.deepEqual(v.waves.map((w) => w.gate), ['started', 'waiting']);
  assert.deepEqual((({ now, evidence, by, met }) => ({ now, evidence, by, met }))(v.modules.standards.goals[0]), { now: '0 of 200', evidence: [{ type: 'test', ref: 'count' }], by: 'dee', met: true });
  assert.deepEqual(v.tasks[0].parts, [{ area: 'database', id: null, pick: null, current: true }]);
  assert.match(p.ok('brief', 'T1'), /decided {2}D1 The newest clock time wins/);
  // The wave that was under way goes on; the one not yet started is asked, and go says so before anyone meets the refusal.
  p.task('More', '--wave', 'W1'); p.ok('start', 'T3', '--who', 'ana');
  const go = p.ok('go', 'all');
  assert.match(go, /^ {2}T2 \[waiting\] Merge events/m);
  assert.match(go, /W2 waits for research on database: ldgr task "Recon: database" --recon database --wave W2 /);
  assert.match(p.no('start', 'T2', '--who', 'ana'), /W2 is paused: nothing chosen for database/);
  pick(p, 'none', 'database'); p.ok('start', 'T2', '--who', 'cy');
  assert.doesNotMatch(p.ok('wave', '--title', 'Third', '--goal', 'g', '--area', 'database'), /next:/, 'asked once');
  p.ok('check');
});

test('with standards off the new flags are refused and the view keeps its shape', (t) => {
  const p = project(t, { runs: 'people' });
  p.ok('wave', '--title', 'A', '--goal', 'b'); p.task('One', '--wave', 'W1');
  for (const flags of [['--pick', 'Postgres', '--area', 'database'], ['--approves', 'database'], ['--over', 'x: y'], ['--from', 'T1']]) {
    const r = p.call(['decision', 'Why', ...flags, '--evidence', 'file:n']);
    assert.equal(r.code, 2, flags[0]); assert.match(r.out, /belongs to the standards module, which is off\n {2}fix: ldgr module on standards/, flags[0]);
  }
  assert.match(p.no('approach', 'x', '--tests', 'y', '--confidence', 'new', '--principle', 'z'), /belongs to the standards module, which is off/);
  p.ok('start', 'T1', '--who', 'ana'); p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a');
  assert.match(p.no('verdict', 'T1', '--result', 'fail', '--failed', 'S1', '--who', 'ben', '--evidence', 'test:b'), /refused: bad-result: S1 is not a criterion number, or a practice T1 was held to/);
  p.ok('verdict', 'T1', '--result', 'fail', '--who', 'ben', '--evidence', 'test:b');
  p.ok('decision', 'Plain', '--evidence', 'file:n');
  const v = see(p), [task] = v.tasks, [wave] = v.waves, [d] = v.decisions;
  assert.equal(v.modules.standards, undefined);
  assert.deepEqual([task.areas, task.moves, task.practices, task.parts, task.claim_changed], [[], [], [], [], false]);
  assert.deepEqual([wave.areas, wave.moves, wave.practices, wave.gate, wave.waits], [[], [], [], null, []]);
  assert.equal(keys(d), 'approved approves areas evidence from id mode over pick proposed replaced_by replaces rule superseded text ts who');
  assert.deepEqual([v.failures.length, v.failures[0].broke, v.exceptions], [1, [], []]);
  // Off, its state is still kept: what was chosen is there when it comes back.
  const q = base(t);
  pick(q, 'Postgres', 'database'); q.task('Store', '--area', 'database'); q.ok('module', 'off', 'standards');
  assert.deepEqual([see(q).decisions.find((x) => x.pick).pick, see(q).tasks[0].parts], ['Postgres', []]);
  q.ok('module', 'on', 'standards');
  assert.deepEqual([part(q, 'database').pick, see(q).tasks[0].parts], ['Postgres', [{ area: 'database', id: 'D1', pick: 'Postgres', current: true }]]);
});

test('every refusal of a pick or a yes names its fix', (t) => {
  const p = base(t), D = (...flags) => ['decision', 'Why', ...flags, ...E];
  recon(p, 'api'); recon(p, 'api', '--why', 'a second look'); p.ok('start', 'T1', '--who', 'ana');
  pick(p, 'Postgres', 'database'); pick(p, 'none', 'ui'); pick(p, 'Hono', 'api', '--from', 'T1', '--who', 'ana');
  const name = ['a pick is the tool\'s name: 1 to 60 characters, no colon', 'put the reason in the sentence: ldgr decision "why this one" --pick Postgres --area database --evidence url:<page>'];
  const belongs = 'add --pick "<tool>" --area <area>, or leave it out', why = 'write it as --over "SQLite: one writer at a time", or leave --over out';
  for (const [args, said, fix] of [
    [D('--pick', 'Redis'), 'a pick says which area it answers', 'add --area database'],
    [D('--pick', 'Redis', '--area', 'cache,queue'), 'a pick answers one area', 'file it once for each area; two tools for two needs are two areas'],
    [D('--pick', 'Redis', '--area', 'all'), 'a pick answers one area', 'file it once for each area; two tools for two needs are two areas'],
    [D('--pick', 'Redis: the fast one', '--area', 'cache'), ...name], [D('--pick', 'x'.repeat(61), '--area', 'cache'), ...name], [D('--pick', '<tool>', '--area', 'cache'), ...name], [D('--pick', ' ', '--area', 'cache'), ...name],
    [D('--over', 'SQLite: one writer', '--area', 'cache'), '--over belongs to a pick', belongs], [D('--from', 'T1', '--area', 'cache'), '--from belongs to a pick', belongs],
    [D('--pick', 'Redis', '--area', 'cache', '--over', 'SQLite'), '--over "SQLite" does not say why not', why], [D('--pick', 'Redis', '--area', 'cache', '--over', '<other>: why not'), '--over "<other>: why not" does not say why not', why],
    [D('--pick', 'MySQL', '--area', 'database'), 'database is built on Postgres (D1)', 'to change it, add --supersedes D1; a second tool for another need is another area'],
    [D('--pick', 'React', '--area', 'ui'), 'ui needs no tool (D2)', 'to change it, add --supersedes D2; a second tool for another need is another area'],
    [D('--pick', 'Express', '--area', 'api', '--from', 'T1'), 'T1 already proposes Hono for api (D3)', 'to change it, add --supersedes D3'],
    [D('--pick', 'MySQL', '--area', 'database', '--supersedes', 'D1', '--from', 'T1'), 'D1 is in force: a recon proposes, the owner swaps', 'leave --from out: ldgr decision "why" --pick "<tool>" --area database --supersedes D1 --evidence url:<page>'],
    [D('--pick', 'Redis', '--area', 'cache', '--from', 'x'), '"x" is not a task', 'name the task that proposes it, such as --from T7, or none'],
    [D('--pick', 'Redis', '--area', 'cache', '--from', 'T2'), 'T2 is not in progress, so it cannot propose anything', 'ldgr start T2 --who <you>'],
    [D('--pick', 'Redis', '--area', 'cache', '--approves', 'database'), 'a pick and its yes are two lines', 'file the pick, then: ldgr decision "the owner\'s words" --approves database --evidence file:<notes>'],
    [D('--approves', 'sms'), 'nothing is chosen for sms yet', 'choose first: ldgr decision "why this one" --pick "<tool>" --area sms --evidence url:<page>'],
    [D('--approves', 'database,api'), 'Hono for api waits for a grade on T1', 'ldgr brief T1'],
  ]) {
    const before = p.read();
    assert.equal(p.no(...args), `refused: bad-standard: ${said}\n  fix: ${fix}\n`, args.join(' '));
    assert.equal(p.read(), before, 'nothing is written');
  }
  // The task that proposed one may change its own mind.
  p.ok(...D('--pick', 'Express', '--area', 'api', '--from', 'T1', '--supersedes', 'D3'), '--who', 'ana');
  assert.deepEqual([part(p, 'api').proposed, see(p).decisions.find((d) => d.id === 'D3').replaced_by], [['D4'], 'D4']);
});

test('a recon\'s brief stops offering a pick for an area it has proposed for: typed again as printed it would be refused', (t) => {
  const p = base(t), offered = () => [...flat(p.ok('brief', 'T1')).matchAll(/--pick "<tool>" --area (\S+) --over .*? --from T1/g)].map((m) => m[1]);
  recon(p, 'database,cache'); p.ok('start', 'T1', '--who', 'ana');
  assert.deepEqual(offered(), ['<area>']);
  pick(p, 'Postgres', 'database', '--from', 'T1', '--who', 'ana');
  assert.deepEqual(offered(), ['cache'], 'the one area still open is named');
  pick(p, 'Redis', 'cache', '--from', 'T1', '--who', 'ana');
  assert.deepEqual(offered(), []);
});
