// Standards: the goals the whole project is measured on, the approach it takes, and the practices it holds to. All are lines, so they
// grow with the work: a lesson that proves itself becomes a practice, and one that does not help is superseded. Briefs carry what applies.
// A goal is stored as an `aim` line, because `goal` lines belong to capability goals.
import { nextId, wrapped } from '../core/engine.mjs';

const MANY = 7;                     // provisional: more practices than this in one area and nobody reads them
const CONFIDENCE = { here: 'proven here', elsewhere: 'proven elsewhere', new: 'new: try it first' };
const LAB = 'tried once, in a lab', START = 'starting point';

/** Practices to start from, by area. `all` applies to every task. */
export const PACKS = {
  base: ['all', LAB, [
    ['The spec decides. Report a gap as an unknown; never fill it with a rule or a gate of your own', 'every refusal traces to the spec'],
    ['A failure, a repeat, or two at once never leaves a wrong or a double record', 'fail a save, repeat a request, send two together; count the records'],
    ['Anything about people or money can be explained later: who, what, when', 'do each action once; find its entry'],
    ['Refuse bad input with a clear reason and save nothing', 'try missing, empty, wrong and impossible values'],
    ['Prove it from an empty start, using only what the spec gives, as a stranger would', 'the first test sets nothing up by hand'],
  ]],
  money: ['money', LAB, [['Count money in whole cents', 'add 0.10 and 0.20 a hundred times'], ['Every balance can be rebuilt from its records', 'add up the records; compare to the cent']]],
  ui: ['ui', START, [['One main action on each screen', 'a stranger says what to do in five seconds'], ['Works by keyboard, on a phone and in dark mode', 'do the main task each way'], ['Empty, loading and error states say what to do next', 'force each one and read it']]],
  database: ['database', START, [['A change to a live table can be undone', 'apply it, undo it, compare'], ['Rules that must hold live in the database', 'write a bad row directly; it is refused']]],
  architecture: ['architecture', START, [['A new part needs a recorded decision', 'compare what runs with the decisions'], ['Parts talk through an agreed contract', 'break one side; its contract test fails first']]],
  ai: ['ai', START, [['Judge quality on cases never used for tuning', 'count the cases both sets share: 0'], ['Every answer points to its source', 'find each quote word for word'], ['Running it again never pays twice', 'rerun finished items; count paid calls: 0']]],
  'new-ground': ['new-ground', START, [['Answer first the question that could end the project', 'wave 1 is one trial with a limit'], ['No, because: a failed idea is a result', 'each miss has its figure and its cause']]],
};

const S = (st) => st.mod.standards;
const active = (rows) => rows.filter((r) => !r.superseded);
const area = (x) => String(x).trim().toLowerCase().replace(/\s+/g, '-');
const same = (a, b) => a.toLowerCase().replace(/\W+/g, '') === b.toLowerCase().replace(/\W+/g, '');
const applying = (st, id) => active(S(st).practices).filter((p) => p.area === 'all' || (S(st).tasks[id]?.areas ?? []).includes(p.area));
const some = (list) => (list.length ? list : undefined);
const evidence = (flag) => some(flag('--evidence').map((x) => { const at = x.indexOf(':'); return at > 0 ? { type: x.slice(0, at), ref: x.slice(at + 1) } : { type: x, ref: '' }; }));
const proven = (e) => Array.isArray(e) && e.length > 0 && e.every((x) => x?.type && x.ref);
const figure = (g) => `${g.measure}: ${g.now ?? 'not measured yet'}, target ${g.target}`;
const record = (p) => (p.judged ? `held on ${p.judged} checked ${p.judged === 1 ? 'task' : 'tasks'}, ${p.first} passed first time` : p.basis);

function list(st) {
  const { goals, approach: a } = S(st), out = [];
  out.push('Goals', ...(active(goals).length ? active(goals).map((g) => `  ${g.id}  ${g.text}\n      ${figure(g)}`) : ['  none yet: ldgr goal "..." --measure "what is counted" --target "0 of 200"']));
  out.push('', 'Approach', a ? `  ${a.text} (${CONFIDENCE[a.confidence]})\n  tests: ${a.tests}${a.unknown.map((u) => `\n  unknown: ${u}`).join('')}` : '  none yet: ldgr approach "..." --tests "..." --confidence new');
  out.push('', 'Practices', ...(active(S(st).practices).length ? active(S(st).practices).map((p) => `  ${p.id}  [${p.area}] ${p.text}\n      check: ${p.check}; ${record(p)}`) : ['  none yet: ldgr standards --start base']));
  return out.join('\n');
}

export default {
  id: 'standards',
  title: 'Goals & practices',
  pages: ['standards'],
  on: { runs: ['agents'] },
  kinds: ['aim', 'approach', 'practice'],
  dayOne: ['bad-standard'],
  rules: ['many-practices', 'no-aim'],
  init: () => ({ goals: [], practices: [], approach: null, tasks: {}, used: {} }),
  assignId(st, l) {
    if (l.kind === 'aim' && !l.aim) l.aim = nextId('G', S(st).goals.map((g) => g.id));
    if (l.kind === 'practice' && !l.practice) l.practice = nextId('S', S(st).practices.map((p) => p.id));
  },
  check(st, l, { bad, soft, replay }) {
    const { goals, practices } = S(st);
    const wrong = (why, fix) => bad('bad-standard', why, fix);
    const need = (field, why, fix) => { if (typeof l[field] !== 'string' || !l[field].trim()) wrong(why, fix); };
    if (l.kind === 'aim') {
      if (!/^G\d+$/.test(l.aim)) wrong(`goal id "${l.aim}"`, 'leave the id out, or use G<number>');
      const known = goals.find((g) => g.id === l.aim);
      if (known) {
        need('now', `${l.aim} exists; what is its latest figure?`, `ldgr goal ${l.aim} --now "0 of 200" --evidence type:ref (to change the goal itself, file a new one with --supersedes ${l.aim})`);
        if (l.measure || l.target) wrong(`the measure of ${l.aim} does not move`, `file a new goal with --supersedes ${l.aim}`);
      } else {
        need('measure', 'a goal says what is counted', 'add --measure "wrong balances"');
        need('target', 'a goal says what is good enough', 'add --target "0 of 200"');
      }
      if (l.now !== undefined && !proven(l.evidence)) wrong('a figure needs evidence', 'add --evidence type:ref');
      for (const id of l.supersedes ?? []) if (!goals.some((g) => g.id === id)) wrong(`no goal "${id}" to supersede`, 'name an existing goal');
    }
    if (l.kind === 'practice') {
      if (!/^S\d+$/.test(l.practice) || practices.some((p) => p.id === l.practice)) wrong(`practice id "${l.practice}" is taken or not S<number>`, 'leave the id out');
      need('check', 'a practice nobody can check is only a wish', 'add --check "how someone else would test it"');
      need('area', 'a practice says where it applies', 'add --area <area>, or --area all');
      for (const id of l.supersedes ?? []) if (!practices.some((p) => p.id === id)) wrong(`no practice "${id}" to supersede`, 'name an existing practice');
      if (l.from && !st.mod.knowledge?.lessons?.some((k) => k.id === l.from)) wrong(`no lesson "${l.from}"`, 'name the lesson it came from, or none');
      const twin = active(practices).find((p) => p.area === l.area && same(p.text, l.text) && !(l.supersedes ?? []).includes(p.id));
      if (twin && !replay) wrong(`${twin.id} already says this`, 'nothing to do: it is held');
      if (active(practices).filter((p) => p.area === l.area && !(l.supersedes ?? []).includes(p.id)).length >= MANY) soft('many-practices', `"${l.area}" already holds ${MANY} practices`, 'supersede one that has not helped; a short list gets followed');
    }
    if (l.kind === 'approach') {
      need('tests', 'an approach says how it will be tested', 'add --tests "test first", "trial with a limit", "old against new" or "people try it"');
      if (!Object.hasOwn(CONFIDENCE, l.confidence ?? '')) wrong(`confidence "${l.confidence ?? ''}"`, `use one of: ${Object.keys(CONFIDENCE).join(', ')}`);
    }
    if (l.kind === 'task' && !replay) {
      for (const id of l.moves ?? []) if (!active(goals).some((g) => g.id === id)) wrong(`no goal "${id}"`, 'see ldgr standards');
      if (active(goals).length && !l.moves?.length) soft('no-aim', 'a task names the goal it moves', `add --moves ${active(goals)[0].id}, or ask why the task is here`);
    }
  },
  commit(st, l) {
    const m = S(st), retire = (rows) => { for (const r of rows) if ((l.supersedes ?? []).includes(r.id)) r.superseded = true; };
    if (l.kind === 'aim') {
      const known = m.goals.find((g) => g.id === l.aim);
      if (known) Object.assign(known, { now: l.now, measured: l.ts });
      else { retire(m.goals); m.goals.push({ id: l.aim, text: l.text, measure: l.measure, target: l.target, now: l.now ?? null, measured: l.now ? l.ts : null, superseded: false }); }
    } else if (l.kind === 'practice') {
      retire(m.practices);
      m.practices.push({ id: l.practice, text: l.text, check: l.check, area: l.area, basis: l.basis ?? 'from this project', from: l.from ?? null, judged: 0, first: 0, superseded: false });
    } else if (l.kind === 'approach') m.approach = { text: l.text, tests: l.tests, confidence: l.confidence, unknown: l.unknown ?? [], ts: l.ts, who: l.who };
    else if (l.kind === 'task') m.tasks[l.task] = { areas: l.areas ?? [], moves: l.moves ?? [], judged: false };
    else if (l.kind === 'start') m.used[l.task] ??= applying(st, l.task).map((p) => p.id);
    else if (l.kind === 'verdict' && m.tasks[l.task] && !m.tasks[l.task].judged) {
      // Only the first verdict counts: it says whether the practices helped before anyone had to be told.
      m.tasks[l.task].judged = true;
      for (const p of m.practices) if ((m.used[l.task] ?? []).includes(p.id)) { p.judged += 1; if (l.result === 'pass') p.first += 1; }
    }
  },
  extend: {
    task: {
      flags: ['--area', '--moves'], usage: '[--area money --moves G1]',
      line: ({ flag }) => ({ areas: some(flag.list('--area').map(area)), moves: some(flag.list('--moves')) }),
    },
  },
  verbs: {
    goal: {
      usage: 'goal "what must be true" --measure "what is counted" --target "0 of 200" [--supersedes G1]   |   goal G1 --now "3 of 200" --evidence type:ref',
      flags: ['--measure', '--target', '--now', '--evidence', '--supersedes'], id: /^G\d+$/,
      line: ({ id, who, text, flag }) => ({ kind: 'aim', who, aim: id, text: text || (id ? `${id} is now ${flag.one('--now') ?? ''}` : ''), measure: flag.one('--measure'), target: flag.one('--target'), now: flag.one('--now'),
        evidence: evidence(flag), supersedes: some(flag.list('--supersedes')) }),
    },
    approach: {
      usage: 'approach "how we will do it" --tests "how we will know" --confidence new|elsewhere|here [--unknown "what nobody has decided"]',
      flags: ['--tests', '--confidence', '--unknown'],
      line: ({ who, text, flag }) => ({ kind: 'approach', who, text, tests: flag.one('--tests'), confidence: flag.one('--confidence'), unknown: some(flag('--unknown')) }),
    },
    practice: {
      usage: 'practice "a rule an agent can follow" --check "how someone else tests it" --area <area>|all [--from K1] [--supersedes S1]',
      flags: ['--check', '--area', '--from', '--supersedes'], id: /^S\d+$/,
      line: ({ id, who, text, flag }) => ({ kind: 'practice', who, practice: id, text, check: flag.one('--check'), area: flag.one('--area') ? area(flag.one('--area')) : undefined, from: flag.one('--from'), supersedes: some(flag.list('--supersedes')) }),
    },
    standards: {
      usage: `standards    the goals, the approach and the practices   |   standards --start base,money    begin from: ${Object.keys(PACKS).join(', ')}`,
      flags: ['--start'],
      run: ({ project, st, flag, who, append }) => {
        const names = flag.list('--start');
        if (!names.length) { console.log(list(st)); return 0; }
        const odd = names.find((n) => !Object.hasOwn(PACKS, n));
        if (odd) { console.log(`refused: no pack "${odd}"\n  fix: choose from ${Object.keys(PACKS).join(', ')}`); return 1; }
        const r = append(project, (now) => names.flatMap((n) => { const [where, basis, rows] = PACKS[n]; return rows.map(([text, check]) => ({ kind: 'practice', who, text, check, area: where, basis })); })
          .filter((l) => !active(S(now).practices).some((p) => p.area === l.area && same(p.text, l.text))), { who });
        if (!r.ok) { console.log(`refused: ${r.why}${r.fix ? `\n  fix: ${r.fix}` : ''}`); return 1; }
        console.log(r.lines.length ? `${r.lines.length} practices held (${r.lines[0].practice} to ${r.lines.at(-1).practice})` : 'already held');
        return 0;
      },
    },
  },
  brief(st, t) {
    const m = S(st), out = [], moves = m.tasks[t.id]?.moves ?? [];
    const aims = active(m.goals).filter((g) => !moves.length || moves.includes(g.id));
    for (const g of aims) out.push(...wrapped('aim', `${g.id} ${g.text}`), ...wrapped('', figure(g)));
    if (m.approach) {
      out.push(...wrapped('approach', `${m.approach.text} (${CONFIDENCE[m.approach.confidence]})`), ...wrapped('tests', m.approach.tests));
      for (const u of m.approach.unknown) out.push(...wrapped('unknown', u), ...wrapped('', 'Not decided: do not guess; say what you assumed.'));
    }
    for (const p of applying(st, t.id)) out.push(...wrapped('hold to', `${p.id} ${p.text}`), ...wrapped('', `check: ${p.check}`));
    return out;
  },
  go: (st) => (active(S(st).goals).length ? ['Goals', ...active(S(st).goals).map((g) => `  - ${g.id} ${g.text}. ${figure(g)}`)] : []),
  view: (st) => ({ goals: S(st).goals, approach: S(st).approach, practices: S(st).practices }),
  attention: (st) => active(S(st).goals).filter((g) => g.now === null).map((g) => ({ tone: 'info', why: `Goal ${g.id} has never been measured: ${g.measure}`, href: '#/standards', id: g.id })),
};
