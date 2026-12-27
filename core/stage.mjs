// Where a project stands: learning, proving, ready to lock, locked. Worked out from the ledger each time, never stored; only the owner's lock is a line.
import { shown } from './engine.mjs';

const live = (rows) => rows.filter((r) => !r.superseded && !r.proposed);
const figures = (s) => [...String(s).replace(/(\d),(?=\d{3}\b)/g, '$1').matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
/** The figure as a share when it is "3 of 200", else as it is. */
const size = (s) => { const [a, b] = figures(s); return a === undefined ? null : /\d\s*(of|in|out of)\s*\d/i.test(String(s).replace(/,/g, '')) && b ? a / b : a; };

/** Whether a figure meets its target: true, false, or null when the words do not say which way is better. */
export function met(now, target) {
  const a = size(now), b = size(target);
  if (a === null || b === null) return null;
  if (a === b) return true;
  if (/or more|at least|more than|over|above|\bmin/i.test(target)) return a > b;
  if (b === 0 || /or fewer|or less|at most|under|below|fewer than|less than|within|\bmax/i.test(target)) return a < b;
  return null;
}

/** What each area is built on: the picks in force, a tool or none needed. One a task proposes is not in force until that task passes. */
export const answers = (st) => st.decisionLog.filter((d) => d.pick && !d.superseded && !d.proposed);
/** The tools in force that the owner has not said yes to. No tool needed asks for no yes. */
export const unapproved = (st) => answers(st).filter((d) => d.pick !== 'none' && !d.approved);

/** The areas live work or a wave names that have no answer yet to what they are built on. */
export const unanswered = (st) => {
  const m = st.mod.standards, named = [...Object.entries(m.tasks).filter(([id]) => st.tasks[id]?.status !== 'dropped').map(([, t]) => t), ...Object.values(m.waves)].flatMap((x) => x.areas ?? []);
  return [...new Set(named)].filter((a) => a !== 'all' && !answers(st).some((d) => d.areas.includes(a)));
};

const open = (st) => Object.values(st.tasks).filter((t) => !['passed', 'dropped'].includes(shown(st, t)));
const lastPass = (st) => Object.values(st.tasks).filter((t) => t.status === 'passed').map((t) => t.verdict.ts).sort().at(-1) ?? '';

/** The goals whose work has all passed since they were last counted. */
export const due = (st) => (open(st).length || !lastPass(st) ? [] : live(st.mod.standards.goals).filter((g) => !g.measured || g.measured < lastPass(st)));

export function stage(st) {
  const { goals, locked } = st.mod.standards, held = live(goals);
  if (locked) return { name: 'locked', why: `by ${locked.who}, ${locked.ts.slice(0, 10)}` };
  const blank = held.find((g) => g.now === null);
  if (!held.length || blank) return { name: 'learning', why: blank ? `${blank.id} has not been measured` : 'no goal yet' };
  const short = held.find((g) => met(g.now, g.target) !== true);
  if (short) return { name: 'proving', why: `${short.id} is ${short.now}, target ${short.target}${met(short.now, short.target) === null ? ' (say "or more" or "or fewer")' : ''}` };
  const left = open(st)[0], old = due(st)[0];
  if (left || old) return { name: 'proving', why: left ? `${left.id} is not finished` : `${old.id} was measured before the last work passed` };
  // A lock would close over a part nobody could then choose, or a tool nobody could approve.
  const [bare] = unanswered(st);
  if (bare) return { name: 'proving', why: `nothing is chosen for ${bare}` };
  const tool = unapproved(st)[0];
  if (tool) return { name: 'proving', why: `${tool.pick} for ${tool.areas[0]} waits for the owner's yes` };
  return { name: 'ready to lock', why: 'every goal is met and nothing is open' };
}

/** What a lock holds: the rules. Work, counts, lessons, plain decisions and proposals that another agent grades all go on. */
export const changesRules = (l, st) => ['approach', 'exception', 'release'].includes(l.kind) || (l.kind === 'aim' && !l.from && (l.measure !== undefined || l.target !== undefined || l.now === undefined)) || (l.kind === 'practice' && !/^[TB]\d+$/.test(l.from ?? ''))
  // What it is built on is a rule too: a pick (one a task proposes as well, for it could never be approved) and the owner's yes.
  || (l.kind === 'decision' && (l.pick !== undefined || l.approves !== undefined))
  // Replacing a decision that set a rule takes the rule back, so that is a change of the rules as well. So is replacing a pick or a yes.
  || (l.kind === 'decision' && st?.decisionLog.some((d) => (d.rule || d.pick || d.approves.length) && !d.superseded && (d.id === l.decision || (l.supersedes ?? []).includes(d.id))))
  || (l.kind === 'decision' && !l.lock && (l.rule !== undefined || l.guard !== undefined || (l.evidence ?? []).some((e) => e?.type === 'config')));
