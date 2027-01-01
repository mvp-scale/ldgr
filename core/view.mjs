// The view JSON the console reads, built fresh from the ledger, the contract and the settings. It only reads:
// no command recorded in the ledger is ever run from here.
import { LANES, RUN, answerMark, answered, NEEDS_YOU, needsSomeone, READY_AFTER, TALLY, attention, laneOf, readyToEnforce, ready, ruleIsOff, say, stale, stateNow, staleHours, tallied, waveStatus, wrapped } from './engine.mjs';
import { fingerprintOf } from './owner.mjs';
import { load, verify } from './store.mjs';

const FEED_MAX = 200;
const DAY = 864e5;
/** A line in its own words. For what an area is built on, and the owner's yes to it, the sentence is only the reason, so what was
 *  picked or approved is said first. */
const textOf = (l) => `${l.pick ? `${l.areas?.[0]}: ${l.pick === 'none' ? 'no tool needed' : l.pick}. ` : l.approves?.length ? `yes to ${l.approves.join(', ')}. ` : ''}${l.text ?? l.title ?? ''}`;
/** Anything on record but a task, by its id, in a few lines: its words, what a module says of it, and what replaced it. Null when unknown. */
export function lookup(st, id) {
  const said = st.decisionLog.filter((x) => x.id === id), d = said.at(-1), w = Object.hasOwn(st.waves, id ?? '') ? st.waves[id] : null;
  const found = d ? { ...d, text: textOf(d), rows: [`${String(d.ts).slice(0, 10)} by ${d.who}${d.areas.length ? ` · area ${d.areas.join(', ')}` : ''}`, `proof ${d.evidence.map((e) => `${e.type}:${e.ref}`).join(', ')}`, ...said.slice(-2, -1).map((x) => `before: ${textOf(x)}`)] }
    : w ? { text: w.title, rows: [w.goal, `ldgr go ${id} shows its work`] } : st.on.map((m) => m.named?.(st, id)).find(Boolean);
  if (!found) return null;
  return [...wrapped(id, found.text), ...found.rows.filter(Boolean).flatMap((r) => wrapped('', r)), ...(found.replaced_by ? wrapped('', `replaced by ${found.replaced_by}`) : [])].join('\n');
}
const merged = (st, hook, base, item) => st.on.reduce((out, m) => Object.assign(out, m[hook]?.(st, item) ?? {}), base);

/** A reader of each line in its own words, which marks the answers nobody signed (see answerMark). */
function reader(st) {
  const asked = new Map(), marks = new Map();
  for (const l of st.lines.values()) {
    if (l.kind === 'block') asked.set(l.task, l.type);
    else if (l.kind === 'reply') marks.set(l.id, l.sig ? '' : answerMark(st, asked.get(l.task)));
  }
  return (l) => `${textOf(l)}${marks.get(l.id) ?? ''}`;
}

function taskViews(st, now, read) {
  const late = stale(st, now, staleHours(st));
  const histories = new Map();
  for (const l of st.lines.values()) {
    if (!l.task) continue;
    if (!histories.has(l.task)) histories.set(l.task, []);
    histories.get(l.task).push({ ts: l.ts, kind: l.kind, who: l.who, text: read(l), evidence: l.evidence ?? [] });
  }
  return Object.values(st.tasks).map((t) => {
    const told = answered(st, t), status = told ? 'answered' : stateNow(st, t);
    const { tone, label, detail } = say(st, t, late);
    return merged(st, 'task', {
      id: t.id, title: t.title, why: t.why, status, lane: laneOf(st, t), tone, label, detail, blocker: status === 'blocked' ? t.blockType : null, who: t.who, wave: t.wave,
      stage: t.stage, domain: t.domain, capability: t.capability, goal: t.goal, steps: t.steps.map((x, i) => ({ text: x, done: i < t.step })),
      acceptance: t.acceptance, needs: t.needs.map((n) => ({ id: n, title: st.tasks[n].title, label: say(st, st.tasks[n], late).label })),
      validator: t.validator, priority: t.priority, severity: t.severity, blast: t.blast, attempts: t.attempts, notes: t.notes,
      evidence: t.evidence, verdict: t.verdict, used: { ...t.used }, rerun: null, claim: null, claim_changed: false, usd: null, areas: [], moves: [], practices: [], parts: [],
      last: t.lastTs, history: histories.get(t.id) ?? [],
    }, t);
  });
}

/** Every count of tasks a page shows, worked out here and nowhere else, each with the sentence that says what it counts. A dropped
 *  task is in none of them. One more count is one entry. */
const lane = (id) => LANES.find((l) => l.id === id).says;   // one sentence for one thing
export const COUNTS = [
  { id: 'total', says: 'Every task filed, except dropped ones.', of: (t) => TALLY.total(t) },
  { id: 'passed', says: lane('passed'), of: (t) => TALLY.passed(t) },
  { id: 'live', says: lane('in_progress'), of: (t) => t.status === 'in_progress' },
  { id: 'awaiting', says: lane('awaiting'), of: (t) => t.lane === 'awaiting' },
  { id: 'stuck', says: lane('needs'), of: (t) => t.lane === 'needs' },
  { id: 'ready', says: 'Tasks that can be started now.', of: (t, next) => next.includes(t.id) },
];
const counted = (tasks, next) => Object.fromEntries(COUNTS.map((c) => [c.id, tasks.filter((t) => c.of(t, next)).length]));
/** Tasks passed and left, and steps closed and left open. A step a passed task never closed is not work that is left. */
const workOf = (tasks) => {
  const live = tasks.filter((t) => TALLY.total(t)), open = live.filter((t) => !TALLY.passed(t));
  const steps = (list, done) => list.reduce((n, t) => n + t.steps.filter((s) => s.done === done).length, 0);
  return { tasks: { passed: live.length - open.length, left: open.length }, steps: { closed: steps(live, true), open: steps(open, false) } };
};

/** What is left, by the phases and areas a module lays the work out in; a task it places in no area is counted apart. */
function leftOf(st, tasks, contract) {
  const module = st.on.find((m) => m.places?.(st, { contract }));
  const places = module?.places(st, { contract });
  const at = new Map(places ? tasks.map((t) => [t.id, places.of(st.tasks[t.id])]) : []);
  const where = (keep) => workOf(tasks.filter((t) => keep(at.get(t.id))));
  const phases = (places?.phases ?? []).map((p) => ({ id: p.id, name: p.name, ...where((x) => x.phase === p.id), loose: where((x) => x.phase === p.id && !x.area), areas: p.areas.map((a) => ({ id: a.id, name: a.name, ...where((x) => x.area === a.id) })) }));
  // Each task is counted in one row: under its area, under its phase where it names no area, or outside where it has neither.
  return { ...workOf(tasks), phases, adrift: places ? where((x) => !x.area && !places.phases.some((p) => p.id === x.phase)) : null };
}

const first = (t, kind) => t.history.find((h) => h.kind === kind)?.ts;
/** What is read from finished tasks as past record. One more is one entry. */
export const TYPICAL = [
  { id: 'attempts', says: 'How many times a task was started before it passed.', of: (t) => t.attempts || null },
  { id: 'seconds', says: 'From a task\'s first start to its last finish, waiting included.', of: (t) => {
    const from = first(t, 'start'), to = t.history.findLast((h) => h.kind === 'done')?.ts;
    return from && to ? Math.max(0, (Date.parse(to) - Date.parse(from)) / 1000) : null;
  } },
  { id: 'tokens', says: 'Tokens recorded on a task.', of: (t) => t.used.tokens },
  { id: 'usd', says: 'Cost recorded on a task.', of: (t) => t.usd },
];
/** The middle value of those that were recorded, and how many that is; never filled in for the ones that were not. */
function typicalOf(tasks) {
  const done = tasks.filter((t) => TALLY.passed(t));
  const mid = (list) => { const s = [...list].sort((a, b) => a - b), at = s.length >> 1; return !s.length ? null : s.length % 2 ? s[at] : Number(((s[at - 1] + s[at]) / 2).toPrecision(12)); };
  return { of: done.length, ...Object.fromEntries(TYPICAL.map((x) => { const got = done.map((t) => x.of(t)).filter((v) => v !== null && v !== undefined); return [x.id, { mid: mid(got), n: got.length }]; })),
    says: Object.fromEntries(TYPICAL.map((x) => [x.id, x.says])) };
}

/** Passed and total for the tasks of each wave, and under "~none" for those in no wave. */
const byWave = (st, tasks) => Object.fromEntries([...Object.keys(st.waves), '~none'].map((id) => [id, tallied(tasks.filter((t) => (st.waves[t.wave] ? t.wave : '~none') === id))]));
/** The same for the tasks that move each goal, with the tasks that are in the total. */
const byGoal = (tasks) => Object.fromEntries([...new Set(tasks.flatMap((t) => t.moves ?? []))].map((id) => {
  const team = tasks.filter((t) => t.moves?.includes(id));
  return [id, { ...tallied(team), tasks: team.filter((t) => TALLY.total(t)).map((t) => t.id) }];
}));

/** What a decision enforcing a rule cites: one warning from each of the first tasks that raised it. */
function cited(st, rule) {
  const from = new Map();
  for (const w of st.warnings) if (w.rule === rule && !from.has(w.task ?? w.about ?? w.id)) from.set(w.task ?? w.about ?? w.id, w.id);
  return [...from.values()].slice(0, READY_AFTER);
}

function warningViews(st) {
  const by = new Map();
  for (const w of st.warnings) {
    if (ruleIsOff(st, w.rule)) continue;
    const g = by.get(w.rule) ?? { rule: w.rule, count: 0, tasks: new Set(), text: '', fix: '' };
    g.count += 1;
    if (w.task) g.tasks.add(w.task);
    Object.assign(g, { text: w.text, fix: w.fix });
    by.set(w.rule, g);
  }
  const due = new Set(readyToEnforce(st).map((r) => r.rule));
  return [...by.values()].map((g) => ({ ...g, tasks: [...g.tasks], ready: due.has(g.rule), cite: due.has(g.rule) ? cited(st, g.rule) : [] })).sort((a, b) => b.count - a.count);
}

export function view(project, { now = new Date().toISOString() } = {}) {
  const { st, chain, config, contract } = load(project);
  const read = reader(st), tasks = taskViews(st, now, read);
  // An answered question is work to take up again, so it comes first.
  const next = [...Object.values(st.tasks).filter((t) => answered(st, t)).map((t) => t.id), ...ready(st).map((t) => t.task)], waves = byWave(st, tasks);
  const lines = [...st.lines.values()].map((l, i) => ({ l, i, at: Date.parse(l.ts) }));
  const newest = lines.sort((a, b) => b.at - a.at || b.i - a.i);
  const passedIn = (from, to) => newest.filter(({ l, at }) => l.kind === 'verdict' && l.result === 'pass' && at > from && at <= to).length;
  const t = Date.parse(now);
  const star = contract?.northStar ?? {};
  let altered;
  try { altered = verify(project, chain.ok ? st.releases : null); } catch (e) { altered = [e.message]; }
  const wants = [
    ...(chain.ok ? [] : [{ type: 'Fix', owner: true, tone: 'stop', why: `The ledger does not replay: ${chain.error}`, href: '#/overview', id: '' }]),
    ...altered.slice(0, 3).map((why) => ({ type: 'Fix', owner: true, tone: 'stop', why: `Contract altered: ${why}`, href: '#/rules', id: '' })),
    ...(chain.ok ? attention(st, { now }) : []),
  ];
  const { error, ok, head, lines: count } = chain;
  // With an owner key, every approval says whether it was signed: null where a line needed no owner.
  const marked = (rows) => (st.owner ? rows.map((r) => ({ ...r, signed: r.signed ?? null })) : rows);
  // A core part the project does not list is on and not shown: the view holds what it held.
  const listed = st.on.filter((m) => !config.unlisted.includes(m.id)), unshown = new Set(st.on.filter((m) => !listed.includes(m)).flatMap((m) => m.dayOne ?? []));
  return {
    name: config.name, run: RUN, built: now, contract: contract?.version ?? null, last: newest[0]?.l.ts ?? null,
    chain: { ok, lines: count, head, error },
    north_star: { name: String(star.name ?? config.name), statement: String(star.statement ?? ''), positioning: String(star.positioning ?? '') },
    modules_on: listed.map((m) => m.id),
    counts: { ...counted(tasks, next), waves, goals: byGoal(tasks), needs_you: wants.filter((a) => NEEDS_YOU.of(a)).length, says: Object.fromEntries([...COUNTS, NEEDS_YOU].map((c) => [c.id, c.says])) },
    velocity: { last7: passedIn(t - 7 * DAY, t), prev7: passedIn(t - 14 * DAY, t - 7 * DAY), says: 'Tasks a different agent passed in the last seven days.' },
    // Marked: `you` needs the owner, and is what `needs_you` counts; `note` needs nobody. The rest is for the agents.
    attention: wants.map((a) => ({ type: a.type, tone: a.tone, why: a.why, href: a.href, id: a.id ?? '', ...(NEEDS_YOU.of(a) ? { you: true } : needsSomeone(a) ? {} : { note: true }) })),
    next,
    left: { ...leftOf(st, tasks, contract), typical: typicalOf(tasks) },
    focus: { order: st.focus, text: st.focusText },
    tasks,
    lanes: LANES.map(({ id, title, says }) => ({ id, title, says })),
    waves: Object.values(st.waves).map((w) => {
      const members = tasks.filter((x) => x.wave === w.id);
      return merged(st, 'wave', { id: w.id, title: w.title, goal: w.goal, status: waveStatus(st, w.id), tasks: members.map((x) => x.id),
        passed: waves[w.id].passed, budget: null, usd: null, areas: [], moves: [], practices: [], gate: null, waits: [] }, w);
    }),
    decisions: marked([...st.decisionLog].reverse()),
    exceptions: marked([...st.exceptions].reverse()),
    failures: [...st.failures].reverse(),
    feed: newest.slice(0, FEED_MAX).map(({ l }) => ({ id: l.id, ts: l.ts, kind: l.kind, who: l.who, text: read(l), task: l.task ?? null })),
    rules: {
      five: contract?.rules.ledger?.five_rules ?? [],
      day_one: [...st.dayOne].filter((r) => !ruleIsOff(st, r) && !unshown.has(r)),
      ready_after: READY_AFTER,
      enforced: Object.entries(st.modes).filter(([r, m]) => m === 'enforce' && !st.advice.has(r) && !ruleIsOff(st, r)).map(([r]) => r),
      warnings: warningViews(st),
    },
    modules: Object.fromEntries(listed.map((m) => [m.id, m.view(st, { config, now, contract })])),
    ...(st.owner ? { owner: { fingerprint: fingerprintOf(st.owner.key), since: st.owner.since, who: st.owner.who, unsigned: st.approvals.filter((a) => a.row?.signed === false).length } } : {}),
  };
}
