// The ldgr commands an agent typed in one session, read from the transcript Claude Code keeps: go and brief leave no line in the ledger, so
// nothing else knows of them. Each is { verb, task, command, refused, said, tokens, told }: `said`
// is LDGR's reason, where it refused; `tokens` how long its answer was, and `told` what that told;
// `load` is how much of each layer of the memory it loaded.
//   node sim/typed.mjs <run folder>    for a run of before this was kept: writes typed.json beside its result, a list for each session in order
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** What an answer told, by the names its rows go by, so a person sees at a glance what the agent now knows. */
const ROWS = { goal: 'the goal', aim: 'the goal', accept: 'the rule to pass', steps: 'the steps', failed: 'what failed', because: 'why it failed', note: 'the last notes', 'hold to': 'a practice', lesson: 'a lesson', for: 'why it exists', world: 'its world', decided: 'a decision', 'built on': 'what it is built on', approach: 'the approach', touches: 'its files', asked: 'the question', grade: 'who did it', check: 'how to check' };
const HEADS = { Next: 'what to type', 'Open tasks': 'the open tasks', Foundation: 'the foundation', Goals: 'the goals', Goal: 'the goal', Wave: 'the wave', Waves: 'the waves', 'Needs the owner': 'what the owner owes', 'Active decisions': 'the decisions', Practices: 'the practices' };
export function toldBy(out) {
  const found = [];
  for (const l of out.split('\n')) { const row = /^([a-z]+(?: [a-z]+)?) {2,}\S/.exec(l)?.[1], head = /^([A-Z][a-z]+(?: [a-z]+)*)(?:$|:| {2,})/.exec(l)?.[1], x = ROWS[row] ?? ROWS[/^(built on|hold to) /.exec(l)?.[1]] ?? HEADS[head] ?? (/^ {2}in hand/.test(l) ? 'the work in hand' : null); if (x && !found.includes(x)) found.push(x); }
  return found;
}
/** How much of each layer of the memory an answer loads, by the marks it leaves: full; focus, the part this round needs; or link, only the
 *  command to get it. The most that fits comes first. What the agent has loaded since it was cleared is the Session, and is counted in tokens. */
export const LAYERS = ['Foundation', 'Wave', 'Task', 'Lessons'], LEVELS = ['none', 'link', 'focus', 'full'];
const MARKS = {
  Foundation: [['full', /^Foundation(?:$|:)/m], ['focus', /^(?:for|world|built on|aim|phase) |^Goals?(?:$| {3})|· moves G\d/m], ['link', /ldgr foundation/]],
  Wave: [['full', /^Waves$/m], ['focus', /^goal {5}\S|^Wave {3}W\d/m], ['link', /\bwave W\d|ldgr (?:go|brief) W\d/]],
  Task: [['full', /^accept {3}/m], ['focus', /^ {2}in hand/m], ['link', /ldgr (?:brief|verdict|answer|start|done|step) T\d|^ {2}(?:\S+ {2})?T\d+ |ldgr task /m]],
  Lessons: [['focus', /^lesson {3}/m], ['link', /^Lesson patterns|ldgr lessons/m]],
};
export const loadOf = (out) => Object.fromEntries(LAYERS.map((x) => [x, MARKS[x].find(([, mark]) => mark.test(out))?.[0] ?? 'none']));
/** The most of each layer that these answers have loaded together. */
export const mostOf = (loads) => Object.fromEntries(LAYERS.map((x) => [x, LEVELS[Math.max(0, ...loads.map((l) => LEVELS.indexOf(l?.[x] ?? 'none')))]]));
/** What each role must have loaded before it acts. More is no fault. */
export const DUE = {
  planner: { Foundation: 'full', Wave: 'full', Task: 'link' }, researcher: { Foundation: 'focus', Wave: 'focus', Task: 'full' }, worker: { Foundation: 'focus', Wave: 'focus', Task: 'full' },
  grader: { Task: 'full' }, captain: { Foundation: 'link', Wave: 'focus', Task: 'link' },
};
/** An estimate, four letters to a token, as everywhere in the simulations. */
const tok = (s) => Math.ceil(s.length / 4);

const HOME = join(homedir(), '.claude/projects');
const linesOf = (file) => readFileSync(file, 'utf8').split('\n').flatMap((l) => { try { return l ? [JSON.parse(l)] : []; } catch { return []; } });
const partsOf = (l) => (Array.isArray(l.message?.content) ? l.message.content : []);

export function typedIn(lines) {
  const calls = new Map();
  for (const p of lines.flatMap(partsOf)) {
    const m = p.type === 'tool_use' && /(?:^|&& |; )node (?:"[^"]*ldgr\.mjs"|'[^']*ldgr\.mjs'|\S*ldgr\.mjs) ([\s\S]*)$/.exec(p.input?.command ?? '');
    if (m && !calls.has(p.id)) calls.set(p.id, { verb: m[1].split(/\s/)[0], task: /^\S+\s+([A-Z]+\d+)\b/.exec(m[1])?.[1] ?? null, command: `ldgr ${m[1].trim()}`, refused: false });
    if (p.type !== 'tool_result' || !calls.has(p.tool_use_id)) continue;
    const text = typeof p.content === 'string' ? p.content : (p.content ?? []).map((x) => x.text ?? '').join('\n'), why = /^(?:refused|usage): (.*)$/m.exec(text)?.[1];
    Object.assign(calls.get(p.tool_use_id), { tokens: tok(text), told: toldBy(text), load: loadOf(text) });
    if (p.is_error || why) Object.assign(calls.get(p.tool_use_id), { refused: true, said: why ?? '' });
  }
  return [...calls.values()];
}
/** By the session's own id; null where no transcript is found. */
export function typedOf(id, home = HOME) {
  const file = existsSync(home) && readdirSync(home).map((d) => join(home, d, `${id}.jsonl`)).find(existsSync);
  return file ? typedIn(linesOf(file)) : null;
}

if (import.meta.filename === process.argv[1]) {
  const dir = process.argv[2], ids = readdirSync(dir).filter((f) => /^run-1-session-\d+\.json$/.test(f)).flatMap((f) => { try { return [JSON.parse(readFileSync(join(dir, f), 'utf8')).session_id]; } catch { return []; } });
  const home = readdirSync(HOME).find((d) => existsSync(join(HOME, d, `${ids[0]}.jsonl`))); if (!home) throw new Error('no transcript of this run is left');
  // One that was cut off never said its id, so the sessions are taken in the order they began.
  const all = readdirSync(join(HOME, home)).filter((f) => f.endsWith('.jsonl')).map((f) => linesOf(join(HOME, home, f))).sort((a, b) => a.find((l) => l.timestamp).timestamp.localeCompare(b.find((l) => l.timestamp).timestamp));
  writeFileSync(join(dir, 'typed.json'), `${JSON.stringify(all.map(typedIn), null, 1)}\n`); console.log(all.map((l) => typedIn(l).map((c) => c.verb + (c.refused ? '!' : '')).join(' ')).join('\n'));
}
