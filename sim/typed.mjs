// The ldgr commands an agent typed in one session, read from the transcript Claude Code keeps: go and brief leave no line in the ledger, so
// nothing else knows of them. Each is { verb, task, command, refused, said }: `said` is LDGR's reason, where it refused.
//   node sim/typed.mjs <run folder>    for a run of before this was kept: writes typed.json beside its result, a list for each session in order
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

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
