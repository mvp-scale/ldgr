// Recheck: a task may name a command that prints one JSON line. `done` runs it and keeps the output as the claim; `verify-all` runs
// every such command again and lists the claims that changed. Commands run only from those two verbs: never from the view or server.
// A command runs in its own process group, and the whole group is stopped on every way out: success, failure, time limit or signal.
import { spawn } from 'node:child_process';
import { Violation, bare } from '../core/engine.mjs';

const CLAIM_MAX = 4000;
const OUTPUT_MAX = 1024 * 1024;
/** The longest a timer can wait, in seconds; a longer one would fire at once. */
const TIMEOUT_MAX_S = 2147483;
/** Set in every rerun command's environment. A command that reports work done would run reruns without end. */
const INSIDE = 'LDGR_IN_RERUN';
const SIGNALS = { SIGHUP: 1, SIGINT: 2, SIGTERM: 15 };
const refuse = (message, fix) => { throw new Violation('rerun', message, fix); };
const outside = (verb) => { if (process.env[INSIDE]) refuse(`${verb} was called from inside a rerun command`, 'a rerun command only looks and prints; report work done from the session'); };

/** Splits a command into words as a shell would (quotes and backslashes), without running a shell: no pipes, globs or variables. */
export function words(command) {
  const out = [];
  let cur = null, quote = null;
  for (let i = 0; i < command.length; i++) {
    const c = command[i];
    if (quote) {
      if (c === quote) quote = null;
      else if (quote === '"' && c === '\\' && '"\\'.includes(command[i + 1] ?? '')) cur += command[++i];
      else cur += c;
    } else if (c === '"' || c === "'") { quote = c; cur ??= ''; } else if (c === '\\' && i + 1 < command.length) cur = (cur ?? '') + command[++i];
    else if (/\s/.test(c)) { if (cur !== null) out.push(cur); cur = null; } else cur = (cur ?? '') + c;
  }
  if (quote) refuse(`the command has an unclosed quote: ${command}`, 'close the quote');
  if (cur !== null) out.push(cur);
  return out;
}

/** A command as it will be run: leading NAME=value settings, then the program and its arguments. */
function parts(command) {
  const args = words(command);
  const env = {};
  while (args.length && /^[A-Za-z_]\w*=/.test(args[0])) {
    const a = args.shift();
    env[a.slice(0, a.indexOf('='))] = a.slice(a.indexOf('=') + 1);
  }
  if (!args[0] || args.some((a) => a.includes('\0'))) refuse('the rerun command names no program', 'give a command that prints one JSON line');
  return { args, env };
}

const canonical = (v) => (Array.isArray(v) ? v.map(canonical) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonical(v[k])])) : v);

/** Runs a rerun command in the project folder. It must exit 0 and print exactly one line, a JSON object; that line is returned. */
export function runRerun(command, { cwd, timeoutMs = 300000 }) {
  const { args, env } = parts(command);
  const fix = 'fix the command: exit 0 and print exactly one line holding a JSON object (send other output to stderr)';
  return new Promise((done, fail) => {
    const group = process.platform !== 'win32';
    let child;
    try {
      child = spawn(args[0], args.slice(1), { cwd, env: { ...process.env, ...env, [INSIDE]: '1' }, stdio: ['ignore', 'pipe', 'pipe'], detached: group });
    } catch (e) {
      fail(new Violation('rerun', `'${command}' could not run: ${e.message}`, fix));
      return;
    }
    let out = '', err = '', size = 0, over = false, settled = false;
    const kill = () => { if (!child.pid) return; try { if (group) process.kill(-child.pid, 'SIGKILL'); else child.kill('SIGKILL'); } catch { /* all gone */ } };
    const signalled = (name) => { kill(); process.exit(128 + SIGNALS[name]); };
    for (const name of Object.keys(SIGNALS)) process.on(name, signalled);
    process.on('exit', kill);
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      kill();                                        // anything the command left running goes with it
      for (const name of Object.keys(SIGNALS)) process.removeListener(name, signalled);
      process.removeListener('exit', kill);
      child.stdout?.destroy();
      child.stderr?.destroy();
      child.unref();
      if (error) fail(new Violation('rerun', error, fix));
      else done(value);
    };
    const judge = (code, signal) => {
      if (over) return finish(`'${command}' printed more than ${OUTPUT_MAX} bytes`);
      if (code !== 0) return finish(`'${command}' ${signal ? `was stopped by ${signal}` : `exited ${code}`}${err.trim() ? `: ${err.trim().split('\n').at(-1).slice(0, 200)}` : ''}`);
      const lines = out.split('\n').filter((l) => l.trim());
      if (lines.length !== 1) return finish(`'${command}' printed ${lines.length} lines; it must print exactly one JSON line`);
      let value = null;
      try { value = JSON.parse(lines[0]); } catch { /* named below */ }
      if (!value || typeof value !== 'object' || Array.isArray(value)) return finish(`'${command}' printed a line that is not a JSON object`);
      const claim = JSON.stringify(canonical(value));
      if (claim.length > CLAIM_MAX) return finish(`'${command}' printed ${claim.length} characters, limit ${CLAIM_MAX}`);
      return finish(null, claim);
    };
    const timer = setTimeout(() => finish(`'${command}' did not finish within ${timeoutMs / 1000} s and was stopped`), timeoutMs);
    // Decoded as a stream, so a character split between two reads stays whole.
    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', (d) => {
      size += Buffer.byteLength(d);
      if (size > OUTPUT_MAX) { over = true; out = ''; kill(); } else out += d;
    });
    child.stderr?.on('data', (d) => { err = (err + d).slice(-4000); });
    child.on('error', (e) => finish(`'${command}' could not run: ${e.message}`));
    child.on('close', judge);
    // A command that leaves a background process holding its output is judged on what it printed, a moment after it exits.
    child.on('exit', (code, signal) => setTimeout(() => judge(code, signal), 1000).unref());
  });
}

const timeoutOf = (config) => Math.min(Number(config.rerun_timeout_s) > 0 ? Number(config.rerun_timeout_s) : 300, TIMEOUT_MAX_S) * 1000;

async function verifyAll({ project, st, config, who, append }) {
  outside('verify-all');
  const { commands, claims } = st.mod.recheck;
  const ids = Object.keys(claims).filter((id) => commands[id] && st.tasks[id] && st.tasks[id].status !== 'dropped');
  const changed = [];
  for (const id of ids) {
    try {
      const now = await runRerun(commands[id], { cwd: project.root, timeoutMs: timeoutOf(config) });
      if (now !== claims[id]) { changed.push(id); console.log(`changed: ${id}\n  claimed ${claims[id]}\n  now     ${now}`); }
    } catch (e) {
      if (!(e instanceof Violation)) throw e;
      changed.push(id);
      console.log(`changed: ${id}\n  ${e.message}`);
    }
  }
  const matched = ids.length - changed.length;
  const r = append(project, { kind: 'recheck', who, total: ids.length, matched, changed, text: `verify-all: ${matched} of ${ids.length} claims hold` });
  if (!r.ok) { console.log(`refused: ${r.why}`); return 1; }
  console.log(JSON.stringify({ total: ids.length, matched, changed }));
  return changed.length ? 1 : 0;
}

/** The tasks whose claim the last verify-all found changed, and that have not been done again since. */
const changed = (st) => { const { last, doneAt } = st.mod.recheck; return last ? last.changed.filter((id) => (doneAt[id] ?? 0) < last.n) : []; };

export default {
  id: 'recheck',
  on: { recheck: ['yes'] },
  kinds: ['recheck'],
  dayOne: ['bad-rerun', 'no-claim', 'bad-recheck'],
  init: () => ({ commands: bare(), claims: bare(), doneAt: bare(), last: null }),
  check(st, l, { bad, replay }) {
    if (l.rerun !== undefined && (typeof l.rerun !== 'string' || !l.rerun.trim())) bad('bad-rerun', 'rerun is a command', 'add --rerun "<command printing one JSON line>"');
    if (l.rerun !== undefined && !replay) parts(l.rerun);
    if (l.kind === 'done' && !replay && !l.imported && st.mod.recheck.commands[l.task] && typeof l.claim !== 'string') {
      bad('no-claim', `${l.task} has a rerun command and this done carries no claim`, `report it with ldgr done ${l.task} --who <you> --evidence test:<file>, which runs the command`);
    }
    if (l.kind === 'recheck' && !(Number.isInteger(l.total) && Number.isInteger(l.matched) && Array.isArray(l.changed))) bad('bad-recheck', 'a recheck line holds total, matched and changed', 'run ldgr verify-all');
  },
  commit(st, l) {
    const m = st.mod.recheck;
    if (l.kind === 'task' && l.rerun) m.commands[l.task] = l.rerun;
    if (l.kind === 'done' && typeof l.claim === 'string') { m.claims[l.task] = l.claim; m.doneAt[l.task] = st.n; }
    if (l.kind === 'recheck') m.last = { total: l.total, matched: l.matched, changed: l.changed, checked: l.ts, n: st.n };
  },
  extend: {
    task: {
      flags: ['--rerun'],
      usage: '[--rerun "<command printing one JSON line>"]',
      line: ({ flag }) => ({ rerun: flag.one('--rerun') }),
    },
    done: {
      // Runs before the line is written, outside the lock: only when the line would otherwise be accepted.
      async prepare({ project, st, config, id, ev }) {
        outside('done');
        const command = st.mod.recheck.commands[id];
        if (!command || st.tasks[id]?.status !== 'in_progress' || !ev.length) return {};
        return { claim: await runRerun(command, { cwd: project.root, timeoutMs: timeoutOf(config) }) };
      },
    },
  },
  verbs: {
    'verify-all': { usage: 'verify-all    run every rerun command again and list the claims that changed', run: verifyAll },
  },
  task: (st, t) => ({ rerun: st.mod.recheck.commands[t.id] ?? null, claim: st.mod.recheck.claims[t.id] ?? null, claim_changed: changed(st).includes(t.id) }),
  brief: (st, t) => (st.mod.recheck.commands[t.id] ? [`rerun    ${st.mod.recheck.commands[t.id]}`] : []),
  view(st) {
    const l = st.mod.recheck.last;
    return { total: l?.total ?? 0, matched: l?.matched ?? 0, changed: l?.changed ?? [], checked: l?.checked ?? null, says: 'Finished tasks whose own check still gives the same answer.' };
  },
  attention(st) {
    return changed(st).map((id) => ({ type: 'Fix', tone: 'stop', why: `${id}: its claim no longer holds (last verify-all)`, href: `#/task/${id}`, id, stands: 'claim' }));
  },
};
