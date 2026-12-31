// Scripted agents finish five made-up projects knowing NO command: each types `go`, matches the words before the colon to what is true for it, and
// types what follows. OLD is the older build that one of the projects starts on. With CLEAR set, an agent is cleared after every command: it
// knows its name and what the screens print, and before it acts on a task it reads that task's brief (test/clear.test.mjs).
import { ledgerIn, programIn } from '../folder.mjs';
import '../own-home.mjs';
import { spawn, spawnSync } from 'node:child_process'; import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'; import { dirname, join, resolve } from 'node:path';
import { asOwner } from './owner.mjs'; import { tmpdir } from 'node:os';
import P from './projects.mjs';
const [, , toolArg, only = '', keepFlag, keepDir] = process.argv, tool = resolve(toolArg), root = keepFlag === '--keep' ? resolve(keepDir) : mkdtempSync(join(tmpdir(), 'ldgr-four-')), env = { ...process.env, LDGR_WHO: '' };
/** A typed line as words, quotes understood. Nothing the model writes ever reaches a shell. */
const split = (s) => { const out = []; let cur = '', q = '', any = false; for (let i = 0; i < s.length; i++) { const c = s[i]; if (q) { if (c === q) q = ''; else if (c === '\\' && q === '"' && '"\\$`'.includes(s[i + 1])) cur += s[++i]; else cur += c; } else if (c === '"' || c === "'") { q = c; any = true; } else if (/\s/.test(c)) { if (cur || any) out.push(cur); cur = ''; any = false; } else cur += c; } if (cur || any) out.push(cur); return out; };
const ask = (prompt) => new Promise((ok, no) => { const cwd = join(root, 'empty'); mkdirSync(cwd, { recursive: true });
  const c = spawn('claude', ['-p', '--model', process.env.MODEL ?? 'haiku', '--effort', 'low', '--output-format', 'json', '--tools', '', '--setting-sources', '', '--strict-mcp-config', '--no-session-persistence', '--max-budget-usd', '0.05', '--system-prompt', 'You work in a software project by typing commands. Reply with exactly one command and nothing else: no explanation, no code fence.'], { cwd, env });
  let o = ''; c.stdout.on('data', (d) => { o += d; }); c.on('close', () => { try { const j = JSON.parse(o); if (j.is_error) no(new Error(j.result)); else ok({ text: String(j.result).trim(), usd: j.total_cost_usd ?? 0 }); } catch (e) { no(e); } }); c.stdin.end(prompt); });
/** The line without the words that only say how long a part may be. */
const plainOf = (s) => s.replace(/, (?:max \d+|\d+-\d+) words/g, '');
const words = (s) => [...s.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]);
const CLEARED = Boolean(process.env.CLEAR), tokens = (s) => Math.ceil(s.length / 4);
/** The commands a screen lists under `Next`, each with the words that say when it fits, and the task it is about. */
const listed = (go) => (go.split(/^Next\n/m)[1] ?? '').split('\n').map((l) => /^ {2}(.*?): (.*)$/.exec(l)).filter(Boolean).map(([, when, cmd]) => ({ when, cmd, id: /\bT\d+\b/.exec(when)?.[0] ?? /\bT\d+\b/.exec(cmd)?.[0] }));
/** All a cleared agent knows of its own: what this screen says is in its hand, or was asked by it. Whether a failed try was its own it cannot know, so it takes any it is offered. */
const recall = (go) => ({ hold: /^(T\d+) [^\n]*\n {2}in hand\b/m.exec(go)?.[1] ?? null, worked: new Set((/^Yours, asked\n((?: {2}.*\n?)+)/m.exec(go)?.[1] ?? '').match(/^ {2}T\d+/gm)?.map((x) => x.trim())), read: new Set(), tried: { has: () => true, add: () => {} } });
async function play(p) {
  const dir = join(root, p.name), log = [], found = [], stages = [], tries = {}; let calls = 0, seen = 0;
  const put = (f, text) => { const at = join(dir, f); mkdirSync(dirname(at), { recursive: true }); writeFileSync(at, text); };
  const node = (f) => { const r = spawnSync('node', [join(dir, f)], { cwd: dir, encoding: 'utf8' }); return { ok: r.status === 0, why: /Error: (.*)/.exec(r.stderr)?.[1] ?? '' }; };
  // What one agent reads after a clear: its screen, and the briefs it opens.
  const read = { turns: 0, go: 0, brief: 0, briefs: 0, longest: '' }; let opened = [], stage = 0;
  const ldgr = (...a) => { const r = spawnSync('node', [programIn(dir, tool), ...a], { cwd: dir, encoding: 'utf8', env }); calls++; const out = (r.stdout + r.stderr).trim(); return { ok: r.status === 0, out }; };
  const OLD = resolve(process.env.OLD ?? '.');
  mkdirSync(dir, { recursive: true }); const made = spawnSync('node', [p.old ? OLD : tool, 'init', '--project', dir, '--yes'], { encoding: 'utf8', env }); if (made.status) throw new Error(made.stdout + made.stderr);
  put('package.json', '{ "type": "module" }\n'); put('notes.md', `# ${p.name}\n${p.about}\n`); for (const [f, x] of Object.entries(p.files ?? {})) put(f, x);
  const write = (id, k) => { const w = p.work[id]; tries[id] = k; for (const [f, x] of Object.entries(w.tries[Math.min(k, w.tries.length - 1)])) put(f, x); put(`test/${id}.test.mjs`, w.own); const r = node(`test/${id}.test.mjs`); if (!r.ok) throw new Error(`${p.id} ${id} try ${k}: its own test fails: ${r.why}`); };
  const check = (id) => { put(`test/${id}.check.mjs`, p.work[id].check); return node(`test/${id}.check.mjs`); };
  for (const s of p.setup) {
    if (typeof s === 'string') { const [, what, id, k] = /<(work|check) (T\d+) ?(\d*)>/.exec(s); if (what === 'work') write(id, Number(k)); else check(id); continue; }
    const [who, ...a] = s, r = ldgr(...a, '--who', who); if (!r.ok) throw new Error(`${p.id} setup: ${a.join(' ')}\n${r.out}`);
  }
  const lines = () => readFileSync(join(ledgerIn(dir), 'ledger.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  let upgraded = null;
  if (p.old) {
    // An older project moves only onto an installed program, so its owner installs first, into a home of this run's own.
    const owner = { ...env, LDGR_HOME: join(root, `${p.name}-home`) }, got = spawnSync('node', [tool, 'install'], { cwd: root, encoding: 'utf8', env: owner });
    if (got.status) throw new Error(got.stdout + got.stderr);
    const before = JSON.parse(ldgr('view').out), r = spawnSync('node', [tool, 'upgrade', '--project', dir], { encoding: 'utf8', env: owner }), after = JSON.parse(ldgr('view').out), chk = ldgr('check');
    // One reading has changed: work its wave holds back was `ready` in older versions and is `waiting` now, as `go` says it. Nothing else may differ.
    const heldNow = new Set(after.tasks.filter((x) => x.status === 'waiting' && x.needs.every((n) => ['Passed', 'Dropped'].includes(n.label))).map((x) => x.id));
    const read = (x) => (x.status === 'ready' && heldNow.has(x.id) ? 'waiting' : x.status);
    const shape = (v) => JSON.stringify([v.tasks.map((x) => [x.id, read(x)]), v.decisions.map((x) => [x.id, x.text]), v.waves.map((x) => [x.id, x.status])]);
    upgraded = { ok: r.status === 0 && chk.ok && shape(before) === shape(after), said: (r.stdout + r.stderr).trim(), check: chk.out };
  }
  const start = { lines: lines().length, go: ldgr('go').out };
  // What is true for one agent, as it would know it: what it is holding, what it has read, what it has checked.
  const mind = Object.fromEntries(p.team.map((n) => [n, { hold: null, read: new Set(), checked: {}, worked: new Set(), tried: new Set() }])); const answered = new Set(), told = new Set();
  // The owner's side, and what the script has seen of the stack.
  const facts = p.facts ?? {}, seenGo = [], extra = { asked: new Set(), yesShown: 0, second: null, swapped: null, swapBrief: null, swapAttention: null, late: false, waited: [], briefs: {} };
  const isRecon = (id) => lines().some((l) => l.kind === 'task' && l.task === id && l.recon);
  const view = () => JSON.parse(ldgr('view').out);
  for (const l of lines()) { const m = mind[l.who] ?? { worked: new Set(), tried: new Set() }; if (!l.task) continue; if (l.kind === 'start') { m.hold = l.task; m.worked.add(l.task); m.tried.add(l.task); } if (l.kind === 'verdict') for (const o of Object.values(mind)) o.worked.delete(l.task); if (['done', 'block'].includes(l.kind)) m.hold = null; }
  const haiku = { asked: 0, first: 0, second: 0, never: 0, wrongWritten: 0, usd: 0, slips: [] };
  const type = async (who, text, fill = {}, fact = '', screen = '') => {
    if (process.env.BRAIN) await think(who, text, fill, fact, screen); let c = plainOf(text).replaceAll('<you>', who); for (const [a, b] of Object.entries(fill)) c = c.replace(a, b); const a = words(c).slice(1), r = ldgr(...a); if (a[0] === 'brief') opened.push(r.out); log.push(`${who}: ${c}${r.ok ? '' : `   -> ${r.out.split('\n')[0]}`}`); if (!r.ok) found.push(`${who} typed what the ledger printed and was refused: ${c} -> ${r.out.replace(/\n/g, ' ')}`); return r; };
  // What only the owner may do is never offered to an agent: the owner types it at their own terminal, and signs.
  const owner = (...a) => { const r = asOwner(dir, [...a, '--evidence', 'file:notes.md', '--who', 'pam'], tool); calls++; log.push(`pam, at their terminal: ldgr ${a.join(' ')}${r.ok ? '' : `   -> ${r.out.split('\n')[0]}`}`); if (!r.ok) found.push(`the owner was refused: ${a.join(' ')} -> ${r.out.replace(/\n/g, ' ')}`); return r; };
  // The model reads the screen and one fact, and types. What it types is tried on a copy and compared with the move that is due.
  // It gets one more try, with the tool's answer in front of it. Copies are left in the working folder; nothing is removed.
  const think = async (who, text, fill, fact, screen) => {
    let want = plainOf(text).replaceAll('<you>', who); for (const [a, b] of Object.entries(fill)) want = want.replace(a, b); const w = words(want).slice(1);
    const after = (a, name) => a[a.indexOf(name) + 1];
    const offered = (id) => fact.startsWith('You are free') && screen.includes(`You take ${id}: ldgr brief ${id}`);
    const same = (a) => (a[0] === 'brief' && w[0] === 'brief' && offered(a[1])) || a[0] === w[0] && (!/^[TG]\d+$/.test(w[1] ?? '') || a[1] === w[1]) && (w[0] !== 'verdict' || after(a, '--result') === after(w, '--result')) && (w[0] !== 'goal' || a.includes('--now') === w.includes('--now')) && (w[0] !== 'decision' || ['--lock', '--pick', '--area', '--approves', '--supersedes', '--from'].every((f) => (w.includes(f) ? after(a, f)?.toLowerCase() === after(w, f).toLowerCase() : !a.includes(f))))
      && (w[0] !== 'goal' || after(a, '--from') === after(w, '--from')) && (w[0] !== 'practice' || (after(a, '--area') === after(w, '--area') && after(a, '--from') === after(w, '--from'))) && (w[0] !== 'task' || !w.includes('--recon') || (after(a, '--recon') === after(w, '--recon') && after(a, '--wave') === after(w, '--wave'))) && (w[0] !== 'step' || a[2] === w[2]);
    haiku.asked++; let more = '';
    for (const k of ['first', 'second']) {
      const got = await ask(`This is the project's AGENTS.md:\n\n${readFileSync(join(dir, 'AGENTS.md'), 'utf8')}\n\n${screen}${more}\n\nYou are ${who}. ${fact}\n\nWhat is the one command you type next?`); haiku.usd += got.usd;
      const line = got.text.replace(/^```\w*\n?|```$/g, '').trim().split('\n')[0], all = split(line), at = all[0] === 'ldgr' ? 1 : /ldgr\.mjs$/.test(all[1] ?? '') ? 2 : 0, a = all.slice(at + (at && all[at] === 'ldgr' ? 1 : 0));
      const copy = join(root, `try-${p.id}-${haiku.asked}-${k}`); cpSync(dir, copy, { recursive: true }); const was = readFileSync(join(ledgerIn(copy), 'ledger.jsonl'), 'utf8');
      const res = at ? spawnSync('node', [programIn(copy, tool), ...a], { cwd: copy, encoding: 'utf8', env, timeout: 20000 }) : { status: 127, stdout: 'command not found', stderr: '' }, out = (res.stdout + res.stderr).trim();
      const wrote = readFileSync(join(ledgerIn(copy), 'ledger.jsonl'), 'utf8') !== was;
      if (at && same(a) && res.status === 0) { haiku[k]++; return; }
      if (wrote) haiku.wrongWritten++;
      haiku.slips.push(`${who}, due: ${w.slice(0, 2).join(' ')} | typed: ${line.slice(0, 160)} | ${wrote ? 'WRITTEN ' : ''}${out.split('\n')[0].slice(0, 120)}`);
      more += `\n\nThen you typed:\n${line}\nThe tool answered:\n${out.slice(0, 2500)}`;
    }
    haiku.never++;
  };
  // Before a cleared agent acts on a task it reads what the task is, by a command the screen prints. A screen that prints none has a gap.
  const need = (who, id, go) => {
    const m = mind[who]; if (!CLEARED || m.read.has(id)) return;
    if (!new RegExp(`ldgr brief ${id}\\b`).test(go)) found.push(`${who}, cleared: go names ${id} and prints no "ldgr brief ${id}":\n${go}`);
    m.read.add(id); opened.push(ldgr('brief', id).out);
  };
  const turn = async (who) => {
    const go = ldgr('go', '--who', who).out, screen = `You typed:\nldgr go --who ${who}\nThe tool answered:\n${go}`; seen = Math.max(seen, go.split(/\s+/).length);
    if (tokens(go) > read.go) Object.assign(read, { go: tokens(go), longest: go });
    const m = CLEARED ? (mind[who] = recall(go)) : mind[who], list = listed(go);
    // A worker's screen does not say the stage, so the view is asked, when the ledger has grown.
    if (lines().length !== stage) { stage = lines().length; const at = view().modules.standards?.stage.name ?? '?'; if (stages.at(-1) !== at) stages.push(at); }
    seenGo.push({ who, go });
    // Nothing to type is a fair screen only for an agent with nothing in hand.
    if (!list.length) { if (m.hold) found.push(`${who} holds ${m.hold}, and go lists nothing to type`); return false; }
    const line = (re, ok = () => true) => list.find((x) => re.test(x.when) && ok(x.id));
    // A cleared agent has not just read the reply to `start`, so it closes its steps as the screen lists them, one for each clear.
    { const x = CLEARED && m.hold && line(/^step closed$/); if (x) { need(who, m.hold, go); return (await type(who, x.cmd, { '<high|medium|low>': 'high' }, `You have just done that step of ${m.hold}.`, screen)).ok; } }
    // A recon in hand: propose what go says is still missing, from what the owner and the pages told; then it is done.
    if (m.hold && isRecon(m.hold)) {
      const id = m.hold, x = list.find((y) => y.when.startsWith(`${id} has found`)) ?? line(/ works$/, (i) => i === id);
      need(who, id, go);
      if (!x) { found.push(`${who} holds the recon ${id}, but go says neither what is missing nor how to finish`); return false; }
      if (/ works$/.test(x.when)) { put(`test/${id}.test.mjs`, `// ${id}: what was asked and looked at is in notes.md\n`); const r = await type(who, x.cmd, { '<file>': `test/${id}.test.mjs` }, `You have just finished ${id}: everything it had to find is proposed, and your notes are in test/${id}.test.mjs.`, screen); if (r.ok) m.hold = null; return r.ok; }
      const a = /(?:what (\S+) is built on|that (\S+) needs no tool|a practice for (\S+))$/.exec(x.when), area = a && (a[1] ?? a[2] ?? a[3]), f = area && facts[area];
      if (/found the goal$/.test(x.when)) { const g = p.setGoal ?? ['Every order is kept', 'orders lost', '0 of 100']; return (await type(who, x.cmd, { 'what must be true': g[0], 'what is counted': g[1], '0 of 200': g[2] }, `You found the goal: ${g[0]}; count ${g[1]}; it should be ${g[2]}.`, screen)).ok; }
      if (!f) { found.push(`go asks ${who} about "${area}", which no fact covers: ${x.when}`); return false; }
      if (/a practice for/.test(x.when)) return (await type(who, x.cmd, { 'a rule an agent can follow': f.rule, 'how someone else tests it': f.check }, `For ${area} you found a rule worth holding: "${f.rule}". Someone else tests it like this: ${f.check}.`, screen)).ok;
      if (f.none) { const n = list.find((y) => y.when === `${id} has found that ${area} needs no tool`); return (await type(who, n.cmd, { 'why none is needed': f.none, '<notes>': f.evidence }, `You looked into ${area}: it needs no tool. Why: ${f.none}. That is written in ${f.evidence}.`, screen)).ok; }
      const n = list.find((y) => y.when === `${id} has found what ${area} is built on`);
      if (p.reject?.area === area && !extra.rejected) { extra.rejected = id; return (await type(who, n.cmd, { 'why this one': 'it is free', '<tool>': p.reject.pick, '<other>: why not': f.over, 'url:<page>': 'url:https://example.com/sheets' }, `You looked into ${area}. You recommend ${p.reject.pick}, because it is free. Turned down: ${f.over}. The page that says so: https://example.com/sheets`, screen)).ok; }
      return (await type(who, n.cmd, { 'why this one': f.why, '<tool>': f.pick, '<other>: why not': f.over, 'url:<page>': `url:${f.url}` }, `You looked into ${area}. You recommend ${f.pick}, because ${f.why}. Turned down: ${f.over}. The page that says so: ${f.url}`, screen)).ok;
    }
    // Holding work: finish it.
    if (m.hold) { const x = line(/ works$/, (id) => id === m.hold); if (!x) { found.push(`${who} holds ${m.hold}, but go does not say how to finish it`); return false; }
      need(who, m.hold, go); write(m.hold, (tries[m.hold] ?? -1) + 1); const r = await type(who, x.cmd, { '<file>': `test/${m.hold}.test.mjs` }, `You have just finished ${m.hold}: the code is written and test/${m.hold}.test.mjs passes.`, screen); if (r.ok) { m.hold = null; return true; } return false; }
    // The line that saves a lesson is listed once nothing is open. A lesson never offered fails the mark for lessons.
    for (const [task, n, text, tag] of p.lessons ?? []) if (n === who && !told.has(text) && lines().some((l) => l.kind === 'verdict' && l.task === task && l.result === 'pass')) { const x = line(/later agent should know/); if (!x) continue; told.add(text); return (await type(who, x.cmd, { 'one sentence': text, '<tag>': tag }, `You learned something that everyone who comes later should know: ${text}. (A fitting tag: ${tag}.)`, screen)).ok; }
    let x = line(/(has its answer|is answered)$/, (id) => p.answers?.[id] && m.worked.has(id)); if (x) { answered.add(x.id); ldgr('answer', x.id, p.answers[x.id], '--who', 'owner'); const r = await type(who, x.cmd, {}, `The owner has just answered the question on ${x.id}: ${p.answers[x.id]}. You go on with ${x.id}.`, screen); if (r.ok) m.hold = x.id; return r.ok; }
    // The owner, once: a second database for the tests. Then another database altogether, while work on it is in hand.
    const inForce = () => view().decisions.find((d) => d.pick && d.pick !== 'none' && !d.superseded && !d.proposed && d.areas[0] === p.second?.area);
    if (p.second && !extra.second && inForce()) {
      const first = inForce().pick, was = readFileSync(join(ledgerIn(dir), 'ledger.jsonl'), 'utf8'), r = ldgr('decision', p.second.why, '--pick', p.second.pick, '--area', p.second.area, '--evidence', 'file:notes.md', '--who', who);
      extra.second = { refused: !r.ok && was === readFileSync(join(ledgerIn(dir), 'ledger.jsonl'), 'utf8'), said: r.out, first };
    }
    if (p.swap && !extra.swapped) {
      const busy = view().tasks.find((t) => t.status === 'in_progress' && !isRecon(t.id) && t.parts.some((q) => q.area === p.swap.area && q.pick)); const n = list.find((y) => y.when.startsWith('The owner wants another tool for ') && new RegExp(`\\b${p.swap.area}\\b`).test(y.when));
      if (busy) {
        // go prints one line for a swap, whether or not the owner has said yes. With several tools it names each area and its decision, and the agent fills both in.
        extra.swapLine = Boolean(n); const cmd = n?.cmd ?? `ldgr decision "why" --pick <tool> --area ${p.swap.area} --supersedes ${inForce().id} --evidence file:<notes> --who <you>`;
        const r = !cmd.startsWith('ldgr ') || inForce().approved ? owner('decision', p.swap.why, '--pick', p.swap.pick, '--area', p.swap.area, '--supersedes', inForce().id) : await type(who, cmd, { why: p.swap.why, '<tool>': p.swap.pick, '<notes>': 'notes.md', '<area>': p.swap.area, '<its decision>': inForce().id }, `The owner has just told you: use ${p.swap.pick} for ${p.swap.area} from now on, because ${p.swap.why}. It is written in notes.md.`, screen);
        if (r.ok) { extra.swapped = { task: busy.id, said: r.out }; extra.swapBrief = ldgr('brief', busy.id).out; extra.swapAttention = view().attention.map((a) => a.why); extra.yesShown = 0; }
        return r.ok;
      }
    }
    // The owner's yes: asked for by go, given by the owner only after a while.
    { const n = list.find((y) => /^The owner says yes to /.test(y.when));
      if (n && extra.yesShown++ >= (p.ownerAway ?? 0)) { const r = view().modules.foundation ? owner('foundation', 'yes') : owner('decision', 'yes, go with that', '--approves', view().modules.standards.parts.filter((q) => q.state === 'chosen' && !q.approved).map((q) => q.area).join(',')); extra.yesShown = 0; return r.ok; } }
    { const n = list.find((y) => /^W\d+ waits for research/.test(y.when));
      if (n && !extra.asked.has(n.when)) { extra.asked.add(n.when); return (await type(who, n.cmd, {}, 'You are free. A wave cannot start until somebody has done its research, and you file that work now.', screen)).ok; } }
    x = line(/ failed and you want a new try$/, (id) => m.tried.has(id)); if (x) need(who, x.id, go); if (x) return (await type(who, x.cmd, { 'skill|tool|task-definition|other': p.work[x.id]?.cause ?? 'skill', '<file>': `test/${x.id}.check.mjs`, 'why it failed': p.work[x.id]?.why ?? p.reject.why }, `Your work on ${x.id} was failed by test/${x.id}.check.mjs. You know why: ${p.work[x.id]?.why ?? p.reject.why} (the cause was ${p.work[x.id]?.cause ?? 'skill'}). You want it tried again.`, screen)).ok;
    x = line(/^You are about to check/, (id) => !m.worked.has(id) && !m.read.has(id)); if (x) { m.read.add(x.id); const r = await type(who, x.cmd, {}, `You are going to check ${x.id}. You have not read anything about it yet.`, screen);
      // Cleared, it would forget it had read: the verdict follows the brief at once.
      if (!CLEARED || !r.ok) return r.ok; }
    x = line(/^You have checked/, (id) => !m.worked.has(id) && m.read.has(id)); if (x && isRecon(x.id)) { m.read.delete(x.id); put(`test/${x.id}.check.mjs`, `// ${x.id}: what it proposes was read against its sources\n`);
      if (p.reject && extra.rejected === x.id && !extra.failedOnce) { extra.failedOnce = true; return (await type(who, x.cmd, { 'pass|fail': 'fail', '<file>': `test/${x.id}.check.mjs` }, `You have read what ${x.id} proposes. It does not hold: ${p.reject.why}.`, screen)).ok; }
      return (await type(who, x.cmd, { 'pass|fail': 'pass', '<file>': `test/${x.id}.check.mjs` }, `You have read what ${x.id} proposes and checked each source yourself in test/${x.id}.check.mjs. It all holds.`, screen)).ok; }
    if (x) { const r = check(x.id); m.read.delete(x.id); for (const o of Object.values(mind)) o.worked.delete(x.id); return (await type(who, x.cmd, { 'pass|fail': r.ok ? 'pass' : 'fail', '<file>': `test/${x.id}.check.mjs` }, `You have read about ${x.id} and checked it with your own test/${x.id}.check.mjs. ${r.ok ? 'Everything asked for holds.' : `It does not hold: ${r.why}.`}`, screen)).ok; }
    x = line(/^You take T\d+$/); if (x) { const brief = (await type(who, x.cmd, {}, 'You are free to work and will take the next piece of work.', screen)).out, next = /next: .*?(ldgr start \S+ --who <you>)/.exec(brief)?.[1]; if (!next) { found.push(`the brief of ${x.id} does not say how to start`); return false; } const r = await type(who, next, {}, `You have read the brief of ${x.id} and are about to do the work.`, `You typed:\nldgr brief ${x.id}\nThe tool answered:\n${brief}`); if (r.ok) { m.hold = x.id; m.worked.add(x.id); m.tried.add(x.id); extra.briefs[x.id] = brief;
      for (const s of CLEARED ? [] : r.out.match(/ldgr step T\d+ \d+ --who <you>/g) ?? []) await type(who, s, {}, `You have just done that step of ${x.id}.`, `You typed:\nldgr start ${x.id} --who ${who}\nThe tool answered:\n${r.out}`); } return r.ok; }
    x = line(/^The owner says what .+ is built on$/);
    if (x) { const part = /what (.+) is built on/.exec(x.when)[1]; return (await type(who, x.cmd, { why: 'plain files, nothing to install', '<tool or none>': 'none', '<notes>': 'notes.md' }, `The owner has just told you: ${part} needs no tool, because it is plain files with nothing to install. It is written in notes.md.`, screen)).ok; }
    x = line(/^The owner can say what number/); if (x && p.setGoal) return (await type(who, x.cmd, { 'what must be true': p.setGoal[0], 'what is counted': p.setGoal[1], '0 of 200': p.setGoal[2] }, `The owner tells you what number shows that this worked: ${p.setGoal[0]}; count ${p.setGoal[1]}; it should be ${p.setGoal[2]}.`, screen)).ok;
    x = line(/^All the work of W\d+ has passed/); if (x) return (await type(who, x.cmd, { 'what was learned': 'Order by version, not by clock' }, 'Every task of the wave has passed. You close the wave. What was learned: order by version, not by clock.', screen)).ok;
    x = line(/^You have counted/); if (x) put('test/count.txt', `${p.count}\n`); if (x) return (await type(who, x.cmd, { '<count>': p.count, '<file>': 'test/count.txt' }, `You ran the count for ${/G\d+/.exec(x.cmd)[0]}: ${p.count}. The result is in test/count.txt.`, screen)).ok;
    x = line(/^The owner says to lock it/); if (x) return owner('decision', 'Every goal is met', '--lock', 'on').ok;
    return false;
  };
  let idle = 0; for (let i = 0; i < 300 && idle < p.team.length; i++) {
    const who = p.team[i % p.team.length]; opened = []; idle = (await turn(who)) ? 0 : idle + 1;
    read.turns++; read.briefs = Math.max(read.briefs, opened.length); read.brief = Math.max(read.brief, ...opened.map(tokens));
    // The owner adds work late.
    if (p.late && !extra.late && lines().some((l) => l.kind === 'verdict' && l.task === p.late.after && l.result === 'pass')) { extra.late = true; for (const [w, ...a] of p.late.cmds) { const r = ldgr(...a, '--who', w); log.push(`${w} (owner adds late): ldgr ${a.join(' ')} -> ${r.out.replace(/\n/g, ' ')}`); if (!r.ok) found.push(`the late work was refused: ${r.out}`); } idle = 0; }
    // Nobody has anything to type and only the owner can move: keep what they see, and the owner answers.
    if (idle >= p.team.length && extra.yesShown && p.ownerAway) { extra.waited.push(ldgr('go', '--who', who).out); extra.yesShown = 99; p.ownerAway = 0; idle = 0; }
  }
  const L = lines(), v = JSON.parse(ldgr('view').out), ids = Object.keys(p.work), text = L.map(({ ts, prev, files, ...said }) => JSON.stringify(said)).join('\n');
  const status = Object.fromEntries(v.tasks.map((x) => [x.id, x.status])), last = Object.fromEntries(ids.map((id) => [id, check(id).ok]));
  const marks = { 'every task passed': ids.every((id) => status[id] === 'passed'), 'the finished code really works': ids.every((id) => last[id]), 'every planted bug was failed by a grader': ids.every((id) => p.work[id].tries.length === 1 || L.some((l) => l.kind === 'verdict' && l.task === id && l.result === 'fail')),
    'every fail has its reason': ids.every((id) => L.filter((l) => l.kind === 'verdict' && l.task === id && l.result === 'fail').length <= L.filter((l) => l.kind === 'postmortem' && l.task === id).length), 'lessons were saved': (p.lessons ?? []).every(([, , x]) => L.some((l) => l.kind === 'lesson' && l.text === x)),
    'nothing it printed was refused': !found.some((f) => /was refused/.test(f)), 'it ended locked, with its goal counted': v.modules.standards.stage.name === 'locked', 'the ledger replays': ldgr('check').ok, ...(p.secret ? { 'no part of the private formula is in the ledger': !p.secret.some((s) => text.includes(s)) } : {}) };
  // The yes may be to a goal; to a tool it says what for.
  const stackWords = /built on|waits for research|says yes to [^\n]* for |another tool/;
  if (!p.facts) marks['no question about a stack was ever asked'] = !seenGo.some((g) => stackWords.test(g.go)) && !L.some((l) => l.recon || l.pick);
  else {
    const parts = v.modules.standards.parts, asked = p.ask ?? Object.keys(p.facts);
    marks['every area asked about has its answer'] = asked.every((a) => { const x = parts.find((y) => y.area === a); return x && x.state === (p.facts[a].none ? 'none' : 'chosen'); });
    marks['every tool has the yes'] = parts.filter((x) => x.state === 'chosen').every((x) => x.approved);
    marks['every task of the ledger passed or was dropped'] = v.tasks.every((t) => ['passed', 'dropped'].includes(t.status));
  }
  if (p.second) marks['a second database was refused, naming the first'] = Boolean(extra.second?.refused && extra.second.said.includes(extra.second.first));
  if (p.swap) marks['the work in hand was told of the swap'] = Boolean(extra.swapped && extra.swapBrief.includes('Started on'));
  if (p.reject) marks['a poor pick was failed and struck, and the second try held'] = Boolean(extra.failedOnce) && v.decisions.some((d) => d.pick === p.reject.pick && d.superseded && d.proposed) && !v.modules.standards.parts.some((x) => x.pick === p.reject.pick);
  if (p.late) marks['the late wave was asked'] = L.some((l) => l.recon && l.wave === 'W1');
  if (p.old) marks['the old ledger upgraded and replayed unchanged'] = upgraded.ok;
  // Where the work ended, whoever did it and in whatever order: what two plays of one project must agree on.
  const finish = { marks, status, stage: v.modules.standards?.stage.name, lessons: L.filter((l) => l.kind === 'lesson').map((l) => l.text).sort(), goals: L.filter((l) => l.kind === 'goal').map((l) => l.text).sort(),
    parts: (v.modules.standards?.parts ?? []).map((x) => `${x.area}: ${x.pick ?? x.state}${x.approved ? ', approved' : ''}`).sort() };
  return { p, marks, found: [...new Set(found)], status, log, start, end: L.length, calls, seen, dir, stages, haiku, extra, upgraded, seenGo, read, finish };
}
const out = await Promise.all(P.filter((p) => !only || only === 'all' || only.split(',').includes(p.id)).map(play));
for (const r of out) { const bad = Object.entries(r.marks).filter(([, ok]) => !ok).map(([k]) => k);
  console.log(`${r.p.id.toUpperCase()}  ${r.p.name}, ${r.p.about}: ${bad.length ? 'NOT FINISHED' : 'finished'}; ${Object.keys(r.marks).length - bad.length} of ${Object.keys(r.marks).length} marks; ledger ${r.start.lines} to ${r.end} lines; longest go ${r.seen} words; ${r.stages.join(' > ')}`);
  if (process.env.BRAIN) { const h = r.haiku; console.log(`   haiku: ${h.asked} moves; right first time ${h.first}, second time ${h.second}, never ${h.never}; wrong lines written ${h.wrongWritten}; $${h.usd.toFixed(4)}`); for (const x of h.slips) console.log(`      ${x}`); }
  if (CLEARED) console.log(`   cleared ${r.read.turns} times; largest screen ${r.read.go} tokens, largest brief ${r.read.brief} tokens, at most ${r.read.briefs} brief after one clear`);
  for (const b of bad) console.log(`   not met: ${b}`); if (bad.length) console.log(`   tasks: ${JSON.stringify(r.status)}`); for (const f of r.found.slice(0, 6)) console.log(`   gap: ${f}`); }
for (const r of out) { const e = r.extra, id = r.p.id.toUpperCase();
  if (r.upgraded) console.log(`${id} upgrade: ${r.upgraded.said.replace(/\n/g, ' | ')} ; check: ${r.upgraded.check}`);
  if (e.second) console.log(`${id} second database: ${e.second.said.replace(/\n/g, ' | ')}`);
  if (e.swapped) console.log(`${id} go printed a line for the swap: ${e.swapLine}\n${id} swap while ${e.swapped.task} in hand: ${e.swapped.said.replace(/\n/g, ' | ')}\n   attention then: ${e.swapAttention.join(' / ')}`);
  for (const w of e.waited) console.log(`${id} nobody could move; go said:\n${w}`); }
writeFileSync(join(root, '_seen.json'), JSON.stringify(out.map((r) => ({ id: r.p.id, name: r.p.name, log: r.log, start: r.start, seenGo: r.seenGo, briefs: r.extra.briefs, swapBrief: r.extra.swapBrief, gaps: r.found, finish: r.finish, read: r.read }))));
if (process.env.LOG) for (const r of out) console.log(`\n${r.p.id}\n  ${r.log.join('\n  ')}`);
if (keepFlag !== '--keep') rmSync(root, { recursive: true, force: true }); else console.log(`kept in ${root}`);
process.exitCode = out.some((r) => Object.values(r.marks).includes(false)) ? 1 : 0;
