// Fixit is a made-up bike repair booking service: a finished example with every module on, so every screen has something to show.
// Every line is written through the tool, so it is checked, chained, pinned and warned on exactly as real work would be. Times are
// relative to now, so stalled, late and "this week" look right on the day it is written.
//   node examples/fixit/make-ledger.mjs [--fresh] [--project <dir>]     --fresh writes it again
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import { append, createEmptyLedger, load, projectAt, release, signWith } from '../../core/store.mjs';
import { METHODS } from '../../core/owner.mjs';
import { PACKS } from '../../modules/standards.mjs';
import recheck, { runRerun } from '../../modules/recheck.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const at = process.argv.indexOf('--project');
const root = at > 0 ? resolve(process.argv[at + 1]) : HERE;
const project = projectAt(root);

if (existsSync(project.ledger) && !process.argv.includes('--fresh')) {
  console.log('the example ledger exists; add --fresh to write it again');
  process.exit(1);
}
for (const f of [project.ledger, project.head, project.next]) rmSync(f, { force: true });
writeFileSync(project.config, `# The example project's settings: every module on.\n${YAML.stringify({
  name: 'Fixit', modules: ['foundation', 'journey', 'knowledge', 'patterns', 'recheck', 'reports', 'runs', 'sessions', 'sources', 'spend', 'standards', 'tryout', 'watch'], budget: 60,
})}`);
writeFileSync(join(project.dir, '.gitignore'), 'ledger.jsonl.lock*\nledger.jsonl.next\n*.tmp-*\nnow.json\nnow.lock*\n');
createEmptyLedger(project);

const DATA = join(root, 'checks', 'data.json');
const data = {
  slots: [{ at: '09:00', taken: true }, { at: '10:00', taken: false }, { at: '11:00', taken: false }, { at: '14:00', taken: false }, { at: '15:00', taken: false }],
  shops: [{ name: 'Spoke and Chain', free: true }, { name: 'Canal Cycles', free: true }, { name: 'Hill Street Wheels', free: false }],
};
const save = () => writeFileSync(DATA, `${JSON.stringify(data, null, 1)}\n`);
save();
const SLOTS = 'node checks/slots.mjs';
const LISTING = 'node checks/listing.mjs';

const now = Date.now();
const ago = (hours) => new Date(now - hours * 36e5).toISOString();
const ev = (type, ref) => [{ type, ref }];
const lines = [];
const line = (hours, kind, who, extra) => lines.push({ kind, who, ts: ago(hours), ...extra });

const space = (capability, goal) => {
  const [stage, domain] = { listing: ['discover', 'D01'], scheduling: ['book', 'D02'], payment: ['book', 'D02'], repair: ['visit', 'D03'],
    handover: ['visit', 'D03'], reminders: ['return', 'D04'] }[capability];
  return { stage, domain, capability, ...(goal ? { goal } : {}) };
};
// What each capability touches and which goal it moves.
const AREAS = { listing: ['ui'], scheduling: ['ui', 'database'], payment: ['money'], repair: ['ui'], handover: ['ui'], reminders: ['sms'] };
const MOVES = { payment: 'G2', repair: 'G2' };
const acceptance = {};
// The practice the failed approval link broke: the second of the ui pack, after the base and money packs.
const PHONE = `S${PACKS.base[2].length + PACKS.money[2].length + 2}`;
function task(hours, id, title, capability, goal, extra = {}) {
  acceptance[id] = extra.acceptance ?? ['works for a rider on a phone'];
  line(hours, 'task', 'planner', { task: id, title, text: title, ...space(capability, goal), areas: AREAS[capability], moves: [MOVES[capability] ?? 'G1'], ...extra, acceptance: acceptance[id] });
}
const start = (hours, id, who) => line(hours, 'start', who, { task: id, text: `${id} started` });
const step = (hours, id, who, n, text, extra = {}) => line(hours, 'step', who, { task: id, step: n, text, ...extra });
const done = (hours, id, who, text, evidence, extra = {}) => line(hours, 'done', who, { task: id, text, evidence, ...extra });
const verdict = (hours, id, result, text, evidence, extra = {}) => line(hours, 'verdict', 'reviewer', { task: id, result, text, evidence, criteria: acceptance[id].map((criterion) => ({ criterion, result })), ...extra });

// The first day: the contract is released and the spending guard set, both on the record.
release(project, 'v1.0', { by: 'kit example (made up)', ts: ago(340) });
// The owner sets their key on the first day, so every approval here is signed. The passphrase of this made-up owner is published.
const owner = METHODS[0].create('fixit demo passphrase only');
signWith({ said: null, sign: owner.sign });
line(340, 'key', 'owner', { key: 'K1', project: 'fixit-made-up', method: METHODS[0].id, ...owner.fields, text: 'owner key set' });
line(340, 'decision', 'owner', { decision: 'D1', guard: 60, text: 'spending guard set to $60.00', evidence: ev('config', 'budget=60') });

// What it stands on: proposed by an agent on the first day, and signed by the owner. Its journey is in its contract.
line(339, 'foundation', 'planner', { row: 'F1', part: 'pitch', text: 'Riders get their bike fixed without losing a day; shops fill their week without chasing anyone.', evidence: ev('file', 'notes/owner-week-1.txt') });
line(338.9, 'foundation', 'planner', { row: 'F2', part: 'domain', text: 'Local repair services: small sums of money, and people\'s own things' });

// What the whole project is measured on, how it will be done, and what it holds to from the first day.
line(336, 'aim', 'owner', { aim: 'G1', text: 'A rider gets the bike booked without a phone call', measure: 'bookings that needed a call', target: '5 of 100 or fewer' });
line(336, 'aim', 'owner', { aim: 'G2', text: 'Nobody pays for work they did not agree to', measure: 'bills with work not agreed', target: '0 of 100' });
line(335.5, 'foundation', 'owner', { yes: ['F1', 'F2', 'G1', 'G2'], text: 'yes to Pitch, Domain and Goals' });
line(335, 'approach', 'owner', { text: 'Phone first, one shop at a time, on real bookings', tests: 'test first, then people try it on a small phone', confidence: 'new', unknown: ['Do shops share one price list?'],
  principles: ['Boring tools before clever ones', 'The rider never waits on us'] });
for (const [name, h] of [['base', 334], ['money', 333], ['ui', 332], ['database', 331]]) for (const [text, check] of PACKS[name][2]) line(h, 'practice', 'owner', { text, check, area: PACKS[name][0], basis: PACKS[name][1] });
// What it is built on. The pages need no tool, and the map is chosen before the first wave lists a shop; the other parts wait for week two.
line(330.5, 'decision', 'owner', { decision: 'D2', pick: 'none', areas: ['ui'], text: 'Plain pages from the server: nothing to install, and they open on any phone', evidence: ev('file', 'notes/pages.txt') });
line(330.4, 'practice', 'owner', { text: 'Rank shops by the way there, not the straight line', check: 'ride to two of them and compare the order', area: 'maps' });
line(330.3, 'decision', 'owner', { decision: 'D3', pick: 'OpenStreetMap', areas: ['maps'], text: 'Free at this size, and the shops are already on it', over: ['A paid map service: billed for every lookup'], evidence: ev('url', 'https://example.org/map-data-terms') });
line(330.2, 'decision', 'owner', { decision: 'D4', approves: ['maps'], text: 'OpenStreetMap is fine while lookups are free', evidence: ev('file', 'notes/owner-week-1.txt') });

// What a piece of work used, as its finish said it. Where a finish says nothing, it reads as unknown.
const used = (tokens, model, price = 'realtime') => ({ tokens, model, price });

// Week one: finding a shop, finished and closed by a ceremony.
line(330, 'wave', 'planner', { wave: 'W1', title: 'Find a shop today', goal: 'A rider sees which shop can take the bike', text: 'Find a shop today', stage: 'discover', domain: 'D01' });
task(329, 'T1', 'List free shops nearest first', 'listing', 'listing.near-and-free', { wave: 'W1', why: 'a rider with a flat tyre will not ring round', areas: ['ui', 'maps'], steps: ['rank by distance and next slot', 'say when a shop is full'], rerun: LISTING });
task(328, 'T2', 'Show what each shop repairs', 'listing', undefined, { wave: 'W1', steps: ['repairs listed per shop'] });
start(320, 'T1', 'dev');
step(310, 'T1', 'dev', 1, 'rank by distance and next slot');
step(300, 'T1', 'dev', 2, 'say when a shop is full');
done(299, 'T1', 'dev', 'free shops come first', ev('test', 'listing.test.mjs'), { claim: await runRerun(LISTING, { cwd: root }), ...used(182000, 'model-large') });
verdict(290, 'T1', 'pass', 'free shops listed first on a phone', ev('test', 'listing.test.mjs'));
start(240, 'T2', 'dev');
step(230, 'T2', 'dev', 1, 'repairs listed per shop');
done(229, 'T2', 'dev', 'repairs shown on each shop', ev('commit', 'c0ffee0000000000000000000000000000000002'), used(64000, 'model-small'));
verdict(220, 'T2', 'pass', 'reads well on a small screen', ev('file', 'review/listing.png'));
line(216, 'ceremony', 'owner', { ceremony: 'C1', closes: ['W1'], text: 'shops are findable; booking is next' });

// Week two: booking and the visit, in every state the board has.
line(200, 'wave', 'planner', { wave: 'W2', title: 'Book in a minute', goal: 'A rider books a slot in three taps', text: 'Book in a minute', stage: 'book', domain: 'D02', budget: 25 });
line(199, 'wave', 'planner', { wave: 'W3', title: 'Know before it costs', goal: 'No extra work without the rider\'s yes', text: 'Know before it costs', stage: 'visit', domain: 'D03', budget: 15 });
task(198, 'T3', 'Show the next three open slots', 'scheduling', 'scheduling.one-minute', { wave: 'W2', why: 'the first slot a rider sees is the one they take', steps: ['next three slots listed', 'tapped slot held ten minutes'], validator: 'npm test', rerun: SLOTS });
task(197, 'T4', 'Book a slot in three taps', 'scheduling', 'scheduling.one-minute', { wave: 'W2', needs: ['T3'], budget: 8, steps: ['shop page to slot in one tap', 'confirm in two more'] });
task(196, 'T5', 'Take a deposit when the slot is confirmed', 'payment', 'payment.deposit', { wave: 'W2', steps: ['deposit taken on confirm', 'deposit back when the shop cancels'] });
task(195, 'T7', 'Ask the rider before extra work', 'repair', 'repair.ask-first', { wave: 'W3', steps: ['finding priced', 'rider says yes in one tap'] });
task(194, 'T8', 'Tell the rider the bike is ready', 'handover', 'handover.ready-message', { wave: 'W3', validator: 'npm run text-check' });
task(193, 'T9', 'Settle the bill at handover', 'handover', undefined, { wave: 'W3' });
// A wave that cannot start yet: nothing is chosen for sending texts, so it waits for research.
line(192.5, 'wave', 'planner', { wave: 'W4', title: 'Come back', goal: 'Riders return before the bike breaks', text: 'Come back', stage: 'return', domain: 'D04', areas: ['sms'] });
task(192, 'T10', 'Remind riders of the next service', 'reminders', 'reminders.before-breakdown', { wave: 'W4', needs: ['T8'], steps: ['due date worked out', 'one reminder sent'] });
task(191, 'T11', 'Print a paper job card', 'handover', undefined, { steps: ['card printed'] });
task(190, 'T12', 'Show the shop its week at a glance', 'scheduling', undefined);
line(189, 'drop', 'owner', { task: 'T11', text: 'mechanics use the phone; no paper needed' });
line(188, 'decision', 'owner', { decision: 'D5', text: 'Deposits are a flat fee', evidence: ev('file', 'notes/pricing.txt') });
// Week two cannot start until its parts are answered: the owner names a payment provider, a recon proposes the database, and one yes covers both.
line(187.5, 'decision', 'owner', { decision: 'D6', pick: 'PayPal', areas: ['money'], text: 'Quickest to set up, and riders know it', evidence: ev('url', 'https://example.org/payment-provider-comparison') });
task(187, 'T13', 'Recon: database', 'scheduling', undefined, { wave: 'W2', recon: true, areas: ['database'], moves: undefined, steps: ['ask and look', 'propose'], acceptance: ['what bookings are kept in, its source and its practices'] });
start(186, 'T13', 'cara');
step(185.5, 'T13', 'cara', 1, 'ask and look');
line(185, 'decision', 'cara', { decision: 'D7', pick: 'Postgres', areas: ['database'], from: 'T13', text: 'Two shops write at once, and the one-slot rule must hold in the table', over: ['SQLite: one writer at a time', 'A spreadsheet: no rule can hold in it'],
  evidence: ev('url', 'https://example.org/postgres-concurrency') });
step(184.5, 'T13', 'cara', 2, 'propose');
done(184, 'T13', 'cara', 'Postgres proposed for bookings', ev('file', 'notes/database.txt'), used(98000, 'model-small'));
verdict(183, 'T13', 'pass', 'the source says what was claimed, and the shop host runs it already', ev('file', 'notes/database.txt'));
line(182, 'decision', 'owner', { decision: 'D8', approves: ['database', 'money'], text: 'Postgres and PayPal are fine to begin with', evidence: ev('file', 'notes/owner-week-2.txt') });
start(150, 'T12', 'hal');
done(140, 'T12', 'hal', 'week view shows booked and free hours', ev('test', 'week.test.mjs'), { usd: 0.6, vendor: 'model-api', ...used(230000, 'model-large') });
verdict(130, 'T12', 'pass', 'the week fits one screen', ev('test', 'week.test.mjs'));
start(110, 'T9', 'gus');
start(100, 'T3', 'ana');
step(96, 'T3', 'ana', 1, 'next three slots listed');
step(90, 'T3', 'ana', 2, 'tapped slot held ten minutes');
done(89, 'T3', 'ana', 'slots listed and held', [...ev('commit', 'c0ffee0000000000000000000000000000000003'), ...ev('validate', 'npm test green at c0ffee0')], { claim: await runRerun(SLOTS, { cwd: root }), ...used(310000, 'model-large') });
verdict(72, 'T3', 'pass', 'three slots, held on tap', ev('test', 'booking.test.mjs'));
line(70, 'decision', 'owner', { decision: 'D9', text: 'Deposits are 10 percent of the quote, so a big repair is not a free no-show', evidence: ev('file', 'notes/no-shows.txt'), supersedes: ['D5'], areas: ['money'] });
start(60, 'T7', 'eli');
step(58, 'T7', 'eli', 1, 'finding priced', { sure: 'medium' });
step(56, 'T7', 'eli', 2, 'rider says yes in one tap');
done(55, 'T7', 'eli', 'approval sent to the rider', ev('commit', 'c0ffee0000000000000000000000000000000007'));
verdict(52, 'T7', 'fail', 'the approval link does not open on a phone', ev('test', 'repair.test.mjs'), { broke: [PHONE] });
line(50, 'postmortem', 'eli', { task: 'T7', cause: 'task-definition', resolution: 'retry', text: 'the acceptance named the message, not the phone it opens on', evidence: ev('test', 'repair.test.mjs') });
line(49, 'opportunity', 'eli', { opp: 'I1', cause: 'task-definition', capability: 'repair', from: ['L1'], text: 'name the device in every rider-facing criterion' });
start(47, 'T5', 'cara');
line(45, 'block', 'cara', { task: 'T5', type: 'decision', text: 'PayPal holds a refund for five days: is that good enough? the owner has to say' });
// The owner's answer is another provider. T5 was started on the first, so its brief and the console say so; the new one has no yes yet.
line(44, 'decision', 'owner', { decision: 'D10', pick: 'Stripe', areas: ['money'], supersedes: ['D6'], text: 'A refund reaches the rider the same day', over: ['PayPal: a refund takes five days'], evidence: ev('url', 'https://example.org/same-day-refunds') });
start(30, 'T8', 'fay');
line(27, 'exception', 'owner', { task: 'T8', rule: 'no-validation', text: 'The text sandbox is down today; fay read three real messages instead', evidence: ev('file', 'review/ready-messages.txt') });
done(26, 'T8', 'fay', 'message sent when the job is closed', ev('test', 'handover.test.mjs'));
task(24, 'B1', 'Two riders booked into one slot', 'scheduling', 'scheduling.no-double', { wave: 'W2', severity: 'high', blast: 'container', evidence: ev('test', 'booking.test.mjs:58'), steps: ['reproduce', 'one booking and one alternative'] });
line(23, 'focus', 'owner', { order: ['B1', 'scheduling'], text: 'double bookings lose shops: scheduling goes first', evidence: ev('test', 'booking.test.mjs:58') });
task(22, 'T6', 'Show the price range before the rider confirms', 'scheduling', undefined, { wave: 'W2', steps: ['price range shown'] });
// A failure explained and set aside: it waits with the open work until the shops agree.
start(20, 'T6', 'dee');
step(19, 'T6', 'dee', 1, 'price range shown');
done(18, 'T6', 'dee', 'a range is shown for each repair', ev('test', 'prices.test.mjs'));
verdict(16, 'T6', 'fail', 'two shops show different ranges for the same repair', ev('file', 'review/prices.png'));
line(15, 'postmortem', 'dee', { task: 'T6', cause: 'task-definition', resolution: 'pooled', text: 'the shops have not agreed one price list', evidence: ev('file', 'review/prices.png') });
start(9, 'T4', 'ben');
step(5, 'T4', 'ben', 1, 'shop page to slot in one tap');
line(4, 'note', 'ben', { task: 'T4', text: 'the slot hold must survive a page reload' });

// Spend: plans reserve, costs settle them.
line(300, 'cost', 'dev', { usd: 2.4, task: 'T1', vendor: 'maps', text: 'distance lookups while building the list' });
line(229, 'cost', 'dev', { usd: 1.1, task: 'T2', vendor: 'model-api', tokens: 210000, model: 'model-small', price: 'batch', text: 'repair names tidied' });
line(99, 'plan', 'ana', { plan: 'P1', est_usd: 4, task: 'T3', run: 'R3', text: 'generate slot test data' });
line(91, 'cost', 'ana', { usd: 3.2, task: 'T3', vendor: 'model-api', tokens: 640000, model: 'model-large', price: 'batch', run: 'R3', text: 'slot test data generated' });
line(55, 'cost', 'eli', { usd: 0.85, task: 'T7', vendor: 'sms', text: 'approval test messages' });
line(27, 'cost', 'fay', { usd: 0.4, task: 'T8', vendor: 'sms', text: 'ready message test sends' });
line(8, 'plan', 'ben', { plan: 'P2', est_usd: 5, task: 'T4', text: 'screen reader pass on the booking pages' });
line(3, 'cost', 'ben', { usd: 1.75, task: 'T4', vendor: 'model-api', tokens: 320000, model: 'model-large', price: 'realtime', text: 'copy for the confirm screen' });

// Runs: one on time, one late, one finished, one failed.
line(98, 'run', 'ana', { run: 'R3', what: 'slot test data', where: 'batch api', state: 'running', task: 'T3', est_end: ago(92), collect: 'node scripts/collect.mjs R3', text: 'run R3 running' });
line(91, 'run', 'ana', { run: 'R3', state: 'done', text: 'run R3 done' });
line(20, 'run', 'fay', { run: 'R4', what: 'photo resize for job records', where: 'worker 2', state: 'running', task: 'T8', est_end: ago(14), collect: 'node scripts/collect.mjs R4', text: 'run R4 running' });
line(12, 'run', 'cron', { run: 'R2', what: 'import shop opening hours', where: 'nightly job', state: 'running', est_end: ago(10), text: 'run R2 running' });
line(6, 'run', 'cron', { run: 'R2', state: 'failed', text: 'run R2 failed: the shop feed timed out' });
line(2, 'run', 'ben', { run: 'R5', what: 'screen reader pass', where: 'agent', state: 'running', task: 'T4', est_end: ago(-720), collect: 'node scripts/collect.mjs R5', text: 'run R5 running' });

// What was learned, assumed and collected.
line(289, 'lesson', 'reviewer', { lesson: 'K1', pattern: 'phone-first', text: 'Check every rider screen on a small phone before calling it done' });
line(219, 'lesson', 'dev', { lesson: 'K2', pattern: 'phone-first', text: 'Lists that fit a laptop hide the next slot below the fold on a phone' });
line(88, 'lesson', 'ana', { lesson: 'K3', pattern: 'double-submit', text: 'Disable the button after the first tap' });
line(51, 'lesson', 'eli', { lesson: 'K4', pattern: 'phone-first', scope: 'repair', text: 'A link in a text message must open without signing in, on a phone' });
line(46, 'lesson', 'ana', { lesson: 'K5', pattern: 'double-submit', text: 'Hold the slot on the server; a disabled button is not enough', supersedes: ['K3'] });
line(50, 'practice', 'owner', { text: 'Open every link from a text message on a phone that is signed out', check: 'open it on a phone with no account', area: 'ui', from: 'K4' });
line(40, 'aim', 'reviewer', { aim: 'G1', text: 'G1 is now 12 of 100', now: '12 of 100', evidence: ev('file', 'review/bookings.txt') });
line(197, 'assumption', 'planner', { assumption: 'A1', text: 'Riders will pay a deposit to hold a slot', scope: 'payment' });
line(70, 'assumption', 'owner', { assumption: 'A2', text: 'Riders will pay 10 percent up front for repairs over 50', scope: 'payment', supersedes: ['A1'] });
line(69, 'assumption', 'planner', { assumption: 'A3', text: 'Shops update their free hours at least weekly', scope: 'listing' });
line(330.6, 'source', 'planner', { text: 'Map data is free to use when it is credited', url: 'https://example.org/map-data-terms', content_hash: '2c26b46b68ffc68ff99b453c1d30413413422d706483bfa0f98a5e886266e7ae' });
line(295, 'source', 'dev', { text: 'Most shops close for an hour at lunch', url: 'https://example.org/bike-shop-opening-hours', content_hash: 'a3f1c0de9b2e4d7f8a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d1e0f9a8b7c6d5e4f', task: 'T1' });
line(194, 'source', 'cara', { text: 'Fees and refund times of four providers', url: 'https://example.org/payment-provider-comparison', content_hash: '5d41402abc4b2a76b9719d911017c5925d41402abc4b2a76b9719d911017c592', task: 'T5' });
line(185.2, 'source', 'cara', { text: 'source https://example.org/postgres-concurrency', url: 'https://example.org/postgres-concurrency', content_hash: '9f8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d1e0f9a8b', task: 'T13' });
line(44.5, 'source', 'owner', { text: 'Refunds reach the card the same day', url: 'https://example.org/same-day-refunds', content_hash: 'fcde2b2edba56bf408601fb721fe9b5c338d10ee429ea04fae5511b68fbf8fb9' });
line(57, 'source', 'eli', { text: 'Links in texts should open without signing in', url: 'https://example.org/text-message-link-guidance', content_hash: '7d793037a0760186574b0282f2f435e77d793037a0760186574b0282f2f435e7', task: 'T7' });

function write(list) {
  const r = append(project, list);
  if (!r.ok) throw new Error(`refused: ${r.why} (${r.fix})`);
  return r;
}
// Every test and file a line cites is there, since the writer refuses one that is not: a made-up stand-in for each.
for (const { type, ref } of lines.flatMap((l) => l.evidence ?? [])) {
  if (type !== 'test' && type !== 'file') continue;
  const file = join(root, ref.split(':')[0]);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, '// Made up for the example: it stands where the proof would.\n');
}
const first = write(lines.sort((a, b) => a.ts.localeCompare(b.ts)));

// The world moved on after T1 was claimed: a shop closed. verify-all says so, and the ledger records it.
data.shops.pop();
save();
const { st, config } = load(project);
await recheck.verbs['verify-all'].run({ project, st, config, who: 'reviewer', append });

write({ kind: 'handoff', who: 'ben', ts: ago(1), task: 'T4', did: 'slot picker opens from the shop page', next: 'confirm screen in two taps',
  why: 'booking is this week\'s goal', blocked: 'none', text: 'handoff: confirm screen in two taps' });

console.log(`wrote ${readFileSync(project.ledger, 'utf8').trim().split('\n').length} lines; warned: ${[...new Set(first.warnings.map((w) => w.rule))].join(', ')}`);
