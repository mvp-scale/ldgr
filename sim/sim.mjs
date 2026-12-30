// node sim.mjs   Walks LDGR's real engine, in memory. 1: every order of moves in a small project. 2: long random walks in a bigger one.
// 3: the states reached, said in each candidate language, to see which words hide a difference. It reads the tool and writes nothing.
import { Violation, apply, attention, empty, laneOf, ready, replay, say, serialise, shown, waveStatus, answered } from '../core/engine.mjs';
import { MODULES } from '../core/store.mjs';
const OPTS = { modules: MODULES, enabled: ['reports'] }, E = [{ type: 'test', ref: 'x' }], T0 = Date.UTC(2026, 0, 1);
const WHO = ['ana', 'ben'];
const mk = (n) => (kind, who, x = {}) => ({ kind, who, ts: new Date(T0 + n * 60000).toISOString(), text: `${kind} ${x.task ?? ''} number ${n}`, ...x });
const file = (id, x = {}) => ({ kind: 'task', who: 'lead', task: id, title: `Do ${id}`, acceptance: ['it works'], steps: ['one', 'two'], ...x });
/** Every move anyone could try on these tasks. The engine says which are allowed. */
function moves(ids, waves, who = WHO, extra = []) {
  const out = [...extra];
  for (const task of ids) {
    for (const w of who) {
      out.push({ kind: 'start', who: w, task }, { kind: 'done', who: w, task, evidence: E }, { kind: 'block', who: w, task, type: 'decision' }, { kind: 'drop', who: w, task },
        { kind: 'verdict', who: w, task, result: 'pass', evidence: E, criteria: [{ criterion: 'it works', result: 'pass' }] }, { kind: 'verdict', who: w, task, result: 'fail', evidence: E, criteria: [{ criterion: 'it works', result: 'fail' }] });
    }
    out.push({ kind: 'reply', who: 'owner', task }, ...['retry', 'pooled'].map((resolution) => ({ kind: 'postmortem', who: 'ana', task, cause: 'skill', resolution, evidence: E })));
  }
  for (const w of waves) out.push({ kind: 'ceremony', who: 'lead', closes: [w] });
  return out;
}
const name = (m) => [m.kind === 'verdict' ? m.result : m.kind === 'postmortem' ? `why:${m.resolution}` : m.kind, m.task ?? m.closes?.[0], m.who].join(' ');
const attempt = (st, m) => { try { return apply(st, mk(st.n)(m.kind, m.who, m)); } catch (e) { if (e instanceof Violation) return null; throw e; } };
const sit = (st, t) => { const s = shown(st, t); return s === 'blocked' && answered(st, t) ? 'answered' : s === 'failed' ? (t.unexplained ? 'failed, no reason yet' : 'failed, set aside') : s === 'retry' ? 'failed, to try again' : s; };

const found = new Map(), note = (what, path, detail = '') => { const f = found.get(what) ?? { n: 0, path: null, detail }; f.n += 1; if (!f.path || path.length < f.path.length) Object.assign(f, { path: [...path], detail }); found.set(what, f); };
/** What went wrong, or was let through, in one step. `warned` is what the engine said about it. */
function judge(st, m, was, r, path) {
  const t = st.tasks[m.task], warned = r.warnings.map((w) => w.rule).join(', ') || 'nothing said';
  if (m.kind === 'start' && was.sit === 'failed, no reason yet') note('A failed task is started again with no reason given', path, warned);
  if (m.kind === 'start' && was.sit === 'blocked') note('A blocked task is started again though nobody answered', path, warned);
  if (m.kind === 'start' && was.sit === 'waiting') note('A task is started while what it needs is not passed', path, warned);
  if (m.kind === 'verdict' && m.result === 'pass' && t.unexplained) note('A task passes and an earlier failure never gets its reason', path, warned);
  if (m.kind === 'drop' && was.status === 'in_progress' && was.who !== m.who) note("One agent drops work another agent has in hand", path, warned);
  if (m.kind === 'drop' && was.status === 'completed') note('Work that is handed in is dropped before anyone grades it', path, warned);
  if (m.kind === 'start' && was.status === 'in_progress') note('One agent takes over work in hand', path, warned);
  if (m.kind === 'task' && st.waves[m.wave]?.closed) note('A task is filed in a wave that is closed', path, warned);
}
function whole(st, path) {
  const now = new Date(T0 + st.n * 60000).toISOString(), wants = attention(st, { now }), all = Object.values(st.tasks), offered = new Set(ready(st).map((t) => t.task));
  for (const t of all) {
    const gone = t.needs.filter((n) => st.tasks[n].status === 'dropped');
    if (shown(st, t) === 'waiting' && gone.length) note('A task waits for ever: what it needs was dropped', path, wants.some((a) => a.id === t.id) ? 'it is under attention' : 'nothing says so');
    if (shown(st, t) === 'waiting' && t.needs.some((n) => sit(st, st.tasks[n]) === 'failed, set aside')) note('A task waits on one that failed and was set aside', path, wants.some((a) => a.id === t.id) ? 'it is under attention' : 'nothing says so');
    if (offered.has(t.id) && t.needs.some((n) => st.tasks[n].status !== 'passed')) note('Work is offered before what it needs has passed', path);
    if (t.status === 'passed' && t.workers.size) note('A passed task still has workers', path);
  }
  for (const w of Object.keys(st.waves)) { const mine = all.filter((t) => t.wave === w); if (waveStatus(st, w) !== 'open' && mine.length && !mine.some((t) => t.status === 'passed')) note('A wave counts as complete or closed and nothing in it passed', path, waveStatus(st, w)); }
}

// ---------- 1. every order of moves: T2 needs T1, both in W1, two agents and an owner ----------
const SEED = [{ kind: 'wave', who: 'lead', wave: 'W1', title: 'First', goal: 'it works' }, file('T1', { wave: 'W1' }), file('T2', { wave: 'W1', needs: ['T1'] })];
const build = (path) => { const st = empty(OPTS); for (const m of [...SEED, ...path]) if (!attempt(st, m)) throw new Error(`a move that was allowed is refused: ${name(m)}`); return st; };
const keyOf = (st) => JSON.stringify([Object.values(st.tasks).map((t) => [t.id, t.status, t.pendingRetry, t.unexplained > 0, t.status === 'in_progress' ? t.who : '', [...t.workers].sort(), Boolean(answered(st, t)), t.asked === true]), Object.values(st.waves).map((w) => w.closed)]);
const LATE = [file('T3', { wave: 'W1' })], MOVES = moves(['T1', 'T2'], ['W1'], WHO, LATE), CAP = Number(process.env.CAP ?? 6000), began = Date.now();
const seen = new Map([[keyOf(build([])), []]]), queue = [[]], sits = new Map(); let steps = 0, tried = 0, ends = 0, deepest = 0;
while (queue.length && seen.size < CAP && Date.now() - began < 45000) {
  const path = queue.shift(), base = build(path), allowed = []; deepest = Math.max(deepest, path.length);
  whole(base, path);
  for (const m of MOVES) {
    tried += 1;
    const st = build(path), t = st.tasks[m.task], was = t ? { sit: sit(st, t), status: t.status, who: t.who } : {}, r = attempt(st, m);
    if (!r) continue;
    steps += 1; allowed.push(m); judge(st, m, was, r, [...path, m]);
    const k = keyOf(st);
    if (!seen.has(k)) { seen.set(k, [...path, m]); queue.push([...path, m]); }
  }
  for (const t of Object.values(base.tasks)) { const s = sit(base, t), e = sits.get(s) ?? { n: 0, can: new Set(), word: new Set(), lane: new Set() }; e.n += 1; e.word.add(say(base, t).label); e.lane.add(laneOf(base, t)); for (const m of allowed) if (m.task === t.id) e.can.add(m.kind); sits.set(s, e); }
  if (!allowed.some((m) => m.kind !== 'task')) ends += 1;
}
console.log(`1. Every order of moves: ${seen.size} different situations, ${steps} allowed moves of ${tried} tried, up to ${deepest} moves deep, ${queue.length ? `STOPPED EARLY with ${queue.length} left` : 'all of them'} (${Math.round((Date.now() - began) / 1000)}s); ${ends} have nothing left to do`);

// ---------- 2. long random walks: twelve tasks, three waves, four agents; each ledger is then read back from its file ----------
let seedN = 7; const rnd = () => { seedN = (seedN * 1103515245 + 12345) % 2147483648; return seedN / 2147483648; };
let walks = 0, lines = 0, differ = 0; const began2 = Date.now();
while (walks < 400 && Date.now() - began2 < 15000) {
  const st = empty(OPTS), who = ['ana', 'ben', 'cy', 'dee'], ids = Array.from({ length: 12 }, (_, i) => `T${i + 1}`), waves = ['W1', 'W2', 'W3'], raw = [], path = [];
  const put = (m) => { const l = mk(st.n)(m.kind, m.who, m); let text; try { text = serialise(st, l); apply(st, JSON.parse(text)); } catch (e) { if (e instanceof Violation) return null; throw e; } raw.push(text); return { warnings: [] }; };
  for (const w of waves) put({ kind: 'wave', who: 'lead', wave: w, title: w, goal: 'it works' });
  ids.forEach((id, i) => put(file(id, { wave: waves[i % 3], needs: i > 2 && rnd() < 0.5 ? [ids[Math.floor(rnd() * i)]] : [] })));
  const all = moves(ids, waves, who);
  for (let i = 0; i < 250; i++) { const m = all[Math.floor(rnd() * all.length)]; if (put(m)) path.push(m); }
  const back = replay(raw.map((x) => x + '\n').join(''), OPTS);
  if (keyOf(back) !== keyOf(st)) { differ += 1; note('A ledger read back from its file says something else', path); }
  walks += 1; lines += raw.length;
}
console.log(`2. Random projects: ${walks}, ${lines} ledger lines, ${differ} read back differently (${Math.round((Date.now() - began2) / 1000)}s)\n`);

console.log('PROBLEMS'); for (const [what, f] of [...found].sort((a, b) => b[1].n - a[1].n)) console.log(`- ${what}: ${f.n} times. LDGR: ${f.detail || '-'}\n    shortest: ${f.path.map(name).join(' > ')}`);

// ---------- 3. the same situations in each language ----------
const LANG = {
  'Today': (s, e) => [...e.word].join('/'),
  'Google only': (s) => ({ waiting: 'New', ready: 'New', in_progress: 'In progress', blocked: 'Blocked', answered: 'Blocked', completed: 'Fixed', passed: 'Verified', dropped: "Won't fix" }[s] ?? 'New'),
  'Fable': (s) => ({ waiting: 'Waiting', ready: 'Ready', in_progress: 'In progress', blocked: 'Blocked', answered: 'Ready', completed: 'Handed in', passed: 'Passed', dropped: 'Dropped', 'failed, to try again': 'Ready' }[s] ?? 'Failed'),
  'Fable, failure kept': (s) => ({ waiting: 'Waiting', ready: 'Ready', in_progress: 'In progress', blocked: 'Blocked', answered: 'Ready', completed: 'Handed in', passed: 'Passed', dropped: 'Dropped', 'failed, to try again': 'Failed, try again' }[s] ?? 'Failed'),
};
console.log('\nSITUATIONS a task was found in, and what may be done there'); for (const [s, e] of sits) console.log(`- ${s} (${e.n}): ${[...e.can].join(', ') || 'nothing'}`);
console.log('\nLANGUAGES'); for (const [lang, word] of Object.entries(LANG)) { const by = new Map(); for (const [s, e] of sits) by.set(word(s, e), [...(by.get(word(s, e)) ?? []), s]); console.log(`- ${lang}: ${by.size} words for ${sits.size} situations. One word for several: ${[...by].filter(([, x]) => x.length > 1).map(([w, x]) => `${w} = ${x.join(' + ')}`).join('; ') || 'none'}`); }
