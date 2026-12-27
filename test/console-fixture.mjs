// A stand-in server for the console: serves console/ and made-up view data in several variants.
//   node test/console-fixture.mjs [variant ...]     prints one address per variant, each on its own free port
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, join, resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const CONSOLE = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'console');
export const ALL = ['sessions', 'recheck', 'spend', 'runs', 'knowledge', 'sources', 'journey', 'standards'];
export const VARIANTS = ['all', 'none', 'agents', 'jobs', 'empty', 'broken', 'hostile'];
export const LANES = [{ id: 'needs', title: 'Needs you' }, { id: 'open', title: 'Open' }, { id: 'in_progress', title: 'In progress' }, { id: 'awaiting', title: 'Awaiting verdict' }, { id: 'passed', title: 'Passed' }];
const RULES = ['One line per fact, appended, never edited.', 'No evidence, no decision.', 'Completed is not closed; only a ceremony closes a wave.', 'A miss is a post-mortem, not an automatic new task.', 'Never read the whole file; the reader answers one question.'];
const DAY_ONE = ['bad-evidence', 'self-verdict', 'edit-released', 'over-budget'];

function full(now) {
  const at = (hours) => new Date(now - hours * 3600e3).toISOString();
  const date = (days) => new Date(now - days * 864e5).toISOString().slice(0, 10);
  const task = (id, title, status, lane, tone, label, o = {}) => {
    const age = o.age ?? 20;
    const stepCount = o.steps ?? ['list the next three open slots', 'hold a tapped slot for ten minutes'];
    const done = o.done ?? (['passed', 'completed'].includes(status) ? stepCount.length : 0);
    const history = [{ ts: at(age + 30), kind: 'task', who: 'planner', text: title, evidence: [] }];
    if (status !== 'waiting' && status !== 'ready') history.push({ ts: at(age + 8), kind: 'start', who: o.who ?? 'ana', text: `${id} started`, evidence: [] });
    for (let i = 0; i < done; i++) history.push({ ts: at(age + 6 - i), kind: 'step', who: o.who ?? 'ana', text: stepCount[i], evidence: [] });
    if (['passed', 'completed'].includes(status)) history.push({ ts: at(age + 1), kind: 'done', who: o.who ?? 'ana', text: `${id} completed`, evidence: ['commit:4f2a9c1e8b7d6a5f4e3d2c1b0a9f8e7d6c5b4a39'] });
    if (status === 'passed') history.push({ ts: at(age), kind: 'verdict', who: 'rui', text: `${id} pass`, evidence: ['test:booking.test.mjs'] });
    return { id, title, why: o.why ?? 'The first slot a rider sees is the one they take.', status, lane, tone, label, detail: o.detail ?? '', who: ['ready', 'waiting'].includes(status) ? null : o.who ?? 'ana', wave: o.wave === undefined ? 'W2' : o.wave,
      stage: o.stage ?? 'book', domain: o.domain ?? 'D02', capability: o.capability ?? 'scheduling', goal: o.goal ?? { payment: 'payment.one-go', listing: 'listing.today', handover: 'handover.record' }[o.capability] ?? 'scheduling.one-minute', steps: stepCount.map((text, i) => ({ text, done: i < done })),
      acceptance: ['A booking takes at most three taps from the shop page', 'Works for a rider on a phone'], needs: o.needs ?? [], validator: o.validator ?? 'npm test', priority: o.priority ?? null, severity: o.severity ?? null, blast: o.blast ?? null,
      attempts: o.attempts ?? 1, notes: o.notes ?? [], evidence: ['passed', 'completed'].includes(status) ? [{ type: 'commit', ref: '4f2a9c1e8b7d6a5f4e3d2c1b0a9f8e7d6c5b4a39' }, { type: 'test', ref: 'booking.test.mjs' }] : [],
      verdict: status === 'passed' ? { result: 'pass', who: 'rui', ts: at(age) } : null, rerun: o.rerun ?? null, claim: o.claim ?? null, usd: o.usd ?? null, last: at(age), history };
  };
  const tasks = [
    task('T1', 'Show the next three open slots', 'passed', 'passed', 'good', 'Passed', { wave: 'W1', age: 24 * 11, usd: 0.42, rerun: 'node scripts/count-slots.mjs', claim: '{"slots":3}' }),
    task('T2', 'Take a payment with the booking', 'passed', 'passed', 'good', 'Passed', { wave: 'W1', age: 24 * 9, capability: 'payment', goal: 'payment.one-go', usd: 1.1, rerun: 'node scripts/pay-check.mjs', claim: '{"ok":true}' }),
    task('T3', 'List every nearby shop with its next free slot', 'passed', 'passed', 'good', 'Passed', { wave: 'W1', age: 24 * 8, capability: 'listing', domain: 'D01', stage: 'discover', goal: 'listing.today', usd: 0.318, who: 'sam' }),
    task('T4', 'Stop two riders booking one slot', 'passed', 'passed', 'good', 'Passed', { age: 24 * 4, goal: 'scheduling.no-double', usd: 0.77, who: 'sam' }),
    task('T5', 'Ask the rider before any extra work', 'passed', 'passed', 'good', 'Passed', { age: 52, capability: 'repair', domain: 'D03', stage: 'visit', goal: 'repair.agreed', usd: 0.9 }),
    task('T6', 'Send the price range with the confirmation', 'passed', 'passed', 'good', 'Passed', { age: 30, usd: 0.21 }),
    task('T7', 'Photograph the bike at drop-off and at handover', 'completed', 'awaiting', 'warn', 'Awaiting review', { age: 5, capability: 'handover', domain: 'D03', stage: 'visit', goal: 'handover.record', detail: 'done, not yet judged', usd: 0.34, who: 'mira' }),
    task('T8', 'Refund a cancelled booking within a day', 'in_progress', 'in_progress', 'live', 'In progress', { age: 1, capability: 'payment', done: 1, detail: '1 of 2 steps done', notes: ['The bank sandbox answers slowly; retry once before failing.'], usd: 0.06 }),
    task('T9', 'Remind the rider before the chain wears out', 'blocked', 'needs', 'stop', 'Blocked', { age: 3, capability: 'reminders', domain: 'D04', stage: 'return', goal: 'reminders.useful', detail: 'Which mileage do we remind at? Needs the owner.', who: 'sam' }),
    task('T10', 'Double charge when the rider taps pay twice', 'in_progress', 'in_progress', 'warn', 'Stalled', { age: 70, capability: 'payment', detail: 'no update since ' + date(3), priority: 'P1', severity: 'high', blast: 'component', who: 'mira' }),
    task('T11', 'Let a shop block out its lunch hour', 'ready', 'open', 'ready', 'Ready', { age: 26, steps: ['shop picks the hours', 'blocked hours hide from riders'] }),
    task('T12', 'Text the rider when the bike is ready', 'ready', 'open', 'ready', 'Ready', { age: 25, capability: 'handover', domain: 'D03', stage: 'visit', goal: 'handover.record' }),
    task('T13', 'Show riders which shops fix e-bikes', 'waiting', 'open', 'quiet', 'Waiting', { age: 24, capability: 'listing', domain: 'D01', stage: 'discover', wave: null, detail: 'on T11', needs: [{ id: 'T11', title: 'Let a shop block out its lunch hour', label: 'Ready' }] }),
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
      tasks: work.map((t) => t.id), passed: work.filter((t) => t.status === 'passed').length, active: work.filter((t) => ['in_progress', 'blocked'].includes(t.status)).length, stories: id === 'scheduling' ? [{ id: 'S01', story: 'As a rider, I book the next free slot in three taps, so I am back on the road today.', outcome: 'O01' }] : [] };
  };
  const stage = (id, name, question, goal, dom, domName, domGoal, list) => ({ id, name, question, goal, domains: [{ id: dom, name: domName, goal: domGoal, definition: `Holds ${domName.toLowerCase()} records, from first to last.`, capabilities: list.map(([c, g]) => cap(c, g)) }] });
  const counts = { passed: tasks.filter((t) => t.status === 'passed').length, live: tasks.filter((t) => t.status === 'in_progress').length, needs_you: tasks.filter((t) => ['blocked', 'completed'].includes(t.status)).length, ready: 2, total: tasks.length };
  const wave = (id, title, goal, status, budget, usd) => {
    const ids = tasks.filter((t) => t.wave === id).map((t) => t.id);
    return { id, title, goal, status, tasks: ids, passed: tasks.filter((t) => t.wave === id && t.status === 'passed').length, budget, usd };
  };
  const feed = tasks.flatMap((t) => t.history.map((h) => ({ kind: h.kind, who: h.who, text: h.text, task: t.id, ts: h.ts })))
    .concat([{ kind: 'decision', who: 'owner', text: 'Payments are held, not taken, until the repair is done', task: null, ts: at(50) }, { kind: 'handoff', who: 'ana', text: 'Refund path half done', task: 'T8', ts: at(1) }, { kind: 'cost', who: 'ana', text: 'review batch', task: 'T8', ts: at(2) }, { kind: 'cost', who: 'ana', text: 'review batch', task: 'T8', ts: at(2.1) }])
    .sort((a, b) => a.ts.localeCompare(b.ts)).map((e, i) => ({ id: 'L' + (i + 1), ...e })).reverse();
  let cum = 0;
  const series = [[13, 0.42], [11, 1.1], [9, 0.32], [6, 0.9], [4, 1.4], [2, 0.8], [1, 0.55], [0, 0.4]].map(([d, usd]) => ({ date: date(d), usd, cum: +(cum += usd).toFixed(3) }));
  return {
    name: 'Fixit', built: at(0), contract: 'v1.0', last: at(0.05),
    chain: { ok: true, lines: feed.length, head: 'bb068743070d', error: null },
    north_star: { name: 'Fixit', statement: 'Riders get their bike fixed without losing a day; shops fill their week without chasing anyone.', positioning: 'Not a marketplace that sells repairs; the booking desk a good local shop would build if it had the time.' },
    modules_on: [...ALL], counts, velocity: { last7: tasks.filter((t) => t.verdict && now - Date.parse(t.verdict.ts) < 7 * 864e5).length, prev7: tasks.filter((t) => t.verdict && now - Date.parse(t.verdict.ts) >= 7 * 864e5 && now - Date.parse(t.verdict.ts) < 14 * 864e5).length },
    attention: [
      { tone: 'stop', why: 'Blocked: Which mileage do we remind at? Needs the owner.', href: '#/task/T9', id: 'T9' },
      { tone: 'warn', why: 'Done, waiting for an independent verdict', href: '#/task/T7', id: 'T7' },
      { tone: 'warn', why: 'Stalled: no update for three days', href: '#/task/T10', id: 'T10' },
      { tone: 'info', why: 'no-steps has warned on 3 tasks: ready to enforce', href: '#/rules', id: 'no-steps' },
    ],
    next: ['T11', 'T12'], focus: { order: ['scheduling'], text: 'Booking first: a rider who cannot book never comes back.' },
    tasks, lanes: LANES,
    waves: [wave('W1', 'Book in a minute', 'A rider books a slot in three taps', 'closed', 3, 1.838), wave('W2', 'No surprises', 'Nothing extra is done or charged without a yes', 'open', 4, 3.62), wave('W3', 'Come back', 'Reminders that help and never nag', 'open', null, null)],
    decisions: [
      { id: 'D1', ts: at(300), who: 'owner', text: 'Three taps from the shop page is the booking limit', evidence: ['doc:interviews.md'], rule: null, mode: null, superseded: false },
      { id: 'D2', ts: at(200), who: 'owner', text: 'Take payment when the rider books', evidence: [{ type: 'line', ref: 'L12' }], rule: null, mode: null, superseded: true },
      { id: 'D3', ts: at(50), who: 'owner', text: 'Payments are held, not taken, until the repair is done', evidence: ['line:L20'], rule: null, mode: null, superseded: false },
      { id: 'D4', ts: at(20), who: 'ana', text: 'A verdict never comes from anyone who worked on the task', evidence: ['line:L41', 'line:L57', 'line:L90'], rule: 'self-verdict', mode: 'enforce', superseded: false },
    ],
    feed,
    rules: { five: RULES, day_one: DAY_ONE, ready_after: 3, enforced: ['self-verdict'], warnings: [
      { rule: 'no-steps', count: 3, tasks: ['T9', 'T10', 'T11'], text: 'a task starts with no steps', fix: 'give it 2 to 4 steps, each an outcome', ready: true },
      { rule: 'title-too-long', count: 1, tasks: ['T13'], text: 'title is 71 characters, limit 60', fix: 'shorten it; detail belongs in the acceptance criteria', ready: false }] },
    modules: {
      sessions: { handoff: { ts: at(1), who: 'ana', task: 'T8', did: 'Wrote the refund call and its retry.', next: 'Cover the case where the bank answers twice.', why: 'A rider was charged twice last week.', blocked: 'Sandbox keys expire tonight.' } },
      recheck: { total: 3, matched: 2, changed: ['T2'], checked: at(20) },
      spend: { total: 5.89, guard: 10, reserved: 1.5, day: 0.4, by_wave: [{ wave: 'W1', usd: 1.838, budget: 3 }, { wave: 'W2', usd: 4.052, budget: 4 }, { wave: 'W3', usd: 0, budget: null }], by_vendor: [{ vendor: 'Model API', usd: 4.61 }, { vendor: 'Build minutes', usd: 0.88 }, { vendor: 'SMS', usd: 0.4 }], series },
      runs: {
        running: [
          { id: 'R4', what: 'Nightly booking load test', where: 'ci runner', task: 'T8', started: at(0.6), est_end: at(-0.4), late: false, collect: 'gh run view 4411 --log' },
          { id: 'R3', what: 'Summarise 200 rider messages', where: 'model batch', task: 'T9', started: at(30), est_end: at(6), late: true, collect: 'node jobs/collect.mjs R3' },
        ],
        recent: [
          { id: 'R2', what: 'Import shop opening hours', where: 'laptop', task: 'T3', state: 'done', started: at(200), ended: at(198), usd: 0.12 },
          { id: 'R1', what: 'Payment sandbox replay', where: 'ci runner', task: 'T2', state: 'failed', started: at(230), ended: at(229.5), usd: null },
        ],
      },
      standards: {
        goals: [{ id: 'G1', text: 'A rider books without a phone call', measure: 'bookings that needed a call', target: '5 of 100', now: '12 of 100', measured: at(9), superseded: false }, { id: 'G2', text: 'Nobody pays twice', measure: 'double charges', target: '0 of 200', now: null, measured: null, superseded: false }],
        approach: { text: 'Phone first, on real bookings', tests: 'test first', confidence: 'new', unknown: ['Do shops share one price list?'], ts: at(300), who: 'owner' },
        practices: [{ id: 'S1', text: 'The spec decides', check: 'every refusal traces to it', area: 'all', basis: 'tried once, in a lab', from: null, judged: 4, first: 3, superseded: false }, { id: 'S2', text: 'One main action on each screen', check: 'ask a stranger', area: 'ui', basis: 'starting point', from: 'K1', judged: 0, first: 0, superseded: false }, { id: 'S3', text: 'An old rule', check: 'none', area: 'ui', basis: 'starting point', from: null, judged: 0, first: 0, superseded: true }],
      },
      knowledge: {
        lessons: [
          { id: 'K1', ts: at(220), text: 'Riders abandon the form if it asks for a frame number before showing times.', pattern: 'form-before-value', scope: 'booking', superseded: false },
          { id: 'K2', ts: at(100), text: 'A sign-up wall before the price lost a third of testers.', pattern: 'form-before-value', scope: 'listing', superseded: false },
          { id: 'K3', ts: at(48), text: 'The bank sandbox answers twice on slow networks; make refunds idempotent.', pattern: 'assume-once', scope: 'payment', superseded: false },
          { id: 'K4', ts: at(300), text: 'Shops update hours weekly.', pattern: null, scope: null, superseded: true },
        ],
        assumptions: [
          { id: 'A1', ts: at(200), text: 'Shops will enter free slots at least a week ahead.', scope: 'listing', superseded: false },
          { id: 'A2', ts: at(90), text: 'A ten minute hold is long enough to pay.', scope: 'payment', superseded: false },
        ],
        patterns: [{ pattern: 'form-before-value', count: 2 }, { pattern: 'assume-once', count: 1 }],
      },
      sources: { total: 3, items: [
        { ts: at(250), url: 'https://example.org/cycling-survey-2026', hash: '9f8b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d1e0f9a8b', task: 'T3' },
        { ts: at(120), url: 'https://example.org/payments/refunds', hash: '1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b', task: 'T8' },
        { ts: at(40), url: 'notes/shop-interview-3.txt', hash: 'c0ffee00c0ffee00c0ffee00c0ffee00c0ffee00c0ffee00c0ffee00c0ffee00', task: null },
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
  };
}

/** Keep only the named modules, the way a server with them off would answer. */
export function withModules(view, ids) {
  const v = structuredClone(view);
  v.modules_on = [...ids];
  v.modules = Object.fromEntries(Object.entries(v.modules).filter(([k]) => ids.includes(k)));
  for (const t of v.tasks) {
    if (!ids.includes('spend')) t.usd = null;
    if (!ids.includes('recheck')) { t.rerun = null; t.claim = null; }
    if (!ids.includes('journey')) { t.stage = null; t.domain = null; t.capability = null; t.goal = null; }
  }
  if (!ids.includes('spend')) for (const w of v.waves) { w.usd = null; w.budget = null; }
  if (!ids.includes('journey')) v.north_star = { name: null, statement: null, positioning: null };
  return v;
}

function empty(now) {
  const v = full(now);
  return { ...v, name: 'New project', contract: null, last: null, chain: { ok: true, lines: 0, head: '000000000000', error: null }, north_star: { name: null, statement: null, positioning: null },
    counts: { passed: 0, live: 0, needs_you: 0, ready: 0, total: 0 }, velocity: { last7: 0, prev7: 0 }, attention: [], next: [], focus: { order: [], text: '' }, tasks: [], waves: [], decisions: [], feed: [],
    rules: { five: [], day_one: [], ready_after: 3, enforced: [], warnings: [] },
    modules: { sessions: { handoff: null }, recheck: { total: 0, matched: 0, changed: [], checked: null }, spend: { total: 0, guard: null, reserved: 0, day: 0, by_wave: [], by_vendor: [], series: [] }, runs: { running: [], recent: [] },
      standards: { goals: [], approach: null, practices: [] }, knowledge: { lessons: [], assumptions: [], patterns: [] }, sources: { total: 0, items: [] }, journey: { stages: [], people: { personas: [], outcomes: [], moments: [] } } } };
}

export const HOSTILE = '<zz-x onx="1">"\' onx=\'2 &amp; ' + 'Pneumono'.repeat(30);
// keys whose values are fixed words or dates the server computes; everything else a person could have typed
const FIXED = new Set(['status', 'lane', 'tone', 'state', 'result', 'modules_on', 'ts', 'last', 'built', 'started', 'ended', 'est_end', 'checked', 'date']);
const NULLABLE = new Set(['why', 'who', 'wave', 'stage', 'capability', 'goal', 'validator', 'priority', 'severity', 'blast', 'rerun', 'claim', 'usd', 'verdict', 'budget', 'guard', 'where', 'task', 'collect', 'est_end', 'did', 'next_', 'blocked', 'pattern', 'scope', 'checked', 'mode', 'rule', 'evidence_', 'domain', 'question', 'definition', 'tier', 'positioning', 'mental_state', 'friction']);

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
    v.lanes = LANES.map((l) => ({ id: l.id, title: l.title + HOSTILE }));   // lane ids are fixed words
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
