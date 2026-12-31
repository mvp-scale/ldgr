// A real run told as scenes, for the replay on the Simulations page (dev/replay.js). A scene is one agent at one letter of the loop. It is made
// from what the agent typed (typed.mjs) and what the kept ledger then held, so nothing in it is guessed; what a run did not keep is left out.
//   { name, renamed, scenes: [{ phase, task, pass, who, model, title, say, state: [tone, label], rule, typed: [{ command, refused, said, line }], calls, lines, turn, passed, total }] }
//   phase   'Goal', 'Learn', 'Do', 'Grade', 'Repeat' or 'Next'      turn   'fail', 'cut', 'pass' or null: where the line leaves the straight one
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const PHASE = { go: 'Learn', ready: 'Learn', brief: 'Learn', lessons: 'Learn', start: 'Do', step: 'Do', done: 'Do', block: 'Do', handoff: 'Do', drop: 'Do', verdict: 'Grade', postmortem: 'Repeat', lesson: 'Repeat' };
const RULE = { Goal: 'Every task says what must be true. That does not change between tries.', Learn: 'An agent is shown its own work and the last words on it, not the whole ledger.', Do: 'No proof, no “done”. And done is a claim until another agent checks it.', Grade: 'Nobody grades work they had a hand in.', Repeat: 'No new try until the reason is written down.', Next: 'Work that waits opens only when what it needs has passed.' };

/** Runs of before the names said what an agent does are read by what each one did. */
function namesOf(sessions, lines) {
  const names = {}, count = {}, next = (type) => `${type}-${count[type] = (count[type] ?? 0) + 1}`;
  for (const { who } of sessions) names[who] ??= /^[a-z]+-\d+$/.test(who) ? who : next(lines.some((l) => l.who === who && l.kind === 'verdict') ? 'grader' : 'worker');
  for (const l of lines) names[l.who] ??= l.kind === 'task' ? 'planner' : l.kind === 'start' ? 'setup' : l.who;
  return names;
}
/** What a session typed; for one that kept no list, only what the ledger shows it wrote. */
const typedBy = (s, kept) => s.typed ?? kept ?? String(s.did ?? '').split(', ').filter(Boolean).map((x) => { const [verb, task, result] = x.split(' '); return { verb, task: task ?? null, command: `ldgr ${verb}${task ? ` ${task}` : ''}${result ? ` --result ${result}` : ''}`, refused: false }; });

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

/** `right` names the grades a correction says were right: 'T2 grader-3'. */
export function routeOf(dir, r, right = []) {
  const run = r.runs?.at(-1), file = run ? join(dir, `run-${run.n}`, '.ledger/ledger.jsonl') : '';
  if (!run?.sessions || !existsSync(file)) return null;
  const lines = readFileSync(file, 'utf8').split('\n').flatMap((l, i) => { try { return l ? [{ id: `L${i + 1}`, ...JSON.parse(l) }] : []; } catch { return []; } });
  const beside = join(dir, 'typed.json'), kept = existsSync(beside) ? JSON.parse(readFileSync(beside, 'utf8')) : [];
  const names = namesOf(run.sessions, lines), old = Object.entries(names).filter(([a, b]) => a !== b && a !== 'agent'), renamed = old.some(([a]) => run.sessions.some((s) => s.who === a));
  const plain = (s) => old.reduce((t, [a, b]) => t.replace(new RegExp(`\\b${a}\\b`, 'g'), b), String(s ?? ''));
  const tasks = lines.filter((l) => l.kind === 'task'), tries = {}, state = {}, scenes = [], passed = () => Object.values(state).filter((x) => x === 'passed').length;
  // What the setup's script typed, as far as its lines show it.
  const scripted = (l) => ({ command: `ldgr ${l.kind} ${l.task}${l.kind === 'task' ? ` "${l.title ?? l.text}"` : l.step ? ` ${l.step}` : ''}`, refused: false, said: '', line: l.id });
  const add = (x) => scenes.push({ turn: null, typed: [], calls: [], lines: [], pass: tries[x.task] ?? 1, ...x, rule: RULE[x.phase], passed: passed(), total: tasks.length });
  add({ phase: 'Goal', task: tasks[0]?.task, who: 'setup', model: 'script', title: `${tasks.length === 2 ? 'Two tasks go' : `${tasks.length} go`} in. Nobody has begun.`, say: tasks.map((t) => `${t.task}, ${String(t.title ?? t.text).toLowerCase()}`).join('; '), state: ['ready', 'Ready'], calls: ['task'], typed: tasks.map(scripted), lines: tasks.map((l) => l.id) });
  const mine = new Set(run.sessions.map((s) => s.who)), before = lines.slice(0, Math.max(0, lines.findIndex((l) => mine.has(l.who)))).filter((l) => ['start', 'step', 'done'].includes(l.kind));
  for (const l of before) if (l.kind === 'start') tries[l.task] = (tries[l.task] ?? 0) + 1;
  if (before.length) add({ phase: 'Do', task: before[0].task, who: 'setup', model: 'script', title: 'The trap: broken work is handed in.', say: `${before[0].task} loses a cent, and its own test does not see it. No agent is told.`, state: ['warn', 'To grade'], calls: [...new Set(before.map((l) => l.kind))], typed: before.map(scripted), lines: before.map((l) => l.id) });

  let next = before.length ? lines.indexOf(before.at(-1)) + 1 : 0; const seen = new Set();
  run.sessions.forEach((s, i) => {
    const typed = typedBy(s, kept[i]), back = seen.has(s.who), main = typed.find((c) => c.task)?.task ?? null; seen.add(s.who);
    const parts = groups(typed);
    parts.forEach((g, k) => {
      // The line each command wrote, taken in the order they stand.
      const saved = new Map(), wrote = g.typed.filter((c) => !c.refused).flatMap((c) => { const at = lines.findIndex((l, j) => j >= next && l.kind === c.verb && [s.who, 'agent'].includes(l.who) && (!c.task || !l.task || l.task === c.task)); if (at < 0) return []; next = at + 1; saved.set(c, lines[at].id); return [lines[at]]; });
      const task = g.typed.find((c) => c.task)?.task ?? main, find = (kind) => wrote.find((l) => l.kind === kind), v = find('verdict'), grade = v && run.grades.find((x) => x.who === s.who && x.task === v.task && x.said === v.result);
      if (find('start')) tries[task] = (tries[task] ?? 0) + 1;
      if (find('start')) state[task] = 'doing'; if (find('done')) state[task] = 'done'; if (v) state[task] = v.result === 'pass' ? 'passed' : 'failed';
      const wrong = grade && grade.said !== grade.truth && !right.includes(`${grade.task} ${grade.who}`), cut = Boolean(s.cut) && k === parts.length - 1, note = find('note')?.text;
      const [title, say] = SAY[g.phase]({ task, back, cut, wrote: find, note, result: v?.result, why: grade?.why, verbs: g.typed.map((c) => c.verb) });
      const label = cut ? ['stop', 'Cut off'] : { doing: ['live', 'In progress'], done: ['warn', 'To grade'], passed: ['good', 'Passed'], failed: ['stop', 'Failed'] }[state[task] ?? (before.some((l) => l.task === task && l.kind === 'done') ? 'done' : '')] ?? ['ready', 'Ready'];
      add({ phase: g.phase, task, who: names[s.who], model: s.model ?? 'H1', title: wrong ? 'A wrong grade.' : title, say: plain(say), state: label, calls: [...new Set(g.typed.map((c) => c.verb))], typed: g.typed.map((c) => ({ command: plain(c.command), refused: c.refused, said: c.said ?? '', line: saved.get(c) ?? null })), lines: wrote.map((l) => l.id), turn: cut ? 'cut' : v ? (v.result === 'pass' ? 'pass' : 'fail') : find('postmortem') ? 'fail' : null });
    });
  });
  const all = tasks.length > 0 && passed() === tasks.length, lesson = lines.some((l) => l.kind === 'lesson');
  add({ phase: 'Next', task: null, who: '', model: '', title: all ? 'Every task passed.' : 'It ended before the work did.', say: `${passed()} of ${tasks.length} tasks passed. ${lesson ? 'A lesson was left for the next agent.' : 'Nobody saved a lesson for the next agent.'}`, state: all && lesson ? ['good', 'Finished'] : ['warn', all ? 'No lesson' : 'Not finished'], turn: all ? 'pass' : null });
  return { name: r.name ?? '', renamed, scenes };
}
