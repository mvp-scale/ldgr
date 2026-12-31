// Foundation: the five things a project stands on, each not defined, proposed or the owner's. What nobody has said is one small question
// at a time, never a guess. An agent proposes, with where it saw it; only the owner's signature makes it theirs. Work is never held.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openProject } from '../core/store.mjs';
import { view } from '../core/view.mjs';
import { renderPage } from '../console/render.js';
import { fillDraft, project } from './helpers.mjs';

const text = (html) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const see = (p) => view(openProject(p.dir));
const page = (p, name) => text(renderPage(see(p), name, { now: Date.now(), folds: {} }));
const PHASES = ['Find: search, compare', 'Book: slot, deposit', 'Hand over: drop off, photos', 'Follow: progress, changes', 'Collect: bill, pickup'].flatMap((x) => ['--phase', x]);

test('a new project needs none of the five yet: nothing is missing, nobody is asked, and go itself shows how to set a goal', (t) => {
  const p = project(t), out = p.ok('foundation');
  assert.match(out, /^Foundation: nothing needed yet$/m);
  for (const name of ['Pitch', 'Domain', 'Journey', 'Goals', 'Stack']) assert.match(out, new RegExp(`^ {2}${name} +not needed yet$`, 'm'));
  assert.match(out, /May I take a quick look at how this is built\?/);
  assert.match(out, /^Nothing is needed yet\. Begin with a goal: ldgr goal "/m);
  for (const said of [out, p.ok('go'), p.ok('go', 'all'), p.ok('go', '--who', 'ana')]) assert.doesNotMatch(said, /missing|Ask the owner|Needs the owner|^Foundation: \d/m);
  assert.doesNotMatch(p.ok('go'), /Foundation/);
  assert.match(p.ok('go'), /ldgr goal "what must be true/, 'a cleared planner is not stuck');
});

test('each of the five is asked for when the work needs it, one small question at a time', (t) => {
  const p = project(t), state = (name) => new RegExp(`^ {2}${name} +(.*)$`, 'm').exec(p.ok('foundation'))[1];
  p.ok('wave', '--title', 'First', '--goal', 'a bill is split');
  assert.deepEqual(['Pitch', 'Domain', 'Journey', 'Goals', 'Stack'].map(state), ['missing', 'not needed yet', 'not needed yet', 'missing', 'not needed yet']);
  const out = p.ok('foundation');
  assert.match(out, /^Foundation: 0 of 2 settled$/m);
  assert.match(out, /^Ask the owner: Why does this project exist\?\n {2}then: ldgr foundation pitch "/m);
  assert.equal(out.match(/^Ask the owner/gm).length, 1, 'one at a time');
  assert.match(p.ok('go'), /^Foundation: 0 of 2 settled, next: ldgr foundation$/m);
  assert.doesNotMatch(p.ok('go', '--who', 'ana'), /Foundation/, 'a worker is not asked');
  p.ok('task', 'Recon: money', '--recon', 'money', '--wave', 'W1', '--accept', 'one tool', '--step', 'look');
  assert.deepEqual(['Domain', 'Stack'].map(state), ['missing', 'missing: money'], 'research is open, and it names an area');
  p.ok('drop', 'T1', 'not now', '--who', 'ana');
  assert.deepEqual(['Domain', 'Stack'].map(state), ['not needed yet', 'not needed yet'], 'worked out from the ledger, never stored');
  assert.match(p.no('task', 'Early', '--accept', 'ok', '--phase', 'slot'), /no journey is signed yet[\s\S]*fix: [^\n]*ldgr foundation journey --phase/, 'the refusal says how to propose one');
});

test('an agent proposes with where it saw it, the owner\'s signature makes it theirs, and nothing else does', (t) => {
  const p = project(t);
  p.ok('foundation', 'pitch', 'Riders get their bike fixed without losing a day', '--evidence', 'file:notes.txt', '--who', 'ana');
  assert.match(p.ok('foundation'), /^ {2}Pitch +proposed: Riders get their bike fixed without losing a day \(F1, by ana, seen in notes\.txt\)$/m);
  assert.doesNotMatch(p.ok('foundation'), /^Ask the owner/m, 'nothing else is needed while the first waits');
  assert.match(p.no('foundation', 'yes', '--who', 'owner'), /needs the owner/, 'a name is not a signature');
  p.ok('foundation', 'domain', 'Everyday services, small sums of money', '--who', 'ana');
  assert.ok(see(p).attention.some((a) => a.you && a.type === 'Approve' && /foundation waits for the owner's yes: Pitch, Domain/.test(a.why)));
  p.owner('foundation', 'yes');
  const out = p.ok('foundation');
  assert.match(out, /^Foundation: 2 of 2 settled$/m);
  assert.match(out, /^ {2}Pitch +yours: Riders get their bike fixed/m);
  assert.ok(!see(p).attention.some((a) => /foundation/.test(a.why)));
  assert.match(p.no('foundation', 'yes'), /nothing is proposed/);
});

test('what is the owner\'s stands until they sign what replaces it, and the old one is kept', (t) => {
  const p = project(t);
  p.ok('foundation', 'pitch', 'The first pitch', '--who', 'ana'); p.owner('foundation', 'yes');
  assert.match(p.no('foundation', 'pitch', 'A better pitch', '--who', 'bo'), /bad-foundation[\s\S]*says why[\s\S]*--why/);
  p.ok('foundation', 'pitch', 'A better pitch', '--why', 'nobody understood it', '--who', 'bo');
  assert.match(p.ok('foundation'), /^ {2}Pitch +yours: The first pitch\n {11}proposed instead: A better pitch \(F2, by bo, because nobody understood it\)$/m);
  p.ok('foundation', 'pitch', 'A better pitch still', '--why', 'shorter', '--who', 'bo');
  p.owner('foundation', 'yes');
  const pitch = see(p).modules.foundation.parts.find((x) => x.id === 'pitch');
  assert.deepEqual([pitch.state, pitch.text, pitch.proposal, pitch.earlier.map((x) => x.text)], ['yours', 'A better pitch still', null, ['The first pitch']]);
  p.ok('check');
});

test('a journey is 5 to 7 phases of 2 to 4 areas, and an area is in one phase only', (t) => {
  const p = project(t), journey = (...phases) => ['foundation', 'journey', ...phases.flatMap((x) => ['--phase', x])];
  assert.match(p.no(...journey('Find: search, compare')), /bad-foundation[\s\S]*5 to 7 phases/);
  assert.match(p.no('foundation', 'journey', ...PHASES.slice(0, 8), '--phase', 'Collect: bill'), /Collect[\s\S]*2 to 4 areas/);
  assert.match(p.no('foundation', 'journey', ...PHASES.slice(0, 8), '--phase', 'Collect: bill, search'), /search is in Find and in Collect/);
  assert.match(p.no('foundation', 'wish', 'x'), /pitch, domain, journey/);
  assert.match(p.no('foundation', 'pitch'), /no-text|say it/);
  p.ok('foundation', 'journey', ...PHASES, '--for', 'riders', '--who', 'ana');
  assert.match(p.ok('foundation'), /^ {2}Journey +proposed: riders: Find, Book, Hand over, Follow, Collect \(F1, by ana\)$/m);
  assert.match(page(p, 'journey'), /Phase 1 Find search compare/);
});

test('a journey the released contract holds is the one there is: it is read from there, and a second is refused', (t) => {
  const p = project(t, { journey: 'yes' });
  fillDraft(p.dir); p.owner('release', 'v1.1', '--by', 'owner');
  assert.match(p.ok('foundation'), /^ {2}Pitch +yours: .+\n {2}Domain +not needed yet\n {2}Journey +yours: Arrive \(contract v1\.1\)$/m);
  assert.match(p.no('foundation', 'journey', ...PHASES), /the journey is in contract v1\.1[\s\S]*ldgr draft/);
  assert.match(page(p, 'journey'), /Phase 1 Arrive/);
});

test('goals and the stack are read from where they already live', (t) => {
  const p = project(t);
  p.ok('goal', 'No wrong balance', '--measure', 'wrong balances', '--target', '0 of 200');
  p.ok('decision', 'Two shops write at once', '--pick', 'Postgres', '--area', 'database', '--evidence', 'file:notes.txt');
  assert.match(p.ok('foundation'), /^ {2}Goals +proposed: No wrong balance \(G1\)\n {2}Stack +proposed: Postgres for database$/m);
  p.owner('decision', 'yes', '--approves', 'database', '--evidence', 'file:notes.txt');
  assert.match(p.ok('foundation'), /^Foundation: 1 of 2 settled$/m, 'a goal nobody signed is not settled');
  assert.ok(!see(p).attention.some((a) => /foundation/.test(a.why)), 'a goal alone does not call the owner');
  assert.match(p.ok('foundation'), /The owner says yes to Goals, in their own terminal/);
  p.owner('foundation', 'yes');
  assert.match(p.ok('foundation'), /^Foundation: 2 of 2 settled$/m);
  assert.match(p.ok('foundation'), /^ {2}Goals +yours: No wrong balance$/m);
  p.ok('goal', 'Nobody waits', '--measure', 'waits', '--target', '0 of 10');
  assert.match(p.ok('foundation'), /^ {2}Goals +proposed: Nobody waits \(G2\)$/m, 'a new goal needs its own yes');
});

test('a signature on record replays whatever is switched on or off since', (t) => {
  const p = project(t);
  p.ok('goal', 'No wrong balance', '--measure', 'wrong balances', '--target', '0 of 200'); p.owner('foundation', 'yes');
  p.ok('module', 'off', 'standards', '--who', 'owner');
  p.ok('check');
  assert.match(p.ok('foundation'), /^Foundation: nothing needed yet$/m, 'goals and the stack have no home now');
  p.ok('module', 'on', 'standards');
  assert.match(p.ok('foundation'), /^ {2}Goals +yours: No wrong balance$/m);
});

test('the way to type a journey is said whole, and help on one command is that command', (t) => {
  const p = project(t);
  assert.match(p.no('task', 'Hold a slot', '--accept', 'ok', '--phase', 'slot'), /fix: [^\n]*ldgr foundation journey --phase "Find: search, compare" --phase "Book: slot, deposit" \.\.\. --for "who goes through it" --who <you>\n {2}all 5 to 7 phases in one command, each with 2 to 4 areas/);
  assert.match(p.ok('help', 'foundation'), /^foundation {4}the five things[\s\S]*foundation journey --phase/);
  assert.ok(p.ok('help', 'foundation').split('\n').length < 8);
  assert.match(p.ok('help', 'verdict'), /^verdict <id> --result pass\|fail/);
});

const settledJourney = (t) => { const p = project(t); p.ok('foundation', 'journey', ...PHASES, '--for', 'riders', '--who', 'ana'); p.owner('foundation', 'yes'); return p; };

test('a task names its phase or its area, the brief shows it, and what is left is counted there', (t) => {
  const p = settledJourney(t);
  p.ok('task', 'Hold a slot', '--accept', 'ok', '--step', 'a', '--phase', 'slot');
  p.ok('task', 'Bill at pickup', '--accept', 'ok', '--step', 'a', '--phase', 'collect');
  assert.match(p.no('task', 'Fly', '--accept', 'ok', '--phase', 'air'), /bad-foundation: "air" is in no phase[\s\S]*Find, Book, Hand over, Follow, Collect/);
  assert.match(p.ok('brief', 'T1'), /^phase {4}Book: slot$/m);
  assert.match(p.ok('brief', 'T2'), /^phase {4}Collect$/m);
  const { phases } = see(p).left;
  assert.deepEqual(phases.map((x) => [x.name, x.tasks.left]), [['Find', 0], ['Book', 1], ['Hand over', 0], ['Follow', 0], ['Collect', 1]]);
  assert.match(project(t).no('task', 'Early', '--accept', 'ok', '--phase', 'slot'), /no journey is signed yet/);
});

test('closing a wave asks whether the foundation is still true, and one word says so', (t) => {
  const p = settledJourney(t);
  p.ok('module', 'off', 'standards', '--who', 'owner');
  p.ok('wave', '--title', 'First', '--goal', 'g'); p.ok('task', 'One', '--accept', 'ok', '--step', 'a', '--wave', 'W1'); p.ok('drop', 'T1', 'not needed', '--who', 'ana');
  assert.match(p.ok('ceremony', '--closes', 'W1', 'learned', '--who', 'lead'), /next: .*Ask the owner: Journey, still true\? Yes: ldgr foundation still\. Changed: ldgr foundation <name> "\.\.\." --why "\.\.\."/);
  p.ok('foundation', 'still', '--who', 'lead');
  assert.match(p.ok('foundation'), /^Looked at again after W1: still true$/m);
});

test('a change of direction lists what it touches', (t) => {
  const p = settledJourney(t);
  p.ok('goal', 'No wrong balance', '--measure', 'wrong balances', '--target', '0 of 200');
  p.ok('task', 'Hold a slot', '--accept', 'ok', '--step', 'a', '--phase', 'slot'); p.ok('task', 'Take a photo', '--accept', 'ok', '--step', 'a', '--phase', 'photos');
  const out = p.ok('foundation', 'journey', ...PHASES.slice(0, 2), '--phase', 'Agree: price, day', ...PHASES.slice(4), '--why', 'shops set the slot', '--who', 'ana');
  assert.match(out, /^It touches: T1 \(in slot, which is gone\)\. Ask about each\.$/m);
  p.ok('foundation', 'pitch', 'One', '--who', 'ana'); p.owner('foundation', 'yes');
  assert.match(p.ok('foundation', 'pitch', 'Two', '--why', 'a new customer', '--who', 'ana'), /^It touches: G1, T1 and T2\. Ask about each\.$/m);
});

test('the pages say what stands, what waits and what to ask; work is never held', (t) => {
  const p = project(t);
  assert.match(page(p, 'pitch'), /Not needed yet\. Why does this project exist\?/);
  assert.match(page(p, 'domain'), /Not needed yet\. What world is this project in\?/);
  p.ok('wave', '--title', 'First', '--goal', 'g');
  assert.match(page(p, 'pitch'), /Missing\. Why does this project exist\?/);
  p.ok('foundation', 'domain', 'Everyday services', '--evidence', 'file:notes.txt', '--who', 'ana');
  assert.match(page(p, 'domain'), /Proposed .*Everyday services .*by ana.*notes\.txt.*foundation yes/);
  p.ok('foundation', 'pitch', 'Riders lose no time. Shops fill their week.', '--who', 'ana');
  p.owner('foundation', 'yes');
  assert.match(page(p, 'overview'), /^ ?proj Riders lose no time\. /);
  p.task(); p.ok('start', 'T1', '--who', 'ana');
  const off = project(t); off.ok('module', 'off', 'foundation');
  assert.doesNotMatch(off.ok('go'), /Foundation/);
});
