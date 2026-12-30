// What a real run went through, stop by stop, for the map on the Simulations page (dev/route.js). It reads the ledger the run kept, so a stop is
// marked only for what was written there.
//   { name, stops: { <id>: { state: 'ok' | 'miss', who: [names] } }, story: [{ who, model, did, right }] }       a stop not listed was never reached
// The ids: 1.ready, 1.doing, 1.done, 1.grade, 1.passed, 1.failed, 1.why, 1.retry for the first task and the same for the second; lesson, wave, cut,
// go, ask, answered, twice, owner, takeover, dropped.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Runs of before the names said what an agent does are read by what each one did. */
function namesOf(sessions, lines) {
  const names = {}, count = {}, next = (type) => `${type}-${count[type] = (count[type] ?? 0) + 1}`;
  for (const { who } of sessions) names[who] ??= /^[a-z]+-\d+$/.test(who) ? who : next(lines.some((l) => l.who === who && l.kind === 'verdict') ? 'grader' : 'worker');
  for (const l of lines) names[l.who] ??= l.kind === 'task' ? 'planner' : l.kind === 'start' ? 'setup' : l.who;
  return names;
}
const SAID = { start: (t) => `started ${t}`, done: (t) => `handed in ${t}`, postmortem: (t) => `said why ${t} failed`, lesson: () => 'saved a lesson', verdict: (t, r) => `${r === 'pass' ? 'passed' : 'failed'} ${t}`, block: (t) => `asked about ${t}`, drop: (t) => `dropped ${t}` };
/** One session in a few words, from the kinds of line it wrote. */
function told(s, back) {
  const did = String(s.did ?? '').split(', ').flatMap((x) => { const [kind, task, result] = x.split(' '); return SAID[kind] ? [SAID[kind](task, result)] : []; });
  const what = did.join(', then ') || (/note/.test(s.did ?? '') ? 'worked and left a note' : 'wrote nothing');
  return s.cut ? `${what}, then was cut off on purpose` : back ? `came back with no memory: ${what}` : what;
}

/** `right` names the grades a correction says were right: 'T2 grader-3'. */
export function routeOf(dir, r, right = []) {
  const run = r.runs?.at(-1), file = run ? join(dir, `run-${run.n}`, '.ledger/ledger.jsonl') : '';
  if (!run?.sessions || !existsSync(file)) return null;
  const lines = readFileSync(file, 'utf8').split('\n').flatMap((l) => { try { return l ? [JSON.parse(l)] : []; } catch { return []; } });
  const names = namesOf(run.sessions, lines), stops = {}, now = {}, order = lines.filter((l) => l.kind === 'task').map((l) => l.task);
  const hit = (id, who, ok = true) => { const s = stops[id] ??= { state: 'ok', who: [] }, name = names[who] ?? who; if (!ok) s.state = 'miss'; if (name && !s.who.includes(name)) s.who.push(name); };
  const good = (g) => g.said === g.truth || right.includes(`${g.task} ${g.who}`);
  const DO = {
    start: (l, n, t) => { hit(t.fails ? `${n}.retry` : `${n}.ready`, l.who); hit(`${n}.doing`, l.who); if (t.is === 'doing' && t.who !== l.who) hit('takeover', l.who); Object.assign(t, { is: 'doing', who: l.who }); },
    done: (l, n, t) => { hit(`${n}.done`, l.who); t.is = 'done'; },
    verdict: (l, n, t) => {
      const g = run.grades.find((x) => x.who === l.who && x.task === l.task && x.said === l.result); hit(`${n}.grade`, l.who, !g || good(g)); hit(`${n}.${l.result === 'pass' ? 'passed' : 'failed'}`, l.who);
      t.is = l.result === 'pass' ? 'passed' : 'failed'; if (l.result === 'fail') { t.fails = (t.fails ?? 0) + 1; if (t.fails > 1) hit('twice', l.who); }
    },
    postmortem: (l, n) => hit(`${n}.why`, l.who), block: (l, n, t) => hit(t.fails > 1 ? 'owner' : 'ask', l.who), reply: (l) => hit('answered', l.who), drop: (l) => hit('dropped', l.who),
  };
  for (const l of lines) {
    if (l.kind === 'lesson') hit('lesson', l.who); if (l.kind === 'ceremony') hit('wave', l.who);
    const n = order.indexOf(l.task) + 1; if (n) DO[l.kind]?.(l, n, now[n] ??= {});
  }
  // Where the run ended before the work did, the stop it was due at is a miss; so is the lesson, once something had passed and none was saved.
  for (const [n, t] of Object.entries(now)) { const due = { doing: 'done', done: 'grade', failed: 'why' }[t.is]; if (due) hit(`${n}.${due}`, t.is === 'doing' ? t.who : null, false); }
  if (!stops.lesson && Object.values(now).some((t) => t.is === 'passed')) hit('lesson', null, false);
  const cut = run.sessions.findIndex((s) => s.cut), who = run.sessions[cut]?.who, back = cut >= 0 && run.sessions.slice(cut + 1).some((s) => s.who === who);
  if (cut >= 0) hit('cut', who); if (back) hit('go', who);
  const seen = {}, story = run.sessions.map((s) => {
    const grade = /verdict (\S+) ([a-z]+)/.exec(s.did ?? ''), g = grade && run.grades.find((x) => x.who === s.who && x.task === grade[1] && x.said === grade[2]), again = seen[s.who]; seen[s.who] = true;
    return { who: names[s.who], model: s.model ?? 'H1', did: told(s, again), right: g ? good(g) : null };
  });
  const set = Object.entries(names).find(([, n]) => n === 'setup' || n === 'setup-1');
  return { name: r.name ?? '', stops, story: [...(set ? [{ who: 'setup', model: 'script', did: `handed in ${order[0]} broken, on purpose`, right: null }] : []), ...story] };
}
