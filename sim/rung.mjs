// What every rung of the ladder is built from: a project in memory, agents that type only what LDGR printed, the checks each rung must
// hold, and a results folder. See rung-1.mjs for the smallest use.
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { factFor, moment, moments } from './haiku.mjs';
import { BIN, HERE, KIT, TOOL, exec, keep, linesOf, newSession, parseGo, plainOf, sentencesOf, tok, useLdgr, words } from './lib.mjs';

const arg = (n, or) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? or : process.argv[i + 1]; };

export function rung(n, title) {
  useLdgr(arg('ldgr', KIT), process.argv.includes('--source'));
  const DIR = `${arg('in', '/dev/shm')}/ldgr-rung-${n}`, SIDE = `${DIR}-side`, name = arg('name', ''), at = Date.now();
  const OUT = join(HERE, 'runs', `rung-${n}-${new Date().toISOString().slice(0, 10)}${name ? `-${name}` : ''}`);
  if (existsSync(OUT)) throw new Error(`${OUT} is there already: give this run a --name`);
  for (const d of [DIR, SIDE]) rmSync(d, { recursive: true, force: true });      // only this rung's own folders
  mkdirSync(DIR);
  const calls = [], checks = [], sessions = {}; let n_ = 0, sent = [-1, []];
  const env = { ...process.env, NODE_OPTIONS: '' };
  const quote = (a) => a.map((x) => (/[\s<>|]/.test(x) ? `"${x}"` : x)).join(' ');
  const sentences = () => { const l = linesOf(DIR); if (l.length !== sent[0]) sent = [l.length, sentencesOf(l)]; return sent[1]; };
  // With --moments <folder> every so many moves are saved for a small model to answer (rung-8.mjs).
  const saved = arg('moments', '') ? moments(join(arg('moments', ''), `rung-${n}`)) : null, every = Number(arg('every', 1)); let due = 0, last = {};
  // Only a fair question is saved: the screen it was read from offers this very command, and it is that screen's turn (a task is begun after
  // its brief, not after it was filed).
  const AFTER = { brief: ['go', 'task'], start: ['brief'], done: ['start', 'step'], verdict: ['brief', 'go'], task: ['go'], postmortem: ['go', 'brief'] };
  const save = (who, a) => { const p = last[who], id = /^T\d+$/.test(a[1] ?? '') && a[0] !== 'task' ? ` ${a[1]}` : ''; if (!saved || !p || !AFTER[a[0]]?.includes(p.verb) || !new RegExp(`ldgr ${a[0]}${id}\\b`).test(p.out) || due++ % every) return; moment(saved, { dir: DIR, rung: n, who, cmd: p.cmd, screen: p.out, want: a, fact: factFor(a[0], a), clock: T.clock }); };
  const T = {
    DIR, SIDE, calls, checks,
    /** How far on the project's clock is, in ms: a pause is played by moving it. */
    clock: 0,
    put(f, text) { mkdirSync(dirname(join(DIR, f)), { recursive: true }); writeFileSync(join(DIR, f), text); },
    /** Starts the project with this LDGR, or with an older one. */
    init(tool = TOOL) { const r = exec(tool, ['init', '--project', DIR, '--yes'], { cwd: DIR }); if (!r.ok) throw new Error(r.out); return r.out; },
    check(what, ok, seen = '') { checks.push({ what, ok: Boolean(ok), seen }); },
    /** One agent's memory. `fresh` clears it. */
    who(id, fresh) { return (sessions[id] = !fresh && sessions[id] ? sessions[id] : newSession(id, ++n_)); },
    /** One command by one agent, counted; a refusal ends the run, unless it is what is looked for. */
    type(who, a, { mayFail } = {}) {
      save(who, a); const r = exec(BIN(DIR), a, { cwd: DIR, clock: T.clock }); last[who] = { verb: a[0], cmd: `ldgr ${quote(a)}`, out: r.out };
      keep(calls, { n: calls.length + 1, who, verb: a[0], cmd: `ldgr ${quote(a)}`, ok: r.ok, ms: Math.round(r.ms), out: r.out }, T.who(who), sentences());
      if (!r.ok && !mayFail) throw new Error(`refused: ${quote(a)}\n${r.out}`);
      return r.out;
    },
    /** Types the first line LDGR printed that begins with these words, its blanks filled. A line that is not there is a fault. */
    follow(who, printed, start, fill = {}, more = []) {
      const line = new RegExp(`ldgr ${start}(?![\\w-])[^\\n]*`).exec(plainOf(printed))?.[0];
      if (!line) throw new Error(`${who} was not shown ldgr ${start} in:\n${printed}`);
      let c = line.replace(/, then .*/, '').replaceAll('<you>', who); for (const [a, b] of Object.entries(fill)) c = c.replace(a, () => b);
      if (/<[^>]+>|pass\|fail/.test(c)) throw new Error(`blanks left in: ${c}`);
      const from = calls.findLast((x) => x.out === printed && x.who === who); last[who] = from ? { verb: from.verb, cmd: from.cmd, out: printed } : null;
      return T.type(who, [...words(c).slice(1), ...more]);
    },
    /** The script's own look, counted for nobody. */
    look: (a, dir = DIR, o = {}) => exec(BIN(dir), a, { cwd: dir, clock: T.clock, ...o }),
    /** The same on a copy, so that nothing of the project changes. */
    tryOn(f) { rmSync(SIDE, { recursive: true, force: true }); cpSync(DIR, SIDE, { recursive: true }); return f((...a) => T.look(a, SIDE)); },
    /** An agent with no memory types go under its own name: is the line it needs there? */
    arrive(who, when, re) {
      const out = T.look(['go', '--who', who]).out, hit = parseGo(out).find((x) => re.test(x.cmd));
      T.check(`cleared, ${when}: ${who} goes on from go alone`, hit, hit ? hit.cmd : out.replaceAll('\n', ' / ').slice(0, 300));
      T.check(`cleared, ${when}: ${who}'s screen within 250`, tok(out) <= 250, tok(out));
    },
    run: (args) => { const r = spawnSync('node', args, { cwd: DIR, encoding: 'utf8', env }); return { ok: r.status === 0, out: `${r.stdout}${r.stderr}`.trim() }; },
    view: () => JSON.parse(T.look(['view']).stdout),
    /** What every rung must hold, whatever its project. */
    holds({ owned = false } = {}) {
      const v = T.view(), lines = linesOf(DIR), lead = T.look(['go']).out, plan = T.look(['go', 'all']).out;
      const replay = T.look(['check']); T.check('the ledger replays', replay.ok, replay.out.split('\n')[0]);
      const filed = lines.filter((l) => l.kind === 'task').length; T.check('no work lost: every task filed is there', v.tasks.length === filed, `${v.tasks.length} of ${filed}`);
      const by = {}, own = []; for (const l of lines) if (l.kind === 'start' || l.kind === 'done') (by[l.task] ??= new Set()).add(l.who); else if (l.kind === 'verdict' && by[l.task]?.has(l.who)) own.push(l.id);
      T.check('nobody passed work of their own', !own.length, own.join(', ') || `${lines.filter((l) => l.kind === 'verdict').length} grades`);
      if (!owned) T.check('nothing is signed for the owner', !lines.some((l) => l.sig || l.kind === 'key'), 'no key, no signature');
      T.check("the lead's screen within 400", tok(lead) <= 400, tok(lead)); T.check("the planner's screen within 1,200", tok(plan) <= 1200, tok(plan));
const zero = /.*(?:(?:^|\s)\$?0(?:\.0+)? (?:tokens|minutes|min)\b(?! ago)|\$0\b).*/m.exec(`${lead}\n${plan}`.replace(/last word 0 min/g, ''))?.[0]; T.check('what is unknown is not shown as 0', !zero, zero?.trim() ?? 'on go and go all');
      return { v, lines, lead, plan };
    },
    read: (of = () => true) => calls.filter(of).reduce((s, c) => s + tok(c.out), 0),
    /** Writes the results and says how it went; exits 1 when a check fails. */
    end(head, body = [], extra = {}) {
      const bad = checks.filter((c) => !c.ok), cell = (s) => String(s).replaceAll('|', '\\|').replaceAll('\n', ' ');
      const page = [`# Rung ${n}: ${title}`, '', head, '', `**${checks.length - bad.length} of ${checks.length} checks hold.** ${calls.length} commands, ${Math.round((Date.now() - at) / 1000)} s.`, '', ...body, '',
        '| Check | Holds | Seen |', '|---|---|---|', ...checks.map((c) => `| ${cell(c.what)} | ${c.ok ? 'yes' : '**no**'} | ${cell(c.seen)} |`), ''].join('\n');
      mkdirSync(OUT, { recursive: true }); cpSync(DIR, join(OUT, 'kept'), { recursive: true });
      writeFileSync(join(OUT, 'RESULT.md'), page); writeFileSync(join(OUT, 'results.json'), JSON.stringify({ rung: String(n), title, at: new Date(at).toISOString(), name, in: arg('in', '/dev/shm'), seconds: Math.round((Date.now() - at) / 1000), usd: 0, checks, ...extra }, null, 1));
      writeFileSync(join(OUT, 'calls.jsonl'), calls.map((c) => JSON.stringify(c)).join('\n'));
      if (saved) writeFileSync(join(saved.at, 'moments.json'), JSON.stringify(saved));
      console.log(`${page}\nkept in ${OUT}`); process.exitCode = bad.length ? 1 : 0;
    },
  };
  return T;
}
