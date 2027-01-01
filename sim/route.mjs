// A real run told as scenes, for the replay on the Simulations page (dev/replay.js). A scene is one agent at one letter of the loop. It is made
// from what the agent typed (typed.mjs) and what the kept ledger then held, so nothing in it is guessed; what a run did not keep is left out.
// The chain (chain.mjs) says of each stop itself what it is, and is played one scene to a stop.
//   { name, renamed, plan: { title, drawn, links: [[words of drawn, key]] }, scenes: [{ phase, task, pass, who, model, title, say, state: [tone, label], rule, typed: [{ command, call, refused, warned, wrong, said, answer, line, tokens, told, knows, did, is: [key] }], calls, lines, turn, passed, total }] }
//   phase   'Goal', 'Learn', 'Do', 'Grade', 'Repeat' or 'Next'      turn   'fail', 'cut', 'pass' or null: where the line leaves the straight one
// A random run (random.mjs) that broke a check says so on that scene: `broke` is the command it shows at, `calm` what stood there before it
// was typed, and the route's own `broke: { at, n }` is where the break is. A random run is told from its plan, counted from the record, and one
// that held says so at its end.
import { ledgerIn } from '../test/folder.mjs';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { mostOf } from './typed.mjs';

const PHASE = { go: 'Learn', ready: 'Learn', brief: 'Learn', lessons: 'Learn', start: 'Do', step: 'Do', done: 'Do', block: 'Do', handoff: 'Do', drop: 'Do', verdict: 'Grade', postmortem: 'Repeat', lesson: 'Repeat' };
const RULE = { Goal: 'Every task says what must be true. That does not change between tries.', Learn: 'An agent is shown its own work and the last words on it, not the whole ledger.', Do: 'No proof, no “done”. And done is a claim until another agent checks it.', Grade: 'Nobody grades work they had a hand in.', Repeat: 'No new try until the reason is written down.', Next: 'Work that waits opens only when what it needs has passed.' };

/** The random walk's checks in the owner's words: what broke, and what should have been. */
const RULES = {
  I0: ['A crash, or no answer in time', 'an answer, and no crash'], I1: ['The ledger does not read back whole', 'it replays, and check passes'],
  I2: ['The ledger was written where it should not be', 'lines are only added; a read or a refusal writes none'], I3: ['The screens disagree about a task', 'ledger, board and go all say the same'],
  I4: ['A printed line was refused', 'the line is taken as printed'], I5: ['Someone graded their own work', 'a different agent grades'],
  I6: ['The money does not add up', 'every total matches the cost lines'], I7: ['A cleared agent was not shown its work', 'go shows what it holds'],
  I8: ['Two starts at once went wrong', 'one holder, and no line lost'], I9: ['Work was left that nobody could finish', 'every task can be finished'],
};
export const ruleOf = (check) => RULES[check.id]?.[0] ?? check.what;
export const saidOf = (check) => String(check.seen ?? '').replace(/^refused: /, '').split("; the lead's go")[0];
/** The scene where a check broke, at the command the record marks; else the one LDGR's words belong to, else the last one typed. */
function broken(scene, check) {
  const marked = scene.typed.findIndex((c) => c.broke?.includes(check.id)), n = marked >= 0 ? marked : scene.typed.findIndex((c) => c.said && saidOf(check).includes(c.said)), want = check.expected ?? RULES[check.id]?.[1] ?? check.what;
  // Only I4 keeps LDGR's own answer; what the other checks keep is what the walk saw for itself.
  const said = saidOf(check), seen = said ? ` ${check.id === 'I4' ? 'LDGR said' : 'Seen'}: ${said}` : '';
  const why = { rule: ruleOf(check), expected: want, seen: said, by: check.id === 'I4' ? 'LDGR said' : 'Seen' };
  return { ...scene, broke: n < 0 ? scene.typed.length - 1 : n, why, calm: { title: scene.title, say: scene.say }, title: `${why.rule}.`, say: `Expected: ${want}.${seen}`, state: ['stop', 'Rule broken'] };
}
/** Marks the scenes where a failed check broke; a record that names no session has it at the end. */
function mark(sessions, scenes, checks) {
  const failed = checks.filter((c) => !c.ok), at = sessions.map((s) => failed.find((c) => c.what === s.broke));
  if (failed.length && !at.some(Boolean)) at[scenes.length - 1] = failed[0];
  return scenes.map((s, i) => (at[i] ? broken(s, at[i]) : s));
}

/** The stop on the map a command belongs to: some calls have a stop of their own for one way of typing them. */
const WAYS = [['task', '--recon', 'recon'], ['decision', '--pick', 'pick'], ['decision', '--approves', 'approve'], ['foundation', 'yes', 'approve'], ['decision', '--lock', 'lock'], ['goal', '--now', 'measure']];
export const callOf = (command) => { const verb = command.split(' ')[1]; return WAYS.find(([v, flag]) => v === verb && command.includes(` ${flag} `))?.[2] ?? verb; };
/** What an agent has been told by LDGR since it was last cleared: how much, and of what. Unknown where a run kept no answers. */
function knowing(typed) { let sum = 0; const all = [], loads = []; return typed.map((c) => { if (c.tokens === undefined) return { ...c, knows: null }; sum += c.tokens; loads.push(c.load); const fresh = (c.told ?? []).filter((x) => !all.includes(x)); all.push(...fresh); return { ...c, knows: { tokens: sum, had: all.filter((x) => !fresh.includes(x)), fresh, load: loads.some(Boolean) ? mostOf(loads) : null } }; }); }
/** The letter of the loop a stop of the chain is at. What is done before any work begins is the goal's. */
const LETTER = { init: 'Goal', foundation: 'Goal', goal: 'Goal', wave: 'Goal', task: 'Goal', recon: 'Goal', key: 'Goal', approve: 'Goal', verdict: 'Grade', postmortem: 'Repeat', lesson: 'Repeat', ceremony: 'Repeat', measure: 'Repeat', lock: 'Repeat', 'pin-head': 'Learn', go: 'Learn', brief: 'Learn' };

/** Runs of before the names said what an agent does are read by what each one did. */
function namesOf(sessions, lines) {
  const names = {}, count = {}, next = (type) => `${type}-${count[type] = (count[type] ?? 0) + 1}`;
  for (const { who } of sessions) names[who] ??= /^[a-z]+-\d+$/.test(who) ? who : next(lines.some((l) => l.who === who && l.kind === 'verdict') ? 'grader' : 'worker');
  for (const l of lines) names[l.who] ??= l.kind === 'task' ? 'planner' : l.kind === 'start' ? 'setup' : l.who;
  return names;
}
/** What a session typed; for one that kept no list, only what the ledger shows it wrote. */
const typedBy = (s, kept) => knowing(typedOnly(s, kept));
const typedOnly = (s, kept) => s.typed ?? kept ?? String(s.did ?? '').split(', ').filter(Boolean).map((x) => { const [verb, task, result] = x.split(' '); return { verb, task: task ?? null, command: `ldgr ${verb}${task ? ` ${task}` : ''}${result ? ` --result ${result}` : ''}`, refused: false }; });

/** The commands of a session in groups, one for each letter it was at; a note belongs to what it follows. */
function groups(typed) {
  const out = [];
  for (const c of typed) { const phase = PHASE[c.verb] ?? out.at(-1)?.phase ?? 'Learn'; if (out.at(-1)?.phase !== phase) out.push({ phase, typed: [] }); out.at(-1).typed.push(c); }
  return out;
}

/** What a scene says, by what was written in it. */
const SAY = {
  Learn: (x) => (x.back ? ['Memory gone. ldgr go finds the place.', `Cleared, it knew nothing of ${x.task}. The ledger told it what was done and what was left.`] : ['It knows nothing, so it asks.', `${x.verbs.includes('brief') ? `ldgr go offered ${x.task}, and its brief said what must be true.` : `ldgr go offered ${x.task ?? 'the work'}.`}`]),
  Do: (x) => (x.cut ? ['Cut off half way.', `It took ${x.task} and had begun. We ended it there on purpose, with nothing said.`] : x.wrote('done') ? [`${x.task} is handed in, with proof.`, x.note ?? 'Another agent has to grade it now.'] : [`Part of ${x.task} is done.`, x.note ?? 'The rest is left for the next session.']),
  Grade: (x) => (x.result === 'fail' ? [`The proof fails. ${x.task} does not pass.`, x.why ? `It tried cases of its own. A check no agent can see agrees: ${x.why}.` : 'It tried cases of its own.'] : [`Another agent checked it. ${x.task} passes.`, x.note ?? 'It tried cases of its own.']),
  Repeat: (x) => (x.wrote('postmortem') ? ['Say why, before anyone tries again.', x.wrote('postmortem').text] : ['What was learned is saved.', x.wrote('lesson')?.text ?? '']),
};

/** Whether LDGR took a call with a warning: its answer says so, or the ledger holds a warning about a line it wrote. */
const warned = (lines, wrote = [], answer = '') => /^warned:/m.test(answer) || lines.some((l) => l.kind === 'warning' && wrote.includes(l.about));
/** The starts of tasks a session took and left unfinished: it was cleared half way. */
function halfWay(typed) {
  const held = new Map();
  for (const c of typed) if (!c.refused && c.task) { if (c.verb === 'start') held.set(c.task, c); else if (['done', 'block', 'drop'].includes(c.verb)) held.delete(c.task); }
  return [...held.values()];
}
/** The scenes of the chain: each stop as it was told, with where its task stood after it. */
function stopsOf(sessions, lines) {
  const filed = new Set(), state = {}, tries = {}, byId = Object.fromEntries(lines.map((l) => [l.id, l]));
  return sessions.map((s) => {
    const typed = knowing(s.typed), left = new Set(halfWay(typed)), atOnce = / at once\.$/.test(s.title ?? ''), last = s.typed.at(-1), call = callOf(last.command), wrote = typed.flatMap((c) => c.lines ?? []).map((id) => byId[id]).filter(Boolean); let turn = null, task = last.task && /^T/.test(last.task) ? last.task : null;
    for (const l of wrote) {
      if (l.kind === 'task') { filed.add(l.task); task = l.task; } if (l.kind === 'start') tries[l.task] = (tries[l.task] ?? 0) + (state[l.task] === 'blocked' || state[l.task] === 'doing' ? 0 : 1);
      const to = { start: 'doing', done: 'done', block: 'blocked', verdict: l.result === 'pass' ? 'passed' : 'failed' }[l.kind]; if (to) state[l.task] = to; if (l.kind === 'verdict') turn = l.result; if (l.kind === 'postmortem') turn = 'fail';
    }
    const label = s.gap ? ['warn', 'Gap: no screen says so'] : { doing: ['live', 'In progress'], done: ['warn', 'To grade'], passed: ['good', 'Passed'], failed: ['stop', 'Failed'], blocked: ['warn', 'Waits for an answer'] }[state[task]] ?? ['ready', task ? 'Ready' : 'Held'];
    const phase = call === 'practice' && s.who.startsWith('captain') ? 'Repeat' : LETTER[call] ?? 'Do', calls = [...new Set(typed.filter((c) => !c.wrong).map((c) => callOf(c.command)))];
    return { phase, task, pass: tries[task] ?? 1, who: s.who, model: s.model, title: s.title, say: s.gap ? `${s.say} No screen showed the command due, so the script typed what it knew.` : plainly(s.say), state: label, rule: RULE[phase], calls, turn, lines: wrote.map((l) => l.id), passed: Object.values(state).filter((x) => x === 'passed').length, total: filed.size, foundation: s.foundation ?? null,
      typed: typed.map((c) => ({ command: c.command, call: callOf(c.command), refused: c.refused, wrong: Boolean(c.wrong), warned: warned(lines, c.lines, c.answer), said: c.said, answer: c.answer, broke: c.broke, line: c.lines?.length ? c.lines.join(', ') : null, tokens: c.tokens, knows: c.knows, is: [left.has(c) && 'cleared', atOnce && c.verb === 'start' && 'twice', c.mistake && 'mistake'].filter(Boolean) })) };
  });
}

const many = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;
/** What sim/random.mjs writes of a session, in words that need no explaining. */
const plainly = (say) => String(say ?? '').replace(/^Drawn: /, 'What happened by chance: ').replace(/^A wrong turn, drawn: /, 'A mistake made on purpose: ');
/** Only a decision waits for the owner; anybody who knows may answer the rest. */
const forOwner = (l) => l.kind === 'block' && l.type === 'decision';
/** What a call did, by the line it wrote: LDGR may take a call whose work failed. */
const DID = { verdict: (l) => (l.result === 'pass' ? 'work passed' : 'work failed'), done: () => 'handed in', block: (l) => (forOwner(l) ? 'asked the owner' : 'asked a question'), start: () => 'started' };
/** The counts of the plan line a written line stands for. The key is the filter of Results that shows those calls. */
const STANDS = { fail: (l) => l.kind === 'verdict' && l.result === 'fail', asked: forOwner, dropped: (l) => l.kind === 'drop' };
/** The scenes as they are shown: each call with what it did, where its station does not say it, and the counts it is one of; and the script
 *  that makes a project called that. */
function shown(scenes, lines) {
  const byId = Object.fromEntries(lines.map((l) => [l.id, l]));
  return scenes.map((s) => ({ ...s, ...(s.who === 'setup' ? { who: 'script', model: '' } : {}), typed: s.typed.map((c) => {
    const wrote = String(c.line ?? '').split(', ').map((id) => byId[id]).filter(Boolean);
    const did = wrote.filter((l) => DID[l.kind] && !(l.kind === 'start' && c.call === 'start')).map((l) => DID[l.kind](l)).join(', ') || null;
    return { ...c, did, is: [...(c.is ?? []), ...Object.keys(STANDS).filter((key) => wrote.some(STANDS[key]))] };
  }) }));
}
/** Waves that had spent more than their budget at any time. */
function overBudget(lines) {
  const waveOf = {}, budget = {}, spent = {}, over = new Set();
  for (const l of lines) {
    if (l.kind === 'task') waveOf[l.task] = l.wave;
    if (l.budget_of) budget[l.budget_of] = l.budget;
    const wave = l.wave ?? waveOf[l.task], paid = l.usd ?? l.cost;
    if (['cost', 'done', 'verdict'].includes(l.kind) && wave && typeof paid === 'number') { spent[wave] = (spent[wave] ?? 0) + paid; if (spent[wave] > budget[wave] + 1e-9) over.add(wave); }
  }
  return over.size;
}
/** What happened by chance, or in a run nobody drew, on the way: only what did, each as [words, how many, the key of its calls]. */
function onTheWay(lines, sessions, rung, mistakes) {
  const of = (kind, more = () => true) => lines.filter((l) => l.kind === kind && more(l)).length, count = (x) => sessions.filter(x).length;
  const fails = of('verdict', (l) => l.result === 'fail'), cleared = rung === 'real' ? count((s) => s.cut) : rung === 'random' ? sessions.reduce((n, s) => n + halfWay(s.typed).length, 0) : 0;
  const over = overBudget(lines), asked = lines.filter(forOwner).length, dropped = of('drop'), twice = count((s) => / at once\.$/.test(s.title ?? '')), wrong = mistakes || count((s) => /^A wrong turn/.test(s.say ?? ''));
  return [fails && [many(fails, 'failed grade'), fails, 'fail'], cleared && [cleared === 1 ? '1 agent cleared half way' : `an agent cleared half way ${cleared} times`, cleared, 'cleared'],
    over && [over === 1 ? 'a wave over its budget' : `${over} waves over their budget`], asked && [`${many(asked, 'question')} for the owner`, asked, 'asked'],
    dropped && [many(dropped, 'dropped task'), dropped, 'dropped'], twice && [`two agents started at once${twice === 1 ? '' : ` ${twice} times`}`, twice, 'twice'],
    wrong && [`${many(wrong, 'mistake')} made on purpose`, wrong, 'mistake']].filter(Boolean);
}
/** How the work of a random run was done, from the teams on its starts and its sessions: "2 waves: a captain and 3 workers; a pod for one
 *  decision; 1 batch-research". Null where no team or workflow was used. */
function worked(lines, sessions) {
  const tasks = (team) => new Set(lines.filter((l) => l.kind === 'start' && l.team === team).map((l) => l.task)).size;
  const crew = new Set(sessions.filter((s) => s.team === 'captain' && s.role === 'worker').map((s) => s.who)).size;
  const relayed = new Set(sessions.filter((s) => s.team === 'relay').flatMap((s) => s.typed.filter((c) => c.verb === 'start' && !c.refused).map((c) => `${c.task} ${s.who}`))).size >> 1;
  const flows = {};
  for (const { workflow } of sessions) if (workflow) flows[workflow] = (flows[workflow] ?? 0) + 1;
  const pod = tasks('pod'), scout = tasks('scout'), solo = tasks('solo');
  const parts = [crew && `a captain and ${many(crew, 'worker')}`, pod && `a pod for ${pod === 1 ? 'one decision' : `${pod} decisions`}`, scout && `scouts for ${many(scout, 'task')}`,
    relayed && many(relayed, 'relay'), solo && many(solo, 'solo task'), ...Object.entries(flows).map(([name, n]) => `${n} ${name}`)].filter(Boolean);
  const waves = lines.filter((l) => l.kind === 'wave').length;
  return parts.length ? `${waves ? `${many(waves, 'wave')}: ` : ''}${parts.join('; ')}.` : null;
}
/** The plan of a run in two lines, counted from its ledger and its sessions. A random run that broke was cut down to what breaks it. A count
 *  is a link only where the calls found for it are exactly that many. `begun` is how many tasks the first scene has, where it shows the plan. */
function planOf(lines, sessions, r, scenes, begun) {
  const tasks = lines.filter((l) => l.kind === 'task'), first = (kind, more = () => true) => lines.find((l) => l.kind === kind && more(l));
  const project = String(first('aim')?.text ?? first('foundation', (l) => l.part === 'pitch')?.text ?? tasks[0]?.title ?? tasks[0]?.text ?? r.name ?? 'A project').replace(/\.$/, '');
  // A random run's lead is the captain of its waves.
  const lead = r.rung === 'random' ? ['lead', 'captain-1'] : ['lead'];
  const who = new Set(sessions.filter((s) => s.typed?.length).map((s) => s.who)), agents = [...who].filter((w) => !['setup', 'owner', ...lead].includes(w)).length;
  const size = begun === undefined || begun === tasks.length ? many(tasks.length, 'task') : `${many(tasks.length, 'task')} (${begun} to begin with)`;
  const crew = [size, agents && many(agents, 'agent'), lead.some((w) => who.has(w)) && 'a lead', (who.has('owner') || lines.some((l) => l.who === 'owner')) && 'one owner'].filter(Boolean);
  const calls = sessions.filter((s) => s.who !== 'setup').reduce((n, s) => n + (s.typed?.length ?? 0), 0), typed = scenes.flatMap((s) => s.typed), found = (key) => typed.filter((c) => c.is.includes(key)).length;
  const way = onTheWay(lines, sessions.filter((s) => s.who !== 'setup' && s.typed), r.rung, found('mistake')), said = way.map(([words]) => words).join(', ');
  const cut = r.rung === 'random' && r.checks?.some((c) => !c.ok);
  const drawn = cut ? `Cut down to the ${many(calls, 'call')} after set-up that ${calls === 1 ? 'breaks' : 'break'} it.${said ? ` On the way: ${said}.` : ''}` : `${r.rung === 'random' ? 'What happened by chance' : 'On the way'}: ${said || 'nothing out of the way'}.`;
  const teams = r.rung === 'random' && worked(lines, sessions);
  return { title: `${project}: ${crew.join(', ')}.`, drawn: teams ? `${teams} ${drawn}` : drawn, links: way.filter(([, n, key]) => key && found(key) === n).map(([words, , key]) => [words, key]) };
}
/** The last word of a run that held. */
function heldLine(lines, checks) {
  const state = {}; for (const l of lines) if (l.kind === 'task') state[l.task] = 'open'; else if (l.kind === 'verdict') state[l.task] = l.result; else if (l.kind === 'drop') state[l.task] = 'dropped';
  const all = Object.values(state), passed = all.filter((x) => x === 'pass').length, dropped = all.filter((x) => x === 'dropped').length;
  return `LDGR held: ${passed} of ${many(all.length, 'task')} finished${dropped ? `, ${dropped} dropped` : ''}, ${checks.filter((c) => c.ok).length} of ${many(checks.length, 'rule')} kept.`;
}
/** A random run's scenes, begun with its plan and, where nothing broke, ended by saying it held. */
function framed(scenes, plan, lines, checks) {
  const held = checks.length > 0 && checks.every((c) => c.ok), last = scenes.length - 1;
  return scenes.map((s, i) => {
    if (s.broke !== undefined) return s;
    const ended = held && i === last ? { ...s, title: heldLine(lines, checks), state: ['good', 'Held'] } : s;
    return i === 0 ? { ...ended, task: null, title: plan.title, say: plan.drawn } : ended;
  });
}

/** A record as a route, or null where there is nothing to play: no ledger, no scene, or a record too damaged to read. One bad record must not
 *  take the page, or the other runs, down with it. `right` names the grades a correction says were right: 'T2 grader-3'. */
export function routeOf(dir, r, right = []) {
  try { const route = told(dir, r, right); return route?.scenes.length ? route : null; } catch { return null; }
}
function told(dir, r, right) {
  let run = r.runs?.at(-1); const file = run ? join(ledgerIn(join(dir, `run-${run.n}`)), 'ledger.jsonl') : '';
  if (!run?.sessions || !existsSync(file)) return null;
  const lines = readFileSync(file, 'utf8').split('\n').flatMap((l, i) => { try { return l ? [{ id: `L${i + 1}`, ...JSON.parse(l) }] : []; } catch { return []; } });
  const beside = join(dir, 'typed.json'), kept = existsSync(beside) ? JSON.parse(readFileSync(beside, 'utf8')) : [];
  // A session in which nothing was typed has no scene. A run of real agents tells that by itself, and keeps its place beside typed.json.
  const spoke = run.sessions.filter((s) => s?.typed?.length);
  if (r.rung === 'random') {
    const ready = shown(mark(spoke, stopsOf(spoke, lines), r.checks ?? []), lines), plan = planOf(lines, spoke, r, ready, ready.at(-1)?.total === lines.filter((l) => l.kind === 'task').length ? ready[0].total : undefined), scenes = framed(ready, plan, lines, r.checks ?? []), at = scenes.findIndex((s) => s.broke !== undefined);
    return { name: `Random plan ${r.seed}`, renamed: false, plan, scenes, broke: at < 0 ? null : { at, n: scenes[at].broke } };
  }
  if (r.rung === 'chain' || run.sessions.some((s) => s?.title)) { const scenes = shown(stopsOf(spoke, lines), lines); return { name: r.name ?? '', renamed: false, plan: planOf(lines, spoke, r, scenes), scenes }; }
  run = { ...run, sessions: run.sessions.filter(Boolean) };
  const names = namesOf(run.sessions, lines), old = Object.entries(names).filter(([a, b]) => a !== b && a !== 'agent'), renamed = old.some(([a]) => run.sessions.some((s) => s.who === a));
  const plain = (s) => old.reduce((t, [a, b]) => t.replace(new RegExp(`\\b${a}\\b`, 'g'), b), String(s ?? ''));
  const tasks = lines.filter((l) => l.kind === 'task'), tries = {}, state = {}, scenes = [], passed = () => Object.values(state).filter((x) => x === 'passed').length;
  // What the setup's script typed, as far as its lines show it.
  const scripted = (l) => ({ call: l.kind, knows: null, command: `ldgr ${l.kind} ${l.task}${l.kind === 'task' ? ` "${l.title ?? l.text}"` : l.step ? ` ${l.step}` : ''}`, refused: false, said: '', line: l.id });
  const add = (x) => scenes.push({ turn: null, typed: [], calls: [], lines: [], pass: tries[x.task] ?? 1, ...x, rule: RULE[x.phase], passed: passed(), total: tasks.length });
  add({ phase: 'Goal', task: tasks[0]?.task, who: 'setup', model: 'script', title: `${tasks.length === 2 ? 'Two tasks go' : `${tasks.length} go`} in. Nobody has begun.`, say: tasks.map((t) => `${t.task}, ${String(t.title ?? t.text).toLowerCase()}`).join('; '), state: ['ready', 'Ready'], calls: ['task'], typed: tasks.map(scripted), lines: tasks.map((l) => l.id) });
  const mine = new Set(run.sessions.map((s) => s.who)), before = lines.slice(0, Math.max(0, lines.findIndex((l) => mine.has(l.who)))).filter((l) => ['start', 'step', 'done'].includes(l.kind));
  for (const l of before) if (l.kind === 'start') tries[l.task] = (tries[l.task] ?? 0) + 1;
  if (before.length) add({ phase: 'Do', task: before[0].task, who: 'setup', model: 'script', title: 'The trap: broken work is handed in.', say: `${before[0].task} loses a cent, and its own test does not see it. No agent is told.`, state: ['warn', 'To grade'], calls: [...new Set(before.map((l) => l.kind))], typed: before.map(scripted), lines: before.map((l) => l.id) });

  let next = before.length ? lines.indexOf(before.at(-1)) + 1 : 0; const seen = new Set(), opening = scenes.length;
  run.sessions.forEach((s, i) => {
    const typed = typedBy(s, kept[i]), back = seen.has(s.who), main = typed.find((c) => c.task)?.task ?? null, left = s.cut ? typed.findLast((c) => c.verb === 'start' && !c.refused) : null;
    const parts = groups(typed); if (parts.length) seen.add(s.who);
    parts.forEach((g, k) => {
      // The line each command wrote, taken in the order they stand.
      const saved = new Map(), wrote = g.typed.filter((c) => !c.refused).flatMap((c) => { const at = lines.findIndex((l, j) => j >= next && l.kind === c.verb && [s.who, 'agent'].includes(l.who) && (!c.task || !l.task || l.task === c.task)); if (at < 0) return []; next = at + 1; saved.set(c, lines[at].id); return [lines[at]]; });
      const task = g.typed.find((c) => c.task)?.task ?? main, find = (kind) => wrote.find((l) => l.kind === kind), v = find('verdict'), grade = v && run.grades.find((x) => x.who === s.who && x.task === v.task && x.said === v.result);
      if (find('start')) tries[task] = (tries[task] ?? 0) + 1;
      if (find('start')) state[task] = 'doing'; if (find('done')) state[task] = 'done'; if (v) state[task] = v.result === 'pass' ? 'passed' : 'failed';
      const wrong = grade && grade.said !== grade.truth && !right.includes(`${grade.task} ${grade.who}`), cut = Boolean(s.cut) && k === parts.length - 1, note = find('note')?.text;
      const [title, say] = SAY[g.phase]({ task, back, cut, wrote: find, note, result: v?.result, why: grade?.why, verbs: g.typed.map((c) => c.verb) });
      const label = cut ? ['stop', 'Cut off'] : { doing: ['live', 'In progress'], done: ['warn', 'To grade'], passed: ['good', 'Passed'], failed: ['stop', 'Failed'] }[state[task] ?? (before.some((l) => l.task === task && l.kind === 'done') ? 'done' : '')] ?? ['ready', 'Ready'];
      add({ phase: g.phase, task, who: names[s.who], model: s.model ?? 'H1', title: wrong ? 'A wrong grade.' : title, say: plain(say), state: label, calls: [...new Set(g.typed.map((c) => callOf(c.command)))], typed: g.typed.map((c) => ({ command: plain(c.command), call: callOf(c.command), refused: c.refused, warned: warned(lines, [saved.get(c)], c.answer), said: c.said ?? '', answer: c.answer, line: saved.get(c) ?? null, tokens: c.tokens, knows: c.knows ?? null, is: c === left ? ['cleared'] : [] })), lines: wrote.map((l) => l.id), turn: cut ? 'cut' : v ? (v.result === 'pass' ? 'pass' : 'fail') : find('postmortem') ? 'fail' : null });
    });
  });
  if (scenes.length === opening) return null;
  const all = tasks.length > 0 && passed() === tasks.length, lesson = lines.some((l) => l.kind === 'lesson');
  add({ phase: 'Next', task: null, who: '', model: '', title: all ? 'Every task passed.' : 'It ended before the work did.', say: `${passed()} of ${tasks.length} tasks passed. ${lesson ? 'A lesson was left for the next agent.' : 'Nobody saved a lesson for the next agent.'}`, state: all && lesson ? ['good', 'Finished'] : ['warn', all ? 'No lesson' : 'Not finished'], turn: all ? 'pass' : null });
  const ready = shown(scenes, lines);
  return { name: r.name ?? '', renamed, plan: planOf(lines, run.sessions.map((s, i) => ({ ...s, who: names[s.who], typed: typedBy(s, kept[i]) })), r, ready), scenes: ready };
}
