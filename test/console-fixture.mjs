// A stand-in server for the console: serves console/ and made-up view data in several variants.
//   node test/console-fixture.mjs [variant ...]     prints one address per variant, each on its own free port
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const CONSOLE = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'console');
export const ALL = ['sessions', 'recheck', 'spend', 'runs', 'knowledge', 'sources', 'journey', 'standards'];
export const VARIANTS = ['all', 'none', 'agents', 'jobs', 'empty', 'broken', 'hostile'];
export const LANES = [{ id: 'needs', title: 'Stuck', says: 'Tasks that are blocked, or failed and not yet explained.' }, { id: 'open', title: 'Open', says: 'Tasks nobody is working on.' },
  { id: 'in_progress', title: 'In progress', says: 'Tasks an agent is working on.' }, { id: 'awaiting', title: 'Awaiting verdict', says: 'Tasks waiting for a grade.' }, { id: 'passed', title: 'Passed', says: 'Tasks a different agent passed.' }];
const RULES = ['One line per fact, appended, never edited.', 'No evidence, no decision.', 'Completed is not closed; only a ceremony closes a wave.', 'A miss is a post-mortem, not an automatic new task.', 'Never read the whole file; the reader answers one question.'];
const SAYS = { total: 'Every task filed, except dropped ones.', passed: 'Tasks a different agent passed.', live: 'Tasks an agent is working on.', awaiting: 'Tasks waiting for a grade.', stuck: 'Tasks that are blocked, or failed and not yet explained.', ready: 'Tasks that can be started now.', needs_you: 'Everything that needs someone.' };
const MONEY = { total: 'Costs recorded so far.', reserved: 'What open plans hold back.', guard: 'The most the owner allows to be spent.', left: 'The limit less what is spent and held back.', day: 'Costs recorded today.', used: 'What a wave has spent, as a share of its budget.' };
const DAY_ONE = ['bad-evidence', 'self-verdict', 'edit-released', 'over-budget'];

function full(now) {
  const at = (hours) => new Date(now - hours * 3600e3).toISOString();
  const date = (days) => new Date(now - days * 864e5).toISOString().slice(0, 10);
  // What a task was last started on, as the view gives it: the answer for one of its areas, and whether that answer still stands.
  const DB = { area: 'database', id: 'D2', pick: 'Postgres', current: true }, UI = { area: 'ui', id: 'D6', pick: null, current: true };
  const PAYPAL = { area: 'payments', id: 'D4', pick: 'PayPal', current: false }, SMS = { area: 'sms', id: null, pick: null, current: true };
  const task = (id, title, status, lane, tone, label, o = {}) => {
    const age = o.age ?? 20;
    const stepCount = o.steps ?? ['list the next three open slots', 'hold a tapped slot for ten minutes'];
    const done = o.done ?? (['passed', 'completed'].includes(status) ? stepCount.length : 0);
    const history = [{ ts: at(age + 30), kind: 'task', who: 'planner', text: title, evidence: [] }];
    if (status !== 'waiting' && status !== 'ready') history.push({ ts: at(age + 8), kind: 'start', who: o.who ?? 'ana', text: `${id} started`, evidence: [] });
    for (let i = 0; i < done; i++) history.push({ ts: at(age + 6 - i), kind: 'step', who: o.who ?? 'ana', text: stepCount[i], evidence: [] });
    if (['passed', 'completed'].includes(status)) history.push({ ts: at(age + 1), kind: 'done', who: o.who ?? 'ana', text: `${id} completed`, evidence: [{ type: 'commit', ref: '4f2a9c1e8b7d6a5f4e3d2c1b0a9f8e7d6c5b4a39' }] });
    if (status === 'passed') history.push({ ts: at(age), kind: 'verdict', who: 'rui', text: `${id} pass`, evidence: [{ type: 'test', ref: 'booking.test.mjs' }] });
    const parts = o.parts ?? [];
    return { id, title, why: o.why ?? 'The first slot a rider sees is the one they take.', status, lane, tone, label, detail: o.detail ?? '', blocker: status === 'blocked' ? o.blocker ?? 'unknown' : null, who: ['ready', 'waiting'].includes(status) ? null : o.who ?? 'ana', wave: o.wave === undefined ? 'W2' : o.wave,
      stage: o.stage ?? 'book', domain: o.domain ?? 'D02', capability: o.capability ?? 'scheduling', goal: o.goal ?? { payment: 'payment.one-go', listing: 'listing.today', handover: 'handover.record' }[o.capability] ?? 'scheduling.one-minute', steps: stepCount.map((text, i) => ({ text, done: i < done })),
      acceptance: ['A booking takes at most three taps from the shop page', 'Works for a rider on a phone'], needs: o.needs ?? [], validator: o.validator ?? 'npm test', priority: o.priority ?? null, severity: o.severity ?? null, blast: o.blast ?? null,
      attempts: o.attempts ?? 1, notes: o.notes ?? [], evidence: ['passed', 'completed'].includes(status) ? [{ type: 'commit', ref: '4f2a9c1e8b7d6a5f4e3d2c1b0a9f8e7d6c5b4a39' }, { type: 'test', ref: 'booking.test.mjs' }] : [],
      verdict: status === 'passed' ? { result: 'pass', who: 'rui', ts: at(age) } : status === 'failed' ? { result: 'fail', who: 'rui', ts: at(age) } : null, rerun: o.rerun ?? null, claim: o.claim ?? null, claim_changed: o.changed ?? false, usd: o.usd ?? null,
      areas: parts.map((p) => p.area), moves: o.moves ?? [], practices: o.practices ?? ['S1'], parts, last: at(age), history };
  };
  const onDb = { parts: [DB], practices: ['S1', 'S6', 'S7'] };
  const tasks = [
    task('T1', 'Show the next three open slots', 'passed', 'passed', 'good', 'Passed', { wave: 'W1', age: 24 * 11, usd: 0.42, rerun: 'node scripts/count-slots.mjs', claim: '{"slots":3}', parts: [UI], moves: ['G1'] }),
    task('T2', 'Take a payment with the booking', 'passed', 'passed', 'good', 'Passed', { wave: 'W1', age: 24 * 9, capability: 'payment', goal: 'payment.one-go', usd: 1.1, rerun: 'node scripts/pay-check.mjs', claim: '{"ok":true}', ...onDb, parts: [DB, UI], moves: ['G1'] }),
    task('T3', 'List every nearby shop with its next free slot', 'passed', 'passed', 'good', 'Passed', { wave: 'W1', age: 24 * 8, capability: 'listing', domain: 'D01', stage: 'discover', goal: 'listing.today', usd: 0.318, who: 'sam', ...onDb, moves: ['G1'] }),
    task('T4', 'Stop two riders booking one slot', 'passed', 'passed', 'good', 'Passed', { wave: 'W1', age: 24 * 4, goal: 'scheduling.no-double', usd: 0.77, who: 'sam', attempts: 2, ...onDb, moves: ['G1'] }),
    // T5 and T6 passed on PayPal, which was then replaced: a passed task keeps what it was built on. T5's claim no longer holds.
    task('T5', 'Ask the rider before any extra work', 'passed', 'passed', 'good', 'Passed', { age: 52, capability: 'repair', domain: 'D03', stage: 'visit', goal: 'repair.agreed', usd: 0.9, rerun: 'node scripts/extra-work.mjs', claim: '{"asked":true}', changed: true, parts: [PAYPAL], moves: ['G2'], practices: ['S1', 'S5'] }),
    task('T6', 'Send the price range with the confirmation', 'passed', 'passed', 'good', 'Passed', { age: 30, usd: 0.21, parts: [PAYPAL], moves: ['G2'], practices: ['S1', 'S5'] }),
    task('T7', 'Photograph the bike at drop-off and at handover', 'completed', 'awaiting', 'warn', 'Awaiting verdict', { age: 5, capability: 'handover', domain: 'D03', stage: 'visit', goal: 'handover.record', detail: 'done, not yet judged', usd: 0.34, who: 'mira', parts: [UI], moves: ['G2'] }),
    task('T8', 'Refund a cancelled booking within a day', 'in_progress', 'in_progress', 'live', 'In progress', { age: 1, capability: 'payment', done: 1, detail: '1 of 2 steps done', notes: ['The bank sandbox answers slowly; retry once before failing.'], usd: 0.06, parts: [PAYPAL], moves: ['G2'], practices: ['S1', 'S8'] }),
    // failed, explained and set aside: it sits in Open, not under Needs you
    task('T9', 'Show the price range before booking', 'failed', 'open', 'quiet', 'Failed, set aside', { age: 24 * 5, wave: null, detail: 'The price list is not agreed (task-definition)', who: 'sam', parts: [UI] }),
    task('T10', 'Double charge when the rider taps pay twice', 'in_progress', 'in_progress', 'warn', 'Stalled', { age: 70, capability: 'payment', detail: 'no update since ' + date(3), priority: 'P1', severity: 'high', blast: 'component', who: 'mira', ...onDb, moves: ['G2'] }),
    task('T11', 'Let a shop block out its lunch hour', 'ready', 'open', 'ready', 'Ready', { age: 26, steps: ['shop picks the hours', 'blocked hours hide from riders'], parts: [UI], moves: ['G2'] }),
    // W3 has not started: its recon waits for a verdict, so its other task is held back
    task('T12', 'Recon: sms', 'completed', 'awaiting', 'warn', 'Awaiting verdict', { age: 6, wave: 'W3', capability: 'handover', domain: 'D03', stage: 'visit', detail: 'done, not yet judged', who: 'mira', steps: ['ask and look', 'propose'], parts: [SMS], moves: ['G1'] }),
    task('T13', 'Text the rider when the bike is ready', 'ready', 'open', 'quiet', 'Waiting', { age: 25, wave: 'W3', capability: 'handover', domain: 'D03', stage: 'visit', detail: 'W3 waits for T12, its recon', parts: [SMS], moves: ['G1'] }),
    task('T14', 'Remind the rider before the chain wears out', 'blocked', 'needs', 'stop', 'Blocked', { age: 3, wave: null, capability: 'reminders', domain: 'D04', stage: 'return', goal: 'reminders.useful', detail: 'Which mileage do we remind at? Needs the owner.', blocker: 'decision', who: 'sam' }),
    task('T15', 'Show riders which shops fix e-bikes', 'waiting', 'open', 'quiet', 'Waiting', { age: 24, capability: 'listing', domain: 'D01', stage: 'discover', wave: null, detail: 'on T11', needs: [{ id: 'T11', title: 'Let a shop block out its lunch hour', label: 'Ready' }], ...onDb }),
  ];
  const caps = {
    listing: ['Listing', 'show which shops can take a bike today', 'v1 must', 'A rider finds a shop with a free slot'],
    scheduling: ['Scheduling', 'hold a slot and keep the week from double booking', 'v1 must', 'A rider books a slot in under a minute'],
    payment: ['Payment', 'take, hold and refund money for a booking', 'v1 must', 'A slot is paid in one go'],
    repair: ['Repair', 'record the work and ask before adding any', 'v1 must', 'The repair matches what was agreed'],
    handover: ['Handover', 'record the bike coming in and going out', 'v1 should', 'Both sides see the state of the bike'],
    reminders: ['Reminders', 'tell a rider when it helps them', 'later', 'The rider comes back before a breakdown'],
    insurance: ['Insurance', 'cover a loaner bike while the repair runs', 'later', 'A rider is covered on a loaner'],
  };
  const cap = (id, goalId) => {
    const [name, definition, tier, goal] = caps[id];
    const work = tasks.filter((t) => t.capability === id);
    return { id, name, definition, tier, entities: [{ name: name === 'Listing' ? 'Shop' : name, note: 'the record this capability owns' }], goals: [{ id: goalId, title: goal, why: 'every extra step loses riders standing next to a broken bike', acceptance: ['At most three taps'], functions: ['Offer the next open slots first'], future: '', tasks: work.filter((t) => t.goal === goalId).map((t) => t.id) }],
      tasks: work.map((t) => t.id), total: work.length, passed: work.filter((t) => t.status === 'passed').length, active: work.filter((t) => ['in_progress', 'blocked'].includes(t.status)).length, stories: id === 'scheduling' ? [{ id: 'S01', story: 'As a rider, I book the next free slot in three taps, so I am back on the road today.', outcome: 'O01' }] : [] };
  };
  const stage = (id, name, question, goal, dom, domName, domGoal, list) => ({ id, name, question, goal, domains: [{ id: dom, name: domName, goal: domGoal, definition: `Holds ${domName.toLowerCase()} records, from first to last.`, capabilities: list.map(([c, g]) => cap(c, g)) }] });
  const lane = (id) => tasks.filter((t) => t.lane === id).length;
  const counts = { passed: tasks.filter((t) => t.status === 'passed').length, live: tasks.filter((t) => t.status === 'in_progress').length, awaiting: lane('awaiting'), stuck: lane('needs'), needs_you: 3, waves: Object.fromEntries(['W1', 'W2', 'W3', 'W4', '~none'].map((id) => { const mine = tasks.filter((t) => (t.wave ?? '~none') === id); return [id, { passed: mine.filter((t) => t.status === 'passed').length, total: mine.length }]; })),
    goals: Object.fromEntries(['G0', 'G1', 'G2'].map((id) => { const mine = tasks.filter((t) => t.moves.includes(id)); return [id, { passed: mine.filter((t) => t.status === 'passed').length, total: mine.length, tasks: mine.map((t) => t.id) }]; })), ready: 1, total: tasks.length, says: SAYS };
  // A wave touches its own areas first, then those only its tasks name.
  const wave = (id, title, goal, status, budget, usd, own, o) => {
    const mine = tasks.filter((t) => t.wave === id);
    return { id, title, goal, status, tasks: mine.map((t) => t.id), passed: mine.filter((t) => t.status === 'passed').length, budget, usd,
      areas: [...new Set([...own, ...mine.flatMap((t) => t.areas)])], moves: o.moves, practices: o.practices, gate: o.gate, waits: o.waits ?? [] };
  };
  const waves = [
    wave('W1', 'Book in a minute', 'A rider books a slot in three taps', 'closed', 3, 1.838, ['database', 'ui'], { moves: ['G1'], practices: ['S1', 'S6', 'S7'], gate: 'started' }),
    wave('W2', 'No surprises', 'Nothing extra is done or charged without a yes', 'open', 4, 3.62, ['payments'], { moves: ['G2'], practices: ['S1', 'S8'], gate: 'started' }),
    wave('W3', 'Come back', 'Reminders that help and never nag', 'open', null, null, ['sms'], { moves: ['G1'], practices: ['S1'], gate: 'waiting', waits: ['no practices for sms', 'nothing chosen for sms'] }),
    wave('W4', 'Tidy up', 'Every page reads the same way', 'open', null, null, ['ui'], { moves: ['G1'], practices: ['S1'], gate: 'ready' }),
  ];
  const decision = (id, hours, who, text, evidence, o = {}) => ({ id, ts: at(hours), who, text, evidence: [evidence], rule: null, mode: null, areas: [], superseded: false, pick: null, over: [], from: null, proposed: null, approves: [], approved: null, replaces: [], replaced_by: null, signed: o.approves ? true : null, ...o });
  const url = (ref) => ({ type: 'url', ref }), file = (ref) => ({ type: 'file', ref });
  const POSTGRES = 'https://www.postgresql.org/docs/17/mvcc.html', STRIPE = 'https://docs.stripe.com/refunds';
  // Newest first. database is chosen, researched by T3 and approved; payments was swapped with T8 in hand and waits for a yes; sms is
  // proposed by a recon nobody has graded; ui needs no tool; D5 is a yes whose pick was replaced; D9 is a proposal that was struck.
  const decisions = [
    decision('D10', 4, 'ana', 'A verdict never comes from anyone who worked on the task', { type: 'line', ref: 'L41' }, { rule: 'self-verdict', mode: 'enforce' }),
    decision('D8', 7, 'mira', 'Riders already get texts from it, and it has a sandbox', url('https://www.twilio.com/docs/messaging'), { areas: ['sms'], pick: 'Twilio', over: [{ name: 'Email only', why: 'riders do not read it at the shop door' }], from: 'T12', proposed: 'T12' }),
    decision('D7', 30, 'owner', 'The shop has a Stripe account already', url(STRIPE), { areas: ['payments'], pick: 'Stripe', over: [{ name: 'PayPal', why: 'a refund takes five days' }], replaces: ['D4'] }),
    decision('D9', 24 * 5 + 2, 'sam', 'Prices need a page that redraws itself', url('https://example.org/redraw'), { areas: ['ui'], pick: 'A page framework', from: 'T9', proposed: 'T9', superseded: true }),
    decision('D6', 190, 'owner', 'Plain pages from the server; nothing to install', file('notes/pages.md'), { areas: ['ui'], pick: 'none' }),
    decision('D5', 191, 'owner', 'PayPal will do to begin with', file('notes/owner-2026-12-12.md'), { approves: ['payments'] }),
    decision('D4', 192, 'sam', 'Quickest to set up', url('https://developer.paypal.com/docs/checkout/'), { areas: ['payments'], pick: 'PayPal', superseded: true, approved: { id: 'D5', who: 'owner', ts: at(191) }, replaced_by: 'D7' }),
    decision('D3', 193, 'owner', 'Postgres is fine: the shop\'s host runs it already', file('notes/owner-2026-12-12.md'), { approves: ['database'] }),
    decision('D2', 200, 'sam', 'Two shops write at once, and the rule must hold in the table', url(POSTGRES), { areas: ['database'], pick: 'Postgres', over: [{ name: 'SQLite', why: 'one writer at a time' }, { name: 'A spreadsheet', why: 'no rule can hold in it' }], from: 'T3', approved: { id: 'D3', who: 'owner', ts: at(193) } }),
    decision('D1', 300, 'owner', 'Three taps from the shop page is the booking limit', file('notes/interviews.md'), { areas: ['ui'] }),
  ];
  const record = { superseded: false, proposed: null, replaces: [], replaced_by: null };
  const goal = (id, text, measure, target, o = {}) => ({ id, text, measure, target, now: null, measured: null, evidence: [], by: null, met: null, ...record, ...o });
  const practice = (id, text, check, area, basis, o = {}) => ({ id, text, check, area, basis, from: null, judged: 0, first: 0, broken: [], ...record, ...o });
  const practices = [
    practice('S1', 'The spec decides', 'every refusal traces to the spec', 'all', 'tried once, in a lab', { judged: 4, first: 3 }),
    practice('S2', 'Try the risky part alone before building on it', 'a spike exists and was thrown away', 'new-ground', 'starting point'),
    practice('S6', 'A change to a live table can be undone', 'apply it, undo it, compare', 'database', 'starting point', { judged: 1 }),
    practice('S7', 'Rules that must hold live in the database', 'write a bad row directly; it is refused', 'database', 'starting point', { judged: 1, broken: ['T4'] }),
    practice('S8', 'A refund can be sent twice and pays once', 'send it twice; count the payments', 'payments', 'from this project', { from: 'K1', replaces: ['S5'] }),
    practice('S5', 'Check every refund by hand', 'ask the owner', 'payments', 'from this project', { superseded: true, replaced_by: 'S8' }),
    practice('S9', 'A text names the shop and the bike', 'read ten texts', 'sms', 'from this project', { from: 'T12', proposed: 'T12' }),
  ];
  const held = (area) => practices.filter((p) => p.area === area && !p.superseded && !p.proposed).map((p) => p.id);
  const open = { state: 'open', id: null, pick: null, why: '', over: [], evidence: [], who: null, ts: null, from: null, approved: null };
  // A part repeats the answer in force for its area, and names everything that hangs on it.
  const part = (area, id, o = {}) => {
    const d = decisions.find((x) => x.id === id);
    const answer = d ? { state: d.pick === 'none' ? 'none' : 'chosen', id, pick: d.pick === 'none' ? null : d.pick, why: d.text, over: d.over, evidence: d.evidence, who: d.who, ts: d.ts, from: d.from, approved: d.approved } : open;
    const mine = tasks.filter((t) => t.areas.includes(area)), on = waves.filter((w) => w.areas.includes(area));
    return { area, ...answer, proposed: [], earlier: [], goals: [...new Set([...mine, ...on].flatMap((x) => x.moves))].sort(), practices: held(area), tasks: mine.map((t) => t.id), waves: on.map((w) => w.id), waits: [], sources: [], ...o };
  };
  const feed = tasks.flatMap((t) => t.history.map((h) => ({ kind: h.kind, who: h.who, text: h.text, task: t.id, ts: h.ts })))
    .concat([{ kind: 'decision', who: 'owner', text: 'The shop has a Stripe account already', task: null, ts: at(30) }, { kind: 'handoff', who: 'ana', text: 'Refund path half done', task: 'T8', ts: at(1) }, { kind: 'cost', who: 'ana', text: 'review batch', task: 'T8', ts: at(2) }, { kind: 'cost', who: 'ana', text: 'review batch', task: 'T8', ts: at(2.1) }])
    .sort((a, b) => a.ts.localeCompare(b.ts)).map((e, i) => ({ id: 'L' + (i + 1), ...e })).reverse();
  let cum = 0;
  const series = [[13, 0.42], [11, 1.1], [9, 0.32], [6, 0.9], [4, 1.4], [2, 0.8], [1, 0.55], [0, 0.4]].map(([d, usd]) => ({ date: date(d), usd, cum: +(cum += usd).toFixed(3) }));
  return {
    name: 'Fixit', built: at(0), contract: 'v1.0', last: at(0.05),
    chain: { ok: true, lines: feed.length, head: 'bb068743070d', error: null },
    north_star: { name: 'Fixit', statement: 'Riders get their bike fixed without losing a day; shops fill their week without chasing anyone.', positioning: 'Not a marketplace that sells repairs; the booking desk a good local shop would build if it had the time.' },
    modules_on: [...ALL], counts, velocity: { last7: tasks.filter((t) => t.verdict?.result === 'pass' && now - Date.parse(t.verdict.ts) < 7 * 864e5).length, prev7: tasks.filter((t) => t.verdict?.result === 'pass' && now - Date.parse(t.verdict.ts) >= 7 * 864e5 && now - Date.parse(t.verdict.ts) < 14 * 864e5).length },
    // three want the owner, four an agent; the note wants nobody
    attention: [
      { type: 'Blocked', tone: 'stop', why: 'T14 is blocked (decision): Which mileage do we remind at? Needs the owner.', href: '#/task/T14', id: 'T14' },
      { type: 'Approve', tone: 'warn', why: 'The stack waits for the owner\'s yes: Stripe for payments', href: '#/built', id: '' },
      { type: 'Fix', tone: 'warn', why: 'T8 was started on PayPal, and payments is now Stripe', href: '#/task/T8', id: 'T8' },
      { type: 'Grade', tone: 'warn', why: 'T12 is done, waiting for another agent\'s verdict', href: '#/task/T12', id: 'T12' },
      { type: 'Grade', tone: 'warn', why: 'Done, waiting for an independent verdict', href: '#/task/T7', id: 'T7' },
      { type: 'Late', tone: 'warn', why: 'Stalled: no update for three days', href: '#/task/T10', id: 'T10' },
      { type: 'Note', tone: 'info', why: 'Goal G2 has never been measured: bills with work not agreed', href: '#/goals', id: 'G2' },
      { type: 'Approve', tone: 'warn', why: 'no-steps has warned on 3 tasks: ready to enforce if the owner approves', href: '#/rules', id: 'no-steps' },
    ].map((a) => (a.type === 'Note' ? { ...a, note: true } : ['Approve', 'Blocked'].includes(a.type) ? { ...a, you: true } : a)),
    next: ['T11'], focus: { order: ['scheduling'], text: 'Booking first: a rider who cannot book never comes back.' },
    tasks, lanes: LANES, waves, decisions,
    exceptions: [{ id: 'L88', task: 'T8', rule: 'no-validation', text: 'The bank sandbox is down today; checked by hand', who: 'owner', ts: at(26), evidence: [file('notes/sandbox.md')], signed: true }],
    failures: [
      { id: 'L61', task: 'T4', ts: at(24 * 6), who: 'rui', text: 'Two riders held the 10:00 slot', unmet: ['1. A second booking of one slot is refused'], broke: ['S7'], evidence: [{ type: 'test', ref: 'T4.check.mjs' }],
        because: { id: 'L63', ts: at(24 * 6 - 1), who: 'sam', text: 'The check ran in the app, not in the table', cause: 'skill', resolution: 'retry' } },
      { id: 'L52', task: 'T9', ts: at(24 * 5), who: 'rui', text: 'Two shops show different prices', unmet: ['1. One price range for each repair'], broke: [], evidence: [file('review/prices.png')],
        because: { id: 'L55', ts: at(24 * 5 - 2), who: 'sam', text: 'The price list is not agreed', cause: 'task-definition', resolution: 'pooled' } },
    ],
    feed,
    rules: { five: RULES, day_one: DAY_ONE, ready_after: 3, enforced: ['self-verdict'], warnings: [
      { rule: 'no-steps', count: 3, tasks: ['T9', 'T10', 'T11'], text: 'a task starts with no steps', fix: 'give it 2 to 4 steps, each an outcome', ready: true, cite: ['L9', 'L14', 'L21'] },
      { rule: 'title-too-long', count: 1, tasks: ['T13'], text: 'title is 71 characters, limit 60', fix: 'shorten it; detail belongs in the acceptance criteria', ready: false, cite: [] }] },
    modules: {
      sessions: {},
      recheck: { total: 3, matched: 2, changed: ['T5'], checked: at(20) },
      spend: { total: 5.89, guard: 10, reserved: 1.5, left: 2.61, day: 0.4, says: MONEY, uncosted_tasks: [], by_wave: [{ wave: 'W1', usd: 1.838, budget: 3, used: 61, over: false }, { wave: 'W2', usd: 4.052, budget: 4, used: 101, over: true }, { wave: 'W3', usd: 0, budget: null, used: null, over: false }], by_vendor: [{ vendor: 'Model API', usd: 4.61 }, { vendor: 'Build minutes', usd: 0.88 }, { vendor: 'SMS', usd: 0.4 }], series },
      runs: {
        running: [
          { id: 'R4', what: 'Nightly booking load test', where: 'ci runner', task: 'T8', started: at(0.6), est_end: at(-0.4), late: false, collect: 'gh run view 4411 --log' },
          { id: 'R3', what: 'Summarise 200 rider messages', where: 'model batch', task: 'T14', started: at(30), est_end: at(6), late: true, collect: 'node jobs/collect.mjs R3' },
        ],
        failed: [],
        recent: [
          { id: 'R2', what: 'Import shop opening hours', task: 'T3', state: 'done', started: at(200), ended: at(198) },
          { id: 'R1', what: 'Payment sandbox replay', task: 'T2', state: 'failed', started: at(230), ended: at(229.5) },
        ],
      },
      standards: {
        goals: [
          goal('G1', 'A rider gets the bike booked without a phone call', 'bookings that needed a call', '5 of 100 or fewer', { now: '4 of 100', measured: at(9), evidence: [{ type: 'test', ref: 'counts/calls.txt' }], by: 'rui', met: true, replaces: ['G0'] }),
          goal('G2', 'Nobody pays for work they did not agree to', 'bills with work not agreed', '0 of 100'),
          goal('G3', 'A rider knows the bike is ready within the hour', 'bikes collected the day they are ready', '80 of 100 or more', { proposed: 'T12' }),
          goal('G0', 'Riders book online', 'bookings made online', '50 of 100 or more', { superseded: true, replaced_by: 'G1' }),
        ],
        approach: { text: 'Phone first, one shop at a time, on real bookings', tests: 'test first, then people try it on a small phone', confidence: 'new', unknown: ['Do shops share one price list?'], principles: ['Boring tools before clever ones', 'The rider never waits on us'], ts: at(300), who: 'owner' },
        practices,
        parts: [
          part('database', 'D2', { sources: [POSTGRES] }),
          part('payments', 'D7', { earlier: ['D4'], sources: [STRIPE] }),
          part('sms', null, { proposed: ['D8'], waits: ['W3'] }),
          part('ui', 'D6'),
        ],
        stage: { name: 'learning', why: 'G2 has not been measured' },
        lock: null,
      },
      knowledge: {
        lessons: [
          { id: 'K2', ts: at(48), text: 'The bank sandbox answers twice on slow networks', pattern: 'assume-once', scope: 'payments', superseded: false, replaced_by: null },
          { id: 'K1', ts: at(150), text: 'A refund sent twice paid twice in the sandbox', pattern: 'assume-once', scope: 'payments', superseded: false, replaced_by: null },
          { id: 'K3', ts: at(220), text: 'Riders abandon the form if it asks for a frame number before showing times.', pattern: 'form-before-value', scope: 'booking', superseded: false, replaced_by: null },
          { id: 'K0', ts: at(230), text: 'Refunds are rare', pattern: '', scope: 'project', superseded: true, replaced_by: 'K1' },
        ],
        assumptions: [
          { id: 'A2', ts: at(170), text: 'A ten minute hold is long enough to pay', scope: 'payments', superseded: false, replaced_by: null },
          { id: 'A1', ts: at(220), text: 'A five minute hold is long enough to pay', scope: 'payments', superseded: true, replaced_by: 'A2' },
        ],
        patterns: [{ pattern: 'assume-once', count: 2 }, { pattern: 'form-before-value', count: 1 }],
      },
      // the first two are cited by a part; nothing cites the third, and it must still show
      sources: { total: 3, items: [
        { ts: at(31), url: STRIPE, hash: '1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b', task: null, note: 'Refunds settle the same day' },
        { ts: at(201), url: POSTGRES, hash: '9f8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d1e0f9a8b', task: 'T3', note: '' },
        { ts: at(250), url: 'notes/shop-interview-3.txt', hash: 'c0ffee00c0ffee00c0ffee00c0ffee00c0ffee00c0ffee00c0ffee00c0ffee00', task: null, note: 'What shops said about lunch hours' },
      ] },
      journey: {
        stages: [
          stage('discover', 'Discover', 'Can someone near me fix this today?', 'A rider finds a shop soon', 'D01', 'Listings', 'Every shop shows when it is free', [['listing', 'listing.today']]),
          stage('book', 'Book', 'Can I get a slot without a phone call?', 'The rider holds a slot', 'D02', 'Booking', 'A slot is held and paid in one go', [['scheduling', 'scheduling.one-minute'], ['payment', 'payment.one-go']]),
          stage('visit', 'Visit', 'Is my bike being looked after?', 'Fixed as promised', 'D03', 'Service', 'The repair matches the booking', [['repair', 'repair.agreed'], ['handover', 'handover.record']]),
          stage('return', 'Return', 'Would I come back?', 'The rider comes back', 'D04', 'Loyalty', 'Heard from only when it helps', [['reminders', 'reminders.useful'], ['insurance', 'insurance.loaner']]),
        ],
        people: {
          personas: [
            { id: 'P01', name: 'Rider', mental_state: { state: 'Stuck, in a hurry, wary of being overcharged', basis: 'inferred' }, drives: ['back_on_the_road_today', 'a_fair_price'], frictions: ['phoning_round_shops', 'surprise_costs'], delights: ['booked_in_a_minute'] },
            { id: 'P02', name: 'Mechanic', mental_state: { state: 'Busy with the bike in front of them; hates admin', basis: 'inferred' }, drives: ['a_full_week'], frictions: ['no_shows'], delights: ['approval_in_one_tap'] },
          ],
          outcomes: [{ id: 'O01', name: 'Booked fast', personas: ['P01'], moments: ['M01'], measures: ['seconds_to_booking'] }, { id: 'O02', name: 'No surprises', personas: ['P01', 'P02'], moments: ['M02'], measures: ['extra_work_without_approval'] }],
          moments: [{ id: 'M01', stage: 'discover', viewpoints: { P01: { needs: 'A shop that can see me today', friction: 'Shops with no times listed' } } }, { id: 'M02', stage: 'visit', viewpoints: { P01: { needs: 'To know before anything costs more', friction: 'A bigger bill than I agreed' }, P02: { needs: 'A quick yes from the rider', friction: 'Chasing them by phone' } } }],
        },
      },
    },
    owner: { fingerprint: '3f9a1c7b5e2d4a60', since: at(195), who: 'owner', unsigned: 0 },
  };
}

/** Keep only the named modules, the way a server with them off would answer. */
export function withModules(view, ids) {
  const v = structuredClone(view);
  v.modules_on = [...ids];
  v.modules = Object.fromEntries(Object.entries(v.modules).filter(([k]) => ids.includes(k)));
  for (const t of v.tasks) {
    if (!ids.includes('spend')) t.usd = null;
    if (!ids.includes('recheck')) { t.rerun = null; t.claim = null; t.claim_changed = false; }
    if (!ids.includes('standards')) Object.assign(t, { areas: [], moves: [], practices: [], parts: [] });
    if (!ids.includes('journey')) { t.stage = null; t.domain = null; t.capability = null; t.goal = null; }
  }
  if (!ids.includes('spend')) for (const w of v.waves) { w.usd = null; w.budget = null; }
  if (!ids.includes('standards')) {
    for (const w of v.waves) Object.assign(w, { areas: [], moves: [], practices: [], gate: null, waits: [] });
    v.attention = v.attention.filter((a) => !/^#\/(built|goals)/.test(a.href) && !/was started on/.test(a.why));   // what the module would have said
  }
  if (!ids.includes('journey')) v.north_star = { name: null, statement: null, positioning: null };
  return v;
}

function empty(now) {
  const v = full(now);
  return { ...v, name: 'New project', contract: null, last: null, chain: { ok: true, lines: 0, head: '000000000000', error: null }, north_star: { name: null, statement: null, positioning: null },
    counts: { passed: 0, live: 0, awaiting: 0, stuck: 0, needs_you: 0, waves: {}, goals: {}, ready: 0, total: 0, says: SAYS }, velocity: { last7: 0, prev7: 0 }, attention: [], next: [], focus: { order: [], text: '' }, tasks: [], waves: [], decisions: [], exceptions: [], failures: [], feed: [],
    rules: { five: [], day_one: [], ready_after: 3, enforced: [], warnings: [] },
    modules: { sessions: {}, recheck: { total: 0, matched: 0, changed: [], checked: null }, spend: { total: 0, guard: null, reserved: 0, left: null, day: 0, says: MONEY, by_wave: [], by_vendor: [], series: [] }, runs: { running: [], failed: [], recent: [] },
      standards: { goals: [], approach: null, practices: [], parts: [], lock: null }, knowledge: { lessons: [], assumptions: [], patterns: [] }, sources: { total: 0, items: [] }, journey: { stages: [], people: { personas: [], outcomes: [], moments: [] } } } };
}

export const HOSTILE = '<zz-x onx="1">"\' onx=\'2 &amp; ' + 'Pneumono'.repeat(30);
// keys whose values are fixed words or dates the server computes; everything else a person could have typed
const FIXED = new Set(['status', 'lane', 'tone', 'state', 'gate', 'result', 'modules_on', 'ts', 'last', 'built', 'started', 'ended', 'est_end', 'checked', 'date']);
const NULLABLE = new Set(['why', 'who', 'wave', 'stage', 'capability', 'goal', 'validator', 'priority', 'severity', 'blast', 'rerun', 'claim', 'usd', 'verdict', 'budget', 'guard', 'where', 'task', 'collect', 'est_end', 'did', 'next_', 'blocked', 'pattern', 'scope', 'checked', 'mode', 'rule', 'evidence_', 'domain', 'question', 'definition', 'tier', 'positioning', 'mental_state', 'friction',
  'pick', 'from', 'proposed', 'approved', 'replaced_by', 'by', 'because', 'note', 'now', 'measured', 'gate', 'lock']);

/** Every free string carries markup and a very long word; `nulls` also blanks every optional field. */
function hostile(value, key, nulls) {
  if (nulls && NULLABLE.has(key)) return null;
  if (Array.isArray(value)) return value.map((x) => hostile(x, key, nulls));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, x]) => [k, hostile(x, k, nulls)]));
  if (typeof value !== 'string' || FIXED.has(key)) return value;
  if (key === 'url') return 'javascript:alert(1)//' + HOSTILE;
  if (key === 'href') return value;
  return value + HOSTILE;
}

export function buildView(variant = 'all', now = Date.now()) {
  if (variant === 'none') return withModules(full(now), []);
  if (variant === 'agents') return withModules(full(now), ['sessions', 'knowledge', 'recheck', 'standards']);
  if (variant === 'jobs') return withModules(full(now), ['runs', 'spend', 'recheck']);
  if (variant === 'empty') return empty(now);
  if (variant === 'empty-none') return withModules(empty(now), []);
  if (variant === 'broken') {
    const v = empty(now);
    return { ...v, name: 'Fixit', chain: { ok: false, lines: 41, head: 'bb068743070d', error: 'L42: prev does not match the line before it (edited or removed line)' } };
  }
  if (variant === 'hostile' || variant === 'hostile-null') {
    const v = hostile(full(now), '', variant === 'hostile-null');
    v.modules_on = [...ALL];
    v.lanes = LANES.map((l) => ({ id: l.id, title: l.title + HOSTILE, says: l.says + HOSTILE }));   // lane ids are fixed words
    return v;
  }
  return full(now);
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

export function serve(variant = 'all', { port = 0 } = {}) {
  const view = buildView(variant);
  const etag = `"${variant}-${view.built}"`;
  const server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://x').pathname;
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    if (path === '/api/state') {
      if (req.headers['if-none-match'] === etag) { res.writeHead(304); return res.end(); }
      res.writeHead(200, { 'content-type': 'application/json', etag });
      return res.end(JSON.stringify(view));
    }
    if (path === '/api/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
      res.write(': hello\n\n');
      const beat = setInterval(() => res.write(': beat\n\n'), 20000);
      return res.on('close', () => clearInterval(beat));
    }
    const rel = path === '/' ? 'index.html' : path.startsWith('/console/') ? path.slice('/console/'.length) : null;
    const file = rel === null ? null : resolve(join(CONSOLE, rel));
    if (!file || !file.startsWith(CONSOLE + sep)) { res.writeHead(404); return res.end('not found'); }
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
      res.end(body);
    } catch { res.writeHead(404); res.end('not found'); }
  });
  return new Promise((done) => server.listen(port, '127.0.0.1', () => done({ url: `http://127.0.0.1:${server.address().port}/`, close: () => { server.closeAllConnections(); return new Promise((r) => server.close(r)); } })));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const wanted = process.argv.slice(2).length ? process.argv.slice(2) : VARIANTS;
  for (const v of wanted) console.log(v, (await serve(v)).url);
}
