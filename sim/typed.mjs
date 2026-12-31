// The ldgr commands an agent typed in one session, read from the transcript Claude Code keeps: go and brief leave no line in the ledger, so
// nothing else knows of them. Each is { verb, task, command, refused, said, tokens, told }: `said`
// is LDGR's reason, where it refused; `tokens` how long its answer was, and `told` what that told.
//   node sim/typed.mjs <run folder>    for a run of before this was kept: writes typed.json beside its result, a list for each session in order
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** What an answer told, by the names its rows go by, so a person sees at a glance what the agent now knows. */
const ROWS = { goal: 'the goal', aim: 'the goal', accept: 'the rule to pass', steps: 'the steps', failed: 'what failed', because: 'why it failed', note: 'the last notes', 'hold to': 'a practice', lesson: 'a lesson', decided: 'a decision', 'built on': 'what it is built on', approach: 'the approach', touches: 'its files', asked: 'the question', grade: 'who did it', check: 'how to check' };
const HEADS = { Next: 'what to type', 'Open tasks': 'the open tasks', Foundation: 'the foundation', Goals: 'the goals', Goal: 'the goal', Wave: 'the wave', Waves: 'the waves', 'Needs the owner': 'what the owner owes', 'Active decisions': 'the decisions', Practices: 'the practices' };
export function toldBy(out) {
  const found = [];
  for (const l of out.split('\n')) { const row = /^([a-z]+(?: [a-z]+)?) {2,}\S/.exec(l)?.[1], head = /^([A-Z][a-z]+(?: [a-z]+)*)(?:$|:| {2,})/.exec(l)?.[1], x = ROWS[row] ?? ROWS[/^(built on|hold to) /.exec(l)?.[1]] ?? HEADS[head] ?? (/^ {2}in hand/.test(l) ? 'the work in hand' : null); if (x && !found.includes(x)) found.push(x); }
  return found;
}
/** An estimate, four letters to a token, as everywhere in the simulations. */
const tok = (s) => Math.ceil(s.length / 4);

const HOME = join(homedir(), '.claude/projects');
const linesOf = (file) => readFileSync(file, 'utf8').split('\n').flatMap((l) => { try { return l ? [JSON.parse(l)] : []; } catch { return []; } });
const partsOf = (l) => (Array.isArray(l.message?.content) ? l.message.content : []);

export function typedIn(lines) {
  const calls = new Map();
  for (const p of lines.flatMap(partsOf)) {
    const m = p.type === 'tool_use' && /(?:^|&& |; )node \.ledger\/ldgr\.mjs ([\s\S]*)$/.exec(p.input?.command ?? '');
    if (m && !calls.has(p.id)) calls.set(p.id, { verb: m[1].split(/\s/)[0], task: /^\S+\s+([A-Z]+\d+)\b/.exec(m[1])?.[1] ?? null, command: `ldgr ${m[1].trim()}`, refused: false });
    if (p.type !== 'tool_result' || !calls.has(p.tool_use_id)) continue;
    const text = typeof p.content === 'string' ? p.content : (p.content ?? []).map((x) => x.text ?? '').join('\n'), why = /^(?:refused|usage): (.*)$/m.exec(text)?.[1];
    Object.assign(calls.get(p.tool_use_id), { tokens: tok(text), told: toldBy(text) });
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
