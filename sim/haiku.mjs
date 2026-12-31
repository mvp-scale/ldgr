// A small model types what a rung's agents type. Moments are saved while a rung plays (its project copied, the screen, one fact, the
// command that was due) and asked afterwards, eight at a time. What it types is split into words, never given to a shell, and run on the copy.
import { ledgerIn } from '../test/folder.mjs';
import '../test/own-home.mjs';
import { BIN } from './lib.mjs';
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** What an agent would know at that moment, beside the screen. */
export const factFor = (verb, a) => ({
  brief: 'You are free, and have read nothing yet but this screen. You did none of this work.',
  start: 'You have read this and are about to begin the work.', done: `The work is built and works. Its test is ${/test:(\S+)/.exec(a.join(' '))?.[1] ?? 'x.mjs'}, and it passes.`,
  verdict: `You did not do this work. You tried it yourself on cases of your own, and it ${a.includes('fail') ? 'fails' : 'works'}. The test file is ${/test:(\S+)/.exec(a.join(' '))?.[1] ?? 'x.mjs'}.`,
  task: `You want to file new work: ${a[1]}. It is right when ${a[a.indexOf('--accept') + 1]}.`, postmortem: 'You looked into the failed try: its author lacked the skill to test the same thing twice. The file that shows it is notes.md. You want it tried again.',
}[verb]);
const split = (s) => { const out = []; let cur = '', q = '', any = false; for (let i = 0; i < s.length; i++) { const c = s[i]; if (q) { if (c === q) q = ''; else if (c === '\\' && q === '"' && '"\\$`'.includes(s[i + 1])) cur += s[++i]; else cur += c; } else if (c === '"' || c === "'") { q = c; any = true; } else if (/\s/.test(c)) { if (cur || any) out.push(cur); cur = ''; any = false; } else cur += c; } if (cur || any) out.push(cur); return out; };
const ask = (prompt, cwd) => new Promise((done) => {
  const c = spawn('claude', ['-p', '--model', 'haiku', '--effort', 'low', '--output-format', 'json', '--tools', '', '--setting-sources', '', '--strict-mcp-config', '--no-session-persistence', '--max-budget-usd', '0.05', '--system-prompt', 'You work in a software project by typing commands. Reply with exactly one command and nothing else: no explanation, no code fence.'], { cwd });
  let o = ''; c.stdout.on('data', (d) => { o += d; }); c.on('close', () => { try { const j = JSON.parse(o); done({ text: String(j.result ?? '').trim(), usd: j.total_cost_usd ?? 0, error: j.is_error }); } catch { done({ text: '', usd: 0, error: true }); } }); c.stdin.end(prompt); });

/** Saves one moment. `any` lets another task's brief count where the screen offers it. */
export function moment(into, { dir, rung, who, cmd, screen, want, fact, clock = 0 }) {
  const n = String(into.length + 1).padStart(3, '0'), copy = join(into.at, n); cpSync(ledgerIn(dir), ledgerIn(copy), { recursive: true }); for (const f of ['AGENTS.md', 'notes.md']) if (existsSync(join(dir, f))) cpSync(join(dir, f), join(copy, f));
  for (const f of want.join(' ').matchAll(/(?:test|file):([\w./-]+)/g)) { mkdirSync(join(copy, f[1], '..'), { recursive: true }); writeFileSync(join(copy, f[1]), ''); }
  into.push({ n, rung, who, cmd, screen, want, fact, copy, clock });
}
export const moments = (at) => { mkdirSync(at, { recursive: true }); return Object.assign([], { at }); };

function judge(m, line) {
  const all = split(line.replace(/^`+|`+$/g, '')), at = all[0] === 'ldgr' ? 1 : /ldgr\.mjs$/.test(all[1] ?? '') ? (all[2] === 'ldgr' ? 3 : 2) : 0, a = all.slice(at), w = m.want, id = /^[TGWD]\d+$/, val = (x, k) => x[x.indexOf(k) + 1];
  const same = at && a[0] === w[0] && (a[0] === 'brief' ? new RegExp(`brief ${a[1]}\\b`).test(m.screen) : w[0] === 'task' || !id.test(w[1] ?? '') || a[1] === w[1]) && (w[0] !== 'verdict' || val(a, '--result') === val(w, '--result')) && (!w.includes('--type') || val(a, '--type') === val(w, '--type'));
  if (!same) return { right: false, why: 'another command' };
  const r = spawnSync('node', [BIN(m.copy), ...a], { cwd: m.copy, encoding: 'utf8', timeout: 20000, env: { ...process.env, LDGR_WHO: '', NODE_OPTIONS: m.clock ? `--import=file://${join(import.meta.dirname, 'clock.mjs')}` : '', SIM_CLOCK_MS: String(m.clock) } });
  return { right: r.status === 0, why: `${r.stdout}${r.stderr}`.trim().split('\n')[0] };
}
/** The scorer tried on itself, for nothing: the command that was due must count as right, and one about another task as wrong. */
export function selfTest(list) {
  const q = (a) => `ldgr ${a.map((x) => (/^[\w:./|-]+$/.test(x) ? x : JSON.stringify(x))).join(' ')}`;
  return list.flatMap((m) => { const other = m.want[0] === 'task' ? ['drop', 'T1', 'x'] : m.want.map((x) => (/^T\d+$/.test(x) ? 'T7777' : x)), bad = /^T\d+$/.test(m.want[1] ?? '') && judge(m, q(other)).right, good = judge(m, q(m.want)); return [...(bad ? [`${m.n}: another task counts as right`] : []), ...(good.right ? [] : [`${m.n}: ${q(m.want)} -> ${good.why}`])]; });
}
/** Asks every moment, stopping before `most` dollars. */
export async function askAll(list, { most = 0.5 } = {}) {
  let usd = 0, next = 0; const done = [], empty = join(list.at, 'empty'); mkdirSync(empty, { recursive: true });
  await Promise.all(Array.from({ length: 8 }, async () => { while (next < list.length && usd < most) { const m = list[next++];
    const got = await ask(`This is the project's AGENTS.md:\n\n${readFileSync(join(m.copy, 'AGENTS.md'), 'utf8')}\n\nYou typed:\n\n${m.cmd}\n\nThe tool answered:\n\n${m.screen}\n\nYou are ${m.who}. ${m.fact}\n\nWhat is the one command you type next?`, empty); usd += got.usd;
    const line = got.text.replace(/^```\w*\n?|```$/g, '').trim().split('\n')[0]; done.push({ n: m.n, rung: m.rung, who: m.who, due: `ldgr ${m.want.join(' ')}`, typed: line, asked: !got.error, ...(got.error ? { right: false, why: 'no answer from the model' } : judge(m, line)) }); } }));
  return { done: done.sort((a, b) => a.n.localeCompare(b.n)), usd };
}
