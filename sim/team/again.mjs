// Works a finished run out again from what Claude Code kept: node sim/team/again.mjs <run folder>. Free.
import { readFileSync, readdirSync } from 'node:fs'; import { homedir } from 'node:os'; import { join } from 'node:path';
const dir = process.argv[2], base = join(homedir(), '.claude/projects'), read = (f) => readFileSync(f, 'utf8').split('\n').flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
for (const arm of ['solo', 'captain']) {
  const j = JSON.parse(readFileSync(join(dir, `${arm}.json`), 'utf8')), home = join(base, readdirSync(base).find((d) => { try { return readdirSync(join(base, d)).includes(`${j.session_id}.jsonl`); } catch { return false; } }));
  const m = Object.values(j.modelUsage), sum = (k) => m.reduce((n, x) => n + x[k], 0), main = read(join(home, `${j.session_id}.jsonl`)), ids = new Set(main.map((l) => l.message?.id).filter(Boolean));
  console.log(`${arm}: $${j.total_cost_usd.toFixed(4)} ${Math.round(j.duration_ms / 1000)}s | fresh ${sum('inputTokens')} written ${sum('cacheCreationInputTokens')} cached ${sum('cacheReadInputTokens')} output ${sum('outputTokens')} | models ${Object.keys(j.modelUsage).join(', ')}`);
  let files = []; try { files = readdirSync(join(home, j.session_id, 'subagents')).filter((f) => f.endsWith('.jsonl')); } catch { /* none */ }
  for (const f of files) { const own = read(join(home, j.session_id, 'subagents', f)).filter((l) => l.message?.usage && !ids.has(l.message.id)), u = own[0]?.message.usage; const reads = new Set(own.flatMap((l) => (Array.isArray(l.message.content) ? l.message.content : []).filter((c) => c.name === 'Read').map((c) => c.input.file_path.split('/').slice(-2).join('/')))); console.log(`  fork: turns ${new Set(own.map((l) => l.message.id)).size}, first turn cached ${u?.cache_read_input_tokens} written ${u?.cache_creation_input_tokens}, read ${[...reads].join(' ') || 'nothing'}`); }
}
