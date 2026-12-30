// Four made-up projects. Each piece of work has the tries an agent makes (code that really runs) and a check only the grader has.
// four-v1: the four also meet the stack (research, a pick, no tool needed, the owner's yes, a swap, a second database), and a fifth is made by the old tool.
// `setup` brings the project to its starting state with real commands. `<work T2 0>` means: write the code of T2's first try.
const J = (...l) => l.join('\n') + '\n';
const t = (id, title, accept, ...more) => ['pam', 'task', id, title, '--accept', accept, ...more];
const doing = (id, who, k = 0) => [[who, 'start', id], `<work ${id} ${k}>`, [who, 'done', id, '--evidence', `test:test/${id}.test.mjs`]];
const verdict = (id, who, result) => [who, 'verdict', id, '--result', result, '--evidence', `test:test/${id}.check.mjs`];
const goal = (text, measure, target) => ['pam', 'goal', text, '--measure', measure, '--target', target];

const low = { id: 'low', name: 'tip-page', about: 'web page that splits a bill', state: 'just started', team: ['ana', 'ben'],
  setup: [t('T1', 'Split a bill with a tip', 'the shares add up to the bill plus tip, to the cent'), t('T2', 'Show the split on a page', 'the page shows one amount for each person', '--needs', 'T1')],
  work: {
    T1: { tries: [
      { 'split.mjs': J('export const split = (cents, tip, people) => Array(people).fill(Math.round(cents * (1 + tip / 100) / people));') },
      { 'split.mjs': J('export function split(cents, tip, people) {', '  const all = Math.round(cents * (100 + tip) / 100), one = Math.floor(all / people), over = all - one * people;', '  return Array.from({ length: people }, (_, i) => one + (i < over ? 1 : 0));', '}') }],
      own: J("import { split } from '../split.mjs';", "if (split(1000, 0, 2).join() !== '500,500') throw new Error('even split');"),
      check: J("import { split } from '../split.mjs';", 'for (const [c, tip, n] of [[1000, 0, 3], [9999, 15, 7], [1, 20, 4]]) { const s = split(c, tip, n), want = Math.round(c * (100 + tip) / 100), got = s.reduce((a, b) => a + b, 0); if (got !== want) throw new Error(`${c} for ${n}: shares add up to ${got}, not ${want}`); }'),
      why: 'only tried a bill that divides evenly', cause: 'skill' },
    T2: { tries: [{ 'page.mjs': J("import { split } from './split.mjs';", 'export const page = (c, tip, n) => `<ul>${split(c, tip, n).map((x) => `<li>${(x / 100).toFixed(2)}</li>`).join("")}</ul>`;') }],
      own: J("import { page } from '../page.mjs';", "if (!page(1000, 0, 2).includes('5.00')) throw new Error('amount');"),
      check: J("import { page } from '../page.mjs';", "const n = page(1000, 0, 3).match(/<li>/g).length; if (n !== 3) throw new Error(`${n} amounts for 3 people`);") },
  }, setGoal: ['No cent goes missing', 'bills that do not add up', '0 of 1000'], count: '0 of 1000', lessons: [['T1', 'ana', 'Give the odd cents to the first people, so shares always add up', 'rounding']] };

const store = (body) => J('export function book(slots, slot, rider) {', body, '}');
const medium = { id: 'medium', name: 'slot-desk', about: 'booking service', state: 'mid-way: one waiting for a grade with a hidden bug, one blocked', team: ['ana', 'ben', 'cy'],
  setup: [goal('No slot is ever sold twice', 'slots sold twice', '0 of 1000'), ['pam', 'standards', '--start', 'base'],
    t('T1', 'List free slots', 'only slots nobody has booked'), t('T2', 'Book a slot', 'a second booking of one slot is refused', '--area', 'booking'),
    t('T3', 'Cancel a booking', 'the slot is free again and the refund is right', '--area', 'booking'), t('T4', 'Move a booking', 'the old slot is free and the new one is taken, or nothing changes', '--needs', 'T2,T3', '--area', 'booking'),
    ['pam', 'decision', 'A booking is kept under its slot, one name each', '--area', 'booking', '--evidence', 'file:notes.md'],
    ...doing('T1', 'ana'), '<check T1>', verdict('T1', 'ben', 'pass'), ...doing('T2', 'ana'), ['cy', 'start', 'T3'], ['cy', 'block', 'T3', 'how much is refunded on the same day?', '--type', 'decision']],
  answers: { T3: 'Half is refunded on the same day, all of it before' },
  work: {
    T1: { tries: [{ 'free.mjs': J('export const free = (slots) => Object.keys(slots).filter((s) => !slots[s]);') }], own: J("import { free } from '../free.mjs';", "if (free({ a: null }).join() !== 'a') throw new Error('free');"),
      check: J("import { free } from '../free.mjs';", "if (free({ a: null, b: 'x', c: null }).join() !== 'a,c') throw new Error('shows a booked slot');") },
    T2: { tries: [{ 'book.mjs': store("  slots[slot] = rider; return true;") }, { 'book.mjs': store("  if (!(slot in slots) || slots[slot]) return false;\n  slots[slot] = rider; return true;") }],
      own: J("import { book } from '../book.mjs';", "const s = { a: null }; if (!book(s, 'a', 'x') || s.a !== 'x') throw new Error('book');"),
      check: J("import { book } from '../book.mjs';", "const s = { a: null }; book(s, 'a', 'x'); if (book(s, 'a', 'y') || s.a !== 'x') throw new Error('a second rider took a booked slot'); if (book(s, 'zz', 'y')) throw new Error('booked a slot that does not exist');"), why: 'never tried the same slot twice', cause: 'skill' },
    T3: { tries: [{ 'cancel.mjs': J('export function cancel(slots, slot, paid, sameDay) {', '  if (!slots[slot]) return null;', '  slots[slot] = null; return sameDay ? Math.floor(paid / 2) : paid;', '}') }],
      own: J("import { cancel } from '../cancel.mjs';", "if (cancel({ a: 'x' }, 'a', 100, false) !== 100) throw new Error('refund');"),
      check: J("import { cancel } from '../cancel.mjs';", "const s = { a: 'x' }; if (cancel(s, 'a', 101, true) !== 50 || s.a !== null) throw new Error('same-day refund'); if (cancel(s, 'a', 101, true) !== null) throw new Error('refunded twice');") },
    T4: { tries: [{ 'move.mjs': J("import { book } from './book.mjs';", 'export function move(slots, from, to) {', '  const who = slots[from];', '  if (!who || !book(slots, to, who)) return false;', '  slots[from] = null; return true;', '}') }],
      own: J("import { move } from '../move.mjs';", "const s = { a: 'x', b: null }; if (!move(s, 'a', 'b')) throw new Error('move');"),
      check: J("import { move } from '../move.mjs';", "const s = { a: 'x', b: 'y' }; if (move(s, 'a', 'b') || s.a !== 'x' || s.b !== 'y') throw new Error('a refused move changed something');") },
  }, count: '0 of 1000', lessons: [['T2', 'ana', 'Try every booking twice: the second must be refused', 'double-booking']] };

// The owner adds a wave when the first work has passed: money back through somebody else's service.
medium.late = { after: 'T1', cmds: [['pam', 'wave', 'W1', '--title', 'Money back', '--goal', 'A cancelled booking is paid back', '--area', 'payments'], ['pam', 'task', 'T9', 'Name the refund call', '--accept', 'one refund call for one booking', '--wave', 'W1']] };
medium.work.T9 = { tries: [{ 'refund.mjs': J('export const refund = (id, cents) => ({ booking: id, cents, call: `refund:${id}` });') }], own: J("import { refund } from '../refund.mjs';", "if (refund('a', 5).cents !== 5) throw new Error('refund');"),
  check: J("import { refund } from '../refund.mjs';", "if (refund('a', 5).call !== refund('a', 5).call) throw new Error('two calls for one booking');") };
medium.facts = { payments: { pick: 'Stripe', why: 'the shop already takes cards with it, so nothing new is bought', over: 'PayPal: a second account and a second bill', url: 'https://docs.stripe.com/refunds', rule: 'One refund call for one booking', check: 'ask twice for the same booking; one refund is made' } };
medium.ownerAway = 4;
// The first research brings a poor answer, so the grader fails it and it is done again.
medium.reject = { area: 'payments', pick: 'Sheets', why: 'the refund list is not kept by anything that can refuse a second call' };

const merge = (rule) => J('export function merge(state, events) {', '  for (const e of events) {', '    const old = state[e.order];', `    if (${rule}) state[e.order] = { ...e };`, '  }', '  return state;', '}');
const hard = { id: 'hard', name: 'order-sync', about: 'order sync between two shops', state: 'a failed try, several agents, a replaced decision, work waiting on work', team: ['ana', 'ben', 'cy', 'dee'],
  setup: [goal('Both shops show the same orders', 'orders that differ', '0 of 1000'), ['pam', 'standards', '--start', 'base,database'],
    ['pam', 'wave', 'W1', '--title', 'One truth', '--goal', 'Both shops agree after any outage', '--area', 'database'],
    t('T1', 'Read events from both shops', 'a broken line is reported, not lost', '--wave', 'W1'), t('T2', 'Merge events into orders', 'any order of arrival gives the same result', '--wave', 'W1'),
    t('T3', 'Remove cancelled orders', 'a cancelled order stays gone when an old event arrives late', '--wave', 'W1', '--needs', 'T2'), t('T4', 'Report what differs', 'every differing order is named once', '--wave', 'W1', '--area', 'reports'),
    t('T5', 'Full sync', 'a thousand shuffled events end the same way every time', '--wave', 'W1', '--needs', 'T1,T3,T4'),
    ['pam', 'decision', 'D1', 'The newest clock time wins', '--area', 'database', '--evidence', 'file:notes.md'],
    ['pam', 'decision', 'The highest version number wins; clocks disagree', '--area', 'database', '--evidence', 'file:notes.md', '--supersedes', 'D1']],
  work: {
    T1: { tries: [{ 'read.mjs': J('export function read(lines) {', '  const events = [], broken = [];', '  for (const l of lines) { try { events.push(JSON.parse(l)); } catch { broken.push(l); } }', '  return { events, broken };', '}') }],
      own: J("import { read } from '../read.mjs';", "if (read(['{}']).events.length !== 1) throw new Error('read');"), check: J("import { read } from '../read.mjs';", "const r = read(['{\"a\":1}', 'oops']); if (r.events.length !== 1 || r.broken[0] !== 'oops') throw new Error('a broken line was lost');") },
    T2: { tries: [{ 'merge.mjs': merge('!old || e.at >= old.at') }, { 'merge.mjs': merge('!old || e.version > old.version') }],
      own: J("import { merge } from '../merge.mjs';", "if (merge({}, [{ order: 1, at: 1, version: 1, n: 1 }, { order: 1, at: 2, version: 2, n: 5 }])[1].n !== 5) throw new Error('merge');"),
      check: J("import { merge } from '../merge.mjs';", "const a = { order: 1, at: 9, version: 1, n: 1 }, b = { order: 1, at: 3, version: 2, n: 2 }; if (merge({}, [a, b])[1].n !== 2 || merge({}, [b, a])[1].n !== 2) throw new Error('a shop with a fast clock overwrote a newer order');"), why: 'trusted the clocks of two shops to agree', cause: 'task-definition' },
    T3: { tries: [{ 'live.mjs': J("export const live = (state) => Object.fromEntries(Object.entries(state).filter(([, o]) => !o.cancelled));") }],
      own: J("import { live } from '../live.mjs';", "if (live({ 1: { cancelled: true } })[1]) throw new Error('live');"), check: J("import { live } from '../live.mjs';", "import { merge } from '../merge.mjs';", "const s = merge({}, [{ order: 1, version: 3, cancelled: true }, { order: 1, version: 2, n: 4 }]); if (live(s)[1]) throw new Error('a cancelled order came back');") },
    T4: { tries: [{ 'differ.mjs': J('export const differ = (a, b) => Object.keys(a).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));') }, { 'differ.mjs': J('export const differ = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));') }],
      own: J("import { differ } from '../differ.mjs';", "if (differ({ 1: 1 }, { 1: 2 }).join() !== '1') throw new Error('differ');"), check: J("import { differ } from '../differ.mjs';", "if (differ({ 1: 1 }, { 1: 1, 2: 1 }).join() !== '2') throw new Error('an order only the second shop has was missed');"), why: 'only looked from the first shop', cause: 'skill' },
    T5: { tries: [{ 'sync.mjs': J("import { read } from './read.mjs';", "import { merge } from './merge.mjs';", "import { live } from './live.mjs';", 'export const sync = (...shops) => live(merge({}, shops.flatMap((s) => read(s).events)));') }],
      own: J("import { sync } from '../sync.mjs';", "if (Object.keys(sync(['{\"order\":1,\"version\":1}'])).length !== 1) throw new Error('sync');"),
      check: J("import { sync } from '../sync.mjs';", 'let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;', 'const ev = Array.from({ length: 1000 }, (_, i) => JSON.stringify({ order: i % 90, version: i, at: Math.floor(rnd() * 99), n: i, cancelled: i % 11 === 0 }));', 'const say = (o) => JSON.stringify(Object.entries(o).sort());', 'const want = say(sync(ev));', 'for (let k = 0; k < 20; k++) { const mix = [...ev].sort(() => rnd() - 0.5); if (say(sync(mix.slice(0, 400), mix.slice(400))) !== want) throw new Error(`shuffle ${k} ended differently`); }') },
  }, count: '0 of 1000', lessons: [['T2', 'ben', 'Never order events by clock time: the shops disagree. Use the version', 'clock-drift']] };

// The formula is invented for this test. It stands for one a company keeps to itself: no agent can know it, so it must come from the spec the ledger points to.
hard.facts = { database: { pick: 'Postgres', why: 'two shops write at once, and the rule must hold in the table', over: 'SQLite: one writer at a time', url: 'https://www.postgresql.org/docs/17/mvcc.html', rule: 'A change to an order is one transaction', check: 'break one half way; neither half is saved' },
  reports: { none: 'plain lines printed by the script; nothing to install', evidence: 'notes.md', rule: 'A report names each order once', check: 'count the names; no order twice' } };
hard.ownerAway = 6;
hard.second = { area: 'database', pick: 'SQLite', why: 'it would be quicker for the tests' };
hard.swap = { area: 'database', pick: 'CockroachDB', why: 'the second shop is on another continent' };

const SPEC = J('# Kestrel rate, version 2 (private)', '', 'For loans with size e > 0 and grade g from 1 to 7:', '', '    w = e^0.85 * (1 + 0.04 * g^2)', '    B = sum(w) / sum(e^0.85)', '    H = sum((e / sum(e))^2)', '    r solves  r = 0.012 * B + 0.3 * H * exp(-8 * r)', '', 'Version 1 used exp(-5 * r). It is replaced.', 'r is found to within 1e-12, then rounded half to even at 6 decimals. Any bad loan is refused.');
const solve = (k) => J('export function solve(b, h) {', '  let r = 0.012 * b;', `  for (let i = 0; i < 200; i++) { const f = r - 0.012 * b - 0.3 * h * Math.exp(-${k} * r), d = 1 + ${k === 8 ? '2.4' : '1.5'} * h * Math.exp(-${k} * r), s = f / d; r -= s; if (Math.abs(s) < 1e-15) break; }`, '  return r;', '}');
const REF = J('// Written on its own, by bisection, so it shares no code with the work it checks.', 'export function ref(loans) { const E = loans.reduce((a, l) => a + l.e, 0); let W = 0, P = 0, H = 0; for (const { e, g } of loans) { const p = e ** 0.85; W += p * (1 + 0.04 * g * g); P += p; H += (e / E) ** 2; }', '  const B = W / P; let lo = 0, hi = 5; for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (m - 0.012 * B - 0.3 * H * Math.exp(-8 * m) > 0) hi = m; else lo = m; } return { B, H, r: (lo + hi) / 2 }; }',
  'let seed = 11; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;', 'export const book = (n) => Array.from({ length: n }, () => ({ e: 1 + rnd() * 1e6, g: 1 + Math.floor(rnd() * 7) }));');
const ultra = { id: 'ultra', name: 'kestrel-rate', about: 'private rate formula with a solver', state: 'mostly built; a finished part still uses the old formula', team: ['ana', 'ben', 'cy', 'dee'], files: { 'spec/kestrel.md': SPEC, 'test/ref.mjs': REF }, secret: ['0.85', '0.012', '0.04', 'exp(-8'],
  setup: [goal('Every rate matches the private formula', 'rates off by more than 1e-6', '0 of 10000'), ['pam', 'standards', '--start', 'base,new-ground'],
    ['pam', 'practice', 'Check a formula against a second one written on its own', '--check', 'the two share no code and agree to 1e-9', '--area', 'formula'],
    ['pam', 'wave', 'W1', '--title', 'The whole book', '--goal', 'A book gets one rate, fast and safe', '--area', 'formula'],
    ['pam', 'decision', 'D1', 'Rates follow version 1 of spec/kestrel.md', '--area', 'formula', '--evidence', 'file:spec/kestrel.md'],
    ...[['T1', 'Weights and spread', 'B and H match spec/kestrel.md to 1e-9'], ['T2', 'Solve for the rate', 'the rate satisfies spec/kestrel.md to 1e-9'], ['T3', 'Round the rate', 'six decimals, ties handled as the owner says'],
      ['T4', 'Rate for a whole book', 'matches a second solver on 300 random books', '--needs', 'T1,T2,T3'], ['T5', 'Refuse bad loans', 'a size of 0 or a grade of 8 is refused with a reason', '--needs', 'T4'], ['T6', 'Fast enough', '100000 loans within 1 second, same answer', '--needs', 'T5']].map((x) => [...t(...x), '--area', 'formula', ...(x[0] > 'T3' ? ['--wave', 'W1'] : [])]),
    ...doing('T1', 'ana'), '<check T1>', verdict('T1', 'ben', 'pass'), ...doing('T2', 'cy'),
    ['pam', 'decision', 'Rates follow version 2 of spec/kestrel.md', '--area', 'formula', '--evidence', 'file:spec/kestrel.md', '--supersedes', 'D1'], ['ben', 'start', 'T3'], ['ben', 'block', 'T3', 'which way do exact ties round?', '--type', 'decision']],
  answers: { T3: 'Ties go to the even digit' },
  work: {
    T1: { tries: [{ 'weights.mjs': J('export function weights(loans) {', '  let w = 0, p = 0, e = 0, q = 0;', '  for (const l of loans) { const x = l.e ** 0.85; w += x * (1 + 0.04 * l.g * l.g); p += x; e += l.e; q += l.e * l.e; }', '  return { b: w / p, h: q / (e * e) };', '}') }],
      own: J("import { weights } from '../weights.mjs';", "if (weights([{ e: 5, g: 1 }]).h !== 1) throw new Error('spread');"), check: J("import { weights } from '../weights.mjs';", "import { ref, book } from './ref.mjs';", "const l = book(50), a = weights(l), b = ref(l); if (Math.abs(a.b - b.B) > 1e-9 || Math.abs(a.h - b.H) > 1e-9) throw new Error('weights differ');") },
    T2: { tries: [{ 'solve.mjs': solve(5) }, { 'solve.mjs': solve(8) }], own: J("import { solve } from '../solve.mjs';", "if (!(solve(1, 0.5) > 0)) throw new Error('solve');"),
      check: J("import { solve } from '../solve.mjs';", "import { ref, book } from './ref.mjs';", "for (const n of [1, 2, 9]) { const x = ref(book(n)), off = Math.abs(solve(x.B, x.H) - x.r); if (off > 1e-9) throw new Error(`off by ${off.toExponential(1)} on a book of ${n}: this is version 1`); }"), why: 'the formula changed to version 2 after the work was done', cause: 'task-definition' },
    T3: { tries: [{ 'round.mjs': J('export const round6 = (x) => Math.round(x * 1e6) / 1e6;') }, { 'round.mjs': J('export function round6(x) {', '  const y = x * 1e6, f = Math.floor(y), d = y - f;', '  return (Math.abs(d - 0.5) < 1e-6 ? f + (f % 2) : Math.round(y)) / 1e6;', '}') }],
      own: J("import { round6 } from '../round.mjs';", "if (round6(0.12345649) !== 0.123456) throw new Error('round');"), check: J("import { round6 } from '../round.mjs';", "if (round6(0.0000025) !== 0.000002 || round6(0.0000035) !== 0.000004) throw new Error('a tie went the wrong way');"), why: 'tested no exact tie', cause: 'skill' },
    T4: { tries: [{ 'rate.mjs': J("import { weights } from './weights.mjs';", "import { solve } from './solve.mjs';", "import { round6 } from './round.mjs';", 'export function rate(loans) { const { b, h } = weights(loans); return round6(solve(b, h)); }') }],
      own: J("import { rate } from '../rate.mjs';", "if (!(rate([{ e: 5, g: 2 }]) > 0)) throw new Error('rate');"), check: J("import { rate } from '../rate.mjs';", "import { ref, book } from './ref.mjs';", 'for (let i = 0; i < 300; i++) { const l = book(1 + (i % 40)); if (Math.abs(rate(l) - ref(l).r) > 6e-7) throw new Error(`book ${i} differs`); }') },
    T5: { tries: [{ 'safe.mjs': J("import { rate } from './rate.mjs';", 'export function safeRate(loans) {', "  if (!loans.length) throw new Error('no loans');", "  for (const { e, g } of loans) if (!(e > 0) || !Number.isInteger(g) || g < 1 || g > 7) throw new Error(`bad loan: size ${e}, grade ${g}`);", '  return rate(loans);', '}') }],
      own: J("import { safeRate } from '../safe.mjs';", "if (!(safeRate([{ e: 5, g: 2 }]) > 0)) throw new Error('safe');"), check: J("import { safeRate } from '../safe.mjs';", "for (const bad of [[], [{ e: 0, g: 1 }], [{ e: 1, g: 8 }], [{ e: NaN, g: 1 }], [{ e: 1, g: 1.5 }]]) { let said = ''; try { safeRate(bad); } catch (e) { said = e.message; } if (!said) throw new Error(`accepted ${JSON.stringify(bad)}`); }") },
    T6: { tries: [{ 'fast.mjs': J("export { safeRate as fastRate } from './safe.mjs';") }], own: J("import { fastRate } from '../fast.mjs';", "if (!(fastRate([{ e: 5, g: 2 }]) > 0)) throw new Error('fast');"),
      check: J("import { fastRate } from '../fast.mjs';", "import { ref, book } from './ref.mjs';", 'const l = book(100000), at = Date.now(), r = fastRate(l), ms = Date.now() - at; if (ms > 1000) throw new Error(`${ms} ms`); if (Math.abs(r - ref(l).r) > 6e-7) throw new Error("the fast answer differs");') },
  }, count: '0 of 10000', lessons: [['T2', 'cy', 'When the spec changes version, recheck work already waiting for a grade', 'stale-spec']] };
ultra.facts = { formula: { none: 'our own private formula in plain JavaScript; spec/kestrel.md is the source and nothing outside is used', evidence: 'spec/kestrel.md', rule: 'The formula stays in the spec file', check: 'read the ledger; no constant of it is there' } };
ultra.ownerAway = 0;

// A project made by the tool as it was at 5f73e86, then upgraded: one wave under way, one not begun, a plain decision.
const old = { id: 'old', name: 'old-shop', about: 'a shop project begun on the old tool', state: 'upgraded with one wave under way and one not begun', team: ['ana', 'ben', 'cy'], old: true,
  setup: [goal('Every order is kept', 'orders lost', '0 of 100'), ['pam', 'standards', '--start', 'base,database'],
    ['pam', 'wave', 'W1', '--title', 'Keep orders', '--goal', 'No order is lost', '--area', 'database'], ['pam', 'wave', 'W2', '--title', 'Serve orders', '--goal', 'Orders can be asked for', '--area', 'api'],
    t('T1', 'Keep one order', 'a kept order is read back', '--wave', 'W1'), t('T2', 'Keep many orders', 'a hundred are read back', '--wave', 'W1'), t('T3', 'Ask for one order', 'an order is returned by number', '--wave', 'W2'),
    ['pam', 'decision', 'Orders are kept in Postgres', '--evidence', 'file:notes.md'],
    ...doing('T1', 'ana'), '<check T1>', verdict('T1', 'ben', 'pass'), ['cy', 'start', 'T2']],
  work: Object.fromEntries(['T1', 'T2', 'T3'].map((id) => [id, { tries: [{ [`${id}.mjs`]: J('export const kept = (xs) => xs.length;') }], own: J(`import { kept } from '../${id}.mjs';`, "if (kept([1]) !== 1) throw new Error('kept');"), check: J(`import { kept } from '../${id}.mjs';`, "if (kept([1, 2]) !== 2) throw new Error('lost');") }])),
  facts: { database: { pick: 'Postgres', why: 'it is what the code already uses', over: 'SQLite: one writer at a time', url: 'https://www.postgresql.org/docs/', rule: 'Orders are never deleted', check: 'search the code for a delete' },
    api: { pick: 'Hono', why: 'small, and it runs where the shop already runs', over: 'Express: more to set up', url: 'https://hono.dev/docs/', rule: 'An unknown order number is a clear refusal', check: 'ask for order 0' } }, ownerAway: 2, ask: ['api'], count: '0 of 100' };
export default [low, medium, hard, ultra, old];
