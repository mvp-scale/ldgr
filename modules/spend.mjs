// Spend: what was paid and what is committed. A cost line records money spent; a plan line reserves an estimate before it is spent and
// is refused when it would not fit the project guard, its wave's budget or its task's budget. Which task and wave money belongs to
// follows from the plan it settles, the run it names or the task itself, never from what is convenient to type. A cost is never refused
// for being too high: the money is gone, so it is recorded, warned about and shown. The guard is a decision on the record.
import { Violation, bare, isAmount, nextId, toNumber } from '../core/engine.mjs';

const MONEY = ['usd', 'est_usd', 'budget', 'cost'];
const EPS = 1e-9;
/** Takes the noise off a sum of fractions without ever rounding a small cost away. */
const round = (x) => Number(x.toPrecision(12));
const usd = (x) => `$${x !== 0 && Math.abs(x) < 0.001 ? Number(x.toPrecision(3)) : x.toFixed(x && Math.abs(x) < 1 ? 3 : 2)}`;
const orNone = (x) => (x == null ? 'none' : usd(x));
const day = (ts) => new Date(ts).toISOString().slice(0, 10);
const total = (rows, key = 'usd') => round(rows.reduce((a, r) => a + r[key], 0));

const S = (st) => st.mod.spend;
const spent = (st, keep = () => true) => total(S(st).entries.filter(keep));
const reserved = (st, keep = () => true) => total(Object.values(S(st).plans).filter((p) => p.open && keep(p)), 'est');
const taskSpent = (st, id) => spent(st, (e) => e.task === id);
const exhausted = (st, t) => t.budget != null && taskSpent(st, t.id) >= t.budget;
/** The guard in force: what the ledger records, or the settings file of a ledger that never recorded one. */
const guardOf = (st) => (S(st).guard !== undefined ? S(st).guard : st.config.budget ?? null);

/** The plans a cost releases: the one it names, or else every open plan of the run it names (of its task, when it names one). */
const settled = (st, l) => (l.kind !== 'cost' ? [] : Object.values(S(st).plans).filter((p) => p.open && (p.id === l.plan || (!l.plan && l.run && p.run === l.run && (!l.task || p.task === l.task)))));

/** Whose money a line is: the task and wave it follows from. */
function origin(st, l) {
  const m = S(st);
  const plan = l.kind === 'cost' && l.plan ? m.plans[l.plan] ?? null : null;
  const ofRun = l.kind === 'cost' && !plan && l.run ? Object.values(m.plans).filter((p) => p.run === l.run) : [];
  const open = ofRun.filter((p) => p.open);
  const mine = (open.length ? open : ofRun).filter((p) => !l.task || p.task === l.task);
  const only = (key) => { const all = [...new Set(mine.map((p) => p[key]))]; return all.length === 1 ? all[0] : null; };
  const runTask = l.run ? only('task') ?? m.runTasks[l.run] ?? null : null;
  const task = l.task ?? plan?.task ?? runTask;
  const wave = task && st.tasks[task] ? st.tasks[task].wave : l.wave ?? plan?.wave ?? only('wave');
  return { plan, ofRun, mine, runTask, task: task ?? null, wave: wave ?? null };
}

/** A line may not move money away from the task, run or plan it belongs to. */
function checkOrigin(st, l, bad) {
  const o = origin(st, l);
  if (o.plan?.task && l.task !== o.plan.task) bad('bad-plan', `plan ${o.plan.id} is for ${o.plan.task}, not ${l.task}`, 'leave --task out: the plan names it');
  if (l.run && !o.plan) {
    if (o.ofRun.length && !o.mine.length) bad('bad-plan', `run ${l.run} was not planned for ${l.task}`, 'leave --task out, or name the plan with --plan');
    if (new Set(o.mine.filter((p) => p.open).map((p) => `${p.task}/${p.wave}`)).size > 1) bad('bad-plan', `run ${l.run} has open plans for more than one task or wave`, 'name the plan with --plan');
    if (o.runTask && l.task && l.task !== o.runTask) bad('bad-plan', `run ${l.run} is for ${o.runTask}, not ${l.task}`, 'leave --task out: the run names it');
  }
  const t = o.task ? st.tasks[o.task] : null;
  if (t && l.wave && l.wave !== t.wave) bad('wave-mismatch', `${o.task} is ${t.wave ? `in wave ${t.wave}` : 'in no wave'}, not ${l.wave}`, 'leave --wave out: the task decides it');
  if (o.plan?.wave && o.wave !== o.plan.wave) bad('wave-mismatch', `plan ${o.plan.id} is for wave ${o.plan.wave}, not ${o.wave ?? 'no wave'}`, 'leave --wave and --task out: the plan names them');
  if (!t && !o.plan && l.wave && o.wave !== l.wave) bad('wave-mismatch', `this money belongs to wave ${o.wave}, not ${l.wave}`, 'leave --wave out');
}

function checkPlan(st, l, bad) {
  const recorded = S(st).guard ?? null;
  const set = st.config.budget ?? null;
  if (recorded !== set) bad('guard-unrecorded', `config.yaml sets the spending guard to ${orNone(set)} and the ledger records ${orNone(recorded)}`, 'the owner says which is right: ldgr budget <usd|none> records it');
  const fits = (rule, what, committed, limit, fix) => {
    if (limit != null && committed + l.est_usd > limit + EPS) bad(rule, `${what}: ${usd(committed)} committed and ${usd(l.est_usd)} more is over ${usd(limit)}`, fix);
  };
  const o = origin(st, l);
  fits('plan-over-guard', 'project guard', spent(st) + reserved(st), guardOf(st), 'plan less, settle an open plan with its real cost, or have the owner raise the guard (ldgr budget)');
  fits('plan-over-wave', `wave ${o.wave} budget`, spent(st, (e) => e.wave === o.wave) + reserved(st, (p) => p.wave === o.wave), st.waves[o.wave]?.budget, 'plan less, or file the work in a wave with room');
  fits('plan-over-task', `task ${o.task} budget`, taskSpent(st, o.task) + reserved(st, (p) => p.task === o.task), st.tasks[o.task]?.budget, 'plan less, or file the rest as its own task');
}

function warnCost(st, l, soft) {
  const o = origin(st, l);
  const gone = new Set(settled(st, l).map((p) => p.id));
  const after = (keep) => round(spent(st, keep) + reserved(st, (p) => !gone.has(p.id) && keep(p)) + l.usd);
  const over = (rule, what, keep, limit, fix) => {
    if (limit != null && after(keep) > limit + EPS) soft(rule, `${what}: ${usd(after(keep))} spent and reserved is over ${usd(limit)}`, fix);
  };
  over('cost-over-guard', 'project guard', () => true, guardOf(st), 'stop paid work until the owner raises the guard');
  if (o.wave) over('cost-over-wave', `wave ${o.wave} budget`, (x) => x.wave === o.wave, st.waves[o.wave]?.budget, 'stop paid work on this wave and tell the owner');
  if (o.task) over('cost-over-task', `task ${o.task} budget`, (x) => x.task === o.task, st.tasks[o.task]?.budget, 'block the task with the cause and write a post-mortem');
  const plan = S(st).plans[l.plan];
  if (plan && l.usd > plan.est * 1.2 + EPS) soft('over-estimate', `${plan.id} was planned at ${usd(plan.est)} and cost ${usd(l.usd)}`, 'estimate the next plan from this real figure');
}

export default {
  id: 'spend',
  title: 'Spend',
  pages: ['spend'],
  on: { runs: ['paid-models'] },
  kinds: ['cost', 'plan'],
  dayOne: ['bad-amount', 'bad-tokens', 'bad-plan', 'wave-mismatch', 'guard-unrecorded', 'plan-over-guard', 'plan-over-wave', 'plan-over-task'],
  rules: ['budget-exhausted', 'over-budget', 'cost-over-guard', 'cost-over-wave', 'cost-over-task', 'over-estimate'],
  init: () => ({ entries: [], plans: bare(), runTasks: bare(), guard: undefined }),
  /** What a decision that switches this module on, or a new project, records about its settings. */
  opening: (config) => ({ guard: config.budget ?? null }),
  assignId(st, l) {
    if (l.kind === 'plan' && !l.plan) l.plan = nextId('P', Object.keys(S(st).plans));
    if (l.kind !== 'plan' && l.kind !== 'cost') return;
    const o = origin(st, l);
    if (o.task && !l.task) l.task = o.task;
    if (o.wave && !l.wave) l.wave = o.wave;
  },
  check(st, l, { bad, soft, replay }) {
    for (const f of MONEY) if (l[f] !== undefined && !isAmount(l[f])) bad('bad-amount', `${f} must be a number of zero or more, not ${JSON.stringify(l[f])}`, 'give a plain figure in USD, such as 0.25');
    if (l.guard !== undefined && l.guard !== null && !isAmount(l.guard)) bad('bad-amount', `the guard is a number of zero or more, or none, not ${JSON.stringify(l.guard)}`, 'ldgr budget <usd|none>');
    if (l.tokens !== undefined && !(Number.isInteger(l.tokens) && l.tokens >= 0)) bad('bad-tokens', `tokens must be a whole number, not ${JSON.stringify(l.tokens)}`, 'give --tokens as a count');
    if (l.kind === 'cost' || l.kind === 'plan') {
      if (l.task && !st.tasks[l.task]) bad('unknown-task', `no task "${l.task}"`, 'name a task that exists, or none');
      if (l.wave && !st.waves[l.wave]) bad('unknown-wave', `no wave "${l.wave}"`, 'name a wave that exists, or none');
    }
    if (l.kind === 'cost') {
      if (l.usd === undefined) bad('bad-amount', 'a cost line states what was paid', 'add --usd <amount>');
      if (l.plan && !S(st).plans[l.plan]) bad('bad-plan', `no plan "${l.plan}"`, 'name the plan the cost settles, or none');
    }
    if (l.kind === 'plan') {
      if (!(l.est_usd > 0)) bad('bad-amount', 'a plan reserves more than zero', 'add --est <amount>');
      if (!/^P\d+$/.test(l.plan) || S(st).plans[l.plan]) bad('bad-plan', `plan id "${l.plan}" is taken or not P<number>`, 'leave the id out');
    }
    if (replay) return;
    if (l.kind === 'cost' || l.kind === 'plan') checkOrigin(st, l, bad);
    if (l.kind === 'plan') checkPlan(st, l, bad);
    if (l.kind === 'cost') warnCost(st, l, soft);
    const t = st.tasks[l.task];
    if (l.kind === 'start' && t && exhausted(st, t)) soft('budget-exhausted', `${l.task} spent ${usd(taskSpent(st, t.id))} of ${usd(t.budget)}`, 'block it with the cause and write a post-mortem; do not keep spending');
    if (l.kind === 'verdict' && l.result === 'pass' && t?.budget != null && taskSpent(st, t.id) > t.budget + EPS) soft('over-budget', `${l.task} spent ${usd(taskSpent(st, t.id))} of ${usd(t.budget)}`, 'fail a budget criterion, or record a decision that raises the budget');
  },
  commit(st, l) {
    const m = S(st);
    if (l.kind === 'decision' && l.guard !== undefined) m.guard = l.guard;
    if (l.run && l.task && l.kind !== 'cost') m.runTasks[l.run] = l.task;
    if (l.kind === 'plan') {
      if (!isAmount(l.est_usd)) return;
      const o = origin(st, l);
      m.plans[l.plan] = { id: l.plan, est: l.est_usd, task: o.task, wave: o.wave, run: l.run ?? null, open: true };
      return;
    }
    const paid = l.usd ?? l.cost;
    const o = origin(st, l);
    const releases = settled(st, l);
    if (isAmount(paid)) m.entries.push({ usd: paid, date: day(l.ts), wave: o.wave, vendor: l.vendor ?? null, task: o.task });
    for (const p of releases) p.open = false;
  },
  extend: {
    task: { flags: ['--budget'], usage: '[--budget <usd>]', line: ({ flag }) => ({ budget: toNumber(flag.one('--budget')) }) },
    wave: { flags: ['--budget'], usage: '[--budget <usd>]', line: ({ flag }) => ({ budget: toNumber(flag.one('--budget')) }) },
  },
  verbs: {
    cost: {
      usage: 'cost --usd <n> [--task T1] [--wave W1] [--vendor name] [--tokens n] [--plan P1] [--run R1] ["what"]',
      flags: ['--usd', '--task', '--wave', '--vendor', '--tokens', '--plan', '--run'],
      line: ({ who, text, flag }) => ({ kind: 'cost', who, usd: toNumber(flag.one('--usd')), task: flag.one('--task'), wave: flag.one('--wave'), vendor: flag.one('--vendor'),
        tokens: toNumber(flag.one('--tokens')), plan: flag.one('--plan'), run: flag.one('--run'), text: text || `cost ${flag.one('--usd') ?? ''}` }),
    },
    plan: {
      usage: 'plan --est <usd> [--task T1] [--wave W1] [--run R1] ["what"]    reserve before spending',
      flags: ['--est', '--task', '--wave', '--run'],
      id: /^P\d+$/,
      line: ({ id, who, text, flag }) => ({ kind: 'plan', who, plan: id, est_usd: toNumber(flag.one('--est')), task: flag.one('--task'), wave: flag.one('--wave'), run: flag.one('--run'),
        text: text || `plan ${flag.one('--est') ?? ''}` }),
    },
    budget: {
      usage: 'budget <usd|none> ["why"]    set the spending guard, recorded as a decision (ask the owner first)',
      flags: ['--evidence'],
      run: ({ args, who, evidence, reconfigure }) => {
        const [value, ...why] = args;
        const amount = value === 'none' ? null : toNumber(value);
        if (amount !== null && !isAmount(amount)) throw new Violation('bad-amount', `"${value ?? ''}" is not an amount of zero or more`, 'ldgr budget 50, or ldgr budget none');
        return reconfigure(({ commit }) => {
          const said = amount === null ? 'removed' : `set to ${usd(amount)}`;
          const r = commit({ budget: amount ?? undefined }, { kind: 'decision', who, guard: amount, text: `spending guard ${said}${why.length ? `: ${why.join(' ')}` : ''}`,
            evidence: [{ type: 'config', ref: `budget=${amount ?? 'none'}` }, ...evidence] });
          console.log(`${r.lines[0].decision}: spending guard ${said}`);
          return 0;
        });
      },
    },
  },
  task: (st, t) => ({ usd: S(st).entries.some((e) => e.task === t.id) ? taskSpent(st, t.id) : null }),
  wave: (st, w) => ({ budget: w.budget ?? null, usd: spent(st, (e) => e.wave === w.id) }),
  holds: exhausted,
  brief: (st, t) => (t.budget != null || S(st).entries.some((e) => e.task === t.id) ? [`spend    ${usd(taskSpent(st, t.id))}${t.budget != null ? ` of ${usd(t.budget)}` : ''}`] : []),
  go: (st) => [`Spend: ${usd(spent(st))}${guardOf(st) != null ? ` of ${usd(guardOf(st))} guard` : ''}, ${usd(reserved(st))} reserved`],
  view(st, { now }) {
    const { entries } = S(st);
    const waves = [...Object.values(st.waves), { id: null, budget: null }]
      .map((w) => ({ wave: w.id ?? 'no wave', usd: spent(st, (e) => e.wave === w.id), budget: w.budget ?? null }))
      .filter((w) => w.usd > 0 || w.budget != null);
    const sumBy = (key) => entries.reduce((m, e) => m.set(key(e), round((m.get(key(e)) ?? 0) + e.usd)), new Map());
    let cum = 0;
    const series = [...sumBy((e) => e.date)].sort((a, b) => a[0].localeCompare(b[0])).map(([date, x]) => ({ date, usd: x, cum: (cum = round(cum + x)) }));
    return {
      total: spent(st), guard: guardOf(st), reserved: reserved(st), day: spent(st, (e) => e.date === day(now)),
      by_wave: waves, by_vendor: [...sumBy((e) => e.vendor ?? 'unspecified')].map(([vendor, x]) => ({ vendor, usd: x })).sort((a, b) => b.usd - a.usd), series,
    };
  },
  attention(st) {
    const out = [];
    const guard = guardOf(st);
    const set = st.config.budget ?? null;
    if ((S(st).guard ?? null) !== set) out.push({ tone: 'stop', why: `The spending limit in config.yaml (${orNone(set)}) is not the recorded one (${orNone(S(st).guard ?? null)}): plans are refused until ldgr budget records it`, href: '#/spend' });
    const committed = round(spent(st) + reserved(st));
    if (guard != null && committed > guard + EPS) out.push({ tone: 'stop', why: `Spend and reservations are over the guard: ${usd(committed)} of ${usd(guard)}`, href: '#/spend' });
    else if (guard > 0 && committed >= guard * 0.9) out.push({ tone: 'warn', why: `Spend and reservations are near the guard: ${usd(committed)} of ${usd(guard)}`, href: '#/spend' });
    for (const w of Object.values(st.waves)) {
      const x = spent(st, (e) => e.wave === w.id);
      if (w.budget != null && x > w.budget + EPS) out.push({ tone: 'warn', why: `Wave ${w.id} is over budget: ${usd(x)} of ${usd(w.budget)}`, href: '#/spend', id: w.id });
    }
    for (const t of Object.values(st.tasks)) {
      const x = taskSpent(st, t.id);
      if (t.budget != null && x > t.budget + EPS) out.push({ tone: 'warn', why: `${t.id} is over budget: ${usd(x)} of ${usd(t.budget)}`, href: `#/task/${t.id}`, id: t.id });
    }
    return out;
  },
};
