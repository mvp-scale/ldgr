// Spend: what was paid and what is committed. A cost line records money spent; a plan line reserves an estimate before it is spent and
// is refused when it would not fit the project guard, its wave's budget or its task's budget. Which task and wave money belongs to
// follows from the plan it settles, the run it names or the task itself, never from what is convenient to type. A cost is asked for when
// a task finishes, and is never refused for being too high: the money is gone, so it is recorded, warned about and shown. What was not
// said is unknown, never zero. The guard is a decision on the record.
import { PRICES, Violation, bare, isAmount, modeOf, nextId, toNumber, RUN } from '../core/engine.mjs';
import { added, kindsSaid, many, together } from '../core/tokens.mjs';

const MONEY = ['usd', 'est_usd', 'budget', 'cost'];
const EPS = 1e-9;
/** An estimate is E1. P is priority; a plan filed as P1 before that still reads and settles. */
const PLAN_ID = /^[EP]\d+$/;
/** Takes the noise off a sum of fractions without ever rounding a small cost away. */
const round = (x) => Number(x.toPrecision(12));
const usd = (x) => `$${x !== 0 && Math.abs(x) < 0.001 ? Number(x.toPrecision(3)) : x.toFixed(x && Math.abs(x) < 1 ? 3 : 2)}`;
const orNone = (x) => (x == null ? 'none' : usd(x));
const day = (ts) => new Date(ts).toISOString().slice(0, 10);
const total = (rows, key = 'usd') => round(rows.reduce((a, r) => a + r[key], 0));
/** A sum of what was recorded; null when nothing was. */
const sumOrNull = (rows, key) => { const known = rows.filter((r) => r[key] !== null); return known.length ? total(known, key) : null; };

const S = (st) => st.mod.spend;
/** The rows that record money. A row may hold tokens alone: its cost is unknown, and it adds nothing to a sum. */
const entries = (st) => S(st).rows.filter((r) => r.usd !== null);
const spent = (st, keep = () => true) => total(entries(st).filter(keep));
const paidFor = (st, id) => entries(st).some((e) => e.task === id);
const reserved = (st, keep = () => true) => total(Object.values(S(st).plans).filter((p) => p.open && keep(p)), 'est');
const taskSpent = (st, id) => spent(st, (e) => e.task === id);
const exhausted = (st, t) => t.budget != null && taskSpent(st, t.id) >= t.budget;
/** Whether an open wave has a budget and has spent it all. A closed wave's budget no longer counts: nobody can move it, so it holds nothing. */
const waveOut = (st, w) => !w?.closed && w?.budget != null && spent(st, (e) => e.wave === w.id) >= w.budget - EPS;
/** Why work is offered to nobody new: its own budget is spent, or its wave's. */
const outOfMoney = (st, t) => (exhausted(st, t) ? `${t.id} has spent its budget: the captain decides` : waveOut(st, st.waves[t.wave]) ? `${t.wave} has spent its budget: the owner decides` : null);
/** The guard in force: what the ledger records, or the settings file of a ledger that never recorded one. */
const guardOf = (st) => (S(st).guard !== undefined ? S(st).guard : st.config.budget ?? null);

/** A task's money: what was recorded on it, and what was planned for it. With no plan there is no field for one. */
const taskMoney = (st, t) => ({ usd: paidFor(st, t.id) ? taskSpent(st, t.id) : null, ...(t.budget == null ? {} : { budget: t.budget }) });
/** A task's sums, and which of them leave something out: one of its records gave the figure and another did not. */
const withGaps = (st) => (row) => {
  const rows = S(st).rows.filter((r) => r.task === row.name);
  const partial = ['usd', 'tokens'].filter((k) => rows.some((r) => r[k] === null) && rows.some((r) => r[k] !== null));
  return partial.length ? { ...row, partial } : row;
};

/** How a budget is moved: a wave's by the owner, a task's by whoever leads. */
const toMove = (id) => `ldgr budget ${id} <usd> "why"`;
const HAS_BUDGET = /^[WTB]\d+$/;
const budgeted = (st, id) => (id[0] === 'W' ? st.waves[id] : st.tasks[id]);
/** A task's budget grows only into what is left of its wave's, with what open plans hold back taken off. */
function checkRoom(st, l, t, bad) {
  const w = st.waves[t.wave];
  if (w?.closed || w?.budget == null || l.budget <= (t.budget ?? 0)) return;
  const room = round(w.budget - spent(st, (e) => e.wave === w.id) - reserved(st, (p) => p.wave === w.id && p.task !== t.id)), asks = round(l.budget - taskSpent(st, t.id));
  if (asks > room + EPS) bad('plan-over-wave', `${t.id} would have ${usd(asks)} more to spend, and wave ${w.id} has ${usd(Math.max(room, 0))} left of ${usd(w.budget)}`, `give it less, or the owner raises the wave first: ${toMove(w.id)}`);
}
/** Judges a decision that moves the budget of a wave or a task. A task's may grow only into what its wave has left. */
function checkBudget(st, l, bad, replay) {
  if (l.budget_of === undefined) return;
  const id = l.budget_of, x = budgeted(st, id), wave = id[0] === 'W';
  if (!x) bad(wave ? 'unknown-wave' : 'unknown-task', `no ${wave ? 'wave' : 'task'} "${id}"`, 'name one that exists: ldgr go');
  if (l.budget === undefined) bad('bad-amount', 'a budget is an amount', toMove(id));
  if (replay) return;
  if (wave ? x.closed : ['passed', 'dropped'].includes(x.status)) bad('bad-transition', `${id} is ${wave ? 'closed' : x.status}, so its budget no longer counts`, 'file new work, with a budget of its own');
  if (!wave) checkRoom(st, l, x, bad);
}

const moveBudget = (st, l) => { if (l.kind === 'decision' && l.budget_of !== undefined) budgeted(st, l.budget_of).budget = l.budget; };
/** What a line that raises a wave's budget asks of the owner, or null. */
function raises(st, l) {
  if (typeof l.budget_of !== 'string' || l.budget_of[0] !== 'W') return null;
  const had = st.waves[l.budget_of]?.budget ?? null;
  return had !== null && l.budget > had ? `raise the budget of wave ${l.budget_of} from ${usd(had)} to ${usd(l.budget)}` : null;
}
/** Every wave and task over its budget, with what to type. Dropped work is nobody's to pay for any more; what it spent stays in its wave's sum. */
function overBudget(st) {
  const out = [], fix = (why, more) => out.push({ type: 'Fix', tone: 'warn', why, ...more });
  for (const w of Object.values(st.waves)) {
    const x = spent(st, (e) => e.wave === w.id);
    const over = share(x, w.budget).over, stops = waveOut(st, w) && Object.values(st.tasks).some((t) => t.wave === w.id && !['passed', 'dropped'].includes(t.status));
    if (over || stops) fix(`Wave ${w.id} ${over ? 'is over' : 'has spent its'} budget: ${usd(x)} of ${usd(w.budget)}`, { ...(w.closed ? {} : { see: `the owner raises it, ${toMove(w.id)}` }), href: '#/spend', id: w.id });
  }
  for (const t of Object.values(st.tasks).filter((x) => x.budget != null && x.status !== 'dropped')) {
    const x = taskSpent(st, t.id), over = x > t.budget + EPS, sum = `${usd(x)} of ${usd(t.budget)}`, at = { href: `#/task/${t.id}`, id: t.id };
    if (exhausted(st, t) && !['completed', 'passed'].includes(t.status)) fix(`${t.id} ${over ? 'is over' : 'has spent its'} budget, ${sum}: the captain decides`, { see: toMove(t.id), ...at });
    else if (over) fix(`${t.id} is over budget: ${sum}`, at);
  }
  return out;
}

/** Work that is finished and has no recorded cost. */
const unpaid = (st, t) => ['completed', 'passed', 'failed'].includes(t.status) && !paidFor(st, t.id);
const unpaidTasks = (st, keep = () => true) => Object.values(st.tasks).filter((t) => keep(t) && unpaid(st, t));
const uncosted = (st, keep) => unpaidTasks(st, keep).length;
/** The costs that `rows` picks, added up; null, so shown as unknown and never as $0, where work that `tasks` picks finished and no cost
 *  was recorded at all. */
const knownSpend = (st, rows = () => true, tasks = () => true) => (entries(st).some(rows) || !uncosted(st, tasks) ? spent(st, rows) : null);

/** A wave's spend against its budget: the share used in whole percent, and whether it is over. */
const share = (spentOn, budget) => ({ used: budget ? Math.round((100 * spentOn) / budget) : null, over: budget != null && spentOn > budget + EPS });
/** What is left of the guard once what is spent and what open plans hold back are taken off; below zero is over it. */
const left = (st) => {
  const guard = guardOf(st);
  if (guard == null) return null;
  const x = round(guard - spent(st) - reserved(st));
  return Math.abs(x) < EPS ? 0 : x;
};
/** Every money figure the pages show, worked out here and nowhere else, each with the sentence that says what it counts. One more
 *  figure is one entry. */
export const FIGURES = [
  { id: 'total', says: 'Costs recorded so far.', of: (st) => knownSpend(st) },
  { id: 'reserved', says: 'What open plans hold back and has not been paid yet.', of: (st) => reserved(st) },
  { id: 'guard', says: 'The most the owner allows to be spent.', of: (st) => guardOf(st) },
  { id: 'left', says: 'The spending limit less what is spent and what open plans hold back.', of: left },
  { id: 'day', says: 'Costs recorded today.', of: (st, now) => spent(st, (e) => e.date === day(now)) },
  { id: 'tokens', says: 'Tokens recorded on costs, finished tasks and grades.', of: (st) => sumOrNull(S(st).rows, 'tokens') },
  { id: 'uncosted', says: 'Finished tasks with no recorded cost.', of: (st) => uncosted(st) },
];
const SHARE = { id: 'used', says: "What a wave has spent, as a share of its budget." };

/** The plans a cost releases: the one it names, or else every open plan of the run it names (of its task, when it names one). A task
 *  finished with its cost releases what was held for it; a run's own plan waits for the run's cost. */
const settled = (st, l) => {
  // Tokens alone are no money, so what was held back for it still waits.
  if (l.kind === 'cost' && l.usd === undefined) return [];
  const open = () => Object.values(S(st).plans).filter((p) => p.open);
  if (l.kind === 'cost') return open().filter((p) => p.id === l.plan || (!l.plan && l.run && p.run === l.run && (!l.task || p.task === l.task)));
  return l.kind === 'done' && l.usd !== undefined ? open().filter((p) => p.task === l.task && !p.run) : [];
};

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
  fits('plan-over-guard', 'project guard', spent(st) + reserved(st), guardOf(st), 'plan less, settle an open plan with its real cost, or have the owner raise the guard: ldgr budget <usd|none>');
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
  if (o.wave) over('cost-over-wave', `wave ${o.wave} budget`, (x) => x.wave === o.wave, st.waves[o.wave]?.budget, st.waves[o.wave]?.closed ? 'the wave is closed, so its budget no longer counts: nothing to type' : `stop paid work on this wave; the owner may raise it: ${toMove(o.wave)}`);
  if (o.task) over('cost-over-task', `task ${o.task} budget`, (x) => x.task === o.task, st.tasks[o.task]?.budget, `stop paid work on it; whoever leads may raise it: ${toMove(o.task)}`);
  const plan = S(st).plans[l.plan];
  if (plan && l.usd > plan.est * 1.2 + EPS) soft('over-estimate', `${plan.id} was planned at ${usd(plan.est)} and cost ${usd(l.usd)}`, 'estimate the next plan from this real figure');
}

/** What can still be done about a pass over budget. Where the rule is enforced the pass is refused, so the budget can still move; where it
 *  only warns, the task has passed by the time this is read, and its budget moves no more. */
const passedOver = (st, id) => (modeOf(st, 'over-budget') === 'enforce' ? `fail a budget criterion, or whoever leads raises it: ${toMove(id)}` : 'it has passed, so give the next task its own budget');
/** How many waves' budgets the lead's screen names. */
const LEAD_WAVES = 3;
/** A wave's money in one sentence: tokens, what was recorded as spent of its budget, what is left. A sum that misses something says so. */
function waveSaid(st, w) {
  const rows = S(st).rows.filter((r) => r.wave === w.id), paid = rows.filter((r) => r.usd !== null), tokens = sumOrNull(rows, 'tokens');
  const none = unpaidTasks(st, (t) => t.wave === w.id).length, short = (key) => none > 0 || rows.some((r) => r[key] === null);
  if (!rows.length && !none) return `nothing spent yet · ${usd(w.budget)} left of ${usd(w.budget)}`;
  const counted = tokens === null ? 'tokens unknown' : `${short('tokens') ? 'at least ' : ''}${many(tokens)} tokens`;
  if (!paid.length) return `${counted} · cost unknown`;
  const x = total(paid), room = round(w.budget - x), by = paid.every((r) => r.vendor === 'subscription') ? ', subscription' : '', [least, most] = short('usd') ? ['at least ', 'at most '] : ['', ''];
  return `${counted} · ${least}${usd(x)} spent of ${usd(w.budget)} (calculated${by}) · ${room < -EPS ? `${least}${usd(-room)} over` : `${most}${usd(Math.max(room, 0))} left`}`;
}
/** The budget rows of go: the wave asked for, or else every open wave with a budget; the lead is shown the first few. */
function budgetRows(st, level, wave) {
  const all = (wave ? [st.waves[wave]] : Object.values(st.waves).filter((w) => !w.closed)).filter((w) => w?.budget != null);
  const shown = level === 'lead' ? all.slice(0, LEAD_WAVES) : all, more = all.length - shown.length;
  return [...shown.map((w) => `Budget ${w.id}: ${waveSaid(st, w)}`), ...(more ? [`  and ${more} more with a budget: ldgr go all`] : [])];
}

/** Everything a wave used, by what it was for: the work, the grading, and what its lead read for all of it. A part nobody counted is named,
 *  so the sum is then at least that. */
function wholeCost(st, wave) {
  const uses = st.uses.filter((u) => u.wave === wave);
  if (!uses.length) return [];
  const parts = [['work', 'work'], ['grading', 'grading'], ['lead and shared read', 'shared']].map(([name, part]) => ({ name, part, ...added(uses, part) }));
  const all = together(parts.flatMap((p) => p.used ?? []));
  if (!all) return [`Whole cost of ${wave}: unknown`];
  const short = parts.some((p) => !p.used || p.unknown.length);
  // Where a program counted the work, it counts the lead's read too; elsewhere the lead gives the figure.
  const figure = uses.some((u) => u.counts) ? '' : ' --tokens <n>';
  const said = parts.map((p) => `${p.name} ${!p.used ? 'unknown' : `${many(p.used.tokens)}${p.unknown.length ? ` (unknown for ${p.unknown.join(', ')})` : ''}`}`).join(', ');
  return [`Whole cost of ${wave}: ${short ? 'at least ' : ''}${many(all.tokens)} tokens (${kindsSaid(all.counts)})`,
    `  ${said}${parts.at(-1).used || st.waves[wave]?.closed ? '' : `; the lead types: ldgr cost --wave ${wave}${figure} "shared read"`}`];
}

export default {
  id: 'spend',
  on: { runs: ['paid-models'] },
  kinds: ['cost', 'plan'],
  // Money already spent is never refused, so no decision can enforce these.
  advice: ['cost-over-guard', 'cost-over-wave', 'cost-over-task', 'over-estimate', 'cost-added'],
  dayOne: ['bad-amount', 'bad-tokens', 'bad-plan', 'wave-mismatch', 'guard-unrecorded', 'plan-over-guard', 'plan-over-wave', 'plan-over-task'],
  rules: ['budget-exhausted', 'over-budget', 'cost-over-guard', 'cost-over-wave', 'cost-over-task', 'over-estimate', 'cost-added'],
  init: () => ({ rows: [], plans: bare(), runTasks: bare(), guard: undefined }),
  /** Raising the limit, or taking it away, is the owner's, and so is raising the budget of a wave. Judged on the limit on record, not on today's settings. */
  approvalForms: { guard: (v, l) => l.kind === 'decision' && (v === null || isAmount(v)), budget_of: (v, l) => l.kind === 'decision' && typeof v === 'string' && HAS_BUDGET.test(v) && isAmount(l.budget) },
  needsOwner(st, l) {
    if (l.kind !== 'decision') return null;
    const more = raises(st, l);
    if (more || l.guard === undefined) return more;
    const was = S(st).guard ?? null;
    if (was === null || (l.guard !== null && l.guard <= was)) return null;
    return l.guard === null ? `remove the spending limit of ${usd(was)}` : `raise the spending limit from ${usd(was)} to ${usd(l.guard)}`;
  },
  /** Off, nothing would hold the limit on record, and taking it away is the owner's. */
  busy(st) {
    const guard = guardOf(st);
    return guard == null ? null : [`a spending limit of ${usd(guard)} is recorded`, `the owner removes it first, in their own terminal: ${RUN} budget none`];
  },
  /** What a decision that switches this module on, or a new project, records about its settings. */
  opening: (config) => ({ guard: config.budget ?? null }),
  // The settings a line on record shows, for a config.yaml that has to be written again.
  recorded: (l) => (l.kind === 'decision' && l.guard !== undefined ? { budget: l.guard } : null),
  assignId(st, l) {
    if (l.kind === 'plan' && !l.plan) l.plan = nextId('E', Object.keys(S(st).plans));
    if (l.kind !== 'plan' && l.kind !== 'cost') return;
    const o = origin(st, l);
    if (o.task && !l.task) l.task = o.task;
    if (o.wave && !l.wave) l.wave = o.wave;
  },
  check(st, l, { bad, soft, replay }) {
    for (const f of MONEY) if (l[f] !== undefined && !isAmount(l[f])) bad('bad-amount', `${f} must be a number of zero or more, not ${JSON.stringify(l[f])}`, 'give a plain figure in USD, such as 0.25');
    if (l.guard !== undefined && l.guard !== null && !isAmount(l.guard)) bad('bad-amount', `the guard is a number of zero or more, or none, not ${JSON.stringify(l.guard)}`, 'ldgr budget <usd|none>');
    if (l.tokens !== undefined && !(Number.isInteger(l.tokens) && l.tokens >= 0)) bad('bad-tokens', `tokens must be a whole number, not ${JSON.stringify(l.tokens)}`, 'give --tokens as a count');
    checkBudget(st, l, bad, replay);
    if (l.kind === 'cost' || l.kind === 'plan') {
      if (l.task && !st.tasks[l.task]) bad('unknown-task', `no task "${l.task}"`, 'name a task that exists, or none');
      if (l.wave && !st.waves[l.wave]) bad('unknown-wave', `no wave "${l.wave}"`, 'name a wave that exists, or none');
    }
    if (l.kind === 'cost') {
      if (l.usd === undefined && l.tokens === undefined) bad('bad-amount', 'a cost line states what was paid, or the tokens used', 'add --usd <amount>, or --tokens <n>');
      if (l.plan && !S(st).plans[l.plan]) bad('bad-plan', `no plan "${l.plan}"`, 'name the plan the cost settles, or none');
    }
    if (l.kind === 'plan') {
      if (!(l.est_usd > 0)) bad('bad-amount', 'a plan reserves more than zero', 'add --est <amount>');
      if (!PLAN_ID.test(l.plan) || S(st).plans[l.plan]) bad('bad-plan', `plan id "${l.plan}" is taken or not E<number>`, 'leave the id out');
    }
    if (replay) return;
    if (l.kind === 'cost' || l.kind === 'plan') checkOrigin(st, l, bad);
    if (l.kind === 'plan') checkPlan(st, l, bad);
    if (['cost', 'done'].includes(l.kind) && l.usd !== undefined) warnCost(st, l, soft);
    if (l.kind === 'done' && l.usd !== undefined && paidFor(st, l.task)) soft('cost-added', `${l.task} has ${usd(taskSpent(st, l.task))} already recorded: ${usd(l.usd)} is counted on top`, 'give done only what was not recorded with ldgr cost');
    const t = st.tasks[l.task];
    if (l.kind === 'start' && t && exhausted(st, t)) soft('budget-exhausted', `${l.task} spent ${usd(taskSpent(st, t.id))} of ${usd(t.budget)}`, `do not keep spending: whoever leads decides, ${toMove(l.task)}`);
    if (l.kind === 'verdict' && l.result === 'pass' && t?.budget != null && taskSpent(st, t.id) > t.budget + EPS) soft('over-budget', `${l.task} spent ${usd(taskSpent(st, t.id))} of ${usd(t.budget)}`, passedOver(st, l.task));
  },
  commit(st, l) {
    const m = S(st);
    if (l.kind === 'decision' && l.guard !== undefined) m.guard = l.guard;
    moveBudget(st, l);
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
    const tokens = ['cost', 'done', 'verdict'].includes(l.kind) && Number.isInteger(l.tokens) && l.tokens >= 0 ? l.tokens : null;
    if (isAmount(paid) || tokens !== null) {
      m.rows.push({ usd: isAmount(paid) ? paid : null, tokens, date: day(l.ts), wave: o.wave, vendor: l.vendor ?? null, task: o.task, model: l.model ?? null, price: l.price ?? null });
    }
    for (const p of releases) p.open = false;
  },
  extend: {
    task: { flags: ['--budget'], usage: '[--budget <usd>]', line: ({ flag }) => ({ budget: toNumber(flag.one('--budget')) }) },
    wave: { flags: ['--budget'], usage: '[--budget <usd>]', line: ({ flag }) => ({ budget: toNumber(flag.one('--budget')) }) },
    // A finish that is refused over something else still spent its money.
    done: {
      flags: ['--cost', '--price', '--vendor'], usage: `[--cost <usd>] [--price <${PRICES.join('|')}>] [--vendor name]`,
      line: ({ flag }) => ({ usd: toNumber(flag.one('--cost')), ...(flag.one('--price') === undefined ? {} : { price: flag.one('--price') }), vendor: flag.one('--vendor') }),
      refused: ({ id, flag, st }) => { const x = flag.one('--cost'), had = st ? taskSpent(st, id) : 0; return !isAmount(toNumber(x)) ? null : had > 0 ? `${usd(had)} is recorded for ${id} already. Only if this is more money: ldgr cost --usd ${x} --task ${id}` : `the money was spent all the same, and can be recorded now: ldgr cost --usd ${x} --task ${id}`; },
    },
  },
  used: (st, l) => (paidFor(st, l.task) ? null : `Cost of ${l.task} is unknown. If money was spent and you know how much: ldgr cost --usd <n> --task ${l.task}`),
  verbs: {
    cost: {
      usage: `cost --usd <n> | --tokens <n> [--task T1] [--wave W1] [--vendor name] [--model name] [--price <${PRICES.join('|')}>] [--plan E1] [--run R1] ["what"]`,
      flags: ['--usd', '--task', '--wave', '--vendor', '--tokens', '--model', '--price', '--plan', '--run'],
      line: ({ who, text, flag }) => ({ kind: 'cost', who, usd: toNumber(flag.one('--usd')), task: flag.one('--task'), wave: flag.one('--wave'), vendor: flag.one('--vendor'),
        tokens: toNumber(flag.one('--tokens')), model: flag.one('--model'), price: flag.one('--price'), plan: flag.one('--plan'), run: flag.one('--run'), text: text || (flag.one('--usd') === undefined ? 'tokens used' : `cost ${flag.one('--usd')}`) }),
    },
    plan: {
      usage: 'plan --est <usd> [--task T1] [--wave W1] [--run R1] ["what"]    reserve before spending',
      flags: ['--est', '--task', '--wave', '--run'],
      id: PLAN_ID,
      line: ({ id, who, text, flag }) => ({ kind: 'plan', who, plan: id, est_usd: toNumber(flag.one('--est')), task: flag.one('--task'), wave: flag.one('--wave'), run: flag.one('--run'),
        text: text || `plan ${flag.one('--est') ?? ''}` }),
    },
    budget: {
      usage: 'budget <usd|none> ["why"]    set the spending guard (ask the owner first)   |   budget <W1|T1> <usd> "why"    move the budget of a wave (the owner signs a raise) or a task',
      flags: ['--evidence'],
      run: ({ args, who, evidence, reconfigure, project, append }) => {
        const [value, ...why] = args;
        if (HAS_BUDGET.test(value ?? '')) {
          const [figure, ...said] = why, budget = toNumber(figure);
          if (!isAmount(budget)) throw new Violation('bad-amount', `"${figure ?? ''}" is not an amount of zero or more`, toMove(value));
          if (!said.length) throw new Violation('bad-amount', `say why the budget of ${value} moves`, toMove(value));
          const r = append(project, { kind: 'decision', who, budget_of: value, budget, text: `budget of ${value} set to ${usd(budget)}: ${said.join(' ')}`, evidence: [{ type: 'config', ref: `budget ${value}=${budget}` }, ...evidence] }, { who });
          if (!r.ok) throw new Violation(r.why.split(': ')[0], r.why.split(': ').slice(1).join(': '), r.fix);
          console.log(`${r.lines[0].decision}: budget of ${value} set to ${usd(budget)}`);
          return 0;
        }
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
  task: taskMoney,
  wave: (st, w) => ({ budget: w.budget ?? null, usd: spent(st, (e) => e.wave === w.id), ...(w.budget == null ? {} : { said: waveSaid(st, w) }) }),
  /** Why work is offered to nobody new: the owner says whether a wave gets more, whoever leads whether a task does. */
  holds: outOfMoney,
  brief: (st, t) => (t.budget != null || paidFor(st, t.id) ? [`spend    ${unpaid(st, t) ? 'unknown' : usd(taskSpent(st, t.id))}${t.budget != null ? ` of ${usd(t.budget)}` : ''}`] : []),
  go(st, { level, wave }) {
    if (level === 'worker') return [];
    const sum = knownSpend(st), guard = guardOf(st), none = uncosted(st);
    const paid = sum === null ? `unknown${guard != null ? `, guard ${usd(guard)}` : ''}` : `${usd(sum)}${guard != null ? ` of ${usd(guard)} guard` : ''}`;
    return [`Spend: ${paid}, ${usd(reserved(st))} reserved${none ? `, ${none} finished task${none === 1 ? ' has' : 's have'} no recorded cost` : ''}`, ...budgetRows(st, level, wave), ...(wave ? wholeCost(st, wave) : [])];
  },
  view(st, { now }) {
    const money = entries(st);
    // Spend by what it was: what was not said is grouped as unknown.
    const by = (key) => [...S(st).rows.reduce((m, r) => m.set(r[key] ?? 'unknown', [...(m.get(r[key] ?? 'unknown') ?? []), r]), new Map())]
      .map(([name, rows]) => ({ name, usd: sumOrNull(rows, 'usd'), tokens: sumOrNull(rows, 'tokens') }))
      .sort((a, b) => (b.usd ?? -1) - (a.usd ?? -1) || (b.tokens ?? -1) - (a.tokens ?? -1));
    const waves = [...Object.values(st.waves), { id: null, budget: null }]
      .map((w) => {
        const sum = knownSpend(st, (e) => e.wave === w.id, (t) => (t.wave ?? null) === w.id), budget = w.budget ?? null;
        return { wave: w.id ?? 'no wave', usd: sum, budget, ...(sum === null ? { used: null, over: false } : share(sum, budget)) };
      })
      .filter((w) => w.usd > 0 || w.budget != null);
    const sumBy = (key) => money.reduce((m, e) => m.set(key(e), round((m.get(key(e)) ?? 0) + e.usd)), new Map());
    let cum = 0;
    const series = [...sumBy((e) => e.date)].sort((a, b) => a[0].localeCompare(b[0])).map(([date, x]) => ({ date, usd: x, cum: (cum = round(cum + x)) }));
    return {
      ...Object.fromEntries(FIGURES.map((f) => [f.id, f.of(st, now)])), says: Object.fromEntries([...FIGURES, SHARE].map((f) => [f.id, f.says])),
      uncosted_tasks: unpaidTasks(st).map((t) => t.id), by_wave: waves, by_model: by('model'), by_price: by('price'), by_task: by('task').map(withGaps(st)), by_vendor: [...sumBy((e) => e.vendor ?? 'unspecified')].map(([vendor, x]) => ({ vendor, usd: x })).sort((a, b) => b.usd - a.usd), series,
    };
  },
  attention(st) {
    const out = [];
    const guard = guardOf(st);
    const set = st.config.budget ?? null;
    if ((S(st).guard ?? null) !== set) out.push({ type: 'Approve', tone: 'stop', why: `The spending limit in config.yaml (${orNone(set)}) is not the recorded one (${orNone(S(st).guard ?? null)}): plans are refused until ldgr budget records it`, href: '#/spend' });
    const committed = round(spent(st) + reserved(st));
    if (guard != null && left(st) < 0) out.push({ type: 'Fix', owner: true, tone: 'stop', why: `Spend and reservations are over the guard: ${usd(committed)} of ${usd(guard)}`, href: '#/spend' });
    else if (guard > 0 && committed >= guard * 0.9) out.push({ type: 'Approve', tone: 'warn', why: `Spend and reservations are near the guard: ${usd(committed)} of ${usd(guard)}`, href: '#/spend' });
    return [...out, ...overBudget(st)];
  },
};
