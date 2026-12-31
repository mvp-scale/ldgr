// What run.mjs is built from: typing a command and keeping what it printed, sorting what was read into new words, repeated words, how-to
// and state, plain notes of the same facts, and a browser to read a console page. `plainOf`, `words` and the owner's terminal are copied
// from ldgr/test/harness (play.mjs, owner.mjs).
import { ledgerIn } from '../test/folder.mjs';
import '../test/own-home.mjs';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const HERE = import.meta.dirname;
/** The LDGR under test: its folder, the file that starts it, and whether projects are driven by its source instead of the one-file tool each project gets. */
export let KIT = join(HERE, '..'), TOOL = join(KIT, 'dist/ldgr.mjs'), SOURCE = false;
export function useLdgr(path, source = false) { KIT = resolve(path); SOURCE = source; TOOL = join(KIT, source ? 'bin/ldgr.mjs' : 'dist/ldgr.mjs'); }
/** The command a project is typed with: its own copy of the tool, or, where it holds none, the LDGR under test; never another one. */
export const BIN = (dir) => { const own = join(ledgerIn(dir), 'ldgr.mjs'); return SOURCE || !existsSync(own) ? TOOL : own; };
const preload = (f) => `--import=${pathToFileURL(f).href}`;
export const PASS = 'four plain words on a shelf';
export const tok = (s) => Math.ceil((typeof s === 'number' ? s : s.length) / 4);
export const wordTok = (s) => Math.round(s.split(/\s+/).filter(Boolean).length * 1.33);
/** A printed line without the words that only say how long a part may be (play.mjs). */
export const plainOf = (s) => s.replace(/, (?:max \d+|\d+-\d+) words/g, '');
export const words = (s) => [...s.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]);
export const rng = (seed) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;

/** One command, as a process. `clock` moves its clock on by that many ms; `type` is what the owner types at the stand-in terminal. */
export function exec(file, args, { cwd, clock = 0, type = null, env = {}, timeout = 60000 } = {}) {
  const at = performance.now();
  const r = spawnSync('node', [file, ...args], { cwd, encoding: 'utf8', timeout, maxBuffer: 1e8,
    env: { ...process.env, LDGR_WHO: '', NODE_OPTIONS: [type ? preload(join(KIT, 'test/tty.mjs')) : '', clock ? preload(join(HERE, 'clock.mjs')) : ''].filter(Boolean).join(' '), ...(type ? { LDGR_TYPE: JSON.stringify(type) } : {}), SIM_CLOCK_MS: String(clock), ...env } });
  return { ok: r.status === 0, code: r.status, out: `${r.stdout}${r.stderr}`.trim(), stdout: r.stdout, ms: performance.now() - at };
}
export const atOnce = (file, cwd, argsList) => Promise.all(argsList.map((a) => new Promise((done) => { const c = spawn('node', [file, ...a], { cwd, env: { ...process.env, LDGR_WHO: '', NODE_OPTIONS: '' } }); let o = ''; c.stdout.on('data', (d) => { o += d; }); c.stderr.on('data', (d) => { o += d; }); c.on('close', (code) => done({ ok: code === 0, out: o.trim() })); })));

export const linesOf = (dir) => readFileSync(join(ledgerIn(dir), 'ledger.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));

// ---- sentences the ledger stores
const NOT_WORDS = new Set(['ts', 'prev', 'id', 'files', 'evidence', 'sig', 'hash', 'key', 'fix', 'salt', 'fingerprint']);
function strings(o, out = [], key = '') {
  if (typeof o === 'string') { if (o.length >= 12 && o.includes(' ')) out.push([key, o]); } else if (Array.isArray(o)) o.forEach((x) => strings(x, out, key)); else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) if (!NOT_WORDS.has(k)) strings(v, out, key ? `${key}.${k}` : k);
  return out;
}
const TOOL_WRITES = new Set(['start', 'done', 'step', 'verdict', 'warning', 'release', 'key', 'recheck']);
/** The sentences agents wrote, longest first. */
export const sentencesOf = (lines) => [...new Set(lines.filter((l) => !TOOL_WRITES.has(l.kind)).flatMap((l) => strings(l).map(([, s]) => s)))].sort((a, b) => b.length - a.length);
/** Sentences of 20 characters or more that sit in more than one place: [sentence, places]. A place is "L3 task.title". */
export function copies(lines) {
  const at = new Map();
  for (const l of lines) for (const [k, s] of strings({ ...l, fix: undefined })) if (s.length >= 20) at.set(s, [...(at.get(s) ?? []), `${l.id} ${l.kind}.${k}`]);
  return [...at].filter(([, p]) => p.length > 1);
}

// ---- who typed it
/** The script itself, looking or trying a move so that a check can judge the answer. */
export const TESTER = 'test';
/** Keeps one command for calls.jsonl. `by` says who typed it, an agent's session or `test`, and only an agent's answer is sorted and
 *  counted: what the checks read is no part of what a task costs an agent to read. */
export function keep(calls, c, session, sentences) {
  calls.push(session ? { ...c, by: session.id, b: classify(session, c.verb, c.out, sentences) } : { ...c, by: TESTER });
}

// ---- what was read, sorted
/** Sorts one printed answer for one agent session: characters of new words, repeated words, new how-to, repeated how-to; the rest is state. */
export function classify(sess, verb, out, sentences) {
  const b = { total: out.length, wNew: 0, wRep: 0, hNew: 0, hRep: 0, rep: {} }, rest = [];
  const add = (k, n) => { b.rep[k] = (b.rep[k] ?? 0) + n; };
  let how = false, under = false, list = false;
  for (const l of out.split('\n')) {
    if (l === 'What to type') { how = true; rest.push(l); continue; }
    // A newer go says what to type in rows under "Next", which ends at the next line that is not indented.
    if (verb === 'go' && /^\S/.test(l)) { list = l === 'Next'; if (list) { rest.push(l); continue; } }
    const row = list && ROW.test(l);
    const next = /^next: /.test(l) || (under && /^ {6}\S/.test(l)), isHow = how || row || next || /^\s+fix: /.test(l) || /^(warned|refused): /.test(l);
    under = next;
    if (!isHow || !l.trim()) { rest.push(l); continue; }
    const k = how ? `${verb} / What to type` : row ? `${verb} / Next` : `${verb} / ${/^\s*(\w+):/.exec(l)?.[1] ?? 'next'}:`;
    if (sess.lines.has(l)) { b.hRep += l.length + 1; add(k, l.length + 1); } else { b.hNew += l.length + 1; sess.lines.add(l); }
  }
  const blocks = [];
  for (const l of rest) { if (/^\S/.test(l) || !blocks.length) blocks.push({ key: verb === 'brief' ? (blocks.length ? l.slice(0, 8).trim() : 'title') : l.length <= 28 ? l.replace(/:.*/, '') : 'line', text: l }); else blocks.at(-1).text += ` ${l.trim()}`; }
  for (const blk of blocks) {
    let t = blk.text.replace(/\s+/g, ' ');
    for (const s of sentences) {
      const head = s.slice(0, 30); let i;
      while ((i = t.indexOf(head)) >= 0) {
        let j = head.length; while (j < s.length && t[i + j] === s[j]) j++;
        if (sess.seen.has(s)) { b.wRep += j; add(`${verb} / ${blk.key}`, j); } else { b.wNew += j; sess.seen.add(s); }
        t = `${t.slice(0, i)}${'\u0000'.repeat(j)}${t.slice(i + j)}`;
      }
    }
  }
  b.state = Math.max(0, b.total - b.wNew - b.wRep - b.hNew - b.hRep);
  return b;
}
export const newSession = (who, n) => ({ who, id: `${who}#${n}`, seen: new Set(), lines: new Set() });

// ---- go, read as an agent reads it
/** A row that says when and then what to type, on a screen with headings: two spaces, the words, a colon, the command. */
const ROW = /^ {2}(?! )(.*?): ((?:ldgr |nothing to type).*)$/;
/** Whether a screen is an older LDGR's: one list of what to type, the same for everyone. */
export const oneScreen = (go) => /^What to type$/m.test(go);
/** The rows of go that say what to type. An older LDGR has them under "What to type". A newer one has them under "Next" and, on a lead's
 *  screen, under the sections that name a task; only what a row itself prints is taken. */
export function parseGo(go) {
  const rows = oneScreen(go) ? go.split('What to type\n')[1].split('\n').map((l) => /^ {2}- (.*?): (.*)$/.exec(l)) : go.split('\n').map((l) => ROW.exec(l));
  return rows.filter(Boolean).map(([, when, cmd]) => ({ when, cmd, id: /\bT\d+\b/.exec(when)?.[0] ?? /\bT\d+\b/.exec(cmd)?.[0] }));
}
export const section = (go, name) => { const m = new RegExp(`^${name}\\n((?: .*\\n?)*)`, 'm').exec(go); return m ? m[1].trimEnd() : ''; };

// ---- plain notes of the same facts: what a tidy team would keep in one NOTES.md, with no ledger. Made from the console's data.
export function notes(v) {
  const st = v.modules.standards ?? {}, kn = v.modules.knowledge ?? {}, out = [`# ${v.name}: notes`, '', `Stage: ${st.stage?.name ?? '?'} (${st.stage?.why ?? ''})`];
  const live = (xs) => (xs ?? []).filter((x) => !x.superseded && !x.proposed);
  out.push('', '## Goals', ...live(st.goals).map((g) => `- ${g.text}. Counted: ${g.measure}; now ${g.now ?? 'not counted'}, wanted ${g.target}`));
  if (st.approach) out.push('', '## Approach', `- ${st.approach.text}. We will know by: ${st.approach.tests ?? ''}${(st.approach.unknown ?? []).length ? `. Not decided: ${[].concat(st.approach.unknown).join('; ')}` : ''}`);
  out.push('', '## Built on', ...(st.parts ?? []).map((p) => `- ${p.area}: ${p.pick ?? p.state}${p.why ? ` (${p.why})` : ''}${p.state === 'chosen' && !p.approved ? ', waits for the owner' : ''}`));
  out.push('', '## Decisions', ...live(v.decisions).filter((d) => !d.pick && !d.approves?.length).map((d) => `- ${d.text}`));
  out.push('', '## Rules we hold to', ...live(st.practices).map((p) => `- ${p.area}: ${p.text} (test: ${p.check})`));
  out.push('', '## Lessons', ...live(kn.lessons).map((k) => `- ${k.text}`));
  const name = (id) => v.tasks.find((t) => t.id === id)?.title ?? id;
  out.push('', '## Work', ...v.tasks.filter((t) => t.status !== 'dropped').map((t) => `- ${t.title}: ${t.status.replace('_', ' ')}${['in_progress', 'blocked'].includes(t.status) ? ` (${t.who})` : ''}. Must be true: ${t.acceptance.join('; ')}`
    + `${t.needs?.length && t.status !== 'passed' ? `. After: ${t.needs.map((n) => name(n.id ?? n)).join(', ')}` : ''}${t.status !== 'passed' && t.steps?.length ? `. Steps: ${t.steps.map((s) => `${s.text ?? s}${s.done ? ' (done)' : ''}`).join(', ')}` : ''}`
    + `${t.blocker ? `. Waits for: ${typeof t.blocker === 'string' ? t.blocker : t.blocker.text ?? ''}` : ''}${t.status !== 'passed' && t.notes?.length ? `. Note: ${t.notes.map((n) => n.text ?? n).join('; ')}` : ''}`));
  out.push('', '## Needs someone', ...v.attention.map((a) => `- ${a.why}`));
  out.push('', '## Last', ...v.feed.filter((f) => ['start', 'done', 'verdict', 'block', 'handoff', 'drop'].includes(f.kind)).slice(0, 3).map((f) => `- ${String(f.ts).slice(0, 10)} ${f.who}: ${f.text}`));
  return out.join('\n');
}

// ---- a browser, to read a console page as the owner sees it (as in harness/pages.mjs). Null when there is no Chrome.
function chrome() {
  const at = join(homedir(), '.cache/ms-playwright'), kept = existsSync(at) ? readdirSync(at).filter((d) => /^chromium-\d+$/.test(d)).sort().reverse().map((d) => join(at, d, 'chrome-linux64/chrome')) : [];
  const named = ['google-chrome', 'chromium', 'chromium-browser'].map((n) => spawnSync('sh', ['-c', `command -v ${n}`], { encoding: 'utf8' }).stdout.trim());
  return [process.env.CHROME, ...kept, ...named].find((p) => p && existsSync(p)) ?? null;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = (c, s, re) => new Promise((ok, no) => { let b = ''; c[s].on('data', (d) => { b += d; const m = re.exec(b); if (m) ok(m[0]); }); setTimeout(() => no(new Error(`no ${re}: ${b}`)), 15000).unref(); });
export async function openBrowser() {
  const bin = chrome(); if (!bin) return null;
  const br = spawn(bin, ['--headless', '--no-sandbox', '--remote-debugging-port=0', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'ldgr-sim-'))}`, 'about:blank']);
  try {
    const ws = await until(br, 'stderr', /ws:\/\/\S+/);
    const s = new WebSocket((await (await fetch(`http://${new URL(ws).host}/json`)).json()).find((t) => t.type === 'page').webSocketDebuggerUrl); await new Promise((r) => { s.onopen = r; });
    let n = 0; const open = {}, errors = [];
    s.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) open[m.id](m.result); else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0]); };
    const send = (method, params = {}) => new Promise((r) => { open[++n] = r; s.send(JSON.stringify({ id: n, method, params })); });
    const js = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true })).result?.value;
    await send('Runtime.enable'); await send('Page.enable'); await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1000, deviceScaleFactor: 1, mobile: false });
    return { errors, js,
      /** The words of one page, and how long it took to draw. */
      async page(url) { const at = performance.now(); await send('Page.navigate', { url: 'about:blank' }); await send('Page.navigate', { url }); let text = ''; for (let i = 0; i < 60 && !(text.length > 40 && !/^Loading/.test(text)); i++) { await wait(50); text = (await js('document.querySelector("#view")?.innerText ?? ""')) ?? ''; } return { text, ms: performance.now() - at }; },
      async shot(file) { const { writeFileSync } = await import('node:fs'); writeFileSync(file, Buffer.from((await send('Page.captureScreenshot')).data, 'base64')); },
      close() { br.kill(); } };
  } catch (e) { br.kill(); return null; }
}
/** The console of one project on a free port. Stop it with .kill(). */
export async function serveProject(dir, bin) { const srv = spawn('node', [bin, 'serve', '--port', '0'], { cwd: dir, env: { ...process.env, LDGR_WHO: '', NODE_OPTIONS: '' } }); const url = await until(srv, 'stdout', /http:\/\/127[\d.]+:\d+/); return { url, kill: () => srv.kill() }; }
