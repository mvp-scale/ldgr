// The view JSON the console reads, built fresh from the ledger, the contract and the settings. It only reads:
// no command recorded in the ledger is ever run from here.
import { LANES, READY_AFTER, attention, laneOf, readyToEnforce, ready, ruleIsOff, say, shown, stale, staleHours, waveStatus } from './engine.mjs';
import { load, verify } from './store.mjs';

const FEED_MAX = 200;
const DAY = 864e5;
/** A line in its own words. For what an area is built on, and the owner's yes to it, the sentence is only the reason, so what was
 *  picked or approved is said first. */
const textOf = (l) => `${l.pick ? `${l.areas?.[0]}: ${l.pick === 'none' ? 'no tool needed' : l.pick}. ` : l.approves?.length ? `yes to ${l.approves.join(', ')}. ` : ''}${l.text ?? l.title ?? ''}`;
const merged = (st, hook, base, item) => st.on.reduce((out, m) => Object.assign(out, m[hook]?.(st, item) ?? {}), base);

function taskViews(st, now) {
  const late = stale(st, now, staleHours(st));
  const histories = new Map();
  for (const l of st.lines.values()) {
    if (!l.task) continue;
    if (!histories.has(l.task)) histories.set(l.task, []);
    histories.get(l.task).push({ ts: l.ts, kind: l.kind, who: l.who, text: textOf(l), evidence: l.evidence ?? [] });
  }
  return Object.values(st.tasks).map((t) => {
    const status = shown(st, t);
    const { tone, label, detail } = say(st, t, late);
    return merged(st, 'task', {
      id: t.id, title: t.title, why: t.why, status, lane: laneOf(st, t), tone, label, detail, who: t.who, wave: t.wave,
      stage: t.stage, domain: t.domain, capability: t.capability, goal: t.goal, steps: t.steps.map((x, i) => ({ text: x, done: i < t.step })),
      acceptance: t.acceptance, needs: t.needs.map((n) => ({ id: n, title: st.tasks[n].title, label: say(st, st.tasks[n], late).label })),
      validator: t.validator, priority: t.priority, severity: t.severity, blast: t.blast, attempts: t.attempts, notes: t.notes,
      evidence: t.evidence, verdict: t.verdict, rerun: null, claim: null, claim_changed: false, usd: null, areas: [], moves: [], practices: [], parts: [],
      last: t.lastTs, history: histories.get(t.id) ?? [],
    }, t);
  });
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
  return [...by.values()].map((g) => ({ ...g, tasks: [...g.tasks], ready: due.has(g.rule) })).sort((a, b) => b.count - a.count);
}

export function view(project, { now = new Date().toISOString() } = {}) {
  const { st, chain, config, contract } = load(project);
  const tasks = taskViews(st, now);
  const next = ready(st).map((t) => t.task);
  const lines = [...st.lines.values()].map((l, i) => ({ l, i, at: Date.parse(l.ts) }));
  const newest = lines.sort((a, b) => b.at - a.at || b.i - a.i);
  const passedIn = (from, to) => newest.filter(({ l, at }) => l.kind === 'verdict' && l.result === 'pass' && at > from && at <= to).length;
  const t = Date.parse(now);
  const star = contract?.northStar ?? {};
  let altered = [];
  try { altered = verify(project, chain.ok ? st.releases : null); } catch (e) { altered = [e.message]; }
  const wants = [
    ...(chain.ok ? [] : [{ tone: 'stop', why: `The ledger does not replay: ${chain.error}`, href: '#/overview', id: '' }]),
    ...altered.slice(0, 3).map((why) => ({ tone: 'stop', why: `Contract altered: ${why}`, href: '#/rules', id: '' })),
    ...(chain.ok ? attention(st, { now }) : []),
  ];
  const { error, ok, head, lines: count } = chain;
  return {
    name: config.name, built: now, contract: contract?.version ?? null, last: newest[0]?.l.ts ?? null,
    chain: { ok, lines: count, head, error },
    north_star: { name: String(star.name ?? config.name), statement: String(star.statement ?? ''), positioning: String(star.positioning ?? '') },
    modules_on: st.on.map((m) => m.id),
    counts: {
      passed: tasks.filter((x) => x.status === 'passed').length, live: tasks.filter((x) => x.status === 'in_progress').length,
      needs_you: tasks.filter((x) => x.lane === 'needs' || x.lane === 'awaiting').length, ready: next.length, total: tasks.length,
    },
    velocity: { last7: passedIn(t - 7 * DAY, t), prev7: passedIn(t - 14 * DAY, t - 7 * DAY) },
    attention: wants.map(({ tone, why, href, id }) => ({ tone, why, href, id: id ?? '' })),
    next,
    focus: { order: st.focus, text: st.focusText },
    tasks,
    lanes: LANES,
    waves: Object.values(st.waves).map((w) => {
      const members = tasks.filter((x) => x.wave === w.id);
      return merged(st, 'wave', { id: w.id, title: w.title, goal: w.goal, status: waveStatus(st, w.id), tasks: members.map((x) => x.id),
        passed: members.filter((x) => x.status === 'passed').length, budget: null, usd: null, areas: [], moves: [], practices: [], gate: null, waits: [] }, w);
    }),
    decisions: [...st.decisionLog].reverse(),
    exceptions: [...st.exceptions].reverse(),
    failures: [...st.failures].reverse(),
    feed: newest.slice(0, FEED_MAX).map(({ l }) => ({ id: l.id, ts: l.ts, kind: l.kind, who: l.who, text: textOf(l), task: l.task ?? null })),
    rules: {
      five: contract?.rules.ledger?.five_rules ?? [],
      day_one: [...st.dayOne].filter((r) => !ruleIsOff(st, r)),
      ready_after: READY_AFTER,
      enforced: Object.entries(st.modes).filter(([r, m]) => m === 'enforce' && !ruleIsOff(st, r)).map(([r]) => r),
      warnings: warningViews(st),
    },
    modules: Object.fromEntries(st.on.map((m) => [m.id, m.view(st, { config, now, contract })])),
  };
}
