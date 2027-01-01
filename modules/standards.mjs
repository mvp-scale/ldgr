// Standards: the goals the whole project is measured on, the approach it takes, and the practices it holds to. All are lines, so they
// grow with the work: a lesson that proves itself becomes a practice, and one that does not help is superseded. Briefs carry what applies.
// A task in a wave waits when there is no goal, or no practice for its own areas; work in other areas goes on. A recon task then proposes
// them, and they are held once a different agent passes that task: what the project holds to goes through the same loop as the work.
// What an area is built on is a decision with a pick: a tool, or none needed. One answer stands for each area; a tool needs the owner's yes
// once, and a task also waits until each of its areas has its answer and every tool its yes. An area is judged once for a wave.
// A goal is stored as an `aim` line, because `goal` lines belong to capability goals.
import { LIMITS, blockTypes, nextId, normWho, onRecordAs, refusal, shown, unmet, wrapped, listOfWords, RUN } from '../core/engine.mjs';
import { goOf, takeUp } from '../core/flow.mjs';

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

// Where a project stands: learning, proving, ready to lock, locked. Worked out from the ledger each time, never stored; only the
// owner's lock is a line.
const figures = (s) => [...String(s).replace(/(\d),(?=\d{3}\b)/g, '$1').matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
/** The figure as a share when it is "3 of 200", else as it is. */
const size = (s) => { const [a, b] = figures(s); return a === undefined ? null : /\d\s*(of|in|out of)\s*\d/i.test(String(s).replace(/,/g, '')) && b ? a / b : a; };

/** Whether a figure meets its target: true, false, or null when the words do not say which way is better. */
export function met(now, target) {
  const a = size(now), b = size(target);
  if (a === null || b === null) return null;
  if (a === b) return true;
  if (/or more|at least|more than|over|above|\bmin/i.test(target)) return a > b;
  if (b === 0 || /or fewer|or less|at most|under|below|fewer than|less than|within|\bmax/i.test(target)) return a < b;
  return null;
}

/** What each area is built on: the picks in force, a tool or none needed. One a task proposes is not in force until that task passes, nor
 *  one it proposes `instead` of an approved tool until the owner signs the change. */
export const answers = (st) => st.decisionLog.filter((d) => d.pick && !d.superseded && !d.proposed && !d.instead);
/** The tools proposed over an approved one that have passed their grade. */
const rivals = (st) => st.decisionLog.filter((d) => d.instead && !d.superseded);
/** The tools in force that the owner has not said yes to. No tool needed asks for no yes. */
export const unapproved = (st) => answers(st).filter((d) => d.pick !== 'none' && !d.approved);

/** The areas live work or a wave names that have no answer yet to what they are built on. */
export const unanswered = (st) => {
  const m = S(st), named = [...Object.entries(m.tasks).filter(([id]) => st.tasks[id]?.status !== 'dropped').map(([, t]) => t), ...Object.values(m.waves)].flatMap((x) => x.areas ?? []);
  return [...new Set(named)].filter((a) => a !== 'all' && !answers(st).some((d) => d.areas.includes(a)));
};

const open = (st) => Object.values(st.tasks).filter((t) => !['passed', 'dropped'].includes(shown(st, t)));
/** Whether no goal holds, and none waits for its grade. */
const aimless = (st) => !S(st).goals.some((g) => !g.superseded);
const lastPass = (st) => Object.values(st.tasks).filter((t) => t.status === 'passed').map((t) => t.verdict.ts).sort().at(-1) ?? '';

/** The goals whose work has all passed since they were last counted. */
export const due = (st) => (open(st).length || !lastPass(st) ? [] : active(S(st).goals).filter((g) => !g.measured || g.measured < lastPass(st)));

/** What was proposed and waits for the owner's yes, as the foundation tells it. */
const unsigned = (st) => st.on.flatMap((m) => m.unsigned?.(st) ?? []);
export function stage(st) {
  const { goals, locked } = S(st), held = active(goals);
  if (locked) return { name: 'locked', why: `by ${locked.who}, ${locked.ts.slice(0, 10)}` };
  const blank = held.find((g) => g.now === null);
  if (!held.length || blank) return { name: 'learning', why: blank ? `${blank.id} has not been measured` : 'no goal yet' };
  const short = held.find((g) => met(g.now, g.target) !== true);
  if (short) return { name: 'proving', why: `${short.id} is ${short.now}, target ${short.target}${met(short.now, short.target) === null ? ' (say "or more" or "or fewer")' : ''}` };
  const left = open(st)[0], old = due(st)[0];
  if (left || old) return { name: 'proving', why: left ? `${left.id} is not finished` : `${old.id} was measured before the last work passed` };
  // A lock would close over a part nobody could then choose, or a tool nobody could approve.
  const [bare] = unanswered(st);
  if (bare) return { name: 'proving', why: `nothing is chosen for ${bare}` };
  const tool = unapproved(st)[0];
  if (tool) return { name: 'proving', why: `${tool.pick} for ${tool.areas[0]} waits for the owner's yes` };
  const waits = [...new Set(unsigned(st).map((x) => x.title))];
  if (waits.length) return { name: 'proving', why: `the owner has not said yes to ${listed(waits)}` };
  return { name: 'ready to lock', why: 'every goal is met and nothing is open' };
}

/** What a lock holds: the rules. Work, counts, lessons, plain decisions and proposals that another agent grades all go on. */
export const changesRules = (l, st) => ['approach', 'exception', 'release'].includes(l.kind) || (l.kind === 'aim' && !l.from && (l.measure !== undefined || l.target !== undefined || l.now === undefined)) || (l.kind === 'practice' && !/^[TB]\d+$/.test(l.from ?? ''))
  // What it is built on is a rule too: a pick (one a task proposes as well, for it could never be approved) and the owner's yes.
  || (l.kind === 'decision' && (l.pick !== undefined || l.approves !== undefined))
  // Replacing a decision that set a rule takes the rule back, so that is a change of the rules as well. So is replacing a pick or a yes.
  || (l.kind === 'decision' && st?.decisionLog.some((d) => (d.rule || d.pick || d.approves.length) && !d.superseded && (d.id === l.decision || (l.supersedes ?? []).includes(d.id))))
  || (l.kind === 'decision' && !l.lock && (l.rule !== undefined || l.guard !== undefined || (l.evidence ?? []).some((e) => e?.type === 'config')));

/** An area as one plain word, whatever was typed: letters and figures of any language, joined by hyphens, so it is safe in a command. */
const area = (x) => String(x).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
const areas = (list) => [...new Set(list.map(area))].filter(Boolean);
/** Letters, marks and digits of any alphabet, as typed in any case: what is left of two sentences that say the same. */
const bare = (x) => x.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '');
const same = (a, b) => bare(a) === bare(b);
/** What a task draws from: what it names itself, or else what its wave names. */
const drawn = (st, id, field) => { const own = S(st).tasks[id]?.[field] ?? []; return own.length ? own : S(st).waves[st.tasks[id]?.wave]?.[field] ?? []; };
export const areasOf = (st, id) => drawn(st, id, 'areas');
export const sameArea = (a, b) => area(a) === area(b);
const applying = (st, id) => active(S(st).practices).filter((p) => p.area === 'all' || areasOf(st, id).some((a) => sameArea(a, p.area)));
/** The decisions still standing that apply to a task: those for its own areas, and those for every area. A pick is shown as what the area is
 *  built on, and a yes with it, so neither is repeated here. */
const settled = (st, id) => st.decisionLog.filter((d) => !d.superseded && !d.pick && !d.approves.length && d.areas.some((a) => a === 'all' || areasOf(st, id).some((b) => sameArea(a, b))));
const isTask = (id) => /^[TB]\d+$/.test(id ?? '');

/** The answer in force for an area, and the row of a pick by its id. */
const answer = (st, a) => answers(st).findLast((d) => sameArea(d.areas[0], a)) ?? null;
const pickOf = (st, id) => (id ? st.decisionLog.findLast((d) => d.id === id && d.pick) ?? null : null);
const isTool = (d) => d.pick !== 'none';
const toolOf = (d) => (isTool(d) ? d.pick : 'no tool');
/** The goals and decisions a task's brief shows now. What is among them and was not when the work was last started is marked as new. */
const standing = (st, id) => [...active(S(st).goals).filter((g) => movesOf(st, id).includes(g.id)), ...settled(st, id)];
/** What the owner's yes was for, named by tool, so a pick swapped in between does not take a yes meant for another. */
function afterYes(st, l, go) {
  const bound = answers(st).filter((d) => d.approved?.id === l.decision).map(toolFor);
  return `Do. ${bound.length ? `The owner's yes is on record for ${listed(bound)}` : 'Nothing there waited for a yes'}. Carry on: ${go}`;
}
/** The newest decisions that hold for a task, and how to read the rest: a year of them would bury what the work is. */
const DECIDED = 5;
function decidedRows(st, t) {
  const all = settled(st, t.id), older = all.length - DECIDED, area = areasOf(st, t.id)[0] ?? 'all';
  return [...all.slice(-DECIDED).flatMap((d) => [...wrapped('decided', `${d.id} ${d.text}`), ...sinceStart(st, t, d)]),
    ...(older > 0 ? wrapped('', `and ${older} more decision${older > 1 ? 's' : ''}, before you go against one: ldgr brief ${area}`) : [])];
}
/** Every decision that holds for an area, newest first; null when none names it. */
function decidedFor(st, word) {
  const held = st.decisionLog.filter((d) => !d.superseded && !d.pick && !d.approves.length && d.areas.some((a) => a === 'all' || sameArea(a, area(word))));
  return held.some((d) => d.areas.some((a) => sameArea(a, area(word)))) ? { text: 'what was decided, newest first', rows: held.reverse().map((d) => `${d.id} ${d.text}`) } : null;
}
/** LDGR cannot tell whether two goals agree, so whoever files one beside others is asked, with the words of the latest. */
function besides(st, l) {
  const others = l.measure === undefined || l.supersedes?.length ? [] : active(S(st).goals).filter((g) => g.id !== l.aim).slice(-2);
  return others.length ? `Learn. Can it and ${listed(others.map((g) => `${g.id} (${g.text})`))} ${others.length > 1 ? 'all' : 'both'} hold? If not, ask the owner which stands, and replace the other: ${GOAL} --supersedes <the one that goes>` : null;
}
/** What work was started with: the practices of its first start, and the answers, goals and decisions of its latest. */
function beginWith(st, id) {
  const m = S(st);
  m.used[id] ??= applying(st, id).map((p) => p.id);
  m.built[id] = areasOf(st, id).map((a) => answer(st, a)?.id ?? null);
  m.knew[id] = standing(st, id).map((r) => r.id);
}
const sinceStart = (st, t, r) => { const knew = S(st).knew[t.id]; return !knew || t.status === 'passed' || knew.includes(r.id) ? [] : wrapped('', `New since the start${r.replaces.length ? `, in place of ${r.replaces.join(', ')}` : ''}`); };
const toolFor = (d) => `${d.pick} for ${d.areas[0]}`;
const offered = (st, task) => st.decisionLog.filter((d) => d.pick && d.proposed && !d.superseded && (!task || d.proposed === task));
const listed = (xs) => (xs.length < 3 ? xs.join(' and ') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);
/** Up to three by name, then how many more: for words that are read at a glance. The command beside them names every one. */
const few = (xs) => (xs.length > 3 ? `${xs.slice(0, 3).join(', ')} and ${xs.length - 3} more` : listed(xs));
const members = (st, w) => Object.values(st.tasks).filter((t) => t.wave === w && t.status !== 'dropped' && !S(st).tasks[t.id]?.recon);
/** Every area a wave touches: its own first, then those only its tasks name. A recon is not the wave's work, so its areas are left out. */
const touched = (st, w) => [...new Set([...(S(st).waves[w]?.areas ?? []), ...members(st, w).flatMap((t) => S(st).tasks[t.id]?.areas ?? [])])].filter((a) => a !== 'all');
/** The goals in force that work moves: those it names, each followed to whatever replaced it. Work that names none is held to every goal
 *  in force, which is what its brief shows; so the gate, a brief and the console all say the same. */
function aimed(st, named) {
  const { goals } = S(st), now = (id) => { const g = goals.find((x) => x.id === id); return !g ? null : g.superseded ? now(g.replaced_by) : g.proposed ? null : g.id; };
  const ids = [...new Set(named.map(now).filter(Boolean))];
  return ids.length ? ids : active(goals).map((g) => g.id);
}
/** What a task moves. Passed work that named no goal keeps to those there were when it passed, or else the first to come: never a later one. */
function movesOf(st, id) {
  const own = drawn(st, id, 'moves'), all = aimed(st, own), t = st.tasks[id];
  if (own.length || t?.status !== 'passed') return all;
  const filed = (g) => S(st).goals.find((x) => x.id === g).filed, then = all.filter((g) => filed(g) <= t.verdict.ts);
  return then.length ? then : all.filter((g) => filed(g) === all.map(filed).sort()[0]);
}
/** The goals a wave moves: its own, or else those its tasks name. */
const aims = (st, w) => { const own = S(st).waves[w]?.moves ?? [], team = members(st, w);
  if (!own.length && team.length && team.every((t) => t.status === 'passed')) return [...new Set(team.flatMap((t) => movesOf(st, t.id)))];
  return aimed(st, own.length ? own : members(st, w).flatMap((t) => S(st).tasks[t.id]?.moves ?? [])); };

/** What is still missing before work on these areas can be judged and kept consistent: a live goal, then for each area a practice, an
 *  answer to what it is built on, and the owner's yes to each tool. The first three are for a recon to find; the yes is the owner's. */
function missing(st, areas, goals) {
  const { practices } = S(st), aimless = !goals.length;
  const loose = areas.length ? areas.filter((a) => !active(practices).some((p) => sameArea(p.area, a))) : active(practices).length ? [] : ['this work'];
  const open = areas.filter((a) => !answer(st, a)), unsaid = areas.map((a) => answer(st, a)).filter((d) => d && isTool(d) && !d.approved);
  const out = [...(aimless ? ['no goal that can be measured'] : []), ...(loose.length ? [`no practices for ${loose.join(', ')}`] : []), ...(open.length ? [`nothing chosen for ${open.join(', ')}`] : []),
    ...(unsaid.length ? [`no yes from the owner for ${unsaid.map((d) => `${d.areas[0]} (${d.pick})`).join(', ')}`] : [])];
  return { out, aimless, loose, open, unsaid, locked: Boolean(S(st).locked), bare: areas.filter((a) => loose.includes(a) || open.includes(a)), research: aimless || loose.length > 0 || open.length > 0 };
}
const ASKS = `one goal, then for each area a tool, its source and at most ${MANY} practices`;
/** One recon for every area named. A list too long for a title is called by its wave. */
function recon(areas, wave) {
  const names = areas.filter((a) => a !== 'all'), title = names.join(', ');
  return `ldgr task "Recon: ${!names.length ? 'the project' : `Recon: ${title}`.length > LIMITS.title ? wave ?? 'the project' : title}" --recon ${names.join(',') || 'all'}${wave ? ` --wave ${wave}` : ''} --accept "${names.length ? ASKS : `one goal and at most ${MANY} practices`}" --step "ask, look, propose"`;
}
const GOAL = 'ldgr goal "what must be true, max 15 words" --measure "what is counted, max 8 words" --target "0 of 200"';
/** How a refusal under a lock is put right. No agent is given an unlocking command: only the owner can run it. */
const UNLOCK_FIX = 'ask the owner: only they unlock it, in their own terminal; the Decisions page gives the command';
/** The one yes covers all that waits; without the foundation the stack has its own. */
const yes = (st, list) => (st.on.some((m) => m.id === 'foundation') ? `${RUN} foundation yes` : `ldgr decision "the owner's words" --approves ${list.join(',')} --evidence file:<notes> --who <you>`);
/** No agent is given an approving command to type: it would only be refused. */
const BY_OWNER = 'nothing to type: the owner does this in their own terminal';
/** The way round a recon: a goal of the owner's own, and a tested few practices when there is a pack for the area. Not while an area has
 *  nothing chosen: no pack answers that. */
const packs = ({ loose, aimless, open, locked }) => {
  const known = loose.filter((a) => Object.hasOwn(PACKS, a)), helps = known.length === loose.filter((a) => a !== 'this work').length;
  const ways = [...(aimless ? [GOAL] : []), ...(loose.length && helps ? [`ldgr standards --start ${['base', ...known].join(',')}`] : [])];
  return ways.length && helps && !open.length && !locked ? `; or, if you already know: ${ways.join(' and ')}` : '';
};
/** A recon that is still to come back: not passed, dropped, or failed and set aside. */
const underWay = (t) => !(['passed', 'dropped'].includes(t.status) || (t.status === 'failed' && !t.pendingRetry && t.unexplained === 0));

/** What these areas of a wave still lack, or null when nothing holds work on them. An area is judged once for a wave, at its first work
 *  there; work that names none, in a wave under way, is not judged again. */
function lack(st, w, list) {
  const wave = S(st).waves[w];
  if (!wave || st.waves[w]?.closed) return null;
  const areas = list.filter((a) => a !== 'all' && !wave.begun?.some((b) => sameArea(a, b)));
  if (wave.begun && !areas.length) return null;
  const gap = missing(st, areas, aimed(st, []));
  return gap.out.length ? { ...gap, areas } : null;
}
/** The recon already sent for what is missing, in this wave or for one of its areas elsewhere: nobody researches the same thing twice. */
function sentFor(st, w, gap) {
  const m = S(st), recons = Object.values(st.tasks).filter((t) => m.tasks[t.id]?.recon && underWay(t));
  // A recon that names no area looks at everything; one for other areas is not this one.
  const covers = (t) => !gap.bare.length || !m.tasks[t.id].areas.length || m.tasks[t.id].areas.some((a) => gap.bare.includes(a));
  return recons.find((t) => t.wave === w && covers(t)) ?? recons.find((t) => areasOf(st, t.id).some((a) => gap.bare.includes(a)));
}
/** The recons that passed and left no goal, the first to pass first. */
const blind = (st) => Object.values(st.tasks).filter((t) => S(st).tasks[t.id]?.blind).sort((a, b) => a.verdict.ts.localeCompare(b.verdict.ts));
/** What fills the first thing still missing, typed by whoever knows. */
function filling({ aimless, loose, open }) {
  if (aimless) return `${GOAL} --who <you>`;
  if (!loose.length) return `ldgr decision "why, max 15 words" --pick "<tool or none>" --area ${open[0]} --evidence file:<notes> --who <you>`;
  const areas = loose.filter((a) => a !== 'this work');
  return areas.every((a) => Object.hasOwn(PACKS, a)) ? `ldgr standards --start ${['base', ...areas].join(',')} --who <you>`
    : `ldgr practice "a rule an agent can follow, max 15 words" --check "how someone else tests it, max 12 words" --area ${areas.find((a) => !Object.hasOwn(PACKS, a))} --who <you>`;
}
/** The one line that moves a gap on: a recon, or, once one has looked and left no goal, what fills the gap: nothing is researched twice.
 *  An area no recon looked at still gets its first. */
function way(st, gap, on, wave) {
  const seen = blind(st), unseen = gap.bare.filter((a) => !seen.some((t) => areasOf(st, t.id).some((b) => sameArea(a, b))));
  const first = seen.length ? unseen : on;
  // Locked, an agent changes no rule by a line of its own: a recon is still what may propose one.
  if (!seen.length || unseen.length || S(st).locked) return { on: first, command: recon(first, wave) };
  const wants = gap.aimless ? 'a goal' : gap.loose.length ? 'a practice' : `a choice for ${gap.open.join(', ')}`;
  return { wants, looked: `${few(seen.map((t) => t.id))} looked and ${gap.aimless ? 'filed' : 'left'} none (ldgr brief ${seen.at(-1).id})`, command: filling(gap) };
}
/** A recon that passed and left no goal is marked: what it looked at is not researched again. */
function leftNone(m, id, passed) {
  if (passed && m.tasks[id]?.recon && !active(m.goals).length) m.tasks[id].blind = true;
}
/** To whoever grades a recon that left no goal, where none is held. */
function unmetRows(st, t) {
  const m = S(st), none = t.status === 'completed' && m.tasks[t.id]?.recon && !active(m.goals).length && !proposals(m.goals, t.id).length;
  return none ? wrapped('unmet', `${t.id} filed no goal, and none is held: it has not met its rule.`) : [];
}
/** With no goal and nobody to name one, the owner is asked, once: on a task of the wave that the engine takes the question on, or, where
 *  there is none, by first filing the task to ask it on. What is returned is what to do, and the line. */
const QUESTION = 'What must be true, and what number shows it?';
function askLine(st, w, who) {
  const held = members(st, w).filter((t) => t.status !== 'passed');
  if (!blockTypes(st.contract).includes('decision') || held.some((t) => t.status === 'blocked' && t.blockedBy === QUESTION)) return null;
  // The task that waits comes first, then one that needs nothing else.
  const best = held.sort((a, b) => (b.id === who) - (a.id === who) || unmet(st, a).length - unmet(st, b).length);
  const on = best.find((t) => !refusal(st, { kind: 'block', task: t.id, who: 'reader', text: QUESTION, type: 'decision' }));
  return on ? ['Ask the owner', `ldgr block ${on.id} "${QUESTION}" --type decision --who <you>`]
    : ['File a task to ask the owner on', `ldgr task "The goal, as the owner names it" --accept "the owner's goal is on record" --wave ${w} --who <you>`];
}
const nobody = (ask) => (ask ? ` Nobody can name one? ${ask[0]}: ${ask[1]}` : '');
/** Whether a wave has no work of its own yet, and what it waits for is still to be said: nothing filed, or only a recon that looked. */
const owes = (st, w, held) => unbegun(st, w) || (Boolean(held.looked) && !st.waves[w].closed && !members(st, w).length);
/** What whoever files work into a paused wave reads next. */
function paused({ who, gap, looked, command, ask }) {
  const what = `Learn. ${who} is paused: ${gap.out.join(', and ')}.`;
  return looked ? `${what} No second recon, ${looked}: ${command}.${nobody(ask)}` : `${what} A short recon first: ${command}${packs(gap)}`;
}
/** How held work is told: what is missing, the words everyone reads, and the one command that moves it on. `who` is what waits. */
function told(st, w, who, gap) {
  const says = (rest) => `${who[0].toUpperCase()}${who.slice(1)} ${rest}`, held = { gap, who };
  // An exception is a change of the rules too, so under a lock the owner unlocks first.
  const going = S(st).locked ? 'to go anyway, only the owner can unlock it' : `to go anyway, the owner says so: ldgr exception <task> --rule wave-not-ready --evidence type:ref "why"`;
  // Locked: nothing can be chosen or approved until the owner unlocks.
  if (S(st).locked && (gap.open.length || gap.unsaid.length)) return { ...held, state: 2, says: says('waits for the owner to unlock'), command: null, fix: UNLOCK_FIX };
  if (!gap.research) { const ask = yes(st, gap.unsaid.map((d) => d.areas[0])); return { ...held, state: 5, says: says(`waits for the owner's yes to ${few(gap.unsaid.map(toolFor))}`), command: null, fix: `the owner says yes, in their own terminal: ${ask}; ${going}` }; }
  const sent = sentFor(st, w, gap), whose = sent?.wave === w ? 'its recon' : `the recon of ${sent ? areasOf(st, sent.id).join(', ') : ''}`;
  if (sent) return { ...held, state: 3, says: says(`waits for ${sent.id}, ${whose}`), command: null, fix: `${sent.id} is ${whose}: ldgr brief ${sent.id}; ${going}` };
  const { on, command, looked, wants } = way(st, gap, gap.bare.length ? gap.bare : gap.areas, w);
  if (!looked) return { ...held, state: 4, says: says(`waits for research${on.length ? ` on ${on.join(', ')}` : ''}`), command, fix: `do a short recon: ${command}${packs(gap)}; ${going}` };
  const ask = gap.aimless ? askLine(st, w, who) : null;
  return { ...held, state: 4, looked, ask, says: says(`waits for ${wants}: ${looked}`), command, fix: `no second recon, ${looked}: ${command};${ask ? ` nobody can name one? ${ask[0]}: ${ask[1]};` : ''} ${going}` };
}
const excepted = (st, id) => st.exceptions.some((x) => x.task === id && x.rule === 'wave-not-ready');
/** Whether this task waits, and how: for what its own areas lack, or else those its wave names. A recon, work outside a wave and work the
 *  owner let through never wait. The gate at a start, `go`, a brief, `next:` and the console all read this, or `waveWaits` below. */
function taskWaits(st, id) {
  const w = st.tasks[id]?.wave, mine = S(st).tasks[id];
  if (!w || mine?.recon || excepted(st, id)) return null;
  const gap = lack(st, w, areasOf(st, id));
  // A task that names its own areas waits alone; one that draws its wave's waits with it.
  return gap && told(st, w, mine?.areas.length ? id : w, gap);
}
/** Whether a task waits for a goal that a recon looked for and did not find. Said without `told`, which asks the engine about this. */
function waitsForGoal(st, id) {
  const w = st.tasks[id]?.wave;
  if (!w || S(st).tasks[id]?.recon || excepted(st, id)) return false;
  const gap = lack(st, w, areasOf(st, id));
  return Boolean(gap?.aimless && way(st, gap, gap.bare, w).command.startsWith(GOAL));
}
/** What a wave's work waits for: what its open tasks lack, or, before it has any, what it names. `whole` when none of it can start. */
function waveWaits(st, w) {
  const open = members(st, w).filter((t) => t.status !== 'passed'), held = open.filter((t) => lack(st, w, areasOf(st, t.id)));
  if (open.length && !held.length) return null;
  const gap = lack(st, w, held.length ? [...new Set(held.flatMap((t) => areasOf(st, t.id)))] : touched(st, w)), whole = held.length === open.length;
  return gap && { ...told(st, w, whole ? w : `part of ${w}`, gap), whole };
}
/** Work started in a wave puts it under way in the task's areas, and in every area of the wave that lacks nothing then: none of those is
 *  judged again. */
function begin(st, id) {
  const w = st.tasks[id]?.wave, wave = S(st).waves[w];
  if (!wave) return;
  const goals = aimed(st, []), complete = touched(st, w).filter((a) => !missing(st, [a], goals).out.length);
  wave.begun = [...new Set([...(wave.begun ?? []), ...areasOf(st, id), ...complete])];
}
/** Whether a wave still has work to do. */
const unfinished = (st, w) => Object.values(st.tasks).some((t) => t.wave === w && !['passed', 'dropped'].includes(t.status));
/** A wave with nothing filed in it yet: what it waits for is said all the same, or a cleared planner would not know. */
const unbegun = (st, w) => !st.waves[w].closed && !Object.values(st.tasks).some((t) => t.wave === w);
const waits = (st) => Object.keys(S(st).waves).map((w) => [w, waveWaits(st, w)]).filter(([, held]) => held);
/** Whether this agent proposed some of what a task brings. */
const putForward = (st, task, who) => (S(st).proposers[task] ?? []).includes(normWho(who));
/** Work in hand that was last started on a pick since replaced: the task, its area, what it was started on and what stands now. */
const moved = (st, only = ['in_progress', 'blocked', 'completed']) => Object.values(st.tasks).filter((t) => only.includes(t.status)).flatMap((t) => areasOf(st, t.id).flatMap((a, i) => {
  const was = pickOf(st, S(st).built[t.id]?.[i]), now = answer(st, a);
  return was && now && was.pick !== now.pick ? [{ task: t.id, area: a, was, now }] : [];
}));
const some = (list) => (list.length ? list : undefined);
const evidence = (flag) => some(flag('--evidence').map((x) => { const at = x.indexOf(':'); return at > 0 ? { type: x.slice(0, at), ref: x.slice(at + 1) } : { type: x, ref: '' }; }));
const proven = (e) => Array.isArray(e) && e.length > 0 && e.every((x) => x?.type && x.ref);
const figure = (g) => `${g.measure}: ${g.now ?? 'not measured yet'}, target ${g.target}`;
const record = (p) => (p.judged ? `held on ${p.judged} checked ${p.judged === 1 ? 'task' : 'tasks'}, ${p.first} passed first time` : p.basis);

const proposal = (r) => `${r.id} ${r.text}${r.measure ? `; ${r.measure}, target ${r.target}` : `; [${r.area}] check: ${r.check}`}${r.replaces.length ? `; replaces ${r.replaces.join(', ')}` : ''}`;
const chosen = (d) => `${d.id} ${d.areas[0]}: ${isTool(d) ? d.pick : 'no tool needed'}, because ${d.text}${d.over.map((o) => `; not ${o.name}: ${o.why}`).join('')}; source ${d.evidence.map((e) => `${e.type}:${e.ref}`).join(', ')}`;

/** What the project is built on, one part for each area a task, a wave or a pick names. Dropped work names none, as at the gate. Worked
 *  out each time, never stored. */
function parts(st) {
  const m = S(st), picks = st.decisionLog.filter((d) => d.pick), tasks = Object.values(st.tasks).filter((t) => t.status !== 'dropped').map((t) => [t.id, areasOf(st, t.id)]), waves = Object.keys(m.waves).map((w) => [w, touched(st, w)]);
  const names = [...new Set([...tasks, ...waves].flatMap(([, own]) => own).concat(picks.map((d) => d.areas[0])))].filter((a) => a && a !== 'all').sort();
  const collected = st.on.some((x) => x.id === 'sources') ? st.mod.sources.items : [];
  return names.map((a) => {
    const here = ([, own]) => own.some((x) => sameArea(x, a)), mine = picks.filter((d) => sameArea(d.areas[0], a)), now = answer(st, a);
    const earlier = mine.filter((d) => d.superseded && !d.proposed).reverse(), its = { tasks: tasks.filter(here).map(([id]) => id), waves: waves.filter(here).map(([w]) => w) };
    const cites = (src) => [now, ...earlier].some((d) => d && (d.evidence.some((e) => e.type === 'url' && e.ref === src.url) || (d.from && d.from === src.task)));
    return { area: a, state: !now ? 'open' : isTool(now) ? 'chosen' : 'none', id: now?.id ?? null, pick: now && isTool(now) ? now.pick : null, why: now?.text ?? '', over: now?.over ?? [], evidence: now?.evidence ?? [],
      who: now?.who ?? null, ts: now?.ts ?? null, from: now?.from ?? null, approved: now?.approved ?? null, proposed: mine.filter((d) => (d.proposed || d.instead) && !d.superseded).map((d) => d.id), earlier: earlier.map((d) => d.id),
      goals: [...new Set([...its.tasks.flatMap((id) => movesOf(st, id)), ...its.waves.flatMap((w) => aims(st, w))])], practices: active(m.practices).filter((p) => sameArea(p.area, a)).map((p) => p.id), ...its,
      waits: its.waves.filter((w) => { const gap = waveWaits(st, w)?.gap; return gap && (gap.open.includes(a) || gap.unsaid.includes(now)); }), sources: [...new Set(collected.filter(cites).map((src) => src.url))] };
  });
}

function list(st) {
  const { goals, approach: a } = S(st), out = [];
  out.push('Goals', ...(active(goals).length ? active(goals).map((g) => `  ${g.id}  ${g.text}\n      ${figure(g)}`) : ['  none yet: ldgr goal "..." --measure "what is counted" --target "0 of 200"']));
  out.push('', 'Approach', a ? `  ${a.text} (${CONFIDENCE[a.confidence]})\n  tests: ${a.tests}${a.unknown.map((u) => `\n  unknown: ${u}`).join('')}${a.principles.map((x) => `\n  principle: ${x}`).join('')}` : '  none yet: ldgr approach "..." --tests "..." --confidence new');
  const built = parts(st), wide = Math.max(0, ...built.map((x) => x.area.length));
  const unsigned = (id) => (st.decisionLog.some((d) => d.id === id && d.signed === false) ? ', not signed' : '');
  const stands = (x) => (x.state === 'open' ? 'not chosen yet' : `${x.pick ?? 'no tool needed'} (${x.id})${x.state === 'none' ? '' : x.approved ? `, approved in ${x.approved.id}${unsigned(x.approved.id)}` : ', waits for the owner\'s yes'}`);
  out.push('', 'Built on', ...(built.length ? built.map((x) => `  ${x.area.padEnd(wide)}  ${stands(x)}`) : ['  nothing recorded yet: ldgr decision "why this one" --pick "<tool>" --area <area> --evidence url:<page>']));
  out.push('', 'Practices', ...(active(S(st).practices).length ? active(S(st).practices).map((p) => `  ${p.id}  [${p.area}] ${p.text}\n      check: ${p.check}; ${record(p)}`) : ['  none yet: ldgr standards --start base']));
  const graded = [...[...proposals(goals), ...proposals(S(st).practices)].map((r) => [proposal(r), r.proposed]), ...offered(st).map((d) => [chosen(d), d.proposed])];
  if (graded.length) out.push('', 'Proposed, waiting for a grade', ...graded.map(([text, task]) => `  ${text} (${task})`));
  return out.join('\n');
}

/** What `go` says of goals, by level: a lead reads the figures; a worker, what its work moves; a planner also what the project is built on
 *  and which practices it is held to. */
const GO = {
  lead: (st) => active(S(st).goals).map((g) => `Goal   ${g.id} ${g.text}: ${g.now ?? 'not measured'}, target ${g.target}`),
  worker(st, { who }) {
    // Before there is any work, the goals are what an agent files it against, so they are named.
    const goals = active(S(st).goals);
    if (!Object.keys(st.tasks).length) return goals.length ? ['Goals', ...goals.map((g) => `  ${g.id} ${g.text}: ${g.now ?? 'not measured'}, target ${g.target}`)] : [];
    const t = Object.values(st.tasks).find((x) => x.status === 'in_progress' && normWho(x.who) === normWho(who));
    const moved = t ? movesOf(st, t.id).slice(0, 2).map((id) => `${id} ${S(st).goals.find((g) => g.id === id).text}`) : [];
    return moved.length ? [`moves ${moved.join(', ')}`] : [];
  },
  planner(st) {
    const goals = active(S(st).goals).map((g) => `  ${g.id} ${g.text}. ${figure(g)}`), built = parts(st).map(builtRow), held = active(S(st).practices);
    const areas = [...new Set(held.map((p) => p.area))].map((a) => `  ${a}: ${held.filter((p) => p.area === a).map((p) => p.id).join(' ')}`);
    return [...(goals.length ? ['Goals', ...goals] : []), ...(built.length ? ['Built on', ...built] : []), ...(areas.length ? ['Practices', ...areas] : [])];
  },
};
const builtRow = (x) => `  ${x.area}: ${x.state === 'open' ? 'not chosen yet' : `${x.pick ?? 'no tool needed'} (${x.id})`}`;

/** The one line that says the owner's yes is due: for the tools at once, and for the rest once all work has passed, when it holds back the lock. */
function ownersYes(st, tools) {
  const all = Object.values(st.tasks), done = all.some((t) => t.status === 'passed') && all.every((t) => ['passed', 'dropped'].includes(t.status)) && !S(st).locked;
  const rest = done ? unsigned(st).filter((x) => !tools.some((d) => d.id === x.id)).map((x) => x.title) : [];
  const named = [...new Set(rest), ...tools.map(toolFor)];
  return named.length ? [[`The owner says yes to ${listed(named)}`, BY_OWNER]] : [];
}
/** A pick a task proposed, once the task is graded. The first to pass holds and a second is struck, still marked as proposed; but one that
 *  argued with the approved tool that stands is kept beside it for the owner, in place of any that argued before. */
function gradePick(st, d, passed) {
  const stands = passed ? answer(st, d.areas[0]) : null;
  if (passed && !stands) d.proposed = null;
  else if (stands && d.replaces.includes(stands.id)) {
    for (const old of rivals(st)) if (old.instead === stands.id) Object.assign(old, { superseded: true, replaced_by: d.id });
    Object.assign(d, { proposed: null, instead: stands.id });
  } else Object.assign(d, { superseded: true, replaced_by: stands?.id ?? null });
}
/** The owner's yes to all that waits names a pick by its id: it is theirs from then on, in place of the tool it argued with. */
function signPick(st, id, l) {
  const d = pickOf(st, id);
  if (!d) return;
  if (d.instead) { Object.assign(pickOf(st, d.instead), { superseded: true, replaced_by: id }); delete d.instead; }
  if (isTool(d)) d.approved = { id: l.id, who: l.who, ts: l.ts, whole: true };
}
/** Whether a task has a pick of its own waiting for this area: a second one is refused unless it takes the first one's place. */
const hasOffered = (st, id, area) => offered(st, id).some((d) => sameArea(d.areas[0], area));
/** How a recon argues with an approved tool, which stands until the owner signs the change. */
const argueRows = (st, t, own) => own.map((a) => answer(st, a)).filter((d) => d?.approved).flatMap((d) => [
  ...wrapped('argue', `Better than ${toolFor(d)}, or asked about another? Compare them, and pick the one you advise:`),
  ...wrapped('', `ldgr decision "why, max 15 words" --pick "<tool>" --area ${d.areas[0]} --over "<other>: why not" --evidence url:<page> --supersedes ${d.id} --from ${t.id}`)]);
/** What a recon is to do; how to propose it is shown only while it can still be proposed, before it is handed in. */
function reconRows(st, t, own) {
  const m = S(st), out = [], say = (label, text) => out.push(...wrapped(label, text));
  // The choosing shows only while an area of the recon has nothing chosen or proposed by it, and never under a lock: else the pick is refused.
  const open = m.locked ? [] : own.filter((a) => !answer(st, a) && !hasOffered(st, t.id, a)), one = own.length === 1 ? own[0] : null;
  say('recon', `Find what ${own.length > 1 ? own.join(', ') : 'this area'} should aim for${open.length ? ', be built on' : ''} and hold to. Do not start the work itself.`);
  say('ask', 'The owner, at most three questions: who is it for, how will we know it worked, what must never go wrong?');
  const learned = st.on.some((x) => x.id === 'knowledge') ? `${['ldgr lessons', own[0]].filter(Boolean).join(' ')}, ` : '';
  say('look', `First here: ${learned}ldgr standards, the code. Then outside, if the owner allows it.`);
  return ['completed', 'passed', 'dropped'].includes(t.status) ? out : [...out, ...proposeRows(st, t, own, open, one)];
}
function proposeRows(st, t, own, open, one) {
  const m = S(st), out = [], say = (label, text) => out.push(...wrapped(label, text));
  if (open.length) {
    say('choose', `For ${open.length > 1 ? `each of ${open.join(', ')}` : one ? 'this area' : open[0]}: up to three options, one recommended, and the page that says so. The owner picks the tool; you recommend.`);
    say('', 'Already in the code? Record what is there, with the file as evidence.');
    say('propose', `ldgr decision "why this one, max 15 words" --pick "<tool>" --area ${open.length === 1 ? open[0] : '<area>'} --over "<other>: why not, max 12 words" --evidence url:<page> --from ${t.id}`);
    say('', 'No tool needed: --pick none, and say why.');
  }
  out.push(...argueRows(st, t, m.locked ? [] : own.filter((a) => !hasOffered(st, t.id, a))));
  say(open.length ? '' : 'propose', `${GOAL} --from ${t.id}`);
  say('', `ldgr practice "a rule, max 15 words" --check "how to test it, max 12 words" --area ${one ?? (own.length ? '<area>' : 'all')} --from ${t.id}, at most ${MANY}`);
  say('', 'To argue with one already held, add --supersedes and its id.');
  say('unknown', 'Write what nobody has decided as a note. Never fill a gap with a rule of your own.');
  return out;
}
/** What a recon that passed has brought, for the owner to weigh, or, with nothing left to wait for, so that work can start; else null. */
function nowHeld(st, id, gap) {
  const rival = rivals(st).find((d) => d.from === id);
  if (rival) return `Learn. ${pickOf(st, rival.instead).pick} stays until the owner says yes to what ${id} advises: ldgr foundation`;
  return gap.out.length ? null : `Do. What ${id} proposed is now held: ldgr standards. The work it was for can start`;
}
/** A tool and the one proposed over it, side by side: what the area moves, the advice, what was turned down and where it was seen. */
function sideBySide(st, d) {
  const now = pickOf(st, d.instead), a = d.areas[0], keeps = d.pick === now.pick, other = keeps ? d.over.map((o) => o.name).join(' or ') || 'another' : toolOf(d);
  const aims = active(S(st).goals).filter((g) => parts(st).find((p) => p.area === a)?.goals.includes(g.id)).slice(0, 2);
  return [`${a.padEnd(7)} ${now.pick} (${now.id}, yours) or ${other}`, ...aims.map((g) => `  ${g.id} ${figure(g)}`),
    `  advice: ${keeps ? 'keep' : 'change to'} ${toolOf(d)}, because ${d.text}`, ...d.over.slice(0, 2).map((o) => `  not ${o.name}: ${o.why}`),
    `  source: ${d.evidence.map((e) => `${e.type}:${e.ref}`).join(', ')} (${d.id}, by ${d.who})`,
    `  to leave it as it is: ldgr decision "why" --supersedes ${d.id} --evidence file:<notes> --who <you>`];
}

/** What the work proposes. To whoever grades it, the facts, which are checked, stand apart from the new rules, which are judged. */
function proposedRows(st, t) {
  const rules = [...proposals(S(st).goals, t.id), ...proposals(S(st).practices, t.id)].map(proposal), facts = offered(st, t.id).map(chosen);
  const each = (label, texts) => texts.flatMap((text) => wrapped(label, text, LIMITS.field));
  if (t.status !== 'completed') return each('proposes', [...rules, ...facts]);
  const under = (label, said, texts) => (texts.length ? [...wrapped(label, said), ...each('', texts)] : []);
  return [...under('to check', 'Facts: is each true? Open its page and the code.', facts), ...under('to judge', 'New rules: is each useful, and can it be tested?', rules)];
}

export default {
  id: 'standards',
  on: { runs: ['agents'] },
  kinds: ['aim', 'approach', 'practice'],
  dayOne: ['bad-standard', 'wave-not-ready', 'locked'],
  rules: ['many-practices', 'no-aim'],
  // `built` is, for each task, the answers in force for its areas when it was last started, in the order of those areas.
  init: () => ({ goals: [], practices: [], approach: null, tasks: {}, waves: {}, used: {}, built: {}, knew: {}, proposers: {}, locked: null }),
  /** The rules are locked and unlocked by the owner, and a yes to what an area is built on is the owner's, named by tool: a yes binds
   *  whichever pick stands. So is another tool in place of an approved one. */
  approvalForms: {
    lock: (v, l) => l.kind === 'decision' && ['on', 'off'].includes(v),
    approves: (v, l) => l.kind === 'decision' && listOfWords(v),
    pick: (v, l) => l.kind === 'decision' && typeof v === 'string' && listOfWords(l.areas),
  },
  needsOwner(st, l) {
    if (l.kind !== 'decision') return null;
    const out = [];
    if (l.lock !== undefined) out.push(l.lock === 'on' ? 'lock the rules' : 'unlock the rules');
    if (l.approves !== undefined) out.push(`say yes to ${listed([].concat(l.approves).map((a) => { const d = answer(st, a); return d ? toolFor(d) : a; }))}`);
    if (l.pick !== undefined && !isTask(l.from) && answers(st).some((d) => d.approved && (l.supersedes ?? []).includes(d.id))) out.push(`use ${l.pick === 'none' ? 'no tool' : l.pick} for ${listed(l.areas ?? [])}`);
    return out.join(' and ') || null;
  },
  /** Why the module cannot be switched off now, and what to do first. Off, it would hold neither the lock nor what waits for a grade. */
  busy(st) {
    if (S(st).locked) return ['the project is locked, and the lock is kept here', UNLOCK_FIX];
    const task = [...proposals(S(st).goals), ...proposals(S(st).practices), ...offered(st)][0]?.proposed;
    if (task) return [`${task} has proposals waiting for a grade`, 'grade or drop that task first'];
    // Off and on again would let the wave start with nothing chosen or approved.
    const held = waits(st).find(([w]) => unfinished(st, w));
    if (held) return [held[1].says, held[1].command ?? 'ldgr go'];
    // A yes the owner signed still stands: off, nothing would hold the tool it names.
    const whole = answers(st).find((d) => d.approved?.whole);
    if (whole) return [`the owner's signed yes to ${toolFor(whole)} is on record (${whole.approved.id})`,
      `the owner puts another in its place first, in their own terminal: ${RUN} decision "why" --pick "<tool or none>" --area ${whole.areas[0]} --supersedes ${whole.id} --evidence file:<notes> --who owner`];
    const yes = answers(st).map((d) => st.decisionLog.find((x) => x.id === d.approved?.id)).find((x) => x?.signed);
    return yes ? [`the owner's signed yes to ${listed(answers(st).filter((d) => d.approved?.id === yes.id).map(toolFor))} is on record (${yes.id})`,
      `the owner takes it back first, in their own terminal: ${RUN} decision "why" --supersedes ${yes.id} --evidence file:<notes> --who owner`] : null;
  },
  assignId(st, l) {
    if (l.kind === 'aim' && !l.aim) l.aim = nextId('G', S(st).goals.map((g) => g.id));
    if (l.kind === 'practice' && !l.practice) l.practice = nextId('S', S(st).practices.map((p) => p.id));
  },
  check(st, l, { bad, soft, replay }) {
    const { goals, practices } = S(st);
    const wrong = (why, fix) => bad('bad-standard', why, fix);
    const need = (field, why, fix) => { if (typeof l[field] !== 'string' || !l[field].trim()) wrong(why, fix); };
    if (!replay && S(st).locked && changesRules(l, st)) bad('locked', 'the project is locked, so its rules do not change', UNLOCK_FIX);
    if (l.lock !== undefined && !['on', 'off'].includes(l.lock)) wrong(`lock "${l.lock}"`, 'use --lock on or --lock off');
    if (l.lock === 'on' && !replay && stage(st).name !== 'ready to lock') wrong(S(st).locked ? 'the project is locked already' : `not ready to lock: ${stage(st).why}`, 'see ldgr go');
    const picks = l.kind === 'decision' && l.pick !== undefined && !replay, [spot, ...others] = picks ? l.areas ?? [] : [];
    if (l.kind === 'decision' && !replay) {
      // Reopened, a pick would stop standing before anyone graded or approved the new one, and work in hand would not be told.
      if (st.decisionLog.some((d) => d.id === l.decision && (d.pick || d.approves.length || picks || l.approves))) wrong(`${l.decision} is on record: a pick or a yes is replaced, never reopened`, `leave the id out and add --supersedes ${l.decision}`);
      if (l.approves && !l.approves.length) wrong('--approves names no area', 'name each area the owner said yes to: --approves database,api');
      if (picks && l.approves) wrong('a pick and its yes are two lines', `file the pick, then: ldgr decision "the owner's words" --approves ${l.approves.join(',')} --evidence file:<notes>`);
      // Only another answer for the same area takes an approved pick away: dropped by a plain decision, nobody in hand would be told.
      const lost = (l.supersedes ?? []).map((id) => pickOf(st, id)).find((d) => d?.approved && d === answer(st, d.areas[0]) && !(picks && sameArea(d.areas[0], spot ?? '')));
      if (lost) wrong(`${lost.areas[0]} is built on ${lost.pick} (${lost.id}), and this puts nothing in its place`, `say what takes its place: ldgr decision "why" --pick "<tool or none>" --area ${lost.areas[0]} --supersedes ${lost.id} --evidence file:<notes>`);
      for (const f of picks ? [] : ['over', 'from']) if (l[f] !== undefined) wrong(`--${f} belongs to a pick`, 'add --pick "<tool>" --area <area>, or leave it out');
    }
    if (picks) {
      if (!spot) wrong('a pick says which area it answers', 'add --area database');
      if (others.length || spot === 'all') wrong('a pick answers one area', 'file it once for each area; two tools for two needs are two areas');
      // The name alone: the reason is the sentence, and a spec or a page is the evidence.
      if (typeof l.pick !== 'string' || !l.pick.trim() || l.pick.length > 60 || /[:<>\p{C}]/u.test(l.pick)) wrong('a pick is the tool\'s name: 1 to 60 characters, no colon', 'put the reason in the sentence: ldgr decision "why this one" --pick Postgres --area database --evidence url:<page>');
      const vague = (l.over ?? []).find((o) => typeof o !== 'string' || !/^[^:]*[^:\s][^:]*:\s*\S/.test(o) || /[<>]/.test(o));
      if (vague !== undefined) wrong(`--over "${vague}" does not say why not`, 'write it as --over "SQLite: one writer at a time", or leave --over out');
    }
    // A proposal is made while its task is in hand, so whoever grades the task sees all of it.
    if ((l.kind === 'aim' || picks) && l.from && !isTask(l.from) && !replay) wrong(`"${l.from}" is not a task`, 'name the task that proposes it, such as --from T7, or none');
    if ((['aim', 'practice'].includes(l.kind) || picks) && isTask(l.from) && !replay && st.tasks[l.from]?.status !== 'in_progress') {
      const from = st.tasks[l.from], over = from && !['open', 'failed', 'blocked'].includes(from.status);
      wrong(`${l.from} ${from ? 'is not in progress' : 'does not exist'}, so it cannot propose anything`, from && !over ? takeUp(st, from, l.who) : `file a new recon: ${recon([spot ?? (l.area ? area(l.area) : 'all')])}`);
    }
    if (picks) {
      // One answer stands for each area. A task proposes where there is none, changes its own mind or argues with an approved one; only the owner swaps one in force.
      const replaced = l.supersedes ?? [], own = isTask(l.from) ? offered(st, l.from) : [], now = answer(st, spot);
      const swap = isTask(l.from) && replaced.find((id) => !own.some((d) => d.id === id) && !(now?.id === id && now.approved));
      if (swap) wrong(`${swap} is in force: a recon proposes, the owner swaps`, `leave --from out: ldgr decision "why" --pick "<tool>" --area ${spot} --supersedes ${swap} --evidence url:<page>`);
      if (now && !replaced.includes(now.id)) wrong(`${spot} ${isTool(now) ? `is built on ${now.pick}` : 'needs no tool'} (${now.id})`, `to change it, add --supersedes ${now.id}; a second tool for another need is another area`);
      const twin = own.find((d) => sameArea(d.areas[0], spot) && !replaced.includes(d.id));
      if (twin) wrong(`${l.from} already proposes ${toolOf(twin)} for ${spot} (${twin.id})`, `to change it, add --supersedes ${twin.id}`);
    }
    // The owner's yes is to an answer that stands, not to one still waiting for its grade.
    for (const a of replay ? [] : l.approves ?? []) {
      const waits = offered(st).find((d) => sameArea(d.areas[0], a));
      if (!answer(st, a)) wrong(waits ? `${toolFor(waits)} waits for a grade on ${waits.proposed}` : `nothing is chosen for ${a} yet`, waits ? `ldgr brief ${waits.proposed}` : `choose first: ldgr decision "why this one" --pick "<tool>" --area ${a} --evidence url:<page>`);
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
      if ((l.principles ?? []).length > 3 && !replay) wrong('an approach has at most three principles', 'keep the three that settle arguments; one that can be checked is a practice: ldgr practice "..." --check "..." --area all');
    }
    if (l.kind === 'verdict' && !replay && putForward(st, l.task, l.who)) bad('self-verdict', `${l.who} proposed some of what ${l.task} brings, so cannot grade it`, 'have a different agent give the verdict');
    if (l.kind === 'wave' && !replay) for (const id of l.moves ?? []) if (!active(goals).some((g) => g.id === id)) wrong(`no goal "${id}"`, 'see ldgr standards');
    if (l.kind === 'start' && !replay && !l.imported) {
      const held = taskWaits(st, l.task);
      if (held) bad('wave-not-ready', `${held.who} is paused: ${held.gap.out.join(', and ')}`, held.fix.replace('<task>', l.task));
    }
    if (l.kind === 'task' && !replay) {
      for (const id of l.moves ?? []) if (!active(goals).some((g) => g.id === id)) wrong(`no goal "${id}"`, 'see ldgr standards');
      // With one goal in force there is nothing to name: the task is held to it. With more, naming none means all of them.
      if (active(goals).length > 1 && !l.moves?.length && !l.recon && !S(st).waves[l.wave]?.moves.length) soft('no-aim', 'a task names the goal it moves', `add ${active(goals).map((g) => `--moves ${g.id}`).join(' or ')}, or ask why the task is here`);
    }
  },
  /** A goal filed again while it still stands is the same goal. A reading of one (`--now`, with no measure) is a new measurement. */
  repeats(st, l) {
    if (l.kind !== 'aim' || l.measure === undefined) return null;
    const on = onRecordAs(st, l, (x) => !S(st).goals.find((g) => g.id === x.aim).superseded);
    return on ? { id: on.aim, line: on } : null;
  },
  commit(st, l) {
    const m = S(st), retire = (rows, ids, by) => { for (const r of rows) if (ids.includes(r.id) && !r.superseded) Object.assign(r, { superseded: true, replaced_by: by }); };
    const row = l.kind === 'decision' ? st.decisionLog.at(-1) : null, replaces = l.supersedes ?? [];
    const proposed = isTask(l.from) && (['aim', 'practice'].includes(l.kind) || row?.pick) ? l.from : null;
    if (proposed) (m.proposers[proposed] ??= []).push(normWho(l.who));
    if (l.lock) m.locked = l.lock === 'on' ? { id: l.decision, who: l.who, ts: l.ts } : null;
    if (row) {
      row.proposed = proposed;
      // A yes binds to the answer in force when it was said: a later pick has none, and replacing the yes takes it back.
      // Taken back first, so a yes said again in place of the old one binds.
      for (const d of st.decisionLog) if (d.approved && !d.approved.whole && !st.decisionLog.some((x) => x.id === d.approved.id && x.approves.length && !x.superseded)) d.approved = null;
      // What argued with a tool that is gone has nothing left to argue with.
      for (const d of rivals(st)) if (pickOf(st, d.instead).superseded) Object.assign(d, { superseded: true, replaced_by: row.id });
      for (const a of row.approves) { const d = answer(st, a); if (d && isTool(d) && !d.approved) d.approved = { id: row.id, who: row.who, ts: row.ts }; }
    } else if (l.kind === 'foundation') for (const id of [l.yes ?? []].flat()) signPick(st, id, l);
    else if (l.kind === 'aim') {
      const known = m.goals.find((g) => g.id === l.aim);
      if (known) Object.assign(known, { now: l.now, measured: l.ts, evidence: l.evidence ?? [], by: l.who });
      else {
        if (!proposed) retire(m.goals, replaces, l.aim);
        m.goals.push({ filed: m.goals.filter((g) => replaces.includes(g.id)).map((g) => g.filed).sort()[0] ?? l.ts, id: l.aim, text: l.text, measure: l.measure, target: l.target, now: l.now ?? null, measured: l.now ? l.ts : null, evidence: l.now ? l.evidence ?? [] : [], by: l.now ? l.who : null,
          superseded: false, proposed, replaces, replaced_by: null });
      }
    } else if (l.kind === 'practice') {
      if (!proposed) retire(m.practices, replaces, l.practice);
      m.practices.push({ id: l.practice, text: l.text, check: l.check, area: l.area, basis: l.basis ?? 'from this project', from: l.from ?? null, judged: 0, first: 0, broken: [], superseded: false, proposed, replaces, replaced_by: null });
    } else if (l.kind === 'approach') m.approach = { text: l.text, tests: l.tests, confidence: l.confidence, unknown: l.unknown ?? [], principles: l.principles ?? [], ts: l.ts, who: l.who };
    else if (l.kind === 'wave') m.waves[l.wave] = { areas: l.areas ?? [], moves: l.moves ?? [], begun: null };
    else if (l.kind === 'task') m.tasks[l.task] = { areas: l.areas ?? [], moves: l.moves ?? [], recon: Boolean(l.recon), judged: false };
    else if (l.kind === 'start') {
      beginWith(st, l.task);
      if (!m.tasks[l.task]?.recon) begin(st, l.task);
    }
    // A pass puts what the task proposed in force, and retires what it replaces. A fail or a drop strikes it: a new try proposes again.
    if (l.kind === 'verdict' || l.kind === 'drop') {
      const passed = l.kind === 'verdict' && l.result === 'pass';
      for (const rows of [m.goals, m.practices]) for (const r of proposals(rows, l.task)) {
        if (passed) {
          // Two recons may bring the same thing: the first to pass is held, and the second only retires what it replaces.
          const twin = active(rows).find((x) => same(x.text, r.text) && (x.area ?? '') === (r.area ?? ''));
          Object.assign(r, { proposed: null, superseded: Boolean(twin), replaced_by: twin?.id ?? null });
          retire(rows, r.replaces, (twin ?? r).id);
        } else r.superseded = true;
      }
      for (const d of offered(st, l.task)) gradePick(st, d, passed);
      leftNone(m, l.task, passed);
    }
    if (l.kind === 'verdict' && l.result === 'fail') for (const p of m.practices) if ((l.broke ?? []).includes(p.id) && !p.broken.includes(l.task)) p.broken.push(l.task);
    if (l.kind === 'verdict' && m.tasks[l.task] && !m.tasks[l.task].judged) {
      // Only the first verdict counts: it says whether the practices helped before anyone had to be told.
      m.tasks[l.task].judged = true;
      for (const p of m.practices) if ((m.used[l.task] ?? []).includes(p.id)) { p.judged += 1; if (l.result === 'pass') p.first += 1; }
    }
  },
  extend: {
    task: {
      flags: ['--area', '--moves', '--recon'], usage: '[--area money --moves G1] [--recon money,api]',
      line: ({ flag }) => ({ areas: some(areas([...flag.list('--area'), ...flag.list('--recon')]).filter((a) => a !== 'all')), moves: some(flag.list('--moves')), recon: flag('--recon').length ? true : undefined }),
    },
    wave: {
      flags: ['--area', '--moves'], usage: '[--area money --moves G1]',
      line: ({ flag }) => ({ areas: some(areas(flag.list('--area'))), moves: some(flag.list('--moves')) }),
    },
    decision: {
      flags: ['--area', '--lock', '--pick', '--over', '--from', '--approves'], usage: '[--area money|all] [--lock on|off] [--pick <tool>|none --over "other: why not" --from T1] [--approves database,api]',
      // What was turned down is read whole: its reason may hold a comma. No tool needed is `none`, however it is typed.
      // Reopened with no area named, a decision keeps the ones it had, so the briefs that showed it still do.
      line: ({ flag, st, id }) => ({ areas: some(areas(flag.list('--area'))) ?? (flag.one('--for') ? some(st.decisionLog.findLast((d) => d.id === id && !d.pick)?.areas ?? []) : undefined), lock: flag.one('--lock'), pick: flag.one('--pick')?.trim().replace(/^none$/i, 'none'), over: some(flag('--over')), from: flag.one('--from'), approves: flag('--approves').length ? areas(flag.list('--approves')) : undefined }),
    },
  },
  verbs: {
    goal: {
      usage: 'goal "what must be true" --measure "what is counted" --target "0 of 200" [--supersedes G1] [--from T1]   |   goal G1 --now "3 of 200" --evidence type:ref',
      flags: ['--measure', '--target', '--now', '--evidence', '--supersedes', '--from'], id: /^G\d+$/,
      line: ({ id, who, text, flag }) => ({ kind: 'aim', who, aim: id, text: text || (id ? `${id} is now ${flag.one('--now') ?? ''}` : ''), measure: flag.one('--measure'), target: flag.one('--target'), now: flag.one('--now'),
        from: flag.one('--from'), evidence: evidence(flag), supersedes: some(flag.list('--supersedes')) }),
    },
    approach: {
      usage: 'approach "how we will do it" --tests "how we will know" --confidence new|elsewhere|here [--unknown "what nobody has decided"] [--principle "what settles an argument"]',
      flags: ['--tests', '--confidence', '--unknown', '--principle'],
      line: ({ who, text, flag }) => ({ kind: 'approach', who, text, tests: flag.one('--tests'), confidence: flag.one('--confidence'), unknown: some(flag('--unknown')), principles: some(flag('--principle')) }),
    },
    practice: {
      usage: 'practice "a rule an agent can follow" --check "how someone else tests it" --area <area>|all [--from K1|T1] [--supersedes S1]',
      flags: ['--check', '--area', '--from', '--supersedes'], id: /^S\d+$/,
      line: ({ id, who, text, flag }) => ({ kind: 'practice', who, practice: id, text, check: flag.one('--check'), area: flag.one('--area')?.includes(',') ? flag.one('--area') : flag.one('--area') ? area(flag.one('--area')) : undefined, from: flag.one('--from'), supersedes: some(flag.list('--supersedes')) }),
    },
    standards: {
      usage: `standards    the goals, the approach, what it is built on and the practices   |   standards --start base,money    begin from: ${Object.keys(PACKS).join(', ')}`,
      flags: ['--start'],
      lists: true,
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
  /** A goal or a practice by its id. */
  named(st, id) {
    const g = S(st).goals.find((x) => x.id === id), p = S(st).practices.find((x) => x.id === id);
    return g ? { ...g, rows: [figure(g)] } : p ? { ...p, rows: [`check: ${p.check}`, `area ${p.area} · ${record(p)}`] } : decidedFor(st, id);
  },
  brief(st, t) {
    const m = S(st), out = [], moves = movesOf(st, t.id), own = areasOf(st, t.id);
    if (m.tasks[t.id]?.recon) out.push(...reconRows(st, t, own));
    out.push(...proposedRows(st, t));
    out.push(...unmetRows(st, t));
    for (const g of active(m.goals).filter((x) => moves.includes(x.id))) out.push(...wrapped('aim', `${g.id} ${g.text}`), ...sinceStart(st, t, g), ...wrapped('', figure(g)));
    if (m.approach) {
      out.push(...wrapped('approach', `${m.approach.text} (${CONFIDENCE[m.approach.confidence]})`), ...wrapped('tests', m.approach.tests));
      for (const u of m.approach.unknown) out.push(...wrapped('unknown', u), ...wrapped('', 'Not decided: do not guess; say what you assumed.'));
      for (const p of m.approach.principles) out.push(...wrapped('guide', p));
    }
    // What its own areas are built on, why, and what was turned down. An area with no answer says nothing here: the wave asks, not the brief.
    own.forEach((a, i) => {
      const d = answer(st, a), was = pickOf(st, m.built[t.id]?.[i]);
      if (!d) return;
      out.push(...wrapped('built on', `${a}: ${isTool(d) ? d.pick : 'no tool needed'} (${d.id})${isTool(d) && !d.approved ? ', not approved yet' : ''}`), ...wrapped('', `why: ${d.text}`), ...d.over.flatMap((o) => wrapped('', `not ${o.name}: ${o.why}`)));
      if (was && was.pick !== d.pick && t.status !== 'passed') out.push(...wrapped('', `Started on ${toolOf(was)} (${was.id}): ${isTool(d) ? `check the work against ${d.pick}` : 'it needs no tool now'}`));
    });
    out.push(...decidedRows(st, t));
    for (const p of applying(st, t.id)) out.push(...wrapped('hold to', `${p.id} ${p.text}`), ...wrapped('', `check: ${p.check}`));
    return out;
  },
  /** Under a failure in a brief: the practices its verdict said were broken. */
  failed: (st, t) => t.failed.broke.flatMap((id) => wrapped('', `broke: ${id} ${S(st).practices.find((p) => p.id === id)?.text ?? ''}`)),
  /** What a failed verdict may name: the practices the task started with, and those its brief shows now. */
  heldTo: (st, id) => [...(S(st).used[id] ?? []), ...applying(st, id).map((p) => p.id)],
  /** The words for work its wave holds back: `go` does not offer it, and its brief sends back to `go`. */
  waits: (st, t) => taskWaits(st, t.id)?.says ?? null,
  /** Whether the owner may be asked about a task nobody has taken: it waits for a goal that a recon did not find. */
  asks: (st, t, l) => l.type === 'decision' && waitsForGoal(st, t.id),
  /** A recon in hand is told what its areas still lack, one thing at a time, counting what it has already proposed; nothing once it has it all. */
  lacks(st, t) {
    const m = S(st), id = t.id, from = `--from ${id} --who <you>`, mine = (rows) => [...active(rows), ...proposals(rows, id)];
    if (!m.tasks[id]?.recon) return [];
    if (!mine(m.goals).length) return [[`${id} has found the goal`, `${GOAL} ${from}`]];
    const own = areasOf(st, id);
    for (const a of own.length ? own : ['all']) {
      if (a !== 'all' && !m.locked && !answer(st, a) && !hasOffered(st, id, a)) return [[`${id} has found what ${a} is built on`, `ldgr decision "why this one, max 15 words" --pick "<tool>" --area ${a} --over "<other>: why not, max 12 words" --evidence url:<page> ${from}`],
        [`${id} has found that ${a} needs no tool`, `ldgr decision "why none is needed, max 15 words" --pick none --area ${a} --evidence file:<notes> ${from}`]];
      if (!mine(m.practices).some((p) => a === 'all' || sameArea(p.area, a))) return [[`${id} has found a practice for ${a}`, `ldgr practice "a rule an agent can follow, max 15 words" --check "how someone else tests it, max 12 words" --area ${a} ${from}`]];
    }
    return [];
  },
  /** Says so when a new task or wave has nothing to aim for, hold to or be built on, before anyone starts; and what follows a pick, a yes and a proposal. */
  next(st, l) {
    const m = S(st), t = m.tasks[l.task], go = goOf(st);
    if (isTask(l.from) && (['aim', 'practice'].includes(l.kind) || l.pick)) return `Do. It holds once a different agent passes ${l.from}. What is still missing: ${go} --who <you>`;
    if (l.kind === 'aim') return besides(st, l);
    if (l.kind === 'decision' && l.approves) return afterYes(st, l, go);
    if (l.kind === 'decision' && l.pick) {
      // Work in hand that was started on the pick this one replaced is named, so nobody finishes on the old one unawares.
      const [a] = l.areas, on = moved(st).filter((x) => x.area === a), olds = [...new Set(on.map((x) => toolOf(x.was)))];
      const told = on.length ? `${olds.map((old) => `${on.filter((x) => toolOf(x.was) === old).map((x) => x.task).join(', ')} started on ${old}`).join(', ')}: their briefs say so. ` : '';
      return l.pick === 'none' ? `Learn. ${a} needs no tool: on record. ${told}Carry on: ${go}` : `Learn. ${a} is now ${l.pick}. ${told}It waits for the owner's yes, given in their own terminal. Carry on: ${go}`;
    }
    if (l.kind === 'decision') return l.areas || l.rule || l.lock ? null : `Learn. No brief will show ${l.decision}: it names no area. To show it, file it again with --area <area>|all --supersedes ${l.decision}`;
    if (l.kind === 'start' && t?.recon) {
      const now = st.tasks[l.task], left = now.steps.map((_, i) => i + 1).filter((i) => i > now.step).map((i) => `ldgr step ${l.task} ${i} --who <you>`);
      return `Learn. ldgr brief ${l.task} says what to ask, where to look and how to propose. ${left.length ? `Close each step (${left.join(', ')}), then` : 'Then'} see what is still missing: ${go} --who <you>`;
    }
    if (l.kind === 'verdict' && t?.recon && l.result === 'pass') {
      // A recon answers for what its wave still waits for; with nothing waiting in a wave under way, for its own areas.
      const w = st.tasks[l.task].wave, own = areasOf(st, l.task), held = w ? waveWaits(st, w) : null, gap = held?.gap ?? (w && !m.waves[w]?.begun ? { out: [] } : missing(st, own, aimed(st, [])));
      const brought = nowHeld(st, l.task, gap);
      if (brought) return brought;
      if (held && held.state !== 4) {
        if (held.state === 5) return `Learn. What ${l.task} proposed is now held. It waits for the owner's yes to ${listed(gap.unsaid.map(toolFor))}, given in their own terminal. Carry on: ${go}`;
        return `Learn. ${l.task} passed. ${held.says}${held.state === 2 ? `, in their own terminal. Carry on: ${go}` : `: ${held.command ?? go}`}`;
      }
      if (!gap.research) return `Learn. What ${l.task} proposed is now held. It waits for the owner's yes to ${listed(gap.unsaid.map(toolFor))}, given in their own terminal. Carry on: ${go}`;
      const on = held ?? way(st, gap, gap.bare.length ? gap.bare : own, w), stays = `Learn. ${l.task} passed, but ${held ? `${held.who} is still paused` : 'still missing'}: ${gap.out.join(', and ')}.`;
      return on.looked ? `${stays} No second recon, ${on.looked}: ${on.command}.${nobody(on.ask)}` : `${stays} Another recon: ${on.command}${packs(gap)}`;
    }
    // Work outside a wave is never paused, so its writer is only sent on to the brief. Nor is a wave whose areas are answered and approved.
    if (l.kind !== 'wave' && (l.kind !== 'task' || t.recon || !l.wave)) return null;
    const held = l.kind === 'task' ? taskWaits(st, l.task) : waveWaits(st, l.wave);
    if (!held) return null;
    return held.state === 4 ? paused(held) : `Learn. ${held.says}${[2, 5].includes(held.state) ? `, in their own terminal. Carry on: ${go}` : `: ${held.command ?? go}`}`;
  },
  /** What the lines of `go` that file new work also carry: the goal it moves, once there is more than one to choose from. */
  filed: (st) => (active(S(st).goals).length > 1 ? '--moves <goal>' : ''),
  /** The moves this module adds to `go`: a wave that waits and the owner's part in the stack, then count a goal whose work has passed, set one where there is none, lock when it is time. */
  moves(st) {
    const held = waits(st), shut = held.find(([, h]) => h.state === 2), away = held.find(([, h]) => h.state === 5), tools = S(st).locked ? [] : unapproved(st);
    // Another tool is one line however many parts there are, and it is there for a tool the owner has approved as well.
    // An approved one is the owner's to replace, so the command names the others; with all approved there is none to type.
    const tooled = S(st).locked ? [] : answers(st).filter(isTool), free = tooled.filter((d) => !d.approved);
    const swap = free.length ? free : tooled, one = swap.length === 1 ? swap[0] : null;
    const due4 = held.filter(([w, h]) => h.state === 4 && (unfinished(st, w) || owes(st, w, h)));
    const stack = [...due4.flatMap(([, h]) => [[h.says, h.command], ...(h.ask ? [[`Nobody can name one? ${h.ask[0]}`, h.ask[1]]] : [])]),
      ...(shut ? [[`The owner says to unlock it, so ${shut[0]} can choose what it is built on`, BY_OWNER]] : []),
      ...ownersYes(st, tools),
      ...(away ? [['The owner has not said yes yet', `nothing to type: tell the owner ${away[0]} waits for it`]] : []),
      ...(swap.length ? [[`The owner wants another tool for ${one ? one.areas[0] : `one of ${swap.map((d) => `${d.areas[0]} (${d.id})`).join(', ')}`}`,
        !free.length ? BY_OWNER : `ldgr decision "why" --pick "<tool>" --area ${one ? one.areas[0] : '<area>'} --supersedes ${one ? one.id : '<its decision>'} --evidence file:<notes> --who <you>`]] : [])];
    const passed = Object.values(st.tasks).some((t) => t.status === 'passed'), idle = Object.values(st.tasks).every((t) => ['passed', 'dropped'].includes(t.status));
    // Nothing locks while a part has no answer, so once the work is done the owner is asked, one area at a time.
    const [bare] = passed && idle && !S(st).locked ? unanswered(st) : [];
    if (bare) stack.push([`The owner says what ${bare} is built on`, `ldgr decision "why, max 15 words" --pick "<tool or none>" --area ${bare} --evidence file:<notes> --who <you>`]);
    if (stage(st).name === 'ready to lock') return [...stack, ['The owner says to lock it', BY_OWNER]];
    // Where a wave already says to set the goal, and which recon to read for it, it is not asked for twice.
    if (idle && aimless(st) && !due4.some(([, h]) => h.looked && h.gap.aimless)) return [...stack, [passed ? 'The owner can say what number shows it worked' : 'What must be true, and the number that shows it', `${GOAL} --who <you>`]];
    return [...stack, ...due(st).map((g) => [`You have counted "${g.measure}"`, `ldgr goal ${g.id} --now "<count>" --evidence test:<file> --who <you>`])];
  },
  step: (st) => { const g = due(st)[0], [, held] = waits(st).find(([w, h]) => h.state === 4 && owes(st, w, h)) ?? []; if (held) return held.says; return g ? `${g.id}: count ${g.measure}, target ${g.target}` : null; },
  unchosen: unanswered,
  weighed: (st) => rivals(st).map((d) => sideBySide(st, d)),
  /** A round of work goes toward a goal; locked, none begins. */
  toward: (st) => !S(st).locked && (active(S(st).goals).length > 0 || Object.keys(st.waves).length > 0),
  onlyLooked: (st, w) => { const did = Object.values(st.tasks).filter((t) => t.wave === w && t.status !== 'dropped'); return did.length > 0 && did.every((t) => S(st).tasks[t.id]?.recon); },
  stage,
  go: (st, ctx) => GO[ctx.level](st, ctx),
  cannotGrade: (st, t, who) => putForward(st, t.id, who),
  /** On a task: its areas, the goals it moves, the practices it started with (before it starts, those that apply now) and, for each area,
   *  the answer it was last started on, or else the one in force. */
  task(st, t) {
    const m = S(st), own = areasOf(st, t.id);
    return { areas: own, moves: movesOf(st, t.id), practices: m.used[t.id] ?? applying(st, t.id).map((p) => p.id),
      parts: own.map((a, i) => { const now = answer(st, a), d = pickOf(st, m.built[t.id]?.[i]) ?? now; return { area: a, id: d?.id ?? null, pick: d && isTool(d) ? d.pick : null, current: d === now }; }) };
  },
  wave(st, w) {
    const own = touched(st, w.id), held = waveWaits(st, w.id);
    return { areas: own, moves: aims(st, w.id), practices: active(S(st).practices).filter((p) => p.area === 'all' || own.some((a) => sameArea(a, p.area))).map((p) => p.id),
      gate: held?.whole ? 'waiting' : S(st).waves[w.id]?.begun || w.closed ? 'started' : 'ready', waits: held?.gap.out ?? [] };
  },
  view: (st) => ({ goals: S(st).goals.map(({ filed, ...g }) => ({ ...g, met: g.now === null ? null : met(g.now, g.target) })), approach: S(st).approach, practices: S(st).practices, parts: parts(st), stage: stage(st), lock: S(st).locked }),
  attention(st) {
    // With the foundation on, its one row calls the owner to all that waits.
    const tools = st.on.some((m) => m.id === 'foundation') ? [] : unapproved(st).map(toolFor);
    return [
      ...(tools.length ? [{ type: 'Approve', tone: 'warn', why: `The stack waits for the owner's yes: ${few(tools)}`, href: '#/built', id: '' }] : []),
      ...moved(st).map((x) => ({ type: 'Fix', tone: 'warn', why: `${x.task} was started on ${toolOf(x.was)}, and ${x.area} ${isTool(x.now) ? `is now ${x.now.pick}` : 'now needs no tool'}`, href: `#/task/${x.task}`, id: x.task })),
      ...waits(st).filter(([, h]) => h.state === 4).map(([w, h]) => ({ type: 'Note', tone: 'info', why: h.says, href: `#/timeline/${w}`, id: w })),
      ...active(S(st).goals).filter((g) => g.now === null).map((g) => ({ type: 'Note', tone: 'info', why: `Goal ${g.id} has never been measured: ${g.measure}`, href: '#/goals', id: g.id })),
    ];
  },
};
