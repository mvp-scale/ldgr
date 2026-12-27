// Standards: the goals the whole project is measured on, the approach it takes, and the practices it holds to. All are lines, so they
// grow with the work: a lesson that proves itself becomes a practice, and one that does not help is superseded. Briefs carry what applies.
// A wave pauses before its first work when there is no goal or no practice for its area. A recon task then proposes them, and they are held
// once a different agent passes that task: what the project holds to goes through the same loop as the work.
// A goal is stored as an `aim` line, because `goal` lines belong to capability goals.
import { LIMITS, nextId, normWho, wrapped } from '../core/engine.mjs';
import { changesRules, due, stage } from '../core/stage.mjs';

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
const active = (rows) => rows.filter((r) => !r.superseded && !r.proposed);
const proposals = (rows, task) => rows.filter((r) => !r.superseded && r.proposed && (!task || r.proposed === task));
/** An area as one plain word, whatever was typed: letters and figures of any language, joined by hyphens, so it is safe in a command. */
const area = (x) => String(x).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
const areas = (list) => [...new Set(list.map(area))].filter(Boolean);
const same = (a, b) => a.toLowerCase().replace(/\W+/g, '') === b.toLowerCase().replace(/\W+/g, '');
/** What a task draws from: what it names itself, or else what its wave names. */
const drawn = (st, id, field) => { const own = S(st).tasks[id]?.[field] ?? []; return own.length ? own : S(st).waves[st.tasks[id]?.wave]?.[field] ?? []; };
export const areasOf = (st, id) => drawn(st, id, 'areas');
export const sameArea = (a, b) => area(a) === area(b);
const applying = (st, id) => active(S(st).practices).filter((p) => p.area === 'all' || areasOf(st, id).some((a) => sameArea(a, p.area)));
/** The decisions still standing that apply to a task: those for its own areas, and those for every area. */
const settled = (st, id) => st.decisionLog.filter((d) => !d.superseded && d.areas.some((a) => a === 'all' || areasOf(st, id).some((b) => sameArea(a, b))));
const isTask = (id) => /^[TB]\d+$/.test(id ?? '');

/** What is still missing before work on these areas can be judged and kept consistent: a live goal, and a practice for each area. */
function missing(st, areas, moves) {
  const { goals, practices } = S(st), out = [];
  if (!active(goals).some((g) => !moves.length || moves.includes(g.id))) out.push('no goal that can be measured');
  const bare = areas.length ? areas.filter((a) => !active(practices).some((p) => sameArea(p.area, a))) : active(practices).length ? [] : ['this work'];
  if (bare.length) out.push(`no practices for ${bare.join(', ')}`);
  return { out, bare: bare.filter((a) => a !== 'this work') };
}
const recon = (areas, wave) => { const a = areas[0] ?? 'all'; return `ldgr task "Recon: ${a === 'all' ? 'the project' : a}" --recon ${a}${wave ? ` --wave ${wave}` : ''} --accept "one measured goal and at most ${MANY} checkable practices" --step "ask and look" --step "propose"`; };
const GOAL = 'ldgr goal "what must be true" --measure "what is counted" --target "0 of 200"';
/** The way round a recon: a goal of the owner's own, and a tested few practices when there is a pack for the area. */
const packs = ({ bare, out }) => {
  const known = bare.filter((a) => Object.hasOwn(PACKS, a)), aimless = out.some((x) => x.startsWith('no goal')), helps = known.length === bare.length;
  const ways = [...(aimless ? [GOAL] : []), ...(out.length > (aimless ? 1 : 0) && helps ? [`ldgr standards --start ${['base', ...known].join(',')}`] : [])];
  return ways.length && helps ? `; or, if you already know: ${ways.join(' and ')}` : '';
};
const some = (list) => (list.length ? list : undefined);
const evidence = (flag) => some(flag('--evidence').map((x) => { const at = x.indexOf(':'); return at > 0 ? { type: x.slice(0, at), ref: x.slice(at + 1) } : { type: x, ref: '' }; }));
const proven = (e) => Array.isArray(e) && e.length > 0 && e.every((x) => x?.type && x.ref);
const figure = (g) => `${g.measure}: ${g.now ?? 'not measured yet'}, target ${g.target}`;
const record = (p) => (p.judged ? `held on ${p.judged} checked ${p.judged === 1 ? 'task' : 'tasks'}, ${p.first} passed first time` : p.basis);

const proposal = (r) => `${r.id} ${r.text}${r.measure ? `; ${r.measure}, target ${r.target}` : `; [${r.area}] check: ${r.check}`}${r.replaces.length ? `; replaces ${r.replaces.join(', ')}` : ''}`;

function list(st) {
  const { goals, approach: a } = S(st), out = [];
  out.push('Goals', ...(active(goals).length ? active(goals).map((g) => `  ${g.id}  ${g.text}\n      ${figure(g)}`) : ['  none yet: ldgr goal "..." --measure "what is counted" --target "0 of 200"']));
  out.push('', 'Approach', a ? `  ${a.text} (${CONFIDENCE[a.confidence]})\n  tests: ${a.tests}${a.unknown.map((u) => `\n  unknown: ${u}`).join('')}` : '  none yet: ldgr approach "..." --tests "..." --confidence new');
  out.push('', 'Practices', ...(active(S(st).practices).length ? active(S(st).practices).map((p) => `  ${p.id}  [${p.area}] ${p.text}\n      check: ${p.check}; ${record(p)}`) : ['  none yet: ldgr standards --start base']));
  const waiting = [...proposals(goals), ...proposals(S(st).practices)];
  if (waiting.length) out.push('', 'Proposed, waiting for a grade', ...waiting.map((r) => `  ${proposal(r)} (${r.proposed})`));
  return out.join('\n');
}

export default {
  id: 'standards',
  on: { runs: ['agents'] },
  kinds: ['aim', 'approach', 'practice'],
  dayOne: ['bad-standard', 'wave-not-ready', 'locked'],
  rules: ['many-practices', 'no-aim'],
  init: () => ({ goals: [], practices: [], approach: null, tasks: {}, waves: {}, used: {}, proposers: {}, locked: null }),
  busy: (st) => { const r = [...proposals(S(st).goals), ...proposals(S(st).practices)][0]; return r ? `${r.proposed} has proposals waiting for a grade` : null; },
  assignId(st, l) {
    if (l.kind === 'aim' && !l.aim) l.aim = nextId('G', S(st).goals.map((g) => g.id));
    if (l.kind === 'practice' && !l.practice) l.practice = nextId('S', S(st).practices.map((p) => p.id));
  },
  check(st, l, { bad, soft, replay }) {
    const { goals, practices } = S(st);
    const wrong = (why, fix) => bad('bad-standard', why, fix);
    const need = (field, why, fix) => { if (typeof l[field] !== 'string' || !l[field].trim()) wrong(why, fix); };
    if (!replay && S(st).locked && changesRules(l, st)) bad('locked', 'the project is locked, so its rules do not change', 'ask the owner; to unlock: ldgr decision "why" --lock off --evidence file:<notes> --who <owner>');
    if (l.lock !== undefined && !['on', 'off'].includes(l.lock)) wrong(`lock "${l.lock}"`, 'use --lock on or --lock off');
    if (l.lock === 'on' && !replay && stage(st).name !== 'ready to lock') wrong(S(st).locked ? 'the project is locked already' : `not ready to lock: ${stage(st).why}`, 'see ldgr go');
    // A proposal is made while its task is in hand, so whoever grades the task sees all of it.
    if (l.kind === 'aim' && l.from && !isTask(l.from) && !replay) wrong(`"${l.from}" is not a task`, 'name the task that proposes it, such as --from T7, or none');
    if (['aim', 'practice'].includes(l.kind) && isTask(l.from) && !replay && st.tasks[l.from]?.status !== 'in_progress') {
      const from = st.tasks[l.from], over = from && !['open', 'failed', 'blocked'].includes(from.status);
      wrong(`${l.from} ${from ? 'is not in progress' : 'does not exist'}, so it cannot propose anything`, from && !over ? `ldgr start ${l.from} --who <you>` : `file a new recon: ${recon([l.area ? area(l.area) : 'all'])}`);
    }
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
      if (l.area.includes(',') && !replay) wrong('a practice has one area', 'file it once for each, or use --area all');
      for (const id of l.supersedes ?? []) if (!practices.some((p) => p.id === id)) wrong(`no practice "${id}" to supersede`, 'name an existing practice');
      if (l.from && !isTask(l.from) && !st.mod.knowledge?.lessons?.some((k) => k.id === l.from)) wrong(`no lesson "${l.from}"`, 'name the lesson it came from, the task that proposes it, or none');
      const held = [...active(practices), ...(isTask(l.from) ? proposals(practices, l.from) : [])];
      const twin = held.find((p) => p.area === l.area && same(p.text, l.text) && !(l.supersedes ?? []).includes(p.id));
      if (twin && !replay) wrong(`${twin.id} already says this`, 'nothing to do: it is held');
      if (held.filter((p) => p.area === l.area && !(l.supersedes ?? []).includes(p.id)).length >= MANY) soft('many-practices', `"${l.area}" already holds ${MANY} practices`, 'supersede one that has not helped; a short list gets followed');
    }
    if (l.kind === 'approach') {
      need('tests', 'an approach says how it will be tested', 'add --tests "test first", "trial with a limit", "old against new" or "people try it"');
      if (!Object.hasOwn(CONFIDENCE, l.confidence ?? '')) wrong(`confidence "${l.confidence ?? ''}"`, `use one of: ${Object.keys(CONFIDENCE).join(', ')}`);
    }
    if (l.kind === 'verdict' && !replay && (S(st).proposers[l.task] ?? []).includes(normWho(l.who))) bad('self-verdict', `${l.who} proposed some of what ${l.task} brings, so cannot grade it`, 'have a different agent give the verdict');
    if (l.kind === 'wave' && !replay) for (const id of l.moves ?? []) if (!active(goals).some((g) => g.id === id)) wrong(`no goal "${id}"`, 'see ldgr standards');
    if (l.kind === 'start' && !replay && !l.imported) {
      // Judged once for a wave, at its first work: after that the wave is under way.
      const w = st.tasks[l.task]?.wave;
      if (w && !S(st).waves[w]?.started && !S(st).tasks[l.task]?.recon && !st.exceptions.some((x) => x.task === l.task && x.rule === 'wave-not-ready')) {
        const areas = [...new Set([...(S(st).waves[w]?.areas ?? []), ...areasOf(st, l.task)])], gap = missing(st, areas, drawn(st, l.task, 'moves'));
        if (gap.out.length) bad('wave-not-ready', `${w} is paused: ${gap.out.join(', and ')}`, `do a short recon: ${recon(gap.bare.length ? gap.bare : areas, w)}${packs(gap)}; to go anyway, the owner says so: ldgr exception ${l.task} --rule wave-not-ready --evidence type:ref "why"`);
      }
    }
    if (l.kind === 'task' && !replay) {
      for (const id of l.moves ?? []) if (!active(goals).some((g) => g.id === id)) wrong(`no goal "${id}"`, 'see ldgr standards');
      if (active(goals).length && !l.moves?.length && !l.recon && !S(st).waves[l.wave]?.moves.length) soft('no-aim', 'a task names the goal it moves', `add --moves ${active(goals)[0].id}, or ask why the task is here`);
    }
  },
  commit(st, l) {
    const m = S(st), retire = (rows, ids = l.supersedes ?? []) => { for (const r of rows) if (ids.includes(r.id)) r.superseded = true; };
    const proposed = isTask(l.from) ? l.from : null, replaces = l.supersedes ?? [];
    if (proposed && ['aim', 'practice'].includes(l.kind)) (m.proposers[proposed] ??= []).push(normWho(l.who));
    if (l.lock) m.locked = l.lock === 'on' ? { who: l.who, ts: l.ts } : null;
    if (l.kind === 'aim') {
      const known = m.goals.find((g) => g.id === l.aim);
      if (known) Object.assign(known, { now: l.now, measured: l.ts });
      else { if (!proposed) retire(m.goals); m.goals.push({ id: l.aim, text: l.text, measure: l.measure, target: l.target, now: l.now ?? null, measured: l.now ? l.ts : null, superseded: false, proposed, replaces }); }
    } else if (l.kind === 'practice') {
      if (!proposed) retire(m.practices);
      m.practices.push({ id: l.practice, text: l.text, check: l.check, area: l.area, basis: l.basis ?? 'from this project', from: l.from ?? null, judged: 0, first: 0, superseded: false, proposed, replaces });
    } else if (l.kind === 'approach') m.approach = { text: l.text, tests: l.tests, confidence: l.confidence, unknown: l.unknown ?? [], ts: l.ts, who: l.who };
    else if (l.kind === 'wave') m.waves[l.wave] = { areas: l.areas ?? [], moves: l.moves ?? [], started: false };
    else if (l.kind === 'task') m.tasks[l.task] = { areas: l.areas ?? [], moves: l.moves ?? [], recon: Boolean(l.recon), judged: false };
    else if (l.kind === 'start') {
      m.used[l.task] ??= applying(st, l.task).map((p) => p.id);
      const w = m.waves[st.tasks[l.task]?.wave];
      if (w && !m.tasks[l.task]?.recon) w.started = true;
    }
    // A pass puts what the task proposed in force, and retires what it replaces. A fail or a drop strikes it: a new try proposes again.
    if (l.kind === 'verdict' || l.kind === 'drop') {
      for (const rows of [m.goals, m.practices]) for (const r of proposals(rows, l.task)) {
        if (l.kind === 'verdict' && l.result === 'pass') {
          // Two recons may bring the same thing: the first to pass is held, and the second only retires what it replaces.
          const twin = active(rows).some((x) => same(x.text, r.text) && (x.area ?? '') === (r.area ?? ''));
          r.proposed = null; r.superseded = twin; retire(rows, r.replaces);
        } else r.superseded = true;
      }
    }
    if (l.kind === 'verdict' && m.tasks[l.task] && !m.tasks[l.task].judged) {
      // Only the first verdict counts: it says whether the practices helped before anyone had to be told.
      m.tasks[l.task].judged = true;
      for (const p of m.practices) if ((m.used[l.task] ?? []).includes(p.id)) { p.judged += 1; if (l.result === 'pass') p.first += 1; }
    }
  },
  extend: {
    task: {
      flags: ['--area', '--moves', '--recon'], usage: '[--area money --moves G1] [--recon money]',
      line: ({ flag }) => ({ areas: some(areas([...flag.list('--area'), ...flag.list('--recon')]).filter((a) => a !== 'all')), moves: some(flag.list('--moves')), recon: flag('--recon').length ? true : undefined }),
    },
    wave: {
      flags: ['--area', '--moves'], usage: '[--area money --moves G1]',
      line: ({ flag }) => ({ areas: some(areas(flag.list('--area'))), moves: some(flag.list('--moves')) }),
    },
    decision: { flags: ['--area', '--lock'], usage: '[--area money|all] [--lock on|off]', line: ({ flag }) => ({ areas: some(areas(flag.list('--area'))), lock: flag.one('--lock') }) },
  },
  verbs: {
    goal: {
      usage: 'goal "what must be true" --measure "what is counted" --target "0 of 200" [--supersedes G1] [--from T1]   |   goal G1 --now "3 of 200" --evidence type:ref',
      flags: ['--measure', '--target', '--now', '--evidence', '--supersedes', '--from'], id: /^G\d+$/,
      line: ({ id, who, text, flag }) => ({ kind: 'aim', who, aim: id, text: text || (id ? `${id} is now ${flag.one('--now') ?? ''}` : ''), measure: flag.one('--measure'), target: flag.one('--target'), now: flag.one('--now'),
        from: flag.one('--from'), evidence: evidence(flag), supersedes: some(flag.list('--supersedes')) }),
    },
    approach: {
      usage: 'approach "how we will do it" --tests "how we will know" --confidence new|elsewhere|here [--unknown "what nobody has decided"]',
      flags: ['--tests', '--confidence', '--unknown'],
      line: ({ who, text, flag }) => ({ kind: 'approach', who, text, tests: flag.one('--tests'), confidence: flag.one('--confidence'), unknown: some(flag('--unknown')) }),
    },
    practice: {
      usage: 'practice "a rule an agent can follow" --check "how someone else tests it" --area <area>|all [--from K1|T1] [--supersedes S1]',
      flags: ['--check', '--area', '--from', '--supersedes'], id: /^S\d+$/,
      line: ({ id, who, text, flag }) => ({ kind: 'practice', who, practice: id, text, check: flag.one('--check'), area: flag.one('--area')?.includes(',') ? flag.one('--area') : flag.one('--area') ? area(flag.one('--area')) : undefined, from: flag.one('--from'), supersedes: some(flag.list('--supersedes')) }),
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
    const m = S(st), out = [], moves = drawn(st, t.id, 'moves');
    if (m.tasks[t.id]?.recon) {
      const say = (label, text) => out.push(...wrapped(label, text));
      say('recon', 'Find what this area should aim for and hold to. Do not start the work itself.');
      say('ask', 'The owner, at most three questions: who is it for, how will we know it worked, what must never go wrong?');
      const learned = st.on.some((x) => x.id === 'knowledge') ? `${['ldgr lessons', areasOf(st, t.id)[0]].filter(Boolean).join(' ')}, ` : '';
      say('look', `First here: ${learned}ldgr standards, the code. Then outside, if the owner allows it.`);
      say('propose', `ldgr goal "..." --measure "..." --target "..." --from ${t.id}`);
      say('', `ldgr practice "..." --check "..." --area ${areasOf(st, t.id)[0] ?? 'all'} --from ${t.id}, at most ${MANY}`);
      say('', 'To argue with one already held, add --supersedes and its id.');
      say('unknown', 'Write what nobody has decided as a note. Never fill a gap with a rule of your own.');
    }
    for (const r of [...proposals(m.goals, t.id), ...proposals(m.practices, t.id)]) out.push(...wrapped('proposes', proposal(r), LIMITS.field));
    const aims = active(m.goals).filter((g) => !moves.length || moves.includes(g.id));
    for (const g of aims) out.push(...wrapped('aim', `${g.id} ${g.text}`), ...wrapped('', figure(g)));
    if (m.approach) {
      out.push(...wrapped('approach', `${m.approach.text} (${CONFIDENCE[m.approach.confidence]})`), ...wrapped('tests', m.approach.tests));
      for (const u of m.approach.unknown) out.push(...wrapped('unknown', u), ...wrapped('', 'Not decided: do not guess; say what you assumed.'));
    }
    for (const d of settled(st, t.id)) out.push(...wrapped('decided', `${d.id} ${d.text}`));
    for (const p of applying(st, t.id)) out.push(...wrapped('hold to', `${p.id} ${p.text}`), ...wrapped('', `check: ${p.check}`));
    return out;
  },
  /** Says so when a new task or wave has nothing to aim for or hold to, before anyone starts. */
  next(st, l) {
    if (l.kind === 'decision') return l.areas || l.rule || l.lock ? null : `Learn. No brief will show ${l.decision}: it names no area. To show it, file it again with --area <area>|all --supersedes ${l.decision}`;
    const m = S(st), t = m.tasks[l.task];
    if (l.kind === 'start' && t?.recon) {
      const now = st.tasks[l.task], left = now.steps.map((_, i) => i + 1).filter((i) => i > now.step).map((i) => `ldgr step ${l.task} ${i} --who <you>`);
      return `Learn. ldgr brief ${l.task} says what to ask, where to look and how to propose. ${left.length ? `Close each step (${left.join(', ')}), then` : 'Then'} ldgr done ${l.task} --who <you> --evidence file:<notes>`;
    }
    if (l.kind === 'verdict' && t?.recon && l.result === 'pass') {
      const gap = missing(st, areasOf(st, l.task), []);
      return gap.out.length ? `Learn. ${l.task} passed, but there is still ${gap.out.join(', and ')}. Another recon: ${recon(gap.bare.length ? gap.bare : areasOf(st, l.task), st.tasks[l.task].wave)}${packs(gap)}` : `Do. What ${l.task} proposed is now held: ldgr standards. The work it was for can start`;
    }
    // Work outside a wave is never paused, so its writer is only sent on to the brief.
    if (l.kind !== 'wave' && (l.kind !== 'task' || t.recon || !l.wave || m.waves[l.wave]?.started)) return null;
    const areas = l.kind === 'wave' ? l.areas ?? [] : areasOf(st, l.task), gap = missing(st, areas, l.kind === 'wave' ? l.moves ?? [] : drawn(st, l.task, 'moves'));
    if (!gap.out.length) return null;
    return `Learn. There is ${gap.out.join(', and ')}. A short recon first: ${recon(gap.bare.length ? gap.bare : areas, l.wave)}${packs(gap)}`;
  },
  /** The moves this module adds to `go`: count a goal whose work has passed, set one where there is none, lock when it is time. */
  moves(st) {
    const passed = Object.values(st.tasks).some((t) => t.status === 'passed'), idle = Object.values(st.tasks).every((t) => ['passed', 'dropped'].includes(t.status));
    if (stage(st).name === 'ready to lock') return [['The owner says to lock it', 'ldgr decision "why" --lock on --evidence file:<notes> --who <you>']];
    if (passed && idle && !active(S(st).goals).length) return [['The owner can say what number shows it worked', 'ldgr goal "what must be true" --measure "what is counted" --target "0 of 200" --who <you>']];
    return due(st).map((g) => [`You have counted "${g.measure}"`, `ldgr goal ${g.id} --now "<count>" --evidence test:<file> --who <you>`]);
  },
  step: (st) => { const g = due(st)[0]; return g ? `${g.id}: count ${g.measure}, target ${g.target}` : null; },
  stage,
  go: (st) => (active(S(st).goals).length ? ['Goals', ...active(S(st).goals).map((g) => `  - ${g.id} ${g.text}. ${figure(g)}`)] : []),
  view: (st) => ({ goals: S(st).goals, approach: S(st).approach, practices: S(st).practices, stage: stage(st) }),
  attention: (st) => active(S(st).goals).filter((g) => g.now === null).map((g) => ({ tone: 'info', why: `Goal ${g.id} has never been measured: ${g.measure}`, href: '#/standards', id: g.id })),
};
