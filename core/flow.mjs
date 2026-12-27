// The flow in four letters, and where every command belongs in it. Agents are shown the few commands in `verbs`; the rest, in `more`,
// work just the same and are listed by `ldgr help all`. Nothing here decides what is allowed: the engine does.
import { shown } from './engine.mjs';

export const FLOW = [
  { id: 'Goal', head: 'First, set the goal', say: 'you, or a lead agent', verbs: ['task'],
    more: ['add', 'wave', 'focus', 'goal', 'approach', 'practice', 'budget'] },
  { id: 'Learn', head: 'L  Learn', say: 'what is wanted, and what others found out', verbs: ['go', 'brief'],
    more: ['ready', 'lessons', 'standards', 'rules', 'runs', 'has-source'] },
  { id: 'Do', head: 'D  Do', say: 'one agent does the work and shows proof', verbs: ['start', 'done', 'block'],
    more: ['step', 'note', 'handoff', 'drop', 'run', 'source', 'plan', 'cost', 'exception'] },
  { id: 'Grade', head: 'G  Grade', say: 'a different agent says pass or fail', verbs: ['verdict'], more: ['verify-all'] },
  { id: 'Repeat', head: 'R  Repeat', say: 'save what you learned, then go again', verbs: ['lesson'],
    more: ['postmortem', 'decision', 'assumption', 'opportunity', 'ceremony'] },
  { id: 'Setup', head: 'Look after the ledger', say: 'people, now and then', verbs: ['serve'],
    more: ['init', 'module', 'claude', 'upgrade', 'check', 'pin-head', 'view', 'draft', 'versions', 'verify', 'release'] },
];

/** The short form of the few: what to type, and what it is for. */
export const SHORT = {
  task: ['task "title" --accept "what must be true" --step "..."', 'say what you want and how it is judged'],
  go: ['go', 'what comes next'],
  brief: ['brief T1', 'everything about one task'],
  start: ['start T1 --who <you>', 'take it'],
  done: ['done T1 --who <you> --evidence test:<file>', 'finish it, with proof'],
  block: ['block T1 "the exact question" --who <you>', 'stuck: ask, then take other work'],
  verdict: ['verdict T1 --result pass|fail --who <you> --evidence test:<file>', 'never your own work'],
  lesson: ['lesson "one sentence" --pattern <tag> --who <you>', 'what the next agent should know'],
  serve: ['serve', 'see it all in a browser'],
};

/** The few commands this project has, by part of the flow. Without sessions `ready` stands in for `go`. */
export const few = (has) => FLOW.map((f) => ({ ...f, verbs: f.verbs.map((v) => (v === 'go' && !has('go') ? 'ready' : v)).filter(has) })).filter((f) => f.verbs.length);
export const shortOf = (v) => SHORT[v] ?? [v, 'the next tasks, in order'];

const sayWhy = (id) => `Repeat. Say why it failed: ldgr postmortem ${id} --cause <cause> --resolution retry --who <you> --evidence test:<file> "why"`;

/** What to type after reading a task's brief, by the state it is in; null once there is nothing left to do. */
export function nextFor(st, id) {
  const t = st.tasks[id], state = shown(st, t);
  if (state === 'ready' || state === 'retry') return `Do. Before any work: ldgr start ${id} --who <you>`;
  if (state === 'in_progress') return `Do. When it works: ldgr done ${id} --who <you> --evidence test:<file>`;
  if (state === 'blocked') return `Do. Once it is answered: ldgr start ${id} --who <you>`;
  if (state === 'completed') return `Grade. Not your work? Check it yourself, then: ldgr verdict ${id} --result pass|fail --who <you> --evidence test:<file>`;
  if (state === 'failed') return t.unexplained ? sayWhy(id) : `Do. Why it failed is on record. To try again: ldgr start ${id} --who <you>`;
  if (state === 'waiting') return `Learn. It waits for ${t.needs.filter((n) => st.tasks[n].status !== 'passed').join(', ')}: ${st.on.some((m) => Object.hasOwn(m.verbs ?? {}, 'go')) ? 'ldgr go' : 'ldgr ready'}`;
  return null;
}

/** What to do after a line is written, in one sentence; null when the flow does not say. */
export function nextAfter(st, line) {
  const has = (verb) => st.on.some((m) => m.verbs && Object.hasOwn(m.verbs, verb));
  const go = has('go') ? 'ldgr go' : 'ldgr ready';
  for (const m of st.on) { const said = m.next?.(st, line); if (said) return said; }
  const id = line.task, t = id ? st.tasks[id] : null;
  switch (line.kind) {
    case 'task': return shown(st, t) === 'ready' ? `Learn. ldgr brief ${id}, then ldgr start ${id} --who <you>` : null;
    case 'start': return `Do. ${t.step < t.steps.length ? `Close each step (ldgr step ${id} ${t.step + 1} --who <you>), then` : 'When it works,'} ldgr done ${id} --who <you> --evidence test:<file>`;
    case 'block': return `Learn. Take other work: ${go}`;
    case 'done': return `Grade. A different agent: ldgr verdict ${id} --result pass|fail --who <you> --evidence test:<file>`;
    case 'verdict':
      if (line.result === 'fail') return sayWhy(id);
      return `Repeat. ${has('lesson') ? 'Learned something? ldgr lesson "one sentence" --pattern <tag> --who <you>. Then' : 'Carry on:'} ${go}`;
    case 'postmortem': return line.resolution === 'retry' && t.status === 'failed' ? `Do. Try again with a better idea: ldgr start ${id} --who <you>` : `Learn. ${go}`;
    case 'lesson': return `Learn. ${go}`;
    default: return null;
  }
}
