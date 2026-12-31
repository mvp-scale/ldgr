// The walk's odds from real use (sim/odds.mjs) and the shell reader under it (sim/typed.mjs), on small made-up transcripts: what is counted
// as a command, what is left out as testing LDGR, and what a number needs before it is said.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { KIT, tmp } from './helpers.mjs';
import { FEW, checkSort, drift, isReal, kindOf, ledgerOdds, measure, oddsFrom, sessionsIn, sorted } from '../sim/odds.mjs';
import { ODDS } from '../sim/random.mjs';
import { commandsIn, typedIn } from '../sim/typed.mjs';

const typed = (line, cwd = '/r') => commandsIn(line, cwd).map((c) => c.command);

test('a bare ldgr is read wherever a shell line types it, a loop once, and words that only name it are not', () => {
  assert.deepEqual(typed('ldgr go --who ana'), ['ldgr go --who ana']);
  assert.deepEqual(typed('cd /r/sim && ldgr go --who ana; ldgr brief T1 2>&1 | head -3'), ['ldgr go --who ana', 'ldgr brief T1']);
  assert.deepEqual(typed('for t in T1 T2 T3; do ldgr brief $t; done'), ['ldgr brief $t']);
  assert.deepEqual(typed('out=$(ldgr ready); echo "$out"; x="$(ldgr view)"'), ['ldgr ready', 'ldgr view']);
  assert.deepEqual(typed('node "/k/dist/ldgr.mjs" note "a; b (c) > d" --who ana'), ['ldgr note "a; b (c) > d" --who ana']);
  assert.deepEqual(typed('L="node bin/ldgr.mjs"; $L go; l(){ node ~/.ldgr/v0/ldgr.mjs "$@" --project .ldgr; }\nl start T1'), ['ldgr go', 'ldgr start T1']);
  for (const not of ['echo "ldgr go"', 'grep -n "ldgr done" README.md', 'which ldgr && ls ldgr/', '# ldgr go', "cat > run.sh <<'EOF'\nldgr go\nEOF", 'git commit -m "say: ldgr go"', 'node -e "1" ldgr go']) assert.deepEqual(typed(not), [], not);
});

test('where a command was typed: the folder after cd or --project, another HOME, a folder a variable hides', () => {
  const at = (line) => commandsIn(line, '/r').map((c) => [c.dir, c.away]);
  assert.deepEqual(at('(cd /tmp/p && ldgr go); ldgr go'), [['/tmp/p', false], ['/r', false]]);
  assert.deepEqual(at('P=/tmp/p; ldgr go --project $P'), [['/tmp/p', false]]);
  assert.deepEqual(at('ldgr go --project .ldgr'), [['/r', false]]);
  assert.deepEqual(at('D=$(mktemp -d); cd "$D" && ldgr go'), [[null, false]]);
  assert.deepEqual(at('export HOME=/tmp/h; ldgr go'), [['/r', true]]);
  assert.deepEqual(at('LDGR_HOME=/tmp/h ldgr go'), [['/r', true]]);
});

const use = (id, command, cwd) => ({ type: 'assistant', cwd, message: { content: [{ type: 'tool_use', id, name: 'Bash', input: { command } }] } });
const answer = (id, content, error = false) => ({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content, is_error: error }] } });

test('one line, several commands: a refusal goes to the one it names, and a help page is no refusal', () => {
  const lines = [use('a', 'ldgr go --who ana && ldgr start T1 --who ana'), answer('a', 'Open tasks\nrefused: T1 is waiting for T2', true), use('b', 'ldgr help'), answer('b', 'usage: ldgr <verb> [...]')];
  assert.deepEqual(typedIn(lines).map((c) => [c.verb, c.refused]), [['go', false], ['start', true], ['help', false]]);
});

/** A made-up project: its ledger, a captain's transcript and two agents', one of them trying LDGR. */
function made(t, { times = 1 } = {}) {
  const repo = tmp(t), talk = join(repo, 'talk'), sub = join(talk, 's1', 'subagents'); mkdirSync(sub, { recursive: true }); mkdirSync(join(repo, '.ldgr'));
  const at = (n) => new Date(Date.UTC(2026, 11, 31, 10, 0, n)).toISOString();
  const ledger = [{ kind: 'task', task: 'T1', who: 'captain', ts: at(0) }, { kind: 'start', task: 'T1', who: 'ana', ts: at(2) }, { kind: 'step', task: 'T1', who: 'ana', ts: at(3) }, { kind: 'done', task: 'T1', who: 'ana', ts: at(4) },
    { kind: 'cost', task: 'T1', who: 'captain', ts: at(5) }, { kind: 'verdict', task: 'T1', who: 'ben', result: 'fail', ts: at(6) }, { kind: 'warning', rule: 'no-steps', ts: at(7) }];
  writeFileSync(join(repo, '.ldgr/ledger.jsonl'), ledger.map((l) => JSON.stringify(l)).join('\n'));
  const session = (name, brief, turns) => writeFileSync(join(name === 'captain' ? talk : sub, `${name}.jsonl`), [{ type: 'user', message: { content: brief } }, ...turns.flatMap(([command, said, cwd = repo, ts = 1], i) => [{ ...use(`${name}${i}`, command, cwd), timestamp: at(ts) }, answer(`${name}${i}`, said)])].map((l) => JSON.stringify(l)).join('\n'));
  // Each round: go prints a brief line, the brief prints a start line, both are followed; then a note no screen printed.
  const round = [['ldgr go --who ana', 'next: ldgr brief T1'], ['ldgr brief T1', 'Before any work: ldgr start T1 --who <you>'], ['ldgr start T1 --who ana', 'T1 start recorded\nnext: Do. ldgr done T1 --who <you> --evidence test:<file>', repo, 2], ['ldgr note "a-private-thought" --who ana', 'refused: which task?']];
  session('captain', 'hello', [['ldgr task "a-private-title" --accept "x"', 'T1 task recorded', repo, 0]]);
  session('agent-1', 'Type ldgr brief T1 first. a-private-brief', Array.from({ length: times }, () => round).flat());
  session('agent-2', 'try it', [['cd /tmp/scratch && ldgr go', ''], ['HOME=/tmp/h ldgr go', ''], ['ldgr go --project examples/fixit', ''], ['node /tmp/build/ldgr.mjs go', ''], ['D=$(mktemp -d); cd $D && ldgr go', '']]);
  return { repo, talk, ledger: ledger.map((l) => JSON.stringify(l)).join('\n') };
}

test('what was typed to test LDGR is left out, the captain is kept apart from the agents, and the sorting is checked on the ledger', (t) => {
  const { repo, talk, ledger } = made(t), sessions = sessionsIn(talk), { real, testing } = sorted(sessions, repo);
  assert.deepEqual(real.map((s) => [s.role, s.calls.length]).sort(), [['agent', 4], ['captain', 1]]);
  assert.equal(testing, 5);
  assert.equal(isReal({ program: 'ldgr', dir: join(repo, 'sim/runs/x/run-1') }, repo), false);
  assert.equal(isReal({ program: '$HOME/.ldgr/v0/ldgr.mjs', dir: join(repo, 'console') }, repo), true);
  assert.deepEqual(checkSort(sessions, repo, ledger), { real: [2, 2], testing: [0, 0] });
});

test('the draws: followed lines, the brief after go, wrong turns, and which commands the agent was handed', (t) => {
  const { repo, talk, ledger } = made(t), m = measure(sorted(sessionsIn(talk), repo).real);
  assert.deepEqual([m.follow.agent.k, m.follow.agent.n, m.follow.agent.handed], [2, 3, 1], 'brief and start followed, the note printed nowhere; only brief was in its brief');
  assert.deepEqual([m.brief.agent.k, m.brief.agent.n], [1, 1]);
  assert.equal(m.wrong.note.agent.n, 1); assert.equal(m.turns.all.n, 1);
  assert.equal(kindOf({ verb: 'done', args: [], refused: true, said: 'too-long: text is 263 characters, limit 200' }), 'long');
  assert.equal(kindOf({ verb: 'go', args: [], refused: false }, { off: true }), 'station');
  const l = ledgerOdds(ledger); assert.deepEqual([l.fail, l.cost, l.per.step], [{ k: 1, n: 1 }, { k: 1, n: 1 }, { k: 1, n: 1 }]);
});

test('under 30 real calls a number stays as it is today; from 30 the real one replaces it', (t) => {
  const few = made(t), thin = oddsFrom(measure(sorted(sessionsIn(few.talk), few.repo).real), ledgerOdds(few.ledger));
  assert.deepEqual(thin, ODDS);
  const many = made(t, { times: FEW }), full = oddsFrom(measure(sorted(sessionsIn(many.talk), many.repo).real), ledgerOdds(many.ledger));
  assert.deepEqual(Object.keys(full), Object.keys(ODDS));
  assert.equal(full.brief, 1); assert.equal(full.follow, 0.67); assert.equal(full.fail, ODDS.fail, 'one grade is too few');
  assert.equal(full.next.start, Math.max(...Object.values(ODDS.next)), 'always taken when offered');
  assert.equal(full.wrong.self, ODDS.wrong.self);
});

test('drift is 0 for the same shares and 100 for nothing in common', () => {
  assert.equal(drift({ go: 2, done: 2 }, { go: 50, done: 50 }), 0);
  assert.equal(drift({ go: 1 }, { done: 9 }), 100);
  assert.equal(drift({ go: 1, done: 1 }, { go: 1 }), 50);
  assert.equal(drift({}, { go: 1 }), null);
});

test('one command prints the table, the drift and the odds, and no words of a transcript', (t) => {
  const { repo, talk } = made(t), run = (...more) => spawnSync(process.execPath, [join(KIT, 'sim/odds.mjs'), '--project', repo, '--transcripts', talk, '--walk', 'none', ...more], { encoding: 'utf8', timeout: 8000 });
  const shown = run(), json = run('--json');
  assert.equal(shown.status, 0, shown.stderr);
  assert.match(shown.stdout, /agents 4, captain 1[^]*testing LDGR: 5\./); assert.match(shown.stdout, new RegExp(`follows a printed line +${Math.round(ODDS.follow * 100)}% +too few to say +3 `)); assert.match(shown.stdout, /Drift, walk against real: not measured/);
  assert.doesNotMatch(shown.stdout + json.stdout, /private|NaN|undefined/);
  assert.deepEqual(JSON.parse(json.stdout), ODDS);
});
