// The flow in four letters, and where every command belongs in it. Agents are shown the few commands in `verbs`; the rest, in `more`,
// work just the same and are listed by `ldgr help all`. Nothing here decides what is allowed: the engine does.
import { ANSWERED, BLOCK_TYPES, answered, blockTypes, leftBehind, heldBy, holdOf, normWho, onlyLooked, orderKey, refusal, shown, spentOut, stuck, unmet, waveStatus, whenFree } from './engine.mjs';

export const FLOW = [
  { id: 'Goal', head: 'First, set the goal', say: 'you, or a lead agent', verbs: ['task'],
    more: ['add', 'foundation', 'wave', 'focus', 'goal', 'approach', 'practice', 'budget'] },
  { id: 'Learn', head: 'L  Learn', say: 'what is wanted, and what others found out', verbs: ['go', 'brief'],
    more: ['ready', 'lessons', 'standards', 'rules', 'runs', 'has-source'] },
  { id: 'Do', head: 'D  Do', say: 'one agent does the work and shows proof', verbs: ['start', 'done', 'block'],
    more: ['step', 'note', 'answer', 'handoff', 'drop', 'run', 'source', 'plan', 'cost', 'exception'] },
  { id: 'Grade', head: 'G  Grade', say: 'a different agent says pass or fail', verbs: ['verdict'], more: ['verify-all'] },
  { id: 'Repeat', head: 'R  Repeat', say: 'save what you learned, then go again', verbs: ['lesson'],
    more: ['postmortem', 'decision', 'assumption', 'opportunity', 'ceremony'] },
  { id: 'Setup', head: 'Look after the ledger', say: 'people, now and then', verbs: ['serve'],
    more: ['install', 'init', 'module', 'claude', 'upgrade', 'check', 'pin-head', 'view', 'draft', 'versions', 'verify', 'release'] },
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
const ask = (st, id) => `ldgr block ${id} "the exact question, max 15 words" --who <you> --type <${blockTypes(st).join('|')}>`;
/** How work in hand can end. */
const endings = (st, id) => [['It works', `ldgr done ${id} --who <you> ${EV}`], ['Only the owner can answer something', ask(st, id)],
  ['You stop part way', `ldgr note ${id} "what is done, what is next" --who <you>`]];

/** What a module adds to the line that closes a step. */
const alsoOnStep = (st) => st.on.map((m) => m.stepped?.(st)).filter(Boolean).join('');

/** Why another may not take held work, and when that ends: every screen says it in these words. */
const kept = (id, hold) => (hold.running ? `${hold.who} is running ${id}, so it is not taken over` : `${hold.who} has ${id}: ${whenFree(hold)}`);
/** What is offered on work another holds: to take it over once the hold has ended, and until then only to read it. */
const takeOver = (id, hold) => (hold.free ? [`You take ${id} over from ${hold.who}`, `ldgr brief ${id} --who <you>`] : [kept(id, hold), `ldgr brief ${id} --who <you>`]);

/** Why a start of asked work would be refused, asked of the engine. A line that says "when it is answered" is judged as if it were. */
const noStart = (st, t, who) => refusal(st, { kind: 'start', task: t.id, who: who || t.who || 'reader', text: 'start', whenAnswered: !answered(st, t) });
/** Whether answered work is another's to be offered: its asker has left it behind, or the owner has freed it. Quiet alone is not that. */
const offered = (st, t, now) => Boolean(t.freed) || leftBehind(st, t, now);
/** The moves on work that asked. Its holder goes on with it. Another reads it while it is held, and is offered it only as above. */
function askedMoves(st, t, who, now) {
  const hold = holdOf(st, t, now);
  const told = answered(st, t);
  // A question asked about failed work holds nothing: whoever reads this may take it.
  if (!hold || (who && holds(t, who))) return noStart(st, t, who) ? [] : [[told ? `${t.id} is ${ANSWERED}` : `When ${t.id} is answered`, `ldgr start ${t.id} --who <you>`]];
  return told && (!hold.free || offered(st, t, now)) ? [takeOver(t.id, hold)] : [];
}

/** What keeps work nobody holds from a new try: its needs. Failed work is asked why first. */
const mustWait = (st, t) => (['open', 'failed'].includes(t.status) && !t.unexplained ? unmet(st, t) : []);

/** The moves on work that waits for a grade. Nobody grades what they had a hand in. */
function gradeMoves(st, t, who) {
  const id = t.id, own = who && did(st, t, who);
  if (own && !holds(t, who) && !t.workers.has(normWho(who)) && t.writers.has(normWho(who))) return [[`${id} has your note on it`, 'another agent grades it']];
  return [...(own ? [] : [[`You are about to check ${id}`, `ldgr brief ${id}`], [`You have checked ${id}`, `ldgr verdict ${id} --result pass|fail --who <you> ${EV}`], ...(taught(st, id) ? [['Passed? It failed before, so save what it taught too', SAVE]] : [])]),
    ...(who && !own ? [] : [[`${id} is your own work`, 'nothing to type: tell the owner it waits for a grade']])];
}

/** The moves that fit one task as it stands, for somebody who is not holding it: when, and what to type. With a name, only the lines meant for that agent. */
export function movesFor(st, t, who, now = new Date().toISOString()) {
  const id = t.id, state = shown(st, t);
  if (state === 'completed') return gradeMoves(st, t, who);
  if (state === 'in_progress') return who && holds(t, who) ? [] : [takeOver(id, holdOf(st, t, now))];
  if (state === 'blocked') return askedMoves(st, t, who, now);
  if (state === 'failed' && t.unexplained) return [[`To read why ${id} failed`, `ldgr brief ${id}`], [`${id} failed and you want a new try`, `ldgr postmortem ${id} --cause skill|tool|task-definition|other --resolution retry --who <you> ${EV} "why it failed, max 15 words"`]];
  if (mustWait(st, t).length) return [[`${id} waits for ${mustWait(st, t).join(', ')}`, `ldgr brief ${id}`]];
  if (stuck(st, id)) return [[`${id} failed twice the same way`, ask(st, id)]];
  return [[`You take ${id}`, `ldgr brief ${id}`]];
}
const holds = (t, who) => normWho(t.who) === normWho(who);
/** Whether this agent worked on it, as its holder or by a step or a finish, or has a hand in it by a module's count: then another grades it.
 *  So has a note left while the work was open; one left once it was handed in is a grader's own. */
const did = (st, t, who) => holds(t, who) || t.workers.has(normWho(who)) || t.writers.has(normWho(who)) || st.on.some((m) => m.cannotGrade?.(st, t, who));
/** The lines with the reader's own name where one is asked for. */
export const filled = (rows, who) => rows.map(([when, type]) => [when, who ? type.replaceAll('<you>', shellWord(who)) : type]);

/** What the agent holding a task may type: read it, close a step, finish, ask, or leave a note. A module may know what the work still lacks
 *  (a recon with something left to propose), which stands where finishing would. After a check-in, which already says how to close a step
 *  and how to ask, those two are left out. `work` may be cut on a full screen; `asking` and `stopping` are always shown. */
export function handMoves(st, t, who, checkedIn) {
  const id = t.id;
  const step = !checkedIn && t.step < t.steps.length ? [['step closed', `ldgr step ${id} ${t.step + 1} --who <you>${alsoOnStep(st)}`]] : [];
  const works = st.on.map((m) => m.lacks?.(st, t)).find((x) => x?.length) ?? [['it works', `ldgr done ${id} --who <you> ${EV}`]];
  const choice = checkedIn ? [] : [['a choice that touches a goal, the stack or another package', ask(st, id)]];
  return {
    work: filled([['what must be true', `ldgr brief ${id}`], ...step, ...works], who),
    asking: filled(choice, who),
    stopping: filled([['any other choice, or stopping', `ldgr note ${id} "what you chose, what is next" --who <you>`]], who),
  };
}

/** The lines that file new work and save a lesson. They are shown only when nothing is open: until then there is work to get on with.
 *  All that was filed has then passed or been dropped, so the line that files work to wait for the last task waits for nothing: the lead,
 *  who plans an order, is shown how all the same; a named agent's short screen is not. */
function newWork(st, who, plans, planner) {
  const open = Object.values(st.tasks).some((t) => !['passed', 'dropped'].includes(t.status)), wave = plans ?? (who ? null : openWave(st));
  if (st.waves[plans]?.closed || (open && !plans)) return [];
  const round = wave || who || !roundDue(st) ? [] : [['A round of work toward a goal', 'ldgr wave --title "2-4 words" --goal "what is true when it ends, max 15 words" --who <you>']];
  return [...filing(st, who, open ? `More work for ${wave}` : null, wave, planner), ...round, ...(open ? [] : learnt(st))];
}
/** The lines that file a task. A module may add what such a task should name, and it goes into the wave that is open. */
function filing(st, who, label, wave, planner) {
  const last = Object.keys(st.tasks).at(-1), also = [...st.on.map((m) => m.filed?.(st)).filter(Boolean), ...(wave ? [`--wave ${wave}`] : []), ...(planner ? ['--card <file> --send "<agent>: why"'] : [])].map((x) => ` ${x}`).join('');
  return [[label ?? (last ? 'New work, or a change to work that passed' : 'New work, or a goal to reach'), `ldgr task "title, 2-5 words" --accept "what must be true, with its number, max 12 words"${also}`],
    ...(last && !who ? [[`New work that must wait for ${last}`, `ldgr task "title, 2-5 words" --accept "what must be true, max 12 words" --needs ${last}${also}`]] : [])];
}
const learnt = (st) => (st.on.some((m) => Object.hasOwn(m.verbs ?? {}, 'lesson')) ? [['Something every later agent should know', 'ldgr lesson "one sentence, max 15 words" --pattern <tag> --who <you>']] : []);
const openWave = (st) => Object.keys(st.waves).findLast((w) => !st.waves[w].closed);
/** Whether another round can begin: a module says there is something to go toward, or a round has been before; and nothing is locked. */
const roundDue = (st) => { const said = st.on.map((m) => m.toward?.(st)).filter((x) => x !== undefined); return said.length ? said.some(Boolean) : Object.keys(st.waves).length > 0; };

/** Closing a wave whose work has passed. One that has only looked, so far, may have been for that alone; else its work is still to be filed. */
function closing(st) {
  const wave = Object.keys(st.waves).find((w) => waveStatus(st, w) === 'completed');
  return wave ? [[onlyLooked(st, wave) ? `${wave} was for research only, and you close it` : `All the work of ${wave} has passed, and you close it`, `ldgr ceremony --closes ${wave} --who <you> "what was learned"`]] : [];
}

/** What fits whatever any one task stands at: a wave to close, what the modules add, and, with nothing open, new work. `plans` is the wave a
 *  planner has asked for: more work can go into it at any time. */
export function otherMoves(st, who, plans, planner) {
  const close = closing(st), first = close.length && !onlyLooked(st, Object.keys(st.waves).find((w) => waveStatus(st, w) === 'completed'));
  return filled([...(first ? close : []), ...st.on.flatMap((m) => m.moves?.(st, who) ?? []), ...newWork(st, who, plans, planner), ...(first ? [] : close)], who);
}

/** Where work stands, among work alike in the engine's order, as this agent can act on it now: to grade, left by its holder, to be tried
 *  again, ready. Undefined where there is nothing it can take, take over or grade. */
function turnOf(st, t, who, now) {
  const state = shown(st, t);
  if (state === 'completed') return did(st, t, who) ? undefined : 0;
  if (state === 'blocked' && !answered(st, t)) return undefined;
  // Another's work is taken over here only once it is left behind: a holder that is only quiet has not left it, though its hold has ended.
  if (holdOf(st, t, now) && !holds(t, who)) return leftBehind(st, t, now) ? 1 : undefined;
  if (state === 'blocked') return noStart(st, t, who) ? undefined : 1;
  if (state === 'in_progress' || t.unexplained || mustWait(st, t).length || stuck(st, t.id)) return undefined;
  return state === 'retry' ? 2 : 3;
}

/** The tasks to offer, with what the lead put first at their head, so that a full screen does not cut it off: of the work the order covers,
 *  the first in the engine's own order that this agent can act on. Only its own failed work stands above, and nothing else moves. */
function ledFirst(st, open, mine, who) {
  const now = new Date().toISOString(), turn = (t) => turnOf(st, t, who, now);
  const key = (t) => [...orderKey(st, t).slice(0, 3), turn(t), t.seq], apart = (a, b) => a.map((x, i) => x - b[i]).find(Boolean) ?? 0;
  const [led] = open.filter((t) => orderKey(st, t)[0] < st.focus.length && turn(t) !== undefined).sort((a, b) => apart(key(a), key(b)));
  if (!led) return mine;
  const own = mine.filter((t) => t !== led && t.status === 'failed' && holds(t, who));
  // Of the state the lead's task is in, no other is offered in its place.
  const stays = (t) => t !== led && !own.includes(t) && (shown(st, t) !== shown(st, led) || holds(t, who) || turn(t) === undefined);
  return [...own, led, ...mine.filter(stays)];
}

/** What an agent with nothing in hand can type: the moves of one task for each state the work is in, then the ones that always fit. Nobody
 *  has to know a command by heart. With a name, work it may grade comes before its own that waits. */
export function moves(st, first, who) {
  // Work whose money is spent is offered to nobody new, not even to take over: only whoever has it in hand goes on with it.
  const taken = (t) => ['in_progress', 'blocked'].includes(t.status) && !(who && holds(t, who)) && spentOut(st, t);
  // Asked work with nothing to type here is left out, so that it does not stand in the place of one that has.
  const idle = (t) => shown(st, t) === 'blocked' && !movesFor(st, t, who).length;
  const open = Object.values(st.tasks).filter((t) => !['passed', 'dropped', 'waiting'].includes(shown(st, t)) && !heldBy(st, t) && !taken(t) && !idle(t));
  // Work its holder left is begun and waits for somebody: it comes before work nobody has begun.
  const passedOn = who && !open.some((t) => t.status === 'in_progress' && holds(t, who)) ? open.find((t) => t.status === 'in_progress' && !holds(t, who) && leftBehind(st, t, new Date().toISOString())) : null;
  const best = { in_progress: (t) => holds(t, who) || t === passedOn, completed: (t) => !did(st, t, who), failed: (t) => holds(t, who), blocked: (t) => holds(t, who) };
  // A question that has its answer comes before one that still waits.
  const answeredFirst = (a, b) => Boolean(answered(st, b)) - Boolean(answered(st, a));
  const one = ['in_progress', 'completed', 'failed', 'blocked', 'retry', 'ready'].flatMap((s) => { const of = open.filter((t) => shown(st, t) === s).sort(answeredFirst); return (who && best[s] && of.find(best[s])) ?? of.find((t) => t.id === first) ?? of[0] ?? []; });
  // Work somebody else holds is offered only when nothing is free.
  // An answer to one's own question is work waiting too.
  const free = one.some((t) => ['ready', 'retry'].includes(shown(st, t)) || (who && holds(t, who) && answered(st, t))), mine = one.filter((t) => (passedOn ? !['ready', 'retry'].includes(shown(st, t)) : !(who && free && shown(st, t) === 'in_progress' && !holds(t, who))));
  return [...filled(ledFirst(st, open, mine, who).flatMap((t) => movesFor(st, t, who)), who), ...otherMoves(st, who)];
}
/** Minutes in their largest whole unit, so that old work reads as old. */
export const lateBy = (minutes) => `late by ${span(minutes)}`;
/** Where work in hand is: its steps, how sure the last one was, its time against what it was given, and what its last tick counted; the
 *  pieces of one line. Only what is given is said, and tokens and files only where they were counted. */
export function inTime({ step, steps, sure, spent, est, late, tokens, changed }) {
  return [...(steps ? [`step ${step} of ${steps}`] : []), ...(sure ? [`sure ${sure}`] : []), ...(est ? [`${spent} of ${est} min`] : []), ...(late ? [lateBy(late)] : []),
    ...(tokens ? [`${tokens < 1000 ? tokens : `${Math.round(tokens / 1000)}k`} tokens`] : []), ...(changed ? [`${changed} file${changed > 1 ? 's' : ''} changed`] : [])];
}

export function span(minutes) {
  const [size, unit] = minutes >= 1440 ? [1440, 'day'] : minutes >= 120 ? [60, 'hour'] : [1, 'min'];
  const n = Math.floor(minutes / size);
  return `${n} ${unit}${n > 1 && unit !== 'min' ? 's' : ''}`;
}

export const shellWord = (s) => (/^[\p{L}\p{N}_.@-]+$/u.test(s) ? s : `'${String(s).replace(/'/g, "'\\''")}'`);

/** The command that says where things stand: `go`, or `ready` in a project without sessions. */
export const goOf = (st) => (st.on.some((m) => Object.hasOwn(m.verbs ?? {}, 'go')) ? 'ldgr go' : 'ldgr ready');
const sayWhy = (id) => `Repeat. Say why it failed: ldgr postmortem ${id} --cause <cause> --resolution retry --who <you> --evidence test:<file> "why, max 15 words"`;

/** What is said of work another holds: to take it over once it is offered, and until then whose it is. */
function ofHeld(st, t, hold, now) {
  if (t.status === 'blocked' && !(hold.free && offered(st, t, now))) return `Learn. ${hold.free ? '' : `${kept(t.id, hold)}. `}${hold.who} goes on with it. Other work: ${goOf(st)}`;
  if (hold.free) return `Do. ${hold.who} has it, and it is free. To take it over: ldgr start ${t.id} --who <you>`;
  return `Learn. ${kept(t.id, hold)}. Other work: ${goOf(st)}`;
}

/** What a reader with nothing of this task to start is told: a decision the owner has yet to make, or work another holds. Else null. */
function nothingToStart(st, t, who) {
  if (t.status === 'blocked' && t.blockType === 'decision' && !answered(st, t)) return `Learn. ${t.id} waits for the owner. Take other work: ${goOf(st)}`;
  // A question about failed work is nobody's in hand: whoever takes it up is new to it.
  if (t.status === 'blocked' && t.asked && spentOut(st, t)) return `Learn. ${spentOut(st, t)}: ${goOf(st)}`;
  const now = new Date().toISOString(), hold = who && !holds(t, who) ? holdOf(st, t, now) : null;
  if (!hold) return null;
  // A question still waiting is its holder's to go on with, and nothing of it is another's to start.
  if (t.status === 'blocked' && !answered(st, t)) return `Learn. ${hold.who} asked, and goes on once it is answered: ${goOf(st)}`;
  if (spentOut(st, t)) return `Learn. ${spentOut(st, t)}: ${goOf(st)}`;
  return ofHeld(st, t, hold, now);
}

/** What a reader with nothing to start or grade here is told: it waits for a need, or their hand is in it already, or as below. Else null. */
function nothingToDo(st, t, who) {
  const waits = mustWait(st, t);
  if (waits.length) return `Learn. It waits for ${waits.join(', ')}: ${goOf(st)}`;
  if (t.status === 'completed' && who && did(st, t, who)) return `Grade. You had a hand in ${t.id}, so another agent grades it: ${goOf(st)}`;
  return nothingToStart(st, t, who);
}

/** What follows a question that is answered, or still waits: the start, where it would be taken. */
function afterQuestion(st, t, who) {
  const no = noStart(st, t, who);
  if (no) return `Learn. ${no.message}: ${goOf(st)}`;
  // Read by nobody named, work that is held is still its holder's to take up, so the line names them; work nobody took has no name yet.
  return `Do. ${answered(st, t) ? 'Go on with it' : 'Once it is answered'}: ldgr start ${t.id} --who ${who || t.asked || !t.who ? '<you>' : shellWord(t.who)}`;
}
/** What to type after reading a task's brief, by the state it is in; null once there is nothing left to do. */
export function nextFor(st, id, who) {
  const t = st.tasks[id], state = shown(st, t), held = heldBy(st, t);
  if (held) return `Learn. ${held}: ${goOf(st)}`;
  if (stuck(st, id)) return `Learn. ${id} failed twice the same way. Ask the owner: ${ask(st, id)}`;
  const nothing = nothingToDo(st, t, who);
  if (nothing) return nothing;
  if (state === 'ready' || state === 'retry') return `Do. Before any work: ldgr start ${id} --who <you>`;
  if (state === 'in_progress') return `Do. When it works: ldgr done ${id} --who <you> --evidence test:<file>`;
  if (state === 'blocked') return afterQuestion(st, t, who);
  if (state === 'completed') return `Grade. Not your work? Check it yourself, then: ldgr verdict ${id} --result pass|fail --who <you> --evidence test:<file>${taught(st, id) ? `. Passed? It failed before, so save what it taught too: ${SAVE}` : ''}`;
  if (state === 'failed') return t.unexplained ? sayWhy(id) : `Do. Why it failed is on record. To try again: ldgr start ${id} --who <you>`;
  return null;
}

/** Spent money is said in place of a start to anyone who does not have the work in hand; the reason for a fail is still asked for. */
function moneyFirst(st, t) {
  const inHand = t.status === 'in_progress' || (t.status === 'blocked' && !t.asked), owesWhy = t.status === 'failed' && t.unexplained;
  return inHand || owesWhy ? null : spentOut(st, t);
}
/** A sentence of `brief` with the reader's name in its start and what goes after it. Where a start is all that comes next, it stands alone. */
function withStart(said, sign, more) {
  const start = /ldgr start \S+ --who \S+$/.exec(said)?.[0];
  if (!start) return said;
  const before = /^(?:Before any work|Go on with it|Why it failed is on record\. To try again): /.test(said) ? '' : said.slice(0, -start.length);
  return `${before}${start.replace('<you>', () => sign)}${more}`;
}
/** The line that takes work up, as a refusal, a reply or a team's brief prints it. It asks what `brief` asks of the same reader, so a start
 *  is printed only where a start would be taken: elsewhere it says what is true now, with a line that reader may type. `who` is the
 *  reader's name: with none given it reads as `brief` does. `more` goes after the
 *  start, and `sign` in place of the reader's name where the line is not theirs to type. Null once there is nothing left to do. */
export function takeUp(st, t, who, more = '', sign) {
  const spent = moneyFirst(st, t);
  if (spent) return `nothing to start: ${spent}: ${goOf(st)}`;
  // `agent` is what a command is signed with when nobody gave a name.
  const name = who && normWho(who) === 'agent' ? undefined : who;
  const said = nextFor(st, t.id, who)?.replace(/^\w+\. /, '');
  return said ? withStart(said, sign ?? (name ? shellWord(name) : '<you>'), more) : null;
}

/** After the reason is written: another try where one may start, the owner where it failed the same way twice, else whatever is next. */
function afterWhy(st, line) {
  const id = line.task, t = st.tasks[id];
  if (stuck(st, id) || heldBy(st, t)) return nextFor(st, id);
  const again = line.resolution === 'retry' && t.status === 'failed' && !mustWait(st, t).length;
  return again ? `Do. Try again with a better idea: ldgr start ${id} --who <you>` : `Learn. ${goOf(st)}`;
}

const SAVE = 'ldgr lesson "one sentence, max 15 words" --pattern <tag> --who <you>';
/** What work failed on before, if it did and lessons are kept: it has taught something for certain, and whoever passes it is there to save it. */
const taught = (st, id) => (st.on.some((m) => Object.hasOwn(m.verbs ?? {}, 'lesson')) ? st.failures.findLast((f) => f.task === id)?.because?.text : undefined);
const afterPass = (st, id, lessons) => { const why = taught(st, id); return `Repeat. ${why ? `Not finished yet. ${id} failed first, "${why}". Save that for the next agent, now: ${SAVE}. Then` : lessons ? `Learned something? ${SAVE}. Then` : 'Carry on:'} ${goOf(st)}`; };
/** A note may be left with no name, as the owner does; an agent is told, since nobody can ask "agent" about it. */
const afterNote = (line) => (normWho(line.who) === 'agent' ? 'Nobody is named on this note. Put --who <you> on every line you write.' : null);

/** New work that may start is read first; new work that is held back says why. */
function afterTask(st, t) {
  if (heldBy(st, t)) return nextFor(st, t.id);
  return shown(st, t) === 'ready' ? `Learn. ldgr brief ${t.id}, then ldgr start ${t.id} --who <you>` : null;
}
/** After a verdict: a fail asks why, and one that came with no words is asked for that sentence; a pass goes on. */
function afterVerdict(st, line, lessons) {
  const id = line.task;
  if (line.result !== 'fail') return afterPass(st, id, lessons);
  return `${sayWhy(id)}${line.text === `${id} fail` ? '\n      No reason came with this fail: put what you saw in that sentence.' : ''}`;
}

/** What to do after a line is written, in one sentence; null when the flow does not say. */
export function nextAfter(st, line) {
  const has = (verb) => st.on.some((m) => m.verbs && Object.hasOwn(m.verbs, verb));
  const go = goOf(st);
  for (const m of st.on) { const said = m.next?.(st, line); if (said) return said; }
  const id = line.task, t = id ? st.tasks[id] : null;
  const also = alsoOnStep(st);
  switch (line.kind) {
    case 'task': return afterTask(st, t);
    case 'start': return `Do. ${t.step < t.steps.length ? `Close each step (ldgr step ${id} ${t.step + 1} --who <you>${also}), then` : 'When it works,'} ldgr done ${id} --who <you> --evidence test:<file>${endings(st, id).slice(1).map(([when, type]) => `\n      ${when}: ${type}`).join('')}`;
    case 'block': return `Learn. Take other work: ${go}`;
    // A module may have something to ask for once, when the work is finished.
    case 'done': return `Grade. A different agent: ldgr verdict ${id} --result pass|fail --who <you> --evidence test:<file>${st.on.map((m) => m.used?.(st, line)).filter(Boolean).map((x) => `\n      ${x}`).join('')}`;
    case 'verdict': return afterVerdict(st, line, has('lesson'));
    case 'note': return afterNote(line);
    case 'postmortem': return afterWhy(st, line);
    case 'lesson': return `Learn. ${go}`;
    default: return null;
  }
}
