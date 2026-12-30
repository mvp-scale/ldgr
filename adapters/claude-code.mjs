// Claude Code, told in its own words. An adapter says which hooks to install, reads what a hook was given, counts what a session used
// from its transcript, and words the reply. It writes nothing: the command and output it passes on are read and dropped by the caller.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';

const KINDS = { PreToolUse: 'before', PostToolUse: 'after', PostToolUseFailure: 'failed', SubagentStop: 'helper-ended', Stop: 'idle', SessionEnd: 'ended' };
const text = (x) => (typeof x === 'string' && x ? x : null);
/** The tools that change one file, each with the field of its input that names it. */
const CHANGES = new Map([['Edit', 'file_path'], ['Write', 'file_path'], ['NotebookEdit', 'notebook_path']]);
/** The file a finished tool call changed, by its whole path. Another tool, or an input of another shape, names none. */
function changedFile(kind, input) {
  const field = kind === 'after' ? CHANGES.get(input.tool_name) : undefined;
  const path = field ? text(input.tool_input?.[field]) : null;
  return path && isAbsolute(path) ? path : null;
}

/** What each message of a transcript used. It is written one line per part of a message, so the last line of a message counts. */
function read(file, into) {
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line.includes('"usage"')) continue;
    try { const { message: m } = JSON.parse(line); if (m?.id && m.usage) into.set(m.id, m); } catch { /* a line still being written */ }
  }
}

/** The kinds of token, each with the field it is in. A message that lacks one makes that count unknown for all of them. */
const KINDS_OF_TOKEN = { fresh: 'input_tokens', written: 'cache_creation_input_tokens', cached: 'cache_read_input_tokens', output: 'output_tokens' };
function byKind(all) {
  const fields = Object.entries(KINDS_OF_TOKEN);
  if (!all.every(({ usage: u }) => fields.every(([, f]) => Number.isInteger(u[f])))) return null;
  return Object.fromEntries(fields.map(([kind, f]) => [kind, all.reduce((n, { usage: u }) => n + u[f], 0)]));
}

export default {
  id: 'claude-code',
  /** The longest one command of Claude Code may take. */
  callMs: 600000,
  hooks: () => [{ event: 'PreToolUse', matcher: 'Bash' }, ...['PostToolUse', 'PostToolUseFailure', 'SubagentStop', 'Stop', 'SessionEnd'].map((event) => ({ event }))],
  read(input, env = {}) {
    const kind = KINDS[input?.hook_event_name], session = text(input?.session_id);
    // A tool the user stopped did not fail.
    if (!kind || !session || input.is_interrupt) return null;
    const pid = Number(env.CLAUDE_PID), out = input.tool_response;
    return { kind, event: input.hook_event_name, session, helper: text(input.agent_id), pid: Number.isInteger(pid) && pid > 1 ? pid : null,
      command: text(input.tool_input?.command) ?? `${input.tool_name ?? ''} ${JSON.stringify(input.tool_input ?? null)}`,
      failed: kind === 'failed' ? String(input.error ?? '').split('\n')[0] : null, output: text(out) ?? text(out?.stdout) ?? '', changed: changedFile(kind, input) };
  },
  /**
   * Turns, tokens, their four kinds and model so far: a helper's own transcript, or the session's with those of its helpers that are not told apart
   * (`skip`). The transcript's format is the program's own and may change, so anything unreadable is null, which reads as unknown.
   */
  usage(input, { helper = null, skip = [] } = {}) {
    try {
      const helpers = join(dirname(input.transcript_path), input.session_id, 'subagents'), of = (id) => join(helpers, `agent-${id}.jsonl`);
      const files = helper ? [of(helper)] : [input.transcript_path, ...(existsSync(helpers) ? readdirSync(helpers).filter((f) => f.endsWith('.jsonl') && !skip.some((id) => f === `agent-${id}.jsonl`)).map((f) => join(helpers, f)) : [])];
      const messages = new Map();
      for (const f of files) read(f, messages);
      const all = [...messages.values()];
      const tokens = all.reduce((n, { usage: u }) => n + (u.input_tokens ?? 0) + (u.output_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0), 0);
      // The price is told only when every message was billed the same way.
      const prices = new Set(all.map(({ usage: u }) => (u.service_tier === 'batch' ? 'batch' : ['standard', 'priority'].includes(u.service_tier) ? 'realtime' : null)));
      return { turns: all.length, tokens, counts: byKind(all), model: all.map((m) => m.model).filter((m) => m && !m.startsWith('<')).at(-1) ?? null, price: prices.size === 1 ? [...prices][0] : null };
    } catch { return null; }
  },
  /** `say` is put where the agent reads it; `timeoutMs` gives a command about to run the time it needs, and decides no permission. */
  reply(event, { say, timeoutMs, input }) {
    if (say) return { hookSpecificOutput: { hookEventName: event, additionalContext: say } };
    if (timeoutMs) return { hookSpecificOutput: { hookEventName: event, updatedInput: { ...input.tool_input, timeout: timeoutMs } } };
    return null;
  },
};
