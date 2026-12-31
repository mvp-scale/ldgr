// The menu in sim/CALLS.md, typed in order. A line with no mark must work. A `+` line is not built: it is held to the answer given today,
// so it goes red when that line is built, and the mark comes off the menu. Each step is filed under the words of its line, so a line that is
// added, changed or removed there is red until it is typed here.
import { ledgerIn } from './folder.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { KIT, PASS, atTerminal, project, run, tmp } from './helpers.mjs';

const tidy = (line) => line.trim().replace(/\s+/g, ' ');
/** The lines of the menu that say something: everything in its block but the blank lines and the headings. */
const menu = () => readFileSync(join(KIT, 'sim', 'CALLS.md'), 'utf8').split('```')[1].split('\n').filter((l) => /^[ +]/.test(l));

/** What a line types: the words after `ldgr`, up to its arrow or the wide gap before a comment, with each placeholder filled in. */
function typed(line, ...fills) {
  let cmd = line.slice(line.indexOf('ldgr ') + 'ldgr '.length).split(/->| {2,}/)[0].trim();
  for (const [blank, value] of fills) {
    assert.ok(cmd.includes(blank), `no "${blank}" to fill in: ${cmd}`);
    cmd = cmd.replace(blank, () => value);
  }
  return cmd.match(/(?:[^\s"]|"[^"]*")+/g).map((w) => w.replaceAll('"', ''));
}
const words = (text) => typed(`ldgr ${text}`);

/** One project on disk. A copy of it lets a line be tried without changing what the later lines find. */
function at(t, dir) {
  const call = (args, opts) => run([...args, '--project', dir], opts);
  const ok = (args, opts) => { const r = call(args, opts); assert.equal(r.code, 0, `ldgr ${args.join(' ')}\n${r.out}`); return r.out; };
  return {
    ok,
    owner: (args) => ok(args, { env: atTerminal() }),
    no(args, saying, { code = 1, env } = {}) {
      const r = call(args, { env });
      assert.equal(r.code, code, `ldgr ${args.join(' ')} should be refused\n${r.out}`);
      assert.match(r.out, saying);
    },
    last: () => JSON.parse(readFileSync(join(ledgerIn(dir), 'ledger.jsonl'), 'utf8').trim().split('\n').at(-1)),
    file: (name) => writeFileSync(join(dir, name), '// proof for the menu test\n'),
    copy() {
      const to = join(tmp(t), 'proj');
      cpSync(dir, to, { recursive: true });
      return at(t, to);
    },
  };
}

/** Takes a task and hands it in. */
function work(p, id, who, proof = 'test:split.test.mjs') {
  p.ok(words(`start ${id} --who ${who}`));
  p.ok(words(`done ${id} --who ${who} --evidence ${proof}`));
}
const pass = (p, id, who) => p.ok(words(`verdict ${id} --result pass --who ${who} --evidence test:check.mjs`));
const anyLesson = 'Give odd cents to the first people';
/** Files a task that names the build skill, and says its id. */
const filed = (p, title) => p.ok(words(`task "${title}" --accept "it works" --skill build --who lead`)).match(/^(T\d+) /m)[1];
/** The patterns module on, and the files it puts in a draft released by the owner. */
function withPatterns(p) {
  p.ok(words('module on patterns'));
  p.owner(words('release --by owner'));
  return p;
}

// `s.p` is the project the menu is typed in, from the first line to the last. The other names are copies of it, kept for a later line.
const STEPS = {
  'ldgr init': (s, line) => {
    const dir = join(tmp(s.t), 'proj');
    const made = run([...typed(line), '--yes', '--project', dir]);
    assert.equal(made.code, 0, made.out);
    s.p = at(s.t, dir);
    // The proofs the menu names are real files, so the lines still work once a missing one is refused.
    for (const name of ['split.test.mjs', 'check.mjs', 'count.mjs', 'notes.md']) s.p.file(name);
  },
  'ldgr key -> approvals are signed from now on': (s, line) => {
    assert.match(s.p.ok(typed(line), { env: atTerminal([PASS, PASS]) }), /approvals are now signed/);
  },
  'ldgr goal "Bills split to the cent" --measure "bills that do not add up" --target "0 of 200" --who lead -> G1': (s, line) => {
    assert.match(s.p.ok(typed(line)), /^G1 /m);
  },
  'ldgr standards --start base --who lead -> S1 to S5': (s, line) => {
    assert.match(s.p.ok(typed(line)), /S1 to S5/);
  },
  'ldgr wave W1 --title Split --goal "A bill is split" --who lead -> W1': (s, line) => {
    assert.match(s.p.ok(typed(line)), /^W1 /m);
  },
  'ldgr task "Split a bill" --accept "0 of 200 bills differ by a cent" --step … --wave W1 --moves G1 --who lead -> T1': (s, line) => {
    assert.match(s.p.ok(typed(line, ['…', '"make it pass"'])), /^T1 /m);
  },
  'task … --skill build --touches split.mjs --rerun "<check>" the card: its pattern, its files, its check': (s) => {
    const p = s.p.copy();
    const [, id] = p.ok(words('task "Split again" --accept "it splits" --skill build --touches split.mjs --rerun "node check.mjs"')).match(/^(T\d+) /m);
    assert.match(p.ok(words(`brief ${id}`)), /skills +build[\s\S]*touches +split\.mjs[\s\S]*rerun +node check\.mjs/);
  },
  '+ owner: ldgr decision "yes to the plan" --approves G1,W1 … nothing starts before this; later tasks under G1 need no yes': (s, line) => {
    s.p.no(typed(line, ['…', '--evidence file:notes.md']), /nothing is chosen for g1/, { env: atTerminal() });
    s.p.copy().ok(words('start T1 --who ana'));
  },
  'task, goal, lesson, step sent twice -> already recorded as T1': (s) => {
    const p = s.p.copy();
    const task = words('task "Split a bill" --accept "0 of 200 bills differ by a cent" --step "make it pass" --wave W1 --moves G1 --who lead');
    const goal = words('goal "Bills split to the cent" --measure "bills that do not add up" --target "0 of 200" --who lead');
    const lesson = words(`lesson "${anyLesson}" --pattern rounding --who ben`);
    assert.match(p.ok(task), /^already recorded as T1$/m);
    assert.match(p.ok(goal), /^already recorded as G1$/m);
    assert.match(p.ok(lesson), /^K1 lesson recorded/m);
    assert.match(p.ok(lesson), /^already recorded as K1$/m);
    p.ok(words('start T1 --who ana'));
    assert.match(p.ok(words('step T1 1 --who ana')), /^T1 step recorded/m);
    assert.match(p.ok(words('step T1 1 --who ana')), /^already recorded as T1$/m);
  },
  'ldgr task "Recon: money" --recon money --wave W1 --accept … --step … --who lead -> T3': (s, line) => {
    // The menu names T2 and never files it: work on money outside the wave, so its brief shows the money lesson and W1 is not held by it.
    s.p.ok(words('task "Show each share" --accept "each share is shown" --step "show it" --area money --who lead'));
    assert.match(s.p.ok(typed(line, ['--accept …', '--accept "a tool is proposed"'], ['--step …', '--step "ask, look, propose"'])), /^T3 /m);
    s.recon = s.p.copy();
  },
  'ldgr decision "why this one" --pick <tool>|none --area money --over "other: why not" --evidence url:<page> --from T3 --who rae': (s, line) => {
    // Only work in hand can propose.
    s.p.ok(words('start T3 --who rae'));
    const page = ['url:<page>', 'url:https://example.org/decimal'];
    s.p.copy().ok(typed(line, ['<tool>|none', 'none'], page));
    assert.match(s.p.ok(typed(line, ['<tool>|none', 'decimal.js'], page)), /^D1 /m);
    s.pod = s.p.copy();
  },
  'owner: ldgr foundation yes the tool, and all else that waits': (s, line) => {
    // The yes covers the tool only once the recon has passed, which the menu shows further down.
    assert.doesNotMatch(s.p.ok(['foundation']), /decimal\.js for money/);
    s.p.ok(words('step T3 1 --who rae --sure high'));
    s.p.ok(words('done T3 --who rae --evidence file:notes.md'));
    pass(s.p, 'T3', 'cy');
    assert.match(s.p.owner(typed(line)), /^yes to [^\n]*Stack: recorded/m);
    assert.match(s.p.ok(['foundation']), /Stack +yours: decimal\.js for money/);
  },
  'only tasks in that area, or that need T3, wait': (s) => {
    const p = s.recon.copy();
    p.ok(words('task "Round a share" --accept "no cent is lost" --wave W1 --area money --who lead'));
    p.ok(words('task "Use the tool" --accept "it is used" --needs T3 --who lead'));
    p.copy().ok(words('start T1 --who ana'));
    p.no(words('start T4 --who ana'), /wave-not-ready: T4 is paused/);
    p.no(words('start T5 --who ana'), /needs-unmet: T5 needs T3/);
  },
  'pod: one agent holds T3, the others add ldgr note T3 "…", an agent outside the pod grades': (s) => {
    for (const who of ['ben', 'cy']) s.pod.ok(words(`note T3 "${who} looked at one tool" --who ${who}`));
    s.pod.ok(words('step T3 1 --who rae --sure high'));
    s.pod.ok(words('done T3 --who rae --evidence file:notes.md'));
    pass(s.pod, 'T3', 'ana');
  },
  'ldgr ready -> T1 - Split a bill': (s, line) => {
    assert.match(s.p.ok(typed(line)), /^T1 {2}- {2}Split a bill$/m);
  },
  'patterns released, a graded task with a skill -> ready says: T5 - Split a tip · build: 1 of 1 passed first time': (s) => {
    const p = withPatterns(s.p.copy()), first = filed(p, 'Split a tip');
    work(p, first, 'ana');
    pass(p, first, 'ben');
    const next = filed(p, 'Split a fare');
    assert.match(p.ok(['ready']), new RegExp(`^${next} {2}- {2}Split a fare · build: 1 of 1 passed first time$`, 'm'));
  },
  '+ ldgr ready -> T1 · build · haiku passed 4 of 5 first time · hand over: ldgr brief T1': (s) => {
    assert.doesNotMatch(s.p.ok(['ready']), /hand over|passed \d+ of \d+/);
  },
  '+ -> T4 · waits for a grade · hand over: ldgr brief T4': (s) => {
    const p = s.p.copy();
    work(p, 'T1', 'ana');
    assert.doesNotMatch(p.ok(['ready']), /T1|grade/);
  },
  '+ -> T5 · a7 silent 31 minutes · when it frees': (s) => {
    const p = s.p.copy();
    p.ok(words('start T1 --who ana'));
    assert.doesNotMatch(p.ok(['ready']), /T1|silent|frees/);
  },
  'ldgr go W1 -> a captain\'s shared read of one wave; then its crew: ldgr brief T1': (s, line) => {
    assert.match(s.p.ok(typed(line)), /· planner W1 · safe to clear: [\s\S]*\nWaves\n {2}W1 [\s\S]*\n {2}T1 /);
  },
  'ldgr go -> the lead\'s screen: what needs the owner, who runs, what to hand out': (s, line) => {
    assert.match(s.p.ok(typed(line)), /· lead · safe to clear: [\s\S]*\nHand out next\n {2}T1 .*: ldgr brief T1/);
  },
  'ldgr go --who ana -> the worker\'s screen: its own work, what to type': (s, line) => {
    assert.match(s.p.ok(typed(line)), /^ana · worker · safe to clear: yes[\s\S]*\nNext\n {2}You take T1: ldgr brief T1/);
  },
  'ldgr go all -> to plan: goals, waves, decisions, every open task': (s, line) => {
    assert.match(s.p.ok(typed(line)), /· planner · safe to clear: [\s\S]*\nOpen tasks\n {2}T1 /);
  },
  'ldgr brief T1 --who ana -> everything for one task': (s, line) => {
    const said = s.p.ok(typed(line));
    assert.match(said, /accept +1\. 0 of 200 bills differ by a cent/);
    assert.match(said, /ldgr start T1/);
  },
  'ldgr start T1 --who ana': (s, line) => {
    s.untaken = s.p.copy();
    assert.match(s.p.ok(typed(line)), /^T1 start recorded/m);
  },
  '+ ldgr start T1 -> "you are a7": the name is given at the first write, and kept': (s, line) => {
    const p = s.untaken.copy();
    assert.doesNotMatch(p.ok(typed(line)), /you are/i);
    assert.equal(p.last().who, 'agent');
  },
  'start on work in hand -> refused: a7 has it': (s) => {
    s.p.copy().no(words('start T1 --who ben'), /not-owner: ana has T1/);
  },
  'start on an unanswered question -> refused: T1 waits for an answer': (s) => {
    const p = s.p.copy();
    p.ok(words('block T1 "Round half up or to even?" --who ana --type decision'));
    p.no(words('start T1 --who ben'), /unanswered: T1 waits for the owner/);
  },
  'ldgr step T1 1 --who ana --sure high': (s, line) => {
    assert.match(s.p.ok(typed(line)), /^T1 step recorded/m);
  },
  'ldgr done T1 --who ana --evidence test:split.test.mjs or command:"npm test", commit:<hash>, url:<address>': (s, line) => {
    s.inHand = s.p.copy();
    for (const proof of ['command:"npm test"', 'commit:0be6792', 'url:https://example.org/run']) {
      s.inHand.copy().ok(words(`done T1 --who ana --evidence ${proof}`));
    }
    assert.match(s.p.ok(typed(line)), /^T1 done recorded/m);
  },
  'done or verdict naming a test: or file: that is not there -> refused': (s) => {
    const p = s.inHand.copy();
    p.no(words('done T1 --who ana --evidence test:no/such.test.mjs'), /proof-missing: test:no\/such\.test\.mjs/);
    p.ok(words('done T1 --who ana --evidence test:split.test.mjs'));
    p.no(words('verdict T1 --result pass --who ben --evidence file:no/such.md'), /proof-missing: file:no\/such\.md/);
  },
  'step or done from an agent that lost the task -> refused: a8 has it': (s) => {
    const p = s.inHand.copy();
    // A handoff passes the work on, so another may take it at once.
    p.ok(words('handoff T1 --did "half the split" --next "the other half" --who ana'));
    p.ok(words('start T1 --who ben'));
    p.no(words('step T1 1 --who ana'), /not-owner: ben has T1/);
    p.no(words('done T1 --who ana --evidence test:split.test.mjs'), /not-owner: ben has T1/);
  },
  'stuck: ldgr block T1 "the exact question" --who ana --type decision': (s, line) => {
    s.stuck = s.inHand.copy();
    assert.match(s.stuck.ok(typed(line, ['the exact question', 'Round half up or to even?'])), /^T1 block recorded/m);
  },
  'ldgr answer T1 "the answer" --who owner': (s, line) => {
    assert.match(s.stuck.ok(typed(line, ['the answer', 'To even'])), /^T1 answer recorded/m);
  },
  'stopping: ldgr note T1 "what is done, what is next" --who ana': (s, line) => {
    assert.match(s.inHand.copy().ok(typed(line)), /^T1 note recorded/m);
  },
  'ldgr verdict T1 --result pass --who ben --evidence test:check.mjs': (s, line) => {
    s.handedIn = s.p.copy();
    assert.match(s.p.ok(typed(line)), /^T1 verdict recorded/m);
  },
  'ldgr verdict T1 --result fail --failed 1 --who ben --evidence test:check.mjs "what went wrong"': (s, line) => {
    s.failed = s.handedIn.copy();
    assert.match(s.failed.ok(typed(line)), /^T1 verdict recorded/m);
  },
  'ldgr postmortem T1 --cause skill --resolution retry --who ben --evidence test:check.mjs "why it failed"': (s, line) => {
    s.unexplained = s.failed.copy();
    assert.match(s.failed.ok(typed(line)), /^T1 postmortem recorded/m);
  },
  'start after a fail -> refused until the postmortem; then anyone may take it': (s) => {
    s.unexplained.no(words('start T1 --who cy'), /unexplained/);
    assert.match(s.failed.ok(words('start T1 --who cy')), /^T1 start recorded/m);
  },
  'a pass, or a fail with its cause -> scores the skill and the team, at the first grade': (s) => {
    const p = withPatterns(s.p.copy()), id = filed(p, 'Split a tip');
    p.ok(words(`start ${id} --who ana --team pod`));
    p.ok(words(`done ${id} --who ana --evidence test:split.test.mjs`));
    p.ok(words(`verdict ${id} --result fail --failed 1 --who ben --evidence test:check.mjs "why, in short"`));
    const next = filed(p, 'Split a fare');
    assert.match(p.ok(words(`brief ${next} --team pod`)), /^team {5}pod \(v\d+\.\d+\): 0 of 1 passed first time( \(solo \d of \d\))?$/m);
    assert.match(p.ok(['ready']), /· build: 0 of 1 passed first time/);
  },
  '+ a pass, or a fail with its cause -> scores the model': (s) => {
    const p = withPatterns(s.handedIn.copy()), id = filed(p, 'Split a tip');
    work(p, id, 'ana');
    pass(p, id, 'ben');
    filed(p, 'Split a fare');
    assert.doesNotMatch(p.ok(['ready']), /haiku|sonnet|opus|fable|by model/, 'no model has a score');
  },
  'ldgr lesson "Give odd cents to the first people" --pattern rounding --scope money --who ben -> K1': (s, line) => {
    assert.match(s.p.ok(typed(line)), /^K1 /m);
  },
  'three on one tag: ldgr practice "the one rule" --check … --area money --from K1 --who lead': (s, line) => {
    for (const text of ['Count the cents before and after', 'Never round a share twice']) s.p.ok(words(`lesson "${text}" --pattern rounding --scope money --who ben`));
    assert.match(s.p.ok(typed(line, ['…', '"count the cents"'])), /^S\d+ practice recorded/m);
  },
  'wave done: ldgr ceremony --closes W1 --who lead "what was learned"': (s, line) => {
    assert.doesNotMatch(s.p.ok(typed(line)), /warned/);
  },
  'project done: ldgr goal G1 --now "0 of 200" --evidence test:count.mjs --who cy': (s, line) => {
    s.measure = typed(line);
    assert.match(s.p.ok(s.measure), /^G1 goal recorded/m);
  },
  'owner: ldgr foundation yes first, if anything waits: nothing is locked unsigned': (s, line) => {
    assert.deepEqual(typed(line), ['foundation', 'yes']);
  },
  'owner: ldgr decision "all goals met" --lock on --evidence test:count.mjs': (s, line) => {
    // The project is done only with T2 finished too, and the goal measured after it. That is on a copy, as the menu takes T2 up again below.
    const p = s.p.copy();
    work(p, 'T2', 'cy');
    pass(p, 'T2', 'ben');
    p.ok(s.measure);
    assert.match(p.owner(typed(line)), /decision recorded/);
  },
  'ldgr brief T2 --who cy -> holds K1, while it is among the three shown': (s, line) => {
    assert.match(s.p.ok(typed(line)), /lesson +K1 Give odd cents/);
  },
  'the lessons that helped come first, not the newest: a task\'s first grade scores what its brief held': (s) => {
    const p = s.p.copy();
    // T2 is taken with K1 to K3 in its brief and passes first time, so they come before the newer K4.
    work(p, 'T2', 'cy');
    pass(p, 'T2', 'ben');
    p.ok(words('lesson "Say which way halves go" --pattern rounding --scope money --who ben'));
    p.ok(words('task "Split a tip" --accept "no cent is lost" --area money --who lead'));
    const said = p.ok(words('brief T4')).replace(/\s+/g, ' ');
    assert.match(said, /lesson K3 .*\(1 of 1 passed first time\) lesson K2 .* lesson K4 /);
  },
};

test('the menu test has a step for every line of sim/CALLS.md, and no other', () => {
  assert.deepEqual(Object.keys(STEPS), menu().map(tidy));
});

test('the menu, typed in order: each line works, and each + line still gets the answer of today', (t) => {
  const s = { t };
  for (const line of menu()) {
    try {
      assert.ok(STEPS[tidy(line)], 'no step for this line');
      STEPS[tidy(line)](s, line);
    } catch (e) {
      e.message = `CALLS.md: ${tidy(line)}\n${e.message}`;
      throw e;
    }
  }
});

test('the pass rule is the first row under the title, whatever state the work is in', (t) => {
  const p = project(t), first = (why) => assert.match(p.ok('brief', 'T1'), /^T1 [^\n]*\naccept {3}1\. it works\n {9}2\. it lasts\n/, why);
  p.ok('wave', '--title', 'First', '--goal', 'g');
  p.ok('module', 'off', 'standards', '--who', 'owner');
  p.ok('task', 'Split a bill', '--accept', 'it works', '--accept', 'it lasts', '--step', 'a', '--wave', 'W1', '--skill', 'build', '--touches', 'a.mjs'); first('ready');
  p.ok('start', 'T1', '--who', 'ana'); first('in hand');
  p.ok('block', 'T1', 'which?', '--who', 'ana'); first('asked');
  p.ok('answer', 'T1', 'that one', '--who', 'ben'); first('answered');
  p.ok('start', 'T1', '--who', 'ana'); p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a'); first('to grade');
  p.ok('verdict', 'T1', '--result', 'fail', '--who', 'ben', '--evidence', 'test:b', 'it broke'); first('failed');
  p.ok('postmortem', 'T1', '--cause', 'skill', '--resolution', 'retry', '--who', 'ana', '--evidence', 'test:b', 'why'); first('to try again');
});
