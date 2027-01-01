// Runs: things that work away from the session (jobs, batches, agents). A run line says what runs where, when it should end and the
// command that collects the result. The command is stored and shown; the ledger never runs it.
import { bare, nextId } from '../core/engine.mjs';

const FAR = 100 * 365 * 864e5;

const STATES = ['running', 'done', 'failed', 'stopped'];
const ended = (r) => r.state !== 'running';
const late = (r, now) => !ended(r) && r.est_end != null && Date.parse(r.est_end) < Date.parse(now);
const all = (st) => Object.values(st.mod.runs.runs);
/** A failed run is warned about for a day after it ends, and stays beside the running ones for as long. */
const justFailed = (r, now) => r.state === 'failed' && Date.parse(now) - Date.parse(r.ended) < 864e5;

/** "+30m", "+2h", "+1d" from now, or any date-time; text that is neither is left for the check to refuse. */
function eta(x) {
  if (x === undefined) return undefined;
  const rel = /^\+(\d+)([mhd])$/.exec(x);
  if (rel) {
    const after = Number(rel[1]) * { m: 6e4, h: 36e5, d: 864e5 }[rel[2]];
    return after <= FAR ? new Date(Date.now() + after).toISOString() : x;          // more than a century ahead is a typing mistake
  }
  return Number.isNaN(Date.parse(x)) ? x : new Date(x).toISOString();
}

export default {
  id: 'runs',
  on: { runs: ['jobs', 'paid-models'] },
  kinds: ['run'],
  dayOne: ['bad-run'],
  init: () => ({ runs: bare() }),
  busy(st) {
    const live = all(st).filter((r) => !ended(r));
    return live.length ? [`${live.length} ${live.length === 1 ? 'run is' : 'runs are'} still running (${live.map((r) => r.id).join(', ')})`, `record how it ended first: ldgr run ${live[0].id} --state done`] : null;
  },
  assignId(st, l) {
    if (l.kind === 'run' && !l.run) l.run = nextId('R', Object.keys(st.mod.runs.runs));
  },
  check(st, l, { bad }) {
    if (l.kind !== 'run') return;
    const known = st.mod.runs.runs[l.run];
    if (typeof l.run !== 'string' || !/^\S{1,60}$/.test(l.run)) bad('bad-run', 'a run id is one word of at most 60 characters', 'give an id without spaces, or leave it out');
    if (!STATES.includes(l.state)) bad('bad-run', `run state "${l.state}"`, `use one of: ${STATES.join(', ')}`);
    if (known && ended(known)) bad('bad-run', `run ${l.run} already ended (${known.state})`, 'record a new run with a new id');
    if (!known && (typeof l.what !== 'string' || !l.what.trim())) bad('bad-run', 'a new run says what runs', 'add --what "..."');
    if (l.est_end !== undefined && Number.isNaN(Date.parse(l.est_end))) bad('bad-run', `"${l.est_end}" is not a time`, 'use --eta +30m, +2h, +1d or a date-time');
    if (l.task && !st.tasks[l.task]) bad('unknown-task', `no task "${l.task}"`, 'name a task that exists, or none');
  },
  commit(st, l) {
    const m = st.mod.runs;
    if (l.kind === 'run') {
      const r = (m.runs[l.run] ??= { id: l.run, what: '', where: '', task: null, state: 'running', started: l.ts, ended: null, est_end: null, collect: null });
      for (const k of ['what', 'where', 'task', 'est_end', 'collect']) if (l[k] !== undefined) r[k] = l[k];
      r.state = l.state;
      if (ended(r)) r.ended = l.ts;
    }
  },
  verbs: {
    run: {
      usage: 'run [id] --what "..." [--where "..."] [--state running|done|failed|stopped] [--eta +30m] [--collect "cmd"] [--task T1]',
      flags: ['--what', '--where', '--state', '--eta', '--collect', '--task'],
      id: /^\S+$/,
      line: ({ id, who, text, flag, st }) => {
        const known = st.mod.runs.runs[id];
        const state = flag.one('--state') ?? known?.state ?? 'running';
        return { kind: 'run', who, run: id, what: flag.one('--what') ?? (known ? undefined : text || undefined), where: flag.one('--where'), state,
          est_end: eta(flag.one('--eta')), collect: flag.one('--collect'), task: flag.one('--task'), text: text || `run ${id ? `${id} ` : ''}${state}` };
      },
    },
    runs: {
      usage: 'runs    what is running now, and what is late',
      writesNothing: true,
      run: ({ st }) => {
        const now = new Date().toISOString();
        const live = all(st).filter((r) => !ended(r));
        for (const r of live) console.log(`${r.id}  ${late(r, now) ? 'LATE' : 'running'}  ${r.what}${r.where ? ` (${r.where})` : ''}${r.collect ? `  collect: ${r.collect}` : ''}`);
        if (!live.length) console.log('nothing is running');
        return 0;
      },
    },
  },
  brief: (st, t) => all(st).filter((r) => r.task === t.id && !ended(r)).map((r) => `running  ${r.id} ${r.what}${r.collect ? `; collect: ${r.collect}` : ''}`),
  go: (st, { now }) => {
    const live = all(st).filter((r) => !ended(r));
    return live.length ? ['Running now', ...live.map((r) => `  ${r.id} ${late(r, now) ? '(late) ' : ''}${r.what}${r.collect ? `; collect: ${r.collect}` : ''}`)] : [];
  },
  view(st, { now }) {
    const running = all(st).filter((r) => !ended(r)).map((r) => ({ id: r.id, what: r.what, where: r.where, task: r.task, started: r.started, est_end: r.est_end, late: late(r, now), collect: r.collect }));
    const recent = all(st).filter(ended).sort((a, b) => b.ended.localeCompare(a.ended)).slice(0, 20)
      .map((r) => ({ id: r.id, what: r.what, task: r.task, state: r.state, started: r.started, ended: r.ended }));
    const failed = all(st).filter((r) => justFailed(r, now)).map((r) => ({ id: r.id, what: r.what, where: r.where, task: r.task, started: r.started, ended: r.ended, collect: r.collect }));
    return { running, failed, recent };
  },
  attention(st, { now }) {
    return [
      ...all(st).filter((r) => late(r, now)).map((r) => ({ type: 'Late', tone: 'warn', why: `Run ${r.id} is late: ${r.what}`, href: '#/overview/runs', id: r.id })),
      ...all(st).filter((r) => justFailed(r, now)).map((r) => ({ type: 'Fix', tone: 'warn', why: `Run ${r.id} failed: ${r.what}`, href: '#/overview/runs', id: r.id })),
    ];
  },
};
