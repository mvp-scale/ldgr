// Sessions: what one session leaves for the next. A handoff line (did, next, why, blocked) and `go`, the one-screen restart brief.
import { ANSWERED, NEEDS_YOU, answerMark, answered, attention, heldBy, normWho, ready, shown, waveStatus } from '../core/engine.mjs';
import { moves } from '../core/flow.mjs';

const LIMIT = 5;
const cut = (s, n = 100) => (String(s).length > n ? `${String(s).slice(0, n - 1)}…` : String(s));
const isBlocked = (h) => h.blocked && h.blocked.toLowerCase() !== 'none';

/** A handoff is out of date once work on its task has moved past it. */
const fresh = (st, h) => !!h && (!h.task || ![...st.lines.values()].slice(h.n).some((l) => l.task === h.task && ['step', 'done', 'verdict', 'drop'].includes(l.kind)));

/** Who typed the answer a blocked task has. */
const answerer = (st, t) => `answered by ${answered(st, t).who}${answerMark(st, t.blockType)}`;

function nextStep(st, h, who) {
  if (fresh(st, h)) return `${h.task ? `${h.task}: ` : ''}${h.next}`;
  const tasks = Object.values(st.tasks);
  const waiting = tasks.find((t) => t.status === 'completed');
  if (waiting) return `${waiting.id} waits for a grade from another agent`;
  // Only whoever asked is told to go on; anyone else hears of it when nothing is free.
  const told = tasks.filter((t) => t.status === 'blocked' && answered(st, t));
  const own = told.find((t) => !who || normWho(t.who) === normWho(who));
  if (own) return `${own.id} is ${ANSWERED}: go on with it (${answerer(st, own)})`;
  const stuck = tasks.find((t) => (t.status === 'blocked' && !answered(st, t)) || (t.status === 'failed' && t.unexplained > 0));
  if (stuck) return `${stuck.id} is ${stuck.status}${stuck.status === 'blocked' ? ` (${stuck.blockType}): ${stuck.blockedBy}` : ': say why, then decide'}`;
  const live = tasks.find((t) => t.status === 'in_progress');
  if (live) return `${live.id}: ${live.steps[live.step] ? `step ${live.step + 1}, ${live.steps[live.step]}` : 'finish it'}`;
  // A failure whose reason is on record waits to be taken, like any open work.
  const aside = tasks.find((t) => t.status === 'failed' && !t.pendingRetry), first = ready(st)[0] ?? (aside && { task: aside.id, title: aside.title });
  if (first) return `${first.task}: ${first.title}`;
  if (told[0]) return `${told[0].id} is ${ANSWERED}: ${told[0].who} goes on with it (${answerer(st, told[0])})`;
  const held = tasks.map((t) => heldBy(st, t)).find(Boolean);
  if (held) return held;
  const wave = Object.keys(st.waves).find((w) => waveStatus(st, w) === 'completed');
  if (wave) return `wave ${wave} is complete: close it`;
  return st.on.map((m) => m.step?.(st)).find(Boolean) ?? 'nothing is open: file the next piece of work';
}

function brief(st, config, now, who) {
  const h = st.mod.sessions.handoff;
  const at = st.on.map((m) => m.stage?.(st)).find(Boolean);
  const out = [`${config.name}: session brief`, ...(st.owner ? [] : ['', 'Approvals are not protected: no owner key is set']), ...(at ? ['', 'Stage', `  ${at.name}: ${at.why}`] : []), '', 'Next step', `  ${nextStep(st, h, who)}`];
  const stops = attention(st, { now }).filter((a) => NEEDS_YOU.of(a));
  const beside = (a) => (a.type === 'Blocked' ? st.on.map((m) => m.toAnswer?.(st, a.id)).filter(Boolean).map((x) => `    ${x}`) : []);
  out.push('', 'Blocked', ...(stops.length ? stops.slice(0, LIMIT).flatMap((a) => [`  - ${cut(a.why)}`, ...beside(a)]) : ['  nothing']));
  if (stops.length > LIMIT) out.push(`  and ${stops.length - LIMIT} more`);
  out.push('', 'Where we stopped');
  if (h) out.push(`  handoff by ${h.who}, ${h.ts.slice(0, 10)}${h.task ? `, on ${h.task}` : ''}: did ${cut(h.did)}; next ${cut(h.next)}${h.why ? `; why ${cut(h.why)}` : ''}${isBlocked(h) ? `; blocked ${cut(h.blocked)}` : ''}`);
  const work = [...st.lines.values()].filter((l) => ['start', 'step', 'done', 'verdict', 'block'].includes(l.kind)).slice(-3);
  out.push(...work.map((l) => `  - ${l.ts.slice(0, 10)} ${l.who}: ${cut(l.task && !String(l.text).startsWith(l.task) ? `${l.task} ${l.text}` : l.text, 90)}`));
  if (!h && !work.length) out.push('  no work recorded yet');
  const open = Object.values(st.tasks).filter((t) => !['passed', 'dropped'].includes(t.status));
  out.push('', 'Open tasks', ...(open.length ? open.slice(0, LIMIT + 1).map((t) => `  - ${t.id} [${answered(st, t) ? ANSWERED : heldBy(st, t) ? 'waiting' : shown(st, t).replace('_', ' ')}] ${cut(t.title, 70)}`) : ['  none']));
  if (open.length > LIMIT + 1) out.push(`  and ${open.length - LIMIT - 1} more (ldgr ready)`);
  // What an area is built on is said as such. The owner's yes to it is not a decision of its own here.
  const decisions = st.decisionLog.filter((d) => !d.superseded && !d.proposed && !d.approves.length).slice(-LIMIT).reverse();
  const built = (d) => (d.pick ? `${d.areas[0]}: ${d.pick === 'none' ? 'no tool needed' : d.pick}, because ` : '');
  out.push('', 'Active decisions', ...(decisions.length ? decisions.map((d) => `  - ${d.id} ${cut(built(d) + d.text)}`) : ['  none']));
  for (const m of st.on) {
    const section = m.go?.(st, { config, now, who }) ?? [];
    if (section.length) out.push('', ...section);
  }
  out.push('', 'What to type', ...moves(st, ready(st)[0]?.task, who).map(([when, type]) => `  - ${when}: ${type}`));
  return out.join('\n');
}

export default {
  id: 'sessions',
  on: { runs: ['agents'] },
  kinds: ['handoff'],
  dayOne: ['bad-handoff'],
  init: () => ({ handoff: null }),
  check(st, l, { bad }) {
    if (l.kind !== 'handoff') return;
    for (const f of ['did', 'next']) if (typeof l[f] !== 'string' || !l[f].trim()) bad('bad-handoff', `a handoff says what was done and what comes next; "${f}" is missing`, 'ldgr handoff [T1] --did "..." --next "..."');
    if (l.task && !st.tasks[l.task]) bad('unknown-task', `no task "${l.task}"`, 'name a task that exists, or none');
  },
  commit(st, l) {
    if (l.kind !== 'handoff') return;
    st.mod.sessions.handoff = { ts: l.ts, who: l.who, task: l.task ?? null, did: l.did, next: l.next, why: l.why ?? '', blocked: l.blocked ?? 'none', n: st.n };
  },
  verbs: {
    handoff: {
      usage: 'handoff [T1] --did "..." --next "..." [--why "..."] [--blocked "..."]',
      flags: ['--did', '--next', '--why', '--blocked'],
      id: /^[TB]\d+$/,
      line: ({ id, who, flag }) => ({ kind: 'handoff', who, task: id, did: flag.one('--did'), next: flag.one('--next'), why: flag.one('--why'),
        blocked: flag.one('--blocked') ?? 'none', text: cut(`handoff: ${flag.one('--next') ?? ''}`) }),
    },
    go: {
      usage: 'go [--who <you>]    one screen: next step, blocked, where we stopped, open tasks, decisions, and what to type',
      // `agent` is what a command is signed with when nobody gave a name.
      run: ({ st, config, who }) => { console.log(brief(st, config, new Date().toISOString(), who === 'agent' ? undefined : who)); return 0; },
    },
  },
  view: () => ({}),                  // the handoff is read in `go`; no page shows it
  attention(st) {
    const h = st.mod.sessions.handoff;
    if (!h || !isBlocked(h) || !fresh(st, h)) return [];
    return [{ type: 'Blocked', tone: 'stop', why: `Waiting: ${h.blocked}`, href: h.task ? `#/task/${h.task}` : '#/overview', id: h.task ?? '' }];
  },
};
