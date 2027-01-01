// Foundation: the five things a project stands on: why it exists, what world it is in, what the customer goes through, how success is
// counted and what it is built on. Each is asked for once the work needs it, worked out from the ledger and never stored: until then it is
// not needed yet, then missing, proposed, or the owner's. An agent proposes, with where it saw it; only the owner's
// signature makes a pitch, a domain or a journey theirs, and what they signed stands until they sign what replaces it. Goals and
// the stack live in the standards module and are read from there. What is missing is one small question at a time, and holds no work.
import { readdirSync } from 'node:fs';
import { RUN, bare, nextId, wrapped } from '../core/engine.mjs';
import { goOf } from '../core/flow.mjs';

const PHASE_COUNT = [5, 7], AREA_COUNT = [2, 4], PHASE_LENGTH = 24;
const listed = (all) => (all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`);

/** The five, in order: what each is called, the question that fills it, and what is typed with the answer. */
const FIVE = [
  { id: 'pitch', title: 'Pitch', ask: 'Why does this project exist?', type: 'ldgr foundation pitch "who it serves, and what they get back" --who <you>' },
  { id: 'domain', title: 'Domain', ask: 'What world is this project in?', type: 'ldgr foundation domain "such as: health, everyday money, games" --who <you>' },
  { id: 'journey', title: 'Journey', ask: 'What does the customer go through, from first step to last?', type: `ldgr foundation journey --phase "Find: search, compare" --phase "Book: slot, deposit" ... --for "who goes through it" --who <you>\n  all ${PHASE_COUNT.join(' to ')} phases in one command, each with ${AREA_COUNT.join(' to ')} areas` },
  { id: 'goals', title: 'Goals', ask: 'How will you know it works?', type: 'ldgr goal "what must be true" --measure "what is counted" --target "0 of 200"', from: goals },
  { id: 'stack', title: 'Stack', ask: 'What is it built on?', type: 'ldgr decision "why" --pick <tool> --area database --evidence file:<notes>', from: stack },
];
/** When the work needs each: the pitch and a goal once there is a wave, the world while research is open, a tool once work names its area.
 *  A journey is needed only by a task that names a phase, which is told so as it is typed. */
const unchosen = (st) => st.on.flatMap((m) => m.unchosen?.(st) ?? []);
const waved = (st) => Object.keys(st.waves).length > 0;
const NEEDED = {
  pitch: waved, goals: waved, journey: () => false, stack: (st) => unchosen(st).length > 0,
  domain: (st) => Object.values(st.tasks).some((t) => st.mod.standards?.tasks[t.id]?.recon && isOpen(t)),
};
const unmet = (st, id) => (NEEDED[id](st) ? 'open' : 'later');
/** Those kept here. The others are read from where they already live. */
const OWN = FIVE.filter((x) => !x.from).map((x) => x.id);

const goalsHeld = (st) => st.mod.standards.goals.filter((g) => !g.superseded && !g.proposed);
/** Goals in force that the owner has not signed: an agent may file one, so filing it does not make it theirs. */
const goalsWaiting = (st) => goalsHeld(st).filter((g) => !st.mod.foundation.goals[g.id]);
function goals(st) {
  const held = goalsHeld(st), waits = goalsWaiting(st), some = (list, say) => `${list.slice(0, 2).map(say).join('; ')}${list.length > 2 ? `; and ${list.length - 2} more` : ''}`;
  return !held.length ? { state: unmet(st, 'goals') } : waits.length ? { state: 'proposed', text: some(waits, (g) => `${g.text} (${g.id})`) } : { state: 'yours', text: some(held, (g) => g.text) };
}
const picksHeld = (st) => st.decisionLog.filter((d) => d.pick && !d.superseded && !d.proposed && !d.instead);
function stack(st) {
  const picks = picksHeld(st), waits = picks.filter((d) => d.pick !== 'none' && !d.approved);
  const said = (list) => listed(list.map((d) => (d.pick === 'none' ? `no tool for ${d.areas[0]}` : `${d.pick} for ${d.areas[0]}`)));
  const bare = unchosen(st);
  if (bare.length) return { state: 'open', text: `${listed(bare)}${picks.length ? `; ${said(picks)}` : ''}` };
  return !picks.length ? { state: 'later' } : waits.length ? { state: 'proposed', text: said(waits) } : { state: 'yours', text: said(picks) };
}

/** What the released contract holds of a pitch or a journey, which the owner signed with it. */
function released(st, id) {
  const c = st.contract, text = !c ? '' : id === 'pitch' ? String(c.northStar?.statement ?? '') : id === 'journey' ? (c.journey?.stages ?? []).map((s) => s.name).join(', ') : '';
  return text ? `${text} (contract ${c.version})` : '';
}

// ---------- a journey as it is typed: "Find: search, compare" ----------

const phase = (typed) => { const [name, areas = ''] = String(typed).split(/:(.*)/s); return { name: name.trim(), areas: areas.split(',').map((a) => a.trim()).filter(Boolean) }; };
/** What is wrong with these phases, or null. */
function wrongJourney(typed) {
  const phases = (Array.isArray(typed) ? typed : []).map(phase), seen = new Map();
  if (phases.length < PHASE_COUNT[0] || phases.length > PHASE_COUNT[1]) return [`a journey has ${PHASE_COUNT.join(' to ')} phases, not ${phases.length}`, 'give each with --phase "Find: search, compare", first to last'];
  for (const { name, areas } of phases) {
    if (!name || name.length > PHASE_LENGTH) return [`"${name}" is not a phase's name`, 'one or two simple words'];
    if (areas.length < AREA_COUNT[0] || areas.length > AREA_COUNT[1]) return [`${name} has ${areas.length} area${areas.length === 1 ? '' : 's'}`, `give it ${AREA_COUNT.join(' to ')} areas: --phase "${name}: one, two"`];
    for (const a of areas.map((x) => x.toLowerCase())) {
      if (seen.has(a)) return [`${a} is in ${seen.get(a)} and in ${name}`, 'an area is in one phase only'];
      seen.set(a, name);
    }
  }
  return null;
}

// ---------- how each of the five stands ----------

const rowsOf = (st, id) => st.mod.foundation.rows.filter((r) => r.part === id);
const titles = (rows) => [...new Set(rows.map((r) => titled(r.part)))];
const titled = (id) => FIVE.find((x) => x.id === id).title;
/** What waits for the owner's one yes: the newest of each that they have not signed, then the goals, then the tools; each with its source. */
const waiting = (st) => [...waitingHere(st).map((r) => ({ ...r, from: source(r) })), ...(st.on.some((m) => m.id === 'standards') ? [...goalsWaiting(st).map((g) => ({ id: g.id, part: 'goals', text: g.text, from: `(${g.id}${filer(st, g.id)}, ${g.target})` })), ...toolsWaiting(st)] : [])];
const filer = (st, id) => { const l = [...st.lines.values()].find((x) => x.kind === 'aim' && x.aim === id); return l ? `, by ${l.who}` : ''; };
/** The tools nobody has approved, and those proposed over an approved one. Under a lock none can be approved, so none waits. */
function toolsWaiting(st) {
  if (st.mod.standards.locked) return [];
  const was = (d) => st.decisionLog.findLast((x) => x.id === d.instead && x.pick);
  return [...picksHeld(st).filter((d) => d.pick !== 'none' && !d.approved), ...st.decisionLog.filter((d) => d.instead && !d.superseded)].map((d) => ({ id: d.id, part: 'stack',
    text: `${d.pick === 'none' ? 'no tool' : d.pick} for ${d.areas[0]}${d.instead ? `, in place of ${was(d).pick} (${was(d).id})` : ''}`, from: source({ id: d.id, who: d.who, seen: seenIn(d.evidence), why: '' }) }));
}
const waitingHere = (st) => OWN.flatMap((id) => rowsOf(st, id).filter((r) => !r.signed && !r.replaced).slice(-1));

function standing(st, five) {
  const base = { id: five.id, title: five.title, ask: five.ask, type: five.type };
  if (five.from) return { ...base, text: '', ...five.from(st), row: null, proposal: null, earlier: [] };
  const rows = rowsOf(st, five.id), row = rows.findLast((r) => r.signed && !r.replaced) ?? null, proposal = rows.findLast((r) => !r.signed && !r.replaced) ?? null;
  const held = row ? '' : released(st, five.id);
  return { ...base, state: row || held ? 'yours' : proposal ? 'proposed' : unmet(st, five.id), text: held || ((row ?? proposal)?.text ?? ''), row, proposal, earlier: rows.filter((r) => r.signed && r.replaced) };
}
/** The words of one of the five as they stand, marked while the owner has not signed them; empty when nobody has said them. */
function words(st, id) { const x = standing(st, FIVE.find((f) => f.id === id)); return x.text && `${x.text}${x.state === 'proposed' ? ' (proposed)' : ''}`; }
/** The five as they stand. With the standards module off, goals and the stack have nowhere to live and are left out. */
const standings = (st) => FIVE.filter((x) => !x.from || st.on.some((m) => m.id === 'standards')).map((x) => standing(st, x));
/** How many of those needed, or given early, the owner has signed. */
function settled(all) {
  const asked = all.filter((x) => x.state !== 'later');
  return asked.length ? `${asked.filter((x) => x.state === 'yours').length} of ${asked.length} settled` : 'nothing needed yet';
}

const seenIn = (evidence) => (evidence ?? []).map((e) => (e.type === 'file' ? e.ref : `${e.type}:${e.ref}`));
/** A proposal as it is kept. */
const rowOf = (l) => ({ id: l.row, part: l.part, text: l.text, phases: (l.phases ?? []).map(phase), people: l.people ?? '', who: l.who, ts: l.ts,
  why: l.why ?? '', seen: seenIn(l.evidence), signed: null, replaced: null });

const source = (r) => `(${[r.id, `by ${r.who}`, r.seen.length ? `seen in ${r.seen.join(', ')}` : '', r.why ? `because ${r.why}` : ''].filter(Boolean).join(', ')})`;
function said(x) {
  const lead = `  ${x.title.padEnd(9)}`;
  if (x.state === 'later') return [`${lead}not needed yet`];
  if (x.state === 'open') return [`${lead}missing${x.text ? `: ${x.text}` : ''}`];
  if (!x.row && !x.proposal) return [`${lead}${x.state === 'proposed' ? 'proposed: ' : 'yours: '}${x.text}`];
  if (!x.row && x.state === 'proposed') return [`${lead}proposed: ${x.text} ${source(x.proposal)}`];
  return [`${lead}yours: ${x.text}`, ...(x.proposal ? [`${' '.repeat(11)}proposed instead: ${x.proposal.text} ${source(x.proposal)}`] : [])];
}

// ---------- where work sits in the journey, and what a change of direction touches ----------

const journeyOf = (st) => rowsOf(st, 'journey').findLast((r) => r.signed && !r.replaced) ?? null;
const sameWord = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
/** The phase and the area a word names in these phases: a phase's own name, or one of its areas; null when it is in none. */
function placeOf(phases, word) {
  for (const p of phases) {
    if (sameWord(p.name, word)) return { phase: p.name, area: null };
    const area = p.areas.find((a) => sameWord(a, word));
    if (area) return { phase: p.name, area };
  }
  return null;
}
const placed = (st, id) => { const j = journeyOf(st), word = st.mod.foundation.at[id]; return j && word ? placeOf(j.phases, word) : null; };

/** Up to three by name, then how many more. */
const few = (all) => (all.length > 3 ? `${all.slice(0, 3).join(', ')} and ${all.length - 3} more` : listed(all));
/** Whether work has passed and none is open. */
const passedAll = (st) => { const all = Object.values(st.tasks); return all.some((t) => t.status === 'passed') && !all.some(isOpen); };
const isOpen = (t) => !['passed', 'dropped'].includes(t.status);
/** The work and goals that rest on what is to be replaced: under a new journey, the open tasks whose place in it is gone. */
function touched(st, l) {
  const { at } = st.mod.foundation, open = Object.values(st.tasks).filter(isOpen);
  if (l.part === 'journey') return open.filter((t) => at[t.id] && !placeOf(l.phases.map(phase), at[t.id])).map((t) => `${t.id} (in ${at[t.id]}, which is gone)`);
  return [...goalsHeld(st).map((g) => g.id), ...open.map((t) => t.id)];
}

/** The pages somebody wrote here before the ledger, notes first, while nothing is filed yet: a project that is joined, not begun. */
const pages = (st) => (Object.keys(st.tasks).length ? [] : written(st));
function written(st) {
  if (!st.root) return [];
  try { return readdirSync(st.root).filter((f) => /\.md$/i.test(f) && !/^(AGENTS|CLAUDE)\.md$/i.test(f)).sort((a, b) => /note/i.test(b) - /note/i.test(a) || (a < b ? -1 : 1)).slice(0, 3); } catch { return []; }
}
/** Which of them lists work: notes, a plan, a list of things to do. A README alone does not. */
const listsWork = (st) => written(st).find((f) => /note|todo|plan|roadmap|backlog/i.test(f));
/** What `go` tells the first agent to join. "Read what is here" was read and nothing more: of 30 real agents none filed a line. So it is told what to type. */
function joined(st) {
  const here = pages(st), list = here.length && listsWork(st), file = 'ldgr task "title, 2-5 words" --accept "what must be true, max 12 words"';
  if (!list) return here.length ? [[`Read what is here already, ${here.join(', ')}`, 'ldgr foundation']] : [];
  return [[`Your work now: put everything ${list} names in the ledger, one task each, all of it before you stop. What is wanted`, file],
    ['What is half done', `${file} --why "where it stands"`],
    ['What works already: file it, then type both of these for it, and another agent grades it', 'ldgr start <its id> --who <you>, then ldgr done <its id> --who <you> --evidence test:<its test>']];
}
/** After a piece is filed: the rest of the list first, until something has been graded and the work is under way. */
function restOfList(st, line) {
  const list = line.kind === 'task' && !Object.values(st.tasks).some((t) => ['passed', 'failed'].includes(t.status)) && listsWork(st);
  return list ? `Learn. Is everything ${list} names filed, also what works already? If not, file the next piece. If so: ${goOf(st)}` : null;
}
const JOINING = ['', 'What works already: file it as a task, start it, then hand it in with its test. Another agent grades it.', 'What is half done: file it as a task, with --why "where it stands".'];

/** What `ldgr foundation` prints: the five, the next question, and what only the owner can type. */
function screen(st) {
  const all = standings(st), weighed = st.on.flatMap((m) => m.weighed?.(st) ?? []), next = all.find((x) => x.state === 'open'), waits = waiting(st), here = pages(st), aim = all.find((x) => x.id === 'goals');
  const { looked } = st.mod.foundation;
  return [`Foundation: ${settled(all)}`, ...all.flatMap(said), ...(looked ? [`Looked at again${looked.after ? ` after ${looked.after}` : ''}: still true`] : []),
    ...(!Object.keys(st.tasks).length && all.every((x) => ['open', 'later'].includes(x.state)) ? ['', 'Is something built already? Ask first: May I take a quick look at how this is built?', `  then propose what you saw, each with where: --evidence file:${here[0] ?? 'README.md'}`] : []),
    ...(here.length ? JOINING : []),
    ...(all.every((x) => x.state === 'later') ? ['', `Nothing is needed yet.${aim ? ` Begin with a goal: ${aim.type} --who <you>` : ` Carry on: ${goOf(st)}`}`] : []),
    ...(next ? ['', `Ask the owner: ${next.ask}`, `  then: ${next.type}`] : []),
    ...weighed.flatMap((rows) => ['', ...rows]),
    ...(waits.length ? ['', `The owner says yes to ${listed(titles(waits))}, in their own terminal: ${RUN} foundation yes`] : [])].join('\n');
}

const refuse = (why, fix) => { console.log(`refused: ${why}\n  fix: ${fix}`); return 1; };
/** One line of the five as typed: a proposal, or the owner's yes to all that waits. */
function typed({ args, flag, who, evidence }, st) {
  const [part, ...words] = args;
  if (part === 'yes') return { kind: 'foundation', who, yes: waiting(st).map((r) => r.id), text: `yes to ${listed(titles(waiting(st)))}` };
  if (part === 'still') return { kind: 'foundation', who, still: true, text: 'looked at again: still true' };
  const phases = flag('--phase'), who_for = flag.one('--for');
  const text = part === 'journey' ? `${who_for ? `${who_for}: ` : ''}${phases.map((p) => phase(p).name).join(', ')}` : words.join(' ').trim();
  return { kind: 'foundation', who, part, text, ...(part === 'journey' ? { phases, people: who_for } : {}), why: flag.one('--why'), evidence: evidence.length ? evidence : undefined };
}

function checkPlace(st, l, bad) {
  const j = journeyOf(st);
  if (!j) bad('bad-foundation', 'no journey is signed yet, so there is no phase to name', `leave --phase out, or propose one, for the owner to sign: ${FIVE.find((x) => x.id === 'journey').type}`);
  if (!placeOf(j.phases, l.phase)) bad('bad-foundation', `"${l.phase}" is in no phase`, `name one of: ${j.phases.map((p) => p.name).join(', ')}; or one of their areas`);
}

function checkYes(st, l, bad) {
  const ids = [l.yes].flat(), odd = ids.find((id) => !waiting(st).some((r) => r.id === id));
  if (odd || !ids.length) bad('bad-foundation', odd ? `${odd} does not wait for a yes` : 'nothing is proposed', 'see what waits: ldgr foundation');
}

function checkProposal(st, l, { bad, replay }) {
  if (!OWN.includes(l.part)) bad('bad-foundation', `"${l.part}" is not one of: ${OWN.join(', ')}`, 'ldgr foundation pitch "..."; goals and the stack have their own: ldgr goal "what must be true, max 15 words" --measure "what is counted, max 8 words" --target "0 of 200"; ldgr decision "why this one, max 15 words" --pick "<tool>" --area <area> --evidence url:<page>');
  // One home for one fact: a journey in the contract is changed there.
  if (!replay && l.part === 'journey' && released(st, 'journey')) bad('bad-foundation', `the journey is in contract ${st.contract.version}`, 'change it there: ldgr draft, then the owner releases it');
  if (!replay && !l.why && rowsOf(st, l.part).some((r) => r.signed && !r.replaced)) bad('bad-foundation', `the owner signed a ${l.part}, so what replaces it says why`, 'add --why "what changed"');
  const wrong = l.part === 'journey' ? wrongJourney(l.phases) : null;
  if (wrong) bad('bad-foundation', ...wrong);
  if (!/^F\d+$/.test(l.row) || st.mod.foundation.rows.some((r) => r.id === l.row)) bad('bad-foundation', `id "${l.row}" is taken or not F<number>`, 'leave the id out');
}

/** A proposal takes the place of the one that waited. What the owner signed stands. */
function propose(rows, l) {
  for (const r of rows) if (r.part === l.part && !r.signed && !r.replaced) r.replaced = l.row;
  rows.push(rowOf(l));
}
/** The owner's yes: each it names is theirs, in place of what they had signed before. */
function sign(rows, l) {
  for (const id of [l.yes].flat()) {
    const now = rows.find((r) => r.id === id);
    if (!now) continue;
    for (const r of rows) if (r.part === now.part && r.signed && !r.replaced) r.replaced = id;
    now.signed = { who: l.who, ts: l.ts, line: l.id };
  }
}

export default {
  id: 'foundation',
  on: { runs: ['agents'] },
  kinds: ['foundation'],
  dayOne: ['bad-foundation'],
  /** `goals` are those the owner signed; `at` is the phase or area each task names; `looked` is when the five were last said to be still true. */
  init: () => ({ rows: [], goals: bare(), at: bare(), looked: null, closed: null }),
  /** What the owner signs, in their own words' text: a yes binds to the very lines that were shown. */
  approvalForms: { yes: (v, l) => l.kind === 'foundation' && Array.isArray(v) && v.length > 0 && v.every((x) => /^[DFG]\d+$/.test(x)) },
  needsOwner(st, l) {
    if (l.kind !== 'foundation' || l.yes === undefined) return null;
    return `make this the project's foundation: ${[l.yes].flat().map((id) => { const r = waiting(st).find((x) => x.id === id); return r ? `${titled(r.part)}, "${r.text}" ${r.from}` : id; }).join('; ')}`;
  },
  assignId(st, l) { if (l.kind === 'foundation' && l.yes === undefined && !l.still && !l.row) l.row = nextId('F', st.mod.foundation.rows.map((r) => r.id)); },
  check(st, l, { bad, replay }) {
    if (l.kind === 'task' && l.phase !== undefined && !replay) checkPlace(st, l, bad);
    if (l.kind !== 'foundation' || l.still) return;
    // Whether something waited is judged as it is written: on record, it stands whatever has been switched off since.
    if (l.yes !== undefined) { if (!replay) checkYes(st, l, bad); } else checkProposal(st, l, { bad, replay });
  },
  commit(st, l) {
    const m = st.mod.foundation;
    if (l.kind === 'task' && l.phase !== undefined) m.at[l.task] = l.phase;
    if (l.kind === 'ceremony') m.closed = (l.closes ?? []).at(-1) ?? null;
    if (l.kind !== 'foundation') return;
    if (l.still) m.looked = { ts: l.ts, who: l.who, after: m.closed };
    else if (l.yes === undefined) propose(m.rows, l);
    else { sign(m.rows, l); for (const id of [l.yes].flat()) if (id.startsWith('G')) m.goals[id] = true; }
  },
  extend: {
    task: { flags: ['--phase'], usage: '[--phase <a phase or an area of the journey>]', line: ({ flag }) => (flag.one('--phase') === undefined ? {} : { phase: flag.one('--phase') }) },
  },
  /** Why the project exists reaches whoever works; the world it is in, whoever researches, or how to propose it. */
  brief(st, t) {
    const at = placed(st, t.id), recon = isOpen(t) && st.mod.standards?.tasks[t.id]?.recon, pitch = words(st, 'pitch'), domain = recon ? words(st, 'domain') : null;
    return [...(pitch ? wrapped('for', pitch) : []),
      ...(recon ? wrapped('world', domain || `Nobody has said it. Ask the owner, then: ${FIVE.find((x) => x.id === 'domain').type}`) : []),
      ...(at ? wrapped('phase', at.area ? `${at.phase}: ${at.area}` : at.phase) : [])];
  },
  /** The phases and areas work is counted by, where the owner signed a journey here and the contract holds none. */
  places(st) {
    const j = released(st, 'journey') ? null : journeyOf(st);
    return j && { phases: j.phases.map((p) => ({ id: p.name, name: p.name, areas: p.areas.map((a) => ({ id: a, name: a })) })), of: (t) => placed(st, t.id) ?? { phase: null, area: null } };
  },
  /** A wave has closed: what the owner signed is looked at again. */
  next(st, line) {
    const rest = restOfList(st, line);
    if (rest) return rest;
    const signed = OWN.filter((id) => rowsOf(st, id).some((r) => r.signed && !r.replaced)).map(titled);
    return line.kind === 'ceremony' && signed.length ? `Repeat. Ask the owner: ${listed(signed)}, still true? Yes: ldgr foundation still. Changed: ldgr foundation <name> "..." --why "..."` : null;
  },
  verbs: {
    foundation: {
      usage: 'foundation    the five things the project stands on, and what to ask next   |   foundation pitch|domain "..." --evidence file:<where you saw it>   |   foundation journey --phase "Find: search, compare" --for "riders"   |   foundation still    looked at again, nothing changed   |   foundation yes    the owner',
      flags: ['--phase', '--for', '--evidence', '--why'],
      lists: true,
      run(ctx) {
        if (!ctx.args.length) { console.log(screen(ctx.st)); return 0; }
        if (ctx.args[0] === 'yes' && !waiting(ctx.st).length) return refuse('nothing is proposed, so there is nothing to say yes to', 'see how it stands: ldgr foundation');
        const r = ctx.append(ctx.project, (st) => typed(ctx, st), { who: ctx.who });
        if (!r.ok) return refuse(r.why, r.fix);
        const [l] = r.lines, hit = l.why ? touched(ctx.st, l) : [];
        if (hit.length) console.log(`It touches: ${listed(hit)}. Ask about each.`);
        if (l.yes) { console.log(`${l.text}: recorded (${r.ids.join(', ')})\nnext: ${goOf(ctx.st)}`); return 0; }
        console.log(`${l.row ?? 'foundation'} recorded (${r.ids.join(', ')})\nnext: ldgr foundation`);
        return 0;
      },
    },
  },
  /** An agent that joins is sent to what is here before it files anything. */
  moves: joined,
  /** A planner reads the words themselves. Said to whoever leads when something is missing, and only while no work is open: with work to hand out, that comes first. */
  go(st, { level }) {
    if (level === 'planner') {
      const said = OWN.filter((id) => words(st, id)).map((id) => `  ${titled(id)}: ${words(st, id)}`);
      return said.length ? ['Foundation', ...said] : [];
    }
    const idle = Object.values(st.tasks).every((t) => ['passed', 'dropped'].includes(t.status));
    const all = level === 'lead' && idle ? standings(st) : [];
    return all.some((x) => x.state === 'open') ? [`Foundation: ${settled(all)}, next: ldgr foundation`] : [];
  },
  unsigned: (st) => waiting(st).map((r) => ({ id: r.id, title: titled(r.part) })),
  attention(st) {
    // One row, whatever waits. A goal alone calls nobody while there is work: their next yes covers it.
    const waits = waiting(st), called = waits.filter((r) => r.part !== 'goals'), only = called.length > 0 && called.every((r) => r.part === 'stack');
    if (!waits.length || (!called.length && !passedAll(st))) return [];
    const why = only ? `The stack waits for the owner's yes: ${few(called.map((r) => r.text))}` : `The foundation waits for the owner's yes: ${titles(waits).join(', ')}`;
    return [{ type: 'Approve', tone: 'warn', why, href: only ? '#/built' : `#/${waits[0].part}`, id: '', ...(only && !st.decisionLog.some((d) => d.instead && !d.superseded) ? {} : { see: 'ldgr foundation' }) }];
  },
  view: (st) => ({ parts: standings(st) }),
};
