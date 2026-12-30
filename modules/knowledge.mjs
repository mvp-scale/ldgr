// Knowledge: lessons (tagged with the pattern they show) and assumptions. Both can be superseded; neither is ever rewritten. A lesson a
// task's brief held is scored at that task's first grade, and those that helped come first.
import { LIMITS, bare, nextId, onRecordAs, wrapped } from '../core/engine.mjs';
import { areasOf, sameArea } from './standards.mjs';

const REPEATED = 3;
const LISTED = 10;
const BRIEFED = 3;
const TYPES = { lesson: { list: 'lessons', prefix: 'K' }, assumption: { list: 'assumptions', prefix: 'A' } };
const active = (rows) => rows.filter((r) => !r.superseded);

/** Active lessons per pattern, the most repeated first. */
function patterns(st) {
  const n = new Map();
  for (const l of active(st.mod.knowledge.lessons)) if (l.pattern) n.set(l.pattern, (n.get(l.pattern) ?? 0) + 1);
  return [...n].map(([pattern, count]) => ({ pattern, count })).sort((a, b) => b.count - a.count || a.pattern.localeCompare(b.pattern));
}

const entry = (kind) => ({
  usage: `${kind} "one sentence"${kind === 'lesson' ? ' --pattern <tag>' : ''} [--scope <where>] [--supersedes ${TYPES[kind].prefix}1]`,
  flags: ['--pattern', '--scope', '--supersedes'].filter((f) => kind === 'lesson' || f !== '--pattern'),
  id: new RegExp(`^${TYPES[kind].prefix}\\d+$`),
  line: ({ id, who, text, flag }) => ({ kind, who, [kind]: id, text, pattern: flag.one('--pattern'), scope: flag.one('--scope'),
    supersedes: flag('--supersedes').length ? flag('--supersedes') : undefined }),
});

/** A lesson's record: the share of its first grades that passed, counted as if one more had passed and one more had failed, so a single
 *  grade moves it only a little. One nobody has been graded with stands in the middle. */
const standing = (m, id) => { const s = m.scores[id]; return s ? (s.passed + 1) / (s.shown + 2) : 0.5; };
/** The counts, shown wherever a lesson has them: a few grades mislead. */
const record = (m, id) => { const s = m.scores[id]; return s ? `${s.passed} of ${s.shown} passed first time` : ''; };

/** Rows given newest first, now those that helped first. One of the first `seats` stays with the newest that nobody has been graded with,
 *  or nothing new would ever be tried. */
function helpedFirst(m, newest, seats) {
  const ranked = [...newest].sort((a, b) => standing(m, b.id) - standing(m, a.id));
  const untried = ranked.indexOf(newest.find((r) => !m.scores[r.id]));
  if (untried >= seats) ranked.splice(seats - 1, 0, ...ranked.splice(untried, 1));
  return ranked;
}

/** The few lessons or assumptions a task's brief holds: those for this task and its area, then those for the whole project. */
function briefed(st, t, rows) {
  const m = st.mod.knowledge;
  if (!m[rows].length) return [];
  const areas = areasOf(st, t.id), own = new Map();
  // Many lessons share a scope and every start is replayed through here, so each scope is matched against the areas once.
  const inArea = (scope) => own.get(scope) ?? own.set(scope, areas.some((a) => sameArea(a, scope))).get(scope);
  const near = (r) => [t.id, t.capability, t.domain].includes(r.scope) || inArea(r.scope);
  const newest = [...active(m[rows])].reverse();
  return [newest.filter((r) => r.scope !== 'project' && near(r)), newest.filter((r) => r.scope === 'project')]
    .flatMap((group) => helpedFirst(m, group, BRIEFED)).slice(0, BRIEFED);
}

/** What a task's brief held when it was taken is what its first grade speaks for. The latest grade keeps what was held, for whoever asks
 *  why work failed. */
function score(st, l) {
  const m = st.mod.knowledge;
  if (l.kind === 'start') m.read[l.task] = briefed(st, st.tasks[l.task], 'lessons').map((r) => r.id);
  if (l.kind !== 'verdict') return;
  const first = !m.held[l.task];
  m.held[l.task] = m.read[l.task] ?? [];
  for (const id of first ? m.held[l.task] : []) {
    const s = (m.scores[id] ??= { shown: 0, passed: 0 });
    s.shown += 1;
    if (l.result === 'pass') s.passed += 1;
  }
}

export default {
  id: 'knowledge',
  on: { runs: ['agents'] },
  kinds: ['lesson', 'assumption'],
  dayOne: ['bad-entry'],
  rules: ['no-pattern'],
  init: () => ({ lessons: [], assumptions: [], read: bare(), held: bare(), scores: bare() }),
  assignId(st, l) {
    const t = TYPES[l.kind];
    if (t && !l[l.kind]) l[l.kind] = nextId(t.prefix, st.mod.knowledge[t.list].map((r) => r.id));
  },
  check(st, l, { bad, soft }) {
    const t = TYPES[l.kind];
    if (!t) return;
    const rows = st.mod.knowledge[t.list];
    const id = l[l.kind];
    if (!new RegExp(`^${t.prefix}\\d+$`).test(id) || rows.some((r) => r.id === id)) bad('bad-entry', `${l.kind} id "${id}" is taken or not ${t.prefix}<number>`, 'leave the id out');
    for (const old of l.supersedes ?? []) if (!rows.some((r) => r.id === old)) bad('bad-entry', `no ${l.kind} "${old}" to supersede`, `name an existing ${l.kind} id`);
    if (l.kind === 'lesson' && !l.pattern) soft('no-pattern', 'a lesson names the pattern it shows, so repeats can be counted', 'add --pattern <short-tag>');
  },
  /** A lesson typed again while it still stands is the same lesson. */
  repeats(st, l) {
    if (l.kind !== 'lesson') return null;
    const on = onRecordAs(st, l, (x) => !st.mod.knowledge.lessons.find((r) => r.id === x.lesson).superseded);
    return on ? { id: on.lesson, line: on } : null;
  },
  commit(st, l) {
    score(st, l);
    const t = TYPES[l.kind];
    if (!t) return;
    const rows = st.mod.knowledge[t.list];
    for (const r of rows) if ((l.supersedes ?? []).includes(r.id) && !r.superseded) Object.assign(r, { superseded: true, replaced_by: l[l.kind] });
    rows.push({ id: l[l.kind], ts: l.ts, text: l.text, ...(l.kind === 'lesson' ? { pattern: l.pattern ?? '' } : {}), scope: l.scope ?? 'project', superseded: false, replaced_by: null });
  },
  verbs: {
    lesson: entry('lesson'),
    assumption: entry('assumption'),
    lessons: {
      usage: `lessons [word]    what was learned, what helped first (at most ${LISTED}); a word narrows it by pattern, scope or text`,
      run: ({ st, args }) => {
        const word = args.join(' ').toLowerCase(), m = st.mod.knowledge;
        const hits = helpedFirst(m, active(m.lessons).filter((l) => [l.pattern, l.scope, l.text].some((x) => String(x).toLowerCase().includes(word))).reverse(), LISTED);
        for (const l of hits.slice(0, LISTED)) console.log([`${l.id}  [${l.pattern || 'no pattern'}] ${l.text.slice(0, LIMITS.text)}${l.scope === 'project' ? '' : ` (${l.scope})`}`, record(m, l.id)].filter(Boolean).join(' · '));
        if (hits.length > LISTED) console.log(`and ${hits.length - LISTED} more: narrow it with a word`);
        if (!hits.length) console.log('no lesson matches');
        return 0;
      },
    },
  },
  /** A lesson or an assumption by its id. */
  named(st, id) {
    const m = st.mod.knowledge, r = [...m.lessons, ...m.assumptions].find((x) => x.id === id);
    return r ? { ...r, rows: [[r.pattern, record(m, id)].filter(Boolean).join(' · ')].filter(Boolean) } : null;
  },
  /** A few lessons, the ones that helped first, then the newest few assumptions. */
  brief(st, t) {
    return Object.entries({ lesson: 'lessons', assumed: 'assumptions' }).flatMap(([label, rows]) => briefed(st, t, rows).flatMap((r) => {
      const counts = record(st.mod.knowledge, r.id), tail = counts ? ` (${counts})` : '';
      return wrapped(label, `${r.id} ${r.text}${tail}`, LIMITS.text + tail.length);
    }));
  },
  go: (st, { level }) => {
    // Which lessons repeat is read when work is planned.
    const top = level === 'planner' ? patterns(st).slice(0, 3) : [];
    return top.length ? [`Lesson patterns: ${top.map((p) => `${p.pattern} x${p.count}`).join(', ')}`] : [];
  },
  view(st) {
    const { lessons, assumptions } = st.mod.knowledge;
    return { lessons: [...lessons].reverse(), assumptions: [...assumptions].reverse(), patterns: patterns(st) };
  },
  attention: (st) => patterns(st).filter((p) => p.count >= REPEATED)
    .map((p) => ({ type: 'Note', tone: 'info', why: `The "${p.pattern}" lesson has repeated ${p.count} times: fix the cause or make it a rule`, href: '#/lessons', id: p.pattern })),
};
