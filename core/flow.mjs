// The flow in four letters, and where every command belongs in it. Agents are shown the few commands in `verbs`; the rest, in `more`,
// work just the same and are listed by `ldgr help all`. Nothing here decides what is allowed: the engine does.
import { ANSWERED, BLOCK_TYPES, answered, blockTypes, heldBy, normWho, shown, stuck, waveStatus } from './engine.mjs';

export const FLOW = [
  { id: 'Goal', head: 'First, set the goal', say: 'you, or a lead agent', verbs: ['task'],
    more: ['add', 'wave', 'focus', 'goal', 'approach', 'practice', 'budget'] },
  { id: 'Learn', head: 'L  Learn', say: 'what is wanted, and what others found out', verbs: ['go', 'brief'],
    more: ['ready', 'lessons', 'standards', 'rules', 'runs', 'has-source'] },
  { id: 'Do', head: 'D  Do', say: 'one agent does the work and shows proof', verbs: ['start', 'done', 'block'],
    more: ['step', 'note', 'answer', 'handoff', 'drop', 'run', 'source', 'plan', 'cost', 'exception'] },
  { id: 'Grade', head: 'G  Grade', say: 'a different agent says pass or fail', verbs: ['verdict'], more: ['verify-all'] },
  { id: 'Repeat', head: 'R  Repeat', say: 'save what you learned, then go again', verbs: ['lesson'],
    more: ['postmortem', 'decision', 'assumption', 'opportunity', 'ceremony'] },
  { id: 'Setup', head: 'Look after the ledger', say: 'people, now and then', verbs: ['serve'],
    more: ['init', 'module', 'claude', 'upgrade', 'check', 'pin-head', 'view', 'draft', 'versions', 'verify', 'release'] },
];

/** The short form of the few: what to type, and what it is for. */
export const SHORT = {
  task: ['task "title, 2-5 words" --accept "what must be true, max 12 words" --step "..."', 'say what you want and how it is judged'],
  go: ['go --who <you>', 'where things stand, and what to type'],
  brief: ['brief T1', 'everything about one task'],
  start: ['start T1 --who <you>', 'take it'],
  done: ['done T1 --who <you> --evidence test:<file>', 'finish it, with proof'],
  block: [`block T1 "the exact question, max 15 words" --who <you> --type <${BLOCK_TYPES.join('|')}>`, 'stuck: ask, then take other work'],
  verdict: ['verdict T1 --result pass|fail --who <you> --evidence test:<file>', 'never your own work'],
  lesson: ['lesson "one sentence, max 15 words" --pattern <tag> --who <you>', 'what the next agent should know'],
  serve: ['serve', 'see it all in a browser'],
};

/** The few commands this project has, by part of the flow. Without sessions `ready` stands in for `go`. */
export const few = (has) => FLOW.map((f) => ({ ...f, verbs: f.verbs.map((v) => (v === 'go' && !has('go') ? 'ready' : v)).filter(has) })).filter((f) => f.verbs.length);
export const shortOf = (v, types = BLOCK_TYPES) => {
  const [type, why] = SHORT[v] ?? [v, 'the next tasks, in order'];
  return [type.replace(BLOCK_TYPES.join('|'), () => types.join('|')), why];      // a project's own types of block, where it names them
};

const EV = '--evidence test:<file>';
/** The choice of type comes last and in angle brackets: pasted as it stands, a shell refuses the whole line. */
const ask = (st, id) => `ldgr block ${id} "the exact question, max 15 words" --who <you> --type <${blockTypes(st.contract).join('|')}>`;
/** How work in hand can end. */
const endings = (st, id) => [['It works', `ldgr done ${id} --who <you> ${EV}`], ['Only the owner can answer something', ask(st, id)],
  ['You stop part way', `ldgr note ${id} "what is done, what is next" --who <you>`]];

/** The moves that fit one task as it stands: when, and what to type. With a name, only the lines meant for that agent. */
function movesFor(st, t, who) {
  const id = t.id, state = shown(st, t), own = who && did(t, who);
  if (state === 'completed') return [...(own ? [] : [[`You are about to check ${id}`, `ldgr brief ${id}`], [`You have checked ${id}`, `ldgr verdict ${id} --result pass|fail --who <you> ${EV}`]]),
    ...(who && !own ? [] : [[`${id} is your own work`, 'nothing to type: tell the owner it waits for a grade']])];
  if (state === 'in_progress') {
    // A module may know what the work still lacks (a recon with something left to propose): that comes before saying it works.
    const [works, ...others] = endings(st, id), first = st.on.map((m) => m.lacks?.(st, t)).find((x) => x?.length) ?? [[`${id} works`, works[1]]];
    return [...(who && !holds(t, who) ? [] : [...first, ...others]), ...(who && holds(t, who) ? [] : [[`You take ${id} over from ${t.who}`, `ldgr brief ${id} --who <you>`]])];
  }
  if (state === 'blocked') return [[answered(st, t) ? `${id} is ${ANSWERED}` : `When ${id} is answered`, `ldgr start ${id} --who <you>`]];
  if (state === 'failed' && t.unexplained) return [[`${id} failed and you want a new try`, `ldgr postmortem ${id} --cause skill|tool|task-definition|other --resolution retry --who <you> ${EV} "why it failed, max 15 words"`]];
  if (stuck(st, id)) return [[`${id} failed twice the same way`, ask(st, id)]];
  return [[`You take ${id}`, `ldgr brief ${id}`]];
}
const holds = (t, who) => normWho(t.who) === normWho(who);
const did = (t, who) => holds(t, who) || t.workers.has(normWho(who));

/** What can be typed now: the moves of one task for each state the work is in, then the ones that always fit. Nobody has to know a command by heart.
 *  With a name, that agent's own work in hand comes first, and work it may grade comes before its own that waits. */
export function moves(st, first, who) {
  const open = Object.values(st.tasks).filter((t) => !['passed', 'dropped', 'waiting'].includes(shown(st, t)) && !heldBy(st, t));
  const best = { in_progress: (t) => holds(t, who), completed: (t) => !did(t, who), failed: (t) => holds(t, who), blocked: (t) => holds(t, who) };
  // A question that has its answer comes before one that still waits.
  const answeredFirst = (a, b) => Boolean(answered(st, b)) - Boolean(answered(st, a));
  const one = ['in_progress', 'completed', 'failed', 'blocked', 'retry', 'ready'].flatMap((s) => { const of = open.filter((t) => shown(st, t) === s).sort(answeredFirst); return (who && best[s] && of.find(best[s])) ?? of.find((t) => t.id === first) ?? of[0] ?? []; });
  // Work somebody else holds is offered only when nothing is free.
  // An answer to one's own question is work waiting too.
  const free = one.some((t) => ['ready', 'retry'].includes(shown(st, t)) || (who && holds(t, who) && answered(st, t))), mine = one.filter((t) => !(who && free && shown(st, t) === 'in_progress' && !holds(t, who)));
  const wave = Object.keys(st.waves).find((w) => waveStatus(st, w) === 'completed');
  const has = (verb) => st.on.some((m) => Object.hasOwn(m.verbs ?? {}, verb)), last = Object.keys(st.tasks).at(-1);
  // A module may add to the lines that file work what such a task should name.
  const also = st.on.map((m) => m.filed?.(st)).filter(Boolean).map((x) => ` ${x}`).join('');
  return [...mine.flatMap((t) => movesFor(st, t, who)), ...(wave ? [[`All the work of ${wave} has passed, and you close it`, `ldgr ceremony --closes ${wave} --who <you> "what was learned"`]] : []), ...st.on.flatMap((m) => m.moves?.(st, who) ?? []),
    [last ? 'New work, or a change to work that passed' : 'New work, or a goal to reach', `ldgr task "title, 2-5 words" --accept "what must be true, with its number, max 12 words"${also}`],
    ...(last ? [[`New work that must wait for ${last}`, `ldgr task "title, 2-5 words" --accept "what must be true, max 12 words" --needs ${last}${also}`]] : []),
    ...(has('lesson') ? [['Something every later agent should know', 'ldgr lesson "one sentence, max 15 words" --pattern <tag> --who <you>']] : [])]
    .map(([when, type]) => [when, who ? type.replaceAll('<you>', shellWord(who)) : type]);
}
export const shellWord = (s) => (/^[\p{L}\p{N}_.@-]+$/u.test(s) ? s : `'${String(s).replace(/'/g, "'\\''")}'`);

/** The command that says where things stand: `go`, or `ready` in a project without sessions. */
export const goOf = (st) => (st.on.some((m) => Object.hasOwn(m.verbs ?? {}, 'go')) ? 'ldgr go' : 'ldgr ready');
const sayWhy = (id) => `Repeat. Say why it failed: ldgr postmortem ${id} --cause <cause> --resolution retry --who <you> --evidence test:<file> "why, max 15 words"`;

/** What to type after reading a task's brief, by the state it is in; null once there is nothing left to do. */
export function nextFor(st, id, who) {
  const t = st.tasks[id], state = shown(st, t), held = heldBy(st, t);
  if (held) return `Learn. ${held}: ${goOf(st)}`;
  if (stuck(st, id)) return `Learn. ${id} failed twice the same way. Ask the owner: ${ask(st, id)}`;
  if (state === 'ready' || state === 'retry') return `Do. Before any work: ldgr start ${id} --who <you>`;
  if (state === 'in_progress' && who && !holds(t, who)) return `Do. ${t.who} has it. To take it over: ldgr start ${id} --who <you>`;
  if (state === 'in_progress') return `Do. When it works: ldgr done ${id} --who <you> --evidence test:<file>`;
  if (state === 'blocked') return `Do. ${answered(st, t) ? 'Go on with it' : 'Once it is answered'}: ldgr start ${id} --who <you>`;
  if (state === 'completed') return `Grade. Not your work? Check it yourself, then: ldgr verdict ${id} --result pass|fail --who <you> --evidence test:<file>`;
  if (state === 'failed') return t.unexplained ? sayWhy(id) : `Do. Why it failed is on record. To try again: ldgr start ${id} --who <you>`;
  if (state === 'waiting') return `Learn. It waits for ${t.needs.filter((n) => st.tasks[n].status !== 'passed').join(', ')}: ${goOf(st)}`;
  return null;
}

/** What to do after a line is written, in one sentence; null when the flow does not say. */
export function nextAfter(st, line) {
  const has = (verb) => st.on.some((m) => m.verbs && Object.hasOwn(m.verbs, verb));
  const go = goOf(st);
  for (const m of st.on) { const said = m.next?.(st, line); if (said) return said; }
  const id = line.task, t = id ? st.tasks[id] : null;
  // A module may add to the line that closes a step.
  const also = st.on.map((m) => m.stepped?.(st)).filter(Boolean).join('');
  switch (line.kind) {
    case 'task': return shown(st, t) === 'ready' ? `Learn. ldgr brief ${id}, then ldgr start ${id} --who <you>` : null;
    case 'start': return `Do. ${t.step < t.steps.length ? `Close each step (ldgr step ${id} ${t.step + 1} --who <you>${also}), then` : 'When it works,'} ldgr done ${id} --who <you> --evidence test:<file>${endings(st, id).slice(1).map(([when, type]) => `\n      ${when}: ${type}`).join('')}`;
    case 'block': return `Learn. Take other work: ${go}`;
    // A module may have something to ask for once, when the work is finished.
    case 'done': return `Grade. A different agent: ldgr verdict ${id} --result pass|fail --who <you> --evidence test:<file>${st.on.map((m) => m.used?.(st, line)).filter(Boolean).map((x) => `\n      ${x}`).join('')}`;
    case 'verdict':
      if (line.result === 'fail') return sayWhy(id);
      return `Repeat. ${has('lesson') ? 'Learned something? ldgr lesson "one sentence, max 15 words" --pattern <tag> --who <you>. Then' : 'Carry on:'} ${go}`;
    case 'postmortem': return stuck(st, id) ? nextFor(st, id) : line.resolution === 'retry' && t.status === 'failed' ? `Do. Try again with a better idea: ldgr start ${id} --who <you>` : `Learn. ${go}`;
    case 'lesson': return `Learn. ${go}`;
    default: return null;
  }
}
