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
      if (line.result === 'fail') return `Repeat. Say why it failed: ldgr postmortem ${id} --cause <cause> --resolution retry --who <you> --evidence test:<file> "why"`;
      return `Repeat. ${has('lesson') ? 'Learned something? ldgr lesson "one sentence" --pattern <tag> --who <you>. Then' : 'Carry on:'} ${go}`;
    case 'postmortem': return line.resolution === 'retry' && t.status === 'failed' ? `Do. Try again with a better idea: ldgr start ${id} --who <you>` : `Learn. ${go}`;
    case 'lesson': return `Learn. ${go}`;
    default: return null;
  }
}
