// Knowledge: lessons (tagged with the pattern they show) and assumptions. Both can be superseded; neither is ever rewritten.
import { LIMITS, nextId, onRecordAs, wrapped } from '../core/engine.mjs';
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

export default {
  id: 'knowledge',
  on: { runs: ['agents'] },
  kinds: ['lesson', 'assumption'],
  dayOne: ['bad-entry'],
  rules: ['no-pattern'],
  init: () => ({ lessons: [], assumptions: [] }),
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
      usage: `lessons [word]    what was learned, newest first (at most ${LISTED}); a word narrows it by pattern, scope or text`,
      run: ({ st, args }) => {
        const word = args.join(' ').toLowerCase();
        const hits = active(st.mod.knowledge.lessons).filter((l) => [l.pattern, l.scope, l.text].some((x) => String(x).toLowerCase().includes(word))).reverse();
        for (const l of hits.slice(0, LISTED)) console.log(`${l.id}  [${l.pattern || 'no pattern'}] ${l.text.slice(0, LIMITS.text)}${l.scope === 'project' ? '' : ` (${l.scope})`}`);
        if (hits.length > LISTED) console.log(`and ${hits.length - LISTED} more: narrow it with a word`);
        if (!hits.length) console.log('no lesson matches');
        return 0;
      },
    },
  },
  /** The newest few lessons, then the newest few assumptions: first those for this task and its area, then those for the whole project. */
  brief(st, t) {
    const near = (r) => [t.id, t.capability, t.domain].includes(r.scope) || areasOf(st, t.id).some((a) => sameArea(a, r.scope));
    return Object.entries({ lesson: 'lessons', assumed: 'assumptions' }).flatMap(([label, rows]) => {
      const newest = [...active(st.mod.knowledge[rows])].reverse();
      return [...newest.filter((r) => r.scope !== 'project' && near(r)), ...newest.filter((r) => r.scope === 'project')].slice(0, BRIEFED)
        .flatMap((r) => wrapped(label, `${r.id} ${r.text}`));
    });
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
