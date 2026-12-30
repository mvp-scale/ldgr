// Foundation: the five things a project stands on: why it exists, what world it is in, what the customer goes through, how success is
// counted and what it is built on. Each is not defined, proposed, or the owner's. An agent proposes, with where it saw it; only the
// owner's signature makes a pitch, a domain or a journey theirs, and what they signed stands until they sign what replaces it. Goals and
// the stack live in the standards module and are read from there. What is missing is one small question at a time, and holds no work.
import { RUN, nextId } from '../core/engine.mjs';

const PHASE_COUNT = [5, 7], AREA_COUNT = [2, 4], PHASE_LENGTH = 24;
const listed = (all) => (all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`);

/** The five, in order: what each is called, the question that fills it, and what is typed with the answer. */
const FIVE = [
  { id: 'pitch', title: 'Pitch', ask: 'Why does this project exist?', type: 'ldgr foundation pitch "who it serves, and what they get back" --who <you>' },
  { id: 'domain', title: 'Domain', ask: 'What world is this project in?', type: 'ldgr foundation domain "such as: health, everyday money, games" --who <you>' },
  { id: 'journey', title: 'Journey', ask: 'What does the customer go through, from first step to last?', type: `ldgr foundation journey --phase "Find: search, compare" (${PHASE_COUNT.join(' to ')} of these) --for "who goes through it" --who <you>` },
  { id: 'goals', title: 'Goals', ask: 'How will you know it works?', type: 'ldgr goal "what must be true" --measure "what is counted" --target "0 of 200"', from: goals },
  { id: 'stack', title: 'Stack', ask: 'What is it built on?', type: 'ldgr decision "why" --pick <tool> --area database --evidence file:<notes>', from: stack },
];
/** Those kept here. The others are read from where they already live. */
const OWN = FIVE.filter((x) => !x.from).map((x) => x.id);

function goals(st) {
  const held = st.mod.standards.goals.filter((g) => !g.superseded && !g.proposed);
  return held.length ? { state: 'yours', text: `${held.length} set` } : { state: 'open' };
}
function stack(st) {
  const picks = st.decisionLog.filter((d) => d.pick && !d.superseded && !d.proposed), waits = picks.filter((d) => d.pick !== 'none' && !d.approved);
  const said = (list) => listed(list.map((d) => (d.pick === 'none' ? `no tool for ${d.areas[0]}` : `${d.pick} for ${d.areas[0]}`)));
  return !picks.length ? { state: 'open' } : waits.length ? { state: 'proposed', text: said(waits) } : { state: 'yours', text: said(picks) };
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
const titled = (id) => FIVE.find((x) => x.id === id).title;
/** What waits for the owner: the newest of each that they have not signed. */
const waiting = (st) => OWN.flatMap((id) => rowsOf(st, id).filter((r) => !r.signed && !r.replaced).slice(-1));

function standing(st, five) {
  const base = { id: five.id, title: five.title, ask: five.ask, type: five.type };
  if (five.from) return { ...base, text: '', ...five.from(st), row: null, proposal: null, earlier: [] };
  const rows = rowsOf(st, five.id), row = rows.findLast((r) => r.signed && !r.replaced) ?? null, proposal = rows.findLast((r) => !r.signed && !r.replaced) ?? null;
  const held = row ? '' : released(st, five.id);
  return { ...base, state: row || held ? 'yours' : proposal ? 'proposed' : 'open', text: held || ((row ?? proposal)?.text ?? ''), row, proposal, earlier: rows.filter((r) => r.signed && r.replaced) };
}
/** The five as they stand. With the standards module off, goals and the stack have nowhere to live and are left out. */
const standings = (st) => FIVE.filter((x) => !x.from || st.on.some((m) => m.id === 'standards')).map((x) => standing(st, x));
const settled = (all) => `${all.filter((x) => x.state === 'yours').length} of ${all.length} settled`;

/** A proposal as it is kept. */
const rowOf = (l) => ({ id: l.row, part: l.part, text: l.text, phases: (l.phases ?? []).map(phase), people: l.people ?? '', who: l.who, ts: l.ts,
  seen: (l.evidence ?? []).map((e) => (e.type === 'file' ? e.ref : `${e.type}:${e.ref}`)), signed: null, replaced: null });

const source = (r) => `(${[r.id, `by ${r.who}`, r.seen.length ? `seen in ${r.seen.join(', ')}` : ''].filter(Boolean).join(', ')})`;
function said(x) {
  const lead = `  ${x.title.padEnd(9)}`;
  if (x.state === 'open') return [`${lead}not defined yet`];
  if (!x.row && !x.proposal) return [`${lead}${x.state === 'proposed' ? 'proposed: ' : OWN.includes(x.id) ? 'yours: ' : ''}${x.text}`];
  if (!x.row && x.state === 'proposed') return [`${lead}proposed: ${x.text} ${source(x.proposal)}`];
  return [`${lead}yours: ${x.text}`, ...(x.proposal ? [`${' '.repeat(11)}proposed instead: ${x.proposal.text} ${source(x.proposal)}`] : [])];
}

/** What `ldgr foundation` prints: the five, the next question, and what only the owner can type. */
function screen(st) {
  const all = standings(st), next = all.find((x) => x.state === 'open'), waits = waiting(st);
  return [`Foundation: ${settled(all)}`, ...all.flatMap(said),
    ...(all.every((x) => x.state === 'open') ? ['', 'Is something built already? Ask first: May I take a quick look at how this is built?', '  then propose what you saw, each with where: --evidence file:README.md'] : []),
    ...(next ? ['', `Ask the owner: ${next.ask}`, `  then: ${next.type}`] : []),
    ...(waits.length ? ['', `The owner says yes to ${listed(waits.map((r) => titled(r.part)))}, in their own terminal: ${RUN} foundation yes`] : [])].join('\n');
}

const refuse = (why, fix) => { console.log(`refused: ${why}\n  fix: ${fix}`); return 1; };
/** One line of the five as typed: a proposal, or the owner's yes to all that waits. */
function typed({ args, flag, who, evidence }, st) {
  const [part, ...words] = args;
  if (part === 'yes') return { kind: 'foundation', who, yes: waiting(st).map((r) => r.id), text: `yes to ${listed(waiting(st).map((r) => titled(r.part)))}` };
  const phases = flag('--phase'), who_for = flag.one('--for');
  const text = part === 'journey' ? `${who_for ? `${who_for}: ` : ''}${phases.map((p) => phase(p).name).join(', ')}` : words.join(' ').trim();
  return { kind: 'foundation', who, part, text, ...(part === 'journey' ? { phases, people: who_for } : {}), evidence: evidence.length ? evidence : undefined };
}

export default {
  id: 'foundation',
  on: { runs: ['agents'] },
  kinds: ['foundation'],
  dayOne: ['bad-foundation'],
  init: () => ({ rows: [] }),
  /** What the owner signs, in their own words' text: a yes binds to the very lines that were shown. */
  approvalForms: { yes: (v, l) => l.kind === 'foundation' && Array.isArray(v) && v.length > 0 && v.every((x) => /^F\d+$/.test(x)) },
  needsOwner(st, l) {
    if (l.kind !== 'foundation' || l.yes === undefined) return null;
    return `make this the project's foundation: ${[l.yes].flat().map((id) => { const r = st.mod.foundation.rows.find((x) => x.id === id); return r ? `${titled(r.part)}, "${r.text}"` : id; }).join('; ')}`;
  },
  assignId(st, l) { if (l.kind === 'foundation' && l.yes === undefined && !l.row) l.row = nextId('F', st.mod.foundation.rows.map((r) => r.id)); },
  check(st, l, { bad, replay }) {
    if (l.kind !== 'foundation') return;
    if (l.yes !== undefined) {
      const odd = [l.yes].flat().find((id) => !waiting(st).some((r) => r.id === id));
      if (odd || ![l.yes].flat().length) bad('bad-foundation', odd ? `${odd} does not wait for a yes` : 'nothing is proposed', 'see what waits: ldgr foundation');
      return;
    }
    if (!OWN.includes(l.part)) bad('bad-foundation', `"${l.part}" is not one of: ${OWN.join(', ')}`, `ldgr foundation pitch "..."; goals and the stack have their own: ldgr goal, ldgr decision --pick`);
    // One home for one fact: a journey in the contract is changed there.
    if (!replay && l.part === 'journey' && released(st, 'journey')) bad('bad-foundation', `the journey is in contract ${st.contract.version}`, 'change it there: ldgr draft, then the owner releases it');
    const wrong = l.part === 'journey' ? wrongJourney(l.phases) : null;
    if (wrong) bad('bad-foundation', ...wrong);
    if (!/^F\d+$/.test(l.row) || st.mod.foundation.rows.some((r) => r.id === l.row)) bad('bad-foundation', `id "${l.row}" is taken or not F<number>`, 'leave the id out');
  },
  commit(st, l) {
    if (l.kind !== 'foundation') return;
    const { rows } = st.mod.foundation;
    if (l.yes === undefined) {
      // A proposal takes the place of the one that waited. What the owner signed stands.
      for (const r of rows) if (r.part === l.part && !r.signed && !r.replaced) r.replaced = l.row;
      rows.push(rowOf(l));
      return;
    }
    for (const id of [l.yes].flat()) {
      const now = rows.find((r) => r.id === id);
      if (!now) continue;
      for (const r of rows) if (r.part === now.part && r.signed && !r.replaced) r.replaced = id;
      now.signed = { who: l.who, ts: l.ts, line: l.id };
    }
  },
  verbs: {
    foundation: {
      usage: 'foundation    the five things the project stands on, and what to ask next   |   foundation pitch|domain "..." --evidence file:<where you saw it>   |   foundation journey --phase "Find: search, compare" --for "riders"   |   foundation yes    the owner',
      flags: ['--phase', '--for', '--evidence'],
      run(ctx) {
        if (!ctx.args.length) { console.log(screen(ctx.st)); return 0; }
        if (ctx.args[0] === 'yes' && !waiting(ctx.st).length) return refuse('nothing is proposed, so there is nothing to say yes to', 'see how it stands: ldgr foundation');
        const r = ctx.append(ctx.project, (st) => typed(ctx, st), { who: ctx.who });
        if (!r.ok) return refuse(r.why, r.fix);
        console.log(`${r.lines[0].row ?? 'foundation'} recorded (${r.ids.join(', ')})\nnext: ldgr foundation`);
        return 0;
      },
    },
  },
  /** Said to whoever leads, and only while no work is open: with work to hand out, that comes first. */
  go(st, { level }) {
    const idle = Object.values(st.tasks).every((t) => ['passed', 'dropped'].includes(t.status));
    const all = level === 'lead' && idle ? standings(st) : [];
    return all.some((x) => x.state !== 'yours') ? [`Foundation: ${settled(all)}, next: ldgr foundation`] : [];
  },
  attention(st) {
    const waits = waiting(st);
    return waits.length ? [{ type: 'Approve', tone: 'warn', why: `The foundation waits for the owner's yes: ${waits.map((r) => titled(r.part)).join(', ')}`, href: `#/${waits[0].part}` }] : [];
  },
  view: (st) => ({ parts: standings(st) }),
};
