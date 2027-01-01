// The planted faults (sim/RANDOM.md): for each check of ../random.mjs a slip somebody could make in LDGR, as a few lines of the built
// program. `swap` is [the exact text to find, once, what to put]. run.mjs plants them, one in each copy.
export default [
  { check: 'I0', slip: 'the worker\'s screen reads the step after the one in hand', swap: [
    ['of ${t.steps.length}: ${t.steps[t.step]}`', 'of ${t.steps.length}: ${t.steps[t.step + 1]}`']] },
  { check: 'I1', slip: 'the board does not count warnings as lines', swap: [
    ['chain: { ok, lines: count2, head, error },', 'chain: { ok, lines: count2 - st.warnings.length, head, error },']] },
  { check: 'I2', slip: 'a refused start is noted on the task, for the lead', swap: [
    ['if (!r.ok) return refusal(r.why, [inOpenWave(r), ...extensions',
      'if (!r.ok && verb === "start" && before?.tasks[id]) append(project, { kind: "note", who, task: id, text: "start refused" }, { who });\n  if (!r.ok) return refusal(r.why, [inOpenWave(r), ...extensions']] },
  { check: 'I3', slip: 'go all forgets that a question was answered', swap: [
    ['var stateOf = (st, t) => answered(st, t) ? ANSWERED : stateSaid(stateNow(st, t));', 'var stateOf = (st, t) => stateSaid(stateNow(st, t));']] },
  { check: 'I3', slip: 'the console builds its board again only when the settings change', swap: [
    ['  function state(req, res) {\n    let v;', '  let kept = {};\n  function state(req, res) {\n    let v;'],
    ['      v = view(project);\n    } catch (e) {\n      return send(req, res, 500,',
      '      const at = statSync3(project.config).mtimeMs;\n      if (kept.at !== at) kept = { at, v: view(project) };\n      v = kept.v;\n    } catch (e) {\n      return send(req, res, 500,']] },
  { check: 'I4', slip: 'the printed verdict line has a flag that is not there', swap: [
    ['`ldgr verdict ${id} --result pass|fail --who <you> ${EV}`]],', '`ldgr verdict ${id} --grade pass|fail --who <you> ${EV}`]],']] },
  { check: 'I4', slip: 'a warning that only warns gives the advice of one that refuses', swap: [
    ['var leftOpen = (st, l, t) => modeOf(st, "steps-unfinished") === "enforce" ?', 'var leftOpen = (st, l, t) => modeOf(st, "steps-unfinished") !== "off" ?']] },
  { check: 'I5', slip: 'who did the work is compared letter for letter', swap: [
    ['if (t.workers.has(normWho(l.who)) || normWho(l.who) === normWho(t.who)) bad(', 'if (t.workers.has(l.who) || l.who === t.who) bad('],
    ['t.writers.has(normWho(l.who))) bad(', 't.writers.has(l.who)) bad(']] },
  { check: 'I6', slip: 'money is cut down to tens of cents as it is read', swap: [
    ['usd: isAmount(paid) ? paid : null, tokens', 'usd: isAmount(paid) ? Math.floor(paid * 10) / 10 : null, tokens']] },
  { check: 'I6', slip: 'a wave adds up only what its passed tasks cost', swap: [
    ['wave: (st, w) => ({ budget: w.budget ?? null, usd: spent(st, (e) => e.wave === w.id),',
      'wave: (st, w) => ({ budget: w.budget ?? null, usd: spent(st, (e) => e.wave === w.id && st.tasks[e.task]?.status === "passed"),']] },
  { check: 'I7', slip: 'work with every step closed no longer counts as in hand', swap: [
    ['const held = own2.filter((t) => t.status === "in_progress"), asked',
      'const held = own2.filter((t) => t.status === "in_progress" && !(t.steps.length && t.step >= t.steps.length)), asked']] },
  { check: 'I8', slip: 'a line is written without taking the lock', swap: [
    ['return withLock(project.lock, () => appendHeld(project, lines, { who, once }));', 'return appendHeld(project, lines, { who, once });']] },
  { check: 'I9', slip: 'work that needs a dropped task waits for ever', swap: [
    ['var unmet = (st, t) => t.needs.filter((n) => !["passed", "dropped"].includes(st.tasks[n].status));',
      'var unmet = (st, t) => t.needs.filter((n) => st.tasks[n].status !== "passed");']] },
  { check: 'I7', slip: "a team's brief reads its holder as a stranger", swap: [
    ['takeUp(st, t, who, ` --team ${team}`)', 'takeUp(st, t, t.status === "in_progress" && (!who || who === "agent") ? "grader-9" : who, ` --team ${team}`)']] },
  { check: 'I4', slip: "a team's brief has a member note with a flag that is not there", swap: [
    ['"tell task": (t) => [`ldgr note ${t.id} "what you found" --who <you>`]', '"tell task": (t) => [`ldgr note ${t.id} "what you found" --by <you>`]']] },
];
