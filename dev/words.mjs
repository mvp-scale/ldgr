// The only part of the architecture view written by hand: layers, what each file is for, the rules it keeps, how to extend it, and the
// reads that imports cannot show. Everything else is worked out from the source (dev/map.mjs). test/dev.test.mjs holds this file to the
// source: every source file is named here, every file named is there, and every quoted line still says what it is quoted as saying.
// Nothing here names a line number. Each place is found by the code it quotes in `holds`, which must be in that file once and only once,
// and the line is worked out when asked, so editing a file does not make the map stale.

/** The whole system in one breath. */
const summary = 'A command is checked by the engine and written to one file. Modules plug into the engine. The server turns that file into one view, and the console draws it.';

const layers = [
  { id: 'command', name: 'Command line', short: 'typed words', job: 'Reads what was typed, makes one line, and says what comes next.' },
  { id: 'setup', name: 'Setup and files', short: 'init, upgrade', job: 'Sets a project up, switches modules, writes what agents are told, and finds the files the tool carries.' },
  { id: 'engine', name: 'Engine and ledger', short: 'rules and file', job: 'Judges each line, writes it to the one file, and works the state out again from that file.' },
  { id: 'modules', name: 'Modules', short: 'optional parts', job: 'Optional parts. Each adds line kinds, rules, commands and views through named hooks.' },
  { id: 'server', name: 'View and server', short: 'one JSON view', job: 'Turns the state into one JSON view and serves it, read only, to this machine.' },
  { id: 'console', name: 'Console', short: 'pages', job: 'The browser app. It draws the view as pages and writes nothing back.' },
];

/** The arrows of the system diagram: what passes, the way it flows. The table lists every dependency between layers as well. */
const arrows = [
  { a: 'command', b: 'engine', say: 'a line to write', back: 'done or refused' },
  { a: 'engine', b: 'server', say: 'the state' },
  { a: 'server', b: 'console', say: 'the view' },
  { a: 'command', b: 'setup', say: 'init, upgrade' },
  { a: 'engine', b: 'modules', say: 'hooks', back: 'state' },
];

/** What passes where one layer depends on another: "from>to", from being the one that uses. */
const passes = {
  'command>engine': 'a line to append; the state to read back',
  'command>setup': 'init, module, upgrade and claude requests; the tool version',
  'command>server': 'the serve and view commands',
  'command>modules': 'extra flags and verbs, and what a module says comes next',
  'setup>command': 'the short command list that agents are told',
  'setup>engine': 'the first lines of a new ledger; the limits',
  'setup>modules': 'which answers switch a module on, and what switching needs',
  'engine>setup': 'the starter contract files',
  'engine>modules': 'each line to judge and keep; ids, order, holds and brief lines',
  'modules>engine': 'line helpers and limits going in, the state coming back',
  'modules>command': 'the moves that fit the work, for go and the brief',
  'server>engine': 'the replayed state',
  'server>setup': 'the console files, by exact name',
  'server>modules': "each module's part of the view",
  'server>console': 'the page that starts the app',
  'console>server': '/api/state and /api/events',
};

/** One command from start to finish. */
const path = [
  { name: 'Typed', say: 'The words and flags are read and built into one line.', file: 'bin/ldgr.mjs', holds: 'async function main(argv)' },
  { name: 'Checked', say: 'With the file locked, the ledger is replayed and the new line is judged against the rules.', file: 'core/engine.mjs', holds: 'export function check(st, l' },
  { name: 'Written', say: 'The line is appended with the hash of the one before it, then the head pin moves.', file: 'core/store.mjs', holds: 'raws.forEach(' },
  { name: 'Replayed', say: 'Every reader replays the whole file to get the state. No state is stored.', file: 'core/engine.mjs', holds: 'export function replay(text' },
  { name: 'Viewed', say: 'The state becomes one JSON view, which the server hands to the browser.', file: 'core/view.mjs', holds: 'export function view(project' },
  { name: 'Drawn', say: 'Each page turns the view into HTML.', file: 'console/render.js', holds: 'export function renderPage' },
];

/** Every hook a module may offer, where it is called, and what it is for. A hook a module has and this list has not is a problem. */
const hooks = [
  { hook: 'init', in: 'core/engine.mjs', holds: 'm.init ? m.init(', say: "makes the module's own state" },
  { hook: 'needsOwner', in: 'core/engine.mjs', holds: 'm.needsOwner?.(st, l)', say: 'which lines only the owner may write, on or off' },
  { hook: 'toAnswer', in: 'modules/sessions.mjs', holds: 'm.toAnswer?.(st, id)', say: 'what go says beside a question that waits' },
  { hook: 'approvalForms', in: 'core/engine.mjs', holds: 'st.all.map((m) => m.approvalForms ?? {})', say: 'the one form each of its approval fields takes' },
  { hook: 'kinds', in: 'core/engine.mjs', holds: '(m.kinds ?? []).includes(kind)', say: 'the line kinds it owns' },
  { hook: 'check', in: 'core/engine.mjs', holds: 'm.check?.(st, l, ctx)', say: 'refuses or warns about a line' },
  { hook: 'sameStart', in: 'core/engine.mjs', holds: 'm.sameStart?.(st, l)', say: 'whether a start typed again says the same' },
  { hook: 'asks', in: 'core/engine.mjs', holds: 'm.asks?.(st, t, l)', say: 'whether the owner may be asked on a task nobody has begun' },
  { hook: 'commit', in: 'core/engine.mjs', holds: 'm.commit?.(st, l', say: 'keeps its state up to date, on or off' },
  { hook: 'assignId', in: 'core/engine.mjs', holds: '?.assignId?.(st, l)', say: 'gives its lines their ids' },
  { hook: 'dayOne', in: 'core/engine.mjs', holds: 'st.dayOne.add(r)', say: 'rules always enforced' },
  { hook: 'advice', in: 'core/engine.mjs', holds: 'modules.flatMap((m) => m.advice ?? [])', say: 'rules that only ever warn' },
  { hook: 'places', in: 'core/view.mjs', holds: 'm.places?.(st, { contract })', say: 'the phases and areas work is counted by' },
  { hook: 'used', in: 'core/flow.mjs', holds: 'm.used?.(st, line)', say: 'what to ask for once, at the finish' },
  { hook: 'rules', in: 'core/engine.mjs', holds: 'st.all.some((m) => (m.rules ?? []).includes(rule))', say: 'rules that warn first' },
  { hook: 'heldTo', in: 'core/engine.mjs', holds: 'm.heldTo?.(st, l.task)', say: 'what a failed verdict may name' },
  { hook: 'waits', in: 'core/engine.mjs', holds: 'm.waits?.(st, t)', say: 'why ready work may not start yet' },
  { hook: 'rank', in: 'core/engine.mjs', holds: 'm.rank?.(st, t)', say: 'the order work is taken in' },
  { hook: 'holds', in: 'core/engine.mjs', holds: 'm.holds?.(st, t)', say: 'work not to offer' },
  { hook: 'attention', in: 'core/engine.mjs', holds: 'm.attention?.(st', say: 'what needs someone' },
  { hook: 'failed', in: 'core/engine.mjs', holds: 'm.failed?.(st, t)', say: 'brief lines under a failed task' },
  { hook: 'brief', in: 'core/engine.mjs', holds: 'm.brief?.(st, t, asked, who)', say: 'lines in a task brief' },
  { hook: 'whose', in: 'core/engine.mjs', holds: 'm.whose?.(st, s)', say: "whose a skill is, after its name in brief" },
  { hook: 'named', in: 'core/view.mjs', holds: 'm.named?.(st, id)', say: 'what brief says of one of its own entries, by id' },
  { hook: 'view', in: 'core/view.mjs', holds: 'm.view(st,', say: 'its part of the view' },
  { hook: 'task', in: 'core/view.mjs', holds: 'm[hook]?.(st, item)', say: 'fields added to each task in the view' },
  { hook: 'wave', in: 'core/view.mjs', holds: 'm[hook]?.(st, item)', say: 'fields added to each wave in the view' },
  { hook: 'lacks', in: 'core/flow.mjs', holds: 'm.lacks?.(st, t)', say: 'what work in hand still needs' },
  { hook: 'cannotGrade', in: 'core/flow.mjs', holds: 'm.cannotGrade?.(st, t, who)', say: 'who else may not grade a task' },
  { hook: 'filed', in: 'core/flow.mjs', holds: 'm.filed?.(st)', say: 'what a new task should name' },
  { hook: 'moves', in: 'core/flow.mjs', holds: 'm.moves?.(st, who)', say: 'more lines under "Next"' },
  { hook: 'next', in: 'core/flow.mjs', holds: 'm.next?.(st, line)', say: 'what to type after a line is written' },
  { hook: 'extend', in: 'bin/ldgr.mjs', holds: 'own(m.extend, cmd)', say: 'extra flags on a core command' },
  { hook: 'verbs', in: 'bin/ldgr.mjs', holds: 'own(m.verbs, cmd)', say: 'its own commands' },
  { hook: 'on', in: 'core/setup.mjs', holds: 'calls = (m) => m.on', say: 'the setup answers that switch it on' },
  { hook: 'offer', in: 'core/setup.mjs', holds: 'm.on ?? m.offer', say: 'the answers under which an older project is told of it' },
  { hook: 'core', in: 'core/store.mjs', holds: 'm.core && !c.modules.includes', say: 'on unless the project switched it off' },
  { hook: 'reads', in: 'core/store.mjs', holds: 'm.reads(dir)', say: 'what it reads from its folder of the released contract' },
  { hook: 'problems', in: 'core/store.mjs', holds: 'm.problems?.(dir)', say: 'every problem in its files of a contract version' },
  { hook: 'plugins', in: 'core/store.mjs', holds: 'm.plugins(dir, terms)', say: "what it reads from the project's own plugins folder" },
  { hook: 'plugged', in: 'modules/sessions.mjs', holds: 'm.plugged?.(st, mine)', say: "which of the project's plugins are not taken, and which are in force" },
  { hook: 'fill', in: 'core/store.mjs', holds: 'm.fill?.(st, line)', say: 'what a typed line takes from the contract' },
  { hook: 'listed', in: 'bin/ldgr.mjs', holds: 'm.listed?.(st, t.task)', say: 'what stands after a task in ready' },
  { hook: 'screen', in: 'modules/tryout.mjs', holds: 'm.screen?.(d.st, ctx)', say: 'a go screen as text' },
  { hook: 'busy', in: 'core/setup.mjs', holds: 'm.busy?.(st)', say: 'why it cannot be switched off now' },
  { hook: 'opening', in: 'core/setup.mjs', holds: 'm.opening?.(', say: 'what is recorded when it is switched on' },
  { hook: 'recorded', in: 'core/setup.mjs', holds: 'm.recorded?.(', say: 'the settings a line on record shows, for a config.yaml written again' },
  { hook: 'seeds', in: 'core/setup.mjs', holds: 'draftFor(project, m.seeds', say: 'contract files it starts with' },
  { hook: 'step', in: 'modules/sessions.mjs', holds: 'm.step?.(st)', say: 'the next step when nothing is open' },
  { hook: 'stage', in: 'modules/sessions.mjs', holds: 'm.stage?.(st)', say: 'where the project stands' },
  { hook: 'go', in: 'modules/sessions.mjs', holds: 'm.go?.(st,', say: 'its section of go' },
  { hook: 'running', in: 'modules/sessions.mjs', holds: 'm.running?.(st,', say: 'who is at work, and how' },
  { hook: 'loose', in: 'modules/sessions.mjs', holds: 'm.loose?.(st,', say: 'what is not safe to lose' },
  { hook: 'hooked', in: 'bin/ldgr.mjs', holds: 'own(m.hooked, cmd)', say: "what a program's hooks type, in no help" },
  { hook: 'alive', in: 'core/engine.mjs', holds: 'm.alive?.(st, t)', say: 'whether the holder of a task is still running' },
  { hook: 'repeats', in: 'core/engine.mjs', holds: 'm.repeats?.(st, l)', say: 'whether one of its lines is already recorded' },
  { hook: 'answered', in: 'core/engine.mjs', holds: 'm.answered?.(st, t)', say: 'the answer a blocked task has been given' },
  { hook: 'unchosen', in: 'modules/foundation.mjs', holds: 'm.unchosen?.(st)', say: 'the areas work names that nothing is chosen for yet' },
  { hook: 'weighed', in: 'modules/foundation.mjs', holds: 'm.weighed?.(st)', say: 'a tool proposed over an approved one, the two side by side' },
  { hook: 'unsigned', in: 'modules/standards.mjs', holds: 'm.unsigned?.(st)', say: "what was proposed and waits for the owner's yes" },
  { hook: 'toward', in: 'core/flow.mjs', holds: 'm.toward?.(st)', say: 'whether another round of work can begin' },
  { hook: 'onlyLooked', in: 'core/engine.mjs', holds: 'm.onlyLooked?.(st, w)', say: 'whether a wave has done only its research' },
  { hook: 'stepped', in: 'core/flow.mjs', holds: 'm.stepped?.(st)', say: 'what closing a step also says' },
  { hook: 'written', in: 'bin/ldgr.mjs', holds: 'm.written?.(tools(project), r.st, told)', say: 'told the lines just written' },
  { hook: 'files', in: 'core/store.mjs', holds: 'm.files ?? []', say: 'the small files it keeps beside the ledger' },
  { hook: 'agentHooks', in: 'core/agents.mjs', holds: "m.agentHooks?.('claude-code') ?? []", say: "the hooks it needs in an agent program's settings" },
];

/** Connections that neither an import nor a hook shows: a file reading what another keeps, or asking it over HTTP. */
const links = [
  { from: 'modules/standards.mjs', to: 'modules/knowledge.mjs', holds: 'st.mod.knowledge?.lessons', say: 'reads lessons, to check the one a practice came from' },
  { from: 'modules/standards.mjs', to: 'modules/sources.mjs', holds: 'st.mod.sources.items', say: 'reads saved pages, to join them to what is built on' },
  { from: 'console/app.js', to: 'core/serve.mjs', holds: "fetch('/api/state'", say: 'asks for the state' },
  { from: 'console/app.js', to: 'core/serve.mjs', holds: "new EventSource('/api/events')", say: 'listens for changes' },
  { from: 'core/serve.mjs', to: 'console/index.html', holds: "file(req, res, 'index.html')", say: 'serves it at /' },
  { from: 'console/lib.js', to: 'core/view.mjs', holds: 'obj(obj(S?.modules)[id])', say: "reads each module's part of the view" },
];

// ---------- the files ----------

const f = (layer, job, { rules = [], extend, breaks, tests = [] }) => ({ layer, job, rules, extend, breaks, tests });
const r = (say, holds) => ({ say, holds });
const PAGE_EXTEND = 'It is one function of the view that returns HTML. Use the helpers in console/lib.js; escape what comes from the ledger.';
const PAGE_TESTS = ['test/console.test.mjs', 'test/console-join.test.mjs'];
const page = (job, breaks, { rules = [], extend = PAGE_EXTEND, tests = PAGE_TESTS } = {}) => f('console', job, { rules, extend, breaks, tests });

const files = {
  'bin/ldgr.mjs': f('command', 'The one command: reads words and flags, finds the command, prints the answer.', {
    rules: [r('A flag nothing reads is refused, naming the module that owns it if one does', 'usage(m ? `${name} belongs to'), r('A refusal prints why and how to fix it', 'const refusal = (why, fix)'),
      r('Printed text loses control characters', 'const clean = (s)')],
    extend: 'A writing command is one entry in LINES. A reading command is a case in the switch in main, plus a line in READERS.',
    breaks: 'What every agent types and reads back. The wording of refusals and of "next:" lines is checked by tests.',
    tests: ['test/store.test.mjs', 'test/wrong.test.mjs', 'test/commands.test.mjs', 'test/flow.test.mjs', 'test/moves.test.mjs'],
  }),
  'core/flow.mjs': f('command', 'The four steps, the short help, and what to type next.', {
    rules: [r('Work somebody else holds is offered only when nothing is free', 'const free = one.some(')],
    extend: 'Give a new command a place in FLOW: in verbs if agents should see it, else in more. Add its next step to nextAfter.',
    breaks: 'The help, the "What to type" list and the "next:" line. Practice projects read these words.',
    tests: ['test/flow.test.mjs', 'test/moves.test.mjs', 'test/wrong.test.mjs'],
  }),
  'core/setup.mjs': f('setup', 'Installs the tool in the user\'s home, sets a project up, switches modules, upgrades the tool in a project.', {
    rules: [r('An existing folder is left alone unless it holds only the tool', 'already exists; nothing was changed'), r('Upgrade never runs when the ledger cannot be read', 'this version cannot read the ledger, so nothing was changed'),
      r('Switching a module and recording it happen under one lock', 'return reconfigure(project, ({ config, st, commit })')],
    extend: 'A new setup question is one entry in QUESTIONS. A module says which answers switch it on, so nothing here names one.',
    breaks: 'How a project starts and how it is upgraded.',
    tests: ['test/setup.test.mjs', 'test/built.test.mjs', 'test/review-3.test.mjs', 'test/install.test.mjs'],
  }),
  'core/agents.mjs': f('setup', 'What agents are told: AGENTS.md, and for Claude Code a skill and a guard.', {
    rules: [r('Settings are merged, and what was there is kept', 'export function planClaude('), r('Every target is checked before the first write', 'for (const rel of [GUARD, SKILL, SETTINGS]) mustBeWritable(root, rel);')],
    extend: 'Change the text in agentsText or skillText. Plan first in planClaude, then write in writeClaude.',
    breaks: 'What every agent reads at the start of its work, and the guard that stops hand edits.',
    tests: ['test/setup.test.mjs', 'test/review-3.test.mjs', 'test/guard.test.mjs', 'test/moves.test.mjs'],
  }),
  'core/assets.mjs': f('setup', 'Finds the console and template files, from the source folder or from inside the built tool.', {
    rules: [r('A file is found by exact name, never by path', 'names().includes(name)')],
    extend: 'A new console or template file needs nothing here: the folder is listed by name.',
    breaks: 'Serving the console, init, upgrade and the build.',
    tests: ['test/serve.test.mjs', 'test/built.test.mjs'],
  }),
  'core/embedded.mjs': f('setup', 'A stand-in that the build replaces with the version, console and templates.', {
    rules: [r('From source it is empty, so an edit shows at once', 'export default null;')],
    extend: 'Do not edit. Change what it carries in scripts/bundle.mjs.',
    breaks: 'The built tool would not carry its own console or templates.',
    tests: ['test/built.test.mjs'],
  }),
  'core/hooks.mjs': f('engine', 'Names the hooks a module may offer and the members an adapter has. Nothing reads it while LDGR runs.', {
    extend: 'Name a new hook here before a module offers it or the core calls it.',
    breaks: 'Nothing that runs: test/rings.test.mjs goes red when a hook or an edge is not as named.',
    tests: ['test/rings.test.mjs'],
  }),
  'core/home.mjs': f('engine', 'Where the shared install is, and when it may be written.', {
    rules: [r('It is written only from a terminal, or where LDGR_HOME names another place', 'the shared install is changed only from a terminal'),
      r('With no terminal, LDGR_HOME may not name the user\'s own .ldgr', "realOf(resolve(home)) === realOf(join(user, '.ldgr'))")],
    extend: 'Nothing here is meant to be added to.',
    breaks: 'Where every version of the program is looked for.',
    tests: ['test/home.test.mjs'],
  }),
  'core/tokens.mjs': f('engine', 'What an agent used, in four kinds of token: adding, taking away, and what each line of a ledger says was used.', {
    rules: [r('Four counts that do not add up to the total are not kept', 'sum(counts) === tokens ? counts : null'), r('A finish or a grade that says nothing is kept as unknown', 'tokens: said ? l.tokens : null')],
    extend: 'A new kind of token is one name in KINDS and one field in the adapter. A new line that says what was used is one entry in PART.',
    breaks: 'What a task, a grade and a wave are said to have cost.',
    tests: ['test/whole.test.mjs', 'test/finish.test.mjs'],
  }),
  'core/engine.mjs': f('engine', 'The state engine: judges a line, applies it, replays the file and answers what is ready.', {
    rules: [r('It only works on what it is given: it imports only hashing and signature checking', "import { createHash } from 'node:crypto';"), r('A line that needs the owner is refused without their signature', "bad('needs-owner'"), r('Each line names the hash of the line before it', 'if (l.prev !== undefined && l.prev !== st.last)'),
      r('Nobody passes their own work', 'the Evaluator cannot be an agent that did the work'), r('Day-one rules are enforced in every mode', "st.dayOne.has(rule) || (st.modes[rule] === 'enforce'"),
      r('Only new lines are judged for size, so old ledgers read back', 'if (!replay && !l.imported) checkSize(l);')],
    extend: 'A Board lane is one entry in LANES. A line kind: CORE_KINDS, then an entry in KIND_CHECKS and a case in commit. A rule: WARN_RULES or DAY_ONE, raised with soft or bad.',
    breaks: 'Every command, the view and every module. A change to check can also change how an old ledger replays.',
    tests: ['test/engine.test.mjs', 'test/limits.test.mjs', 'test/brief.test.mjs', 'test/review.test.mjs', 'test/touches.test.mjs'],
  }),
  'core/store.mjs': f('engine', 'Everything that touches a project\'s files. The only writer of ledger.jsonl.', {
    rules: [r('One writer at a time', 'export function withLock('), r('A refused batch writes nothing', 'if (e instanceof Violation) return { ok: false, why:'),
      r('The pin is written before and after each line, so a crash is repairable', 'writeAtomic(project.next, pin)'), r('A released contract version is never edited', 'a change is a new version, never an edit')],
    extend: 'Write through append, or reconfigure for a change of settings. Do not write the ledger any other way.',
    breaks: 'The safety of the record: locking, the hash chain, the head pin and released contracts.',
    tests: ['test/store.test.mjs', 'test/review.test.mjs', 'test/review-4.test.mjs'],
  }),
  'adapters/claude-code.mjs': f('modules', 'Claude Code in its own words: the hooks to install, what each was told, what a session used.', {
    rules: [r('A transcript that cannot be read gives no count, so it reads as unknown', "} catch { return null; }"), r('A longer wait is asked for without deciding any permission', 'updatedInput: { ...input.tool_input, timeout: timeoutMs }')],
    extend: 'Another agent program is one more file here, with hooks, read, usage and reply, and one entry in ADAPTERS.',
    breaks: 'What Claude Code sessions report between steps.',
    tests: ['test/reports.test.mjs', 'test/signs.test.mjs'],
  }),
  'modules/reports.mjs': f('modules', 'Where each agent stands, the question it asks and waits on, and when it is silent or ended.', {
    rules: [r('Nobody answers their own question', 'asked it, so the answer comes from someone else'), r('The file holds no command, output, error or written text: a failure is two fingerprints', 'm.fails = [...(m.fails ?? []), { of, how }].slice(-10);'),
      r('What a hook types is in no help and ends quietly', 'hooked: {')],
    extend: 'A new fact about an agent goes in the metadata of its entry and in agentsNow. A new number goes in SETTINGS in core/engine.mjs, with its floor and ceiling, so a project may set its own.',
    breaks: 'Running now on the Overview, the question and answer of a blocked task, and the hooks of Claude Code.',
    tests: ['test/reports.test.mjs', 'test/signs.test.mjs'],
  }),
  'core/owner.mjs': f('engine', "The owner's key: what is signed, how a signature is checked, and the ways of signing.", {
    rules: [r('The private key is never kept: it is worked out from the passphrase each time', 'const privateOf = (passphrase, k)'), r('A signature holds the project and the whole line', 'export function signedBytes(')],
    extend: 'A new way of signing is one entry in METHODS: create, open and verify. verify must answer at once.',
    breaks: 'Every signed ledger: a change to what is signed stops old ones replaying.',
    tests: ['test/owner.test.mjs'],
  }),
  'core/move.mjs': f('setup', 'Moves an older project from .ledger/ to .ldgr/ by one rename, and finishes a move that was stopped.', {
    rules: [r('Everything that could stop the move is judged before the first write', 'const plan = judged(project);'),
      r('The ledger is renamed, never rewritten or copied, and put back if it cannot be read', 'renameSync(moved.dir, old.dir);'),
      r('The hooks run the installed program before the folder moves, so a stopped move still works', 'if (moving) project = rename(project);')],
    extend: 'A new reason to leave a project where it is goes in judge, before anything is written. test/move.test.mjs holds a row for each state.',
    breaks: 'What upgrade does to an older project, and whether its history survives it.',
    tests: ['test/move.test.mjs'],
  }),
  'core/gitmove.mjs': f('setup', 'What git makes of the move: every file the same at its new name as at its old one, and the line that commits it.', {
    rules: [r('Nothing moves where git would ignore a file, or treat its attributes, differently under the new name', 'if (!now.differ.length) return now.whole;'),
      r('The line it prints never adds a file git did not hold', 'const add = [...(all.length ?')],
    extend: 'Git is asked, never imitated: a new question goes in ask, in one batch for all files. test/move.test.mjs holds a row for each git state.',
    breaks: 'Whether a private file stays out of git after a move, and whether the printed commit line works.',
    tests: ['test/move.test.mjs'],
  }),
  'core/proof.mjs': f('engine', 'Whether a test or a file cited as proof is there on disk.', {
    rules: [r('Only a test or a file names one: anything else is taken as said', "const FILE_PROOF = new Set(['test', 'file', 'path']);")],
    extend: 'A new kind of proof that names a file goes in FILE_PROOF.',
    breaks: 'Which proofs the writer refuses, and which finished work a sign calls unproven.',
    tests: ['test/proof.test.mjs', 'test/watch.test.mjs'],
  }),
  'core/terminal.mjs': f('command', 'Asks for the passphrase in a terminal, showing nothing.', {
    rules: [r('Asked in a terminal only: no flag, variable or file answers instead', 'if (!process.stdin.isTTY || !process.stderr.isTTY) return null;')],
    extend: 'Keep it the only way in. Tests stand a terminal in front of it (test/tty.mjs).',
    breaks: 'How the owner approves anything.',
    tests: ['test/owner.test.mjs'],
  }),
  'modules/index.mjs': f('modules', 'The list of modules, in the order they are asked.', {
    rules: [r('Every module is listed, in name order', 'export default [foundation')],
    extend: 'One import and one name in the list, in name order.',
    breaks: 'A module that is not listed is not there at all.',
    tests: ['test/kit.test.mjs'],
  }),
  'modules/journey.mjs': f('modules', 'Ties work to the customer journey: stages, domains and capabilities.', {
    rules: [r('An id the released contract does not hold is refused', "const unknown = (what, id, where) => bad('unknown-space'")],
    extend: 'Change what a line may name in check, and what the console gets in view.',
    breaks: 'The order work is taken in, the Journey and People pages, and contract drafts.',
    tests: ['test/modules.test.mjs', 'test/engine.test.mjs'],
  }),
  'modules/knowledge.mjs': f('modules', 'Lessons and assumptions, each with the pattern it shows.', {
    rules: [r('Lessons are replaced, never rewritten', 'Object.assign(r, { superseded: true')],
    extend: 'A new kind of entry goes in TYPES and kinds, with a verb of its own.',
    breaks: 'What a brief tells the next agent, and the Lessons page.',
    tests: ['test/modules.test.mjs', 'test/brief.test.mjs', 'test/limits.test.mjs', 'test/lessons.test.mjs'],
  }),
  'modules/recheck.mjs': f('modules', 'Runs a task\'s own check command and keeps the answer as its claim.', {
    rules: [r('A rerun command cannot report work from inside itself', 'const outside = (verb)'), r('A stopped command takes its whole process group with it', 'if (group) process.kill(-child.pid')],
    extend: 'A change to done goes in extend.done; it runs before the lock is taken.',
    breaks: 'What runs on the machine. Treat a change here with care.',
    tests: ['test/modules.test.mjs', 'test/parts.test.mjs'],
  }),
  'modules/runs.mjs': f('modules', 'Jobs that run away from the session: where, until when, and how to collect.', {
    rules: [r('The collect command is never run: nothing here can start a process', "import { bare, nextId } from '../core/engine.mjs';")],
    extend: 'Add the field to the run line in check and commit, then to view.',
    breaks: 'The running card on Overview, the Timeline and the running list in go.',
    tests: ['test/modules.test.mjs'],
  }),
  'modules/sessions.mjs': f('modules', 'The handoff line, and go: the screens to restart from.', {
    rules: [r('go asks each module for its section and names none', 'm.go?.(st,')],
    extend: 'A module adds to go through its own go, step or stage hook; this file need not change.',
    breaks: 'The first screen every agent reads.',
    tests: ['test/modules.test.mjs', 'test/moves.test.mjs', 'test/flow.test.mjs'],
  }),
  'modules/watch.mjs': f('modules', 'Early warning: the signs of an agent in trouble, each under its own name.', {
    rules: [r('Each sign has one number, which a project may set', 'const numbers = (st) =>'), r('A sign never refuses anything: it is only said', "view: () => ({}),                  // each sign is in the view's attention list")],
    extend: 'A new sign is a name in NAMES, its number in SETTINGS and the rules file, and one function that returns it.',
    breaks: 'What go and the console say needs someone. Honest work should raise no sign.',
    tests: ['test/watch.test.mjs'],
  }),
  'modules/foundation.mjs': f('modules', 'The five things a project stands on: pitch, domain, journey, goals and stack, and the next small question.', {
    rules: [r('Only the owner makes a proposal theirs', 'now.signed = { who: l.who, ts: l.ts, line: l.id };'), r('What the owner signed stands while something else is proposed', 'if (r.part === l.part && !r.signed && !r.replaced) r.replaced = l.row;')],
    extend: 'One more thing a project stands on is one entry in FIVE: its question and what is typed with the answer, and from where it lives elsewhere.',
    breaks: 'What `ldgr foundation` prints, the lead\'s line about it in `go`, and the Pitch, Domain and Journey pages.',
    tests: ['test/foundation.test.mjs'],
  }),
  'modules/patterns.mjs': f('modules', 'Patterns: skills, teams, workers, tools and workflows, from core, plugins or the contract.', {
    rules: [r('A bad file is passed over by every reader', 'good[f.kind][f.name] = f.data'), r('A card with no steps takes its skill\'s', 'l.steps = [...used[0].steps]'),
      r('A team or workflow that is not there is refused on new lines only', 'if (replay || l.imported) return;')],
    extend: 'A field is one entry in SHAPES. A link to another file goes in LINKS. A way to say a step of a team goes in CALLS.',
    breaks: 'What a card takes from its skills, what `--team` prints, and whether a release is taken.',
    tests: ['test/patterns.test.mjs', 'test/plugins.test.mjs', 'test/skills.test.mjs', 'test/teams.test.mjs', 'test/extend.test.mjs'],
  }),
  'modules/tryout.mjs': f('modules', 'The dry run: a wave played with stand-in agents through the engine, in memory.', {
    rules: [r('Nothing is written and no card\'s command is run', 'apply(')],
    extend: 'A new thing to show is one more move in the play.',
    breaks: '`ldgr try`, and nothing else: it writes nothing.',
    tests: ['test/try.test.mjs'],
  }),
  'modules/sources.mjs': f('modules', 'Outside pages and documents, by address and content hash.', {
    rules: [r('One source is recorded once', "bad('duplicate-source'")],
    extend: 'Add the field in commit and view, then the flag on the source verb.',
    breaks: 'has-source, and the sources shown beside what is built on.',
    tests: ['test/modules.test.mjs', 'test/parts.test.mjs'],
  }),
  'modules/spend.mjs': f('modules', 'Money spent and money planned, against the guard and budgets.', {
    rules: [r('A plan that does not fit is refused', "fits('plan-over-guard'"), r('By default a cost over a limit warns and is still recorded', 'soft(rule, `${what}: ${usd(after(keep))}')],
    extend: 'A money figure the pages show is one entry in FIGURES. A new limit is a rule in rules or dayOne, raised from check.',
    breaks: 'Which work is offered, budgets on tasks and waves, and the Spend page.',
    tests: ['test/modules.test.mjs', 'test/setup.test.mjs'],
  }),
  'modules/standards.mjs': f('modules', 'Goals, approach, practices and what the project is built on.', {
    rules: [r('A wave does not start while goals or practices for it are missing', "bad('wave-not-ready'"), r('It cannot be switched off while it holds the lock or a waiting proposal', "return ['the project is locked"),
      r('The stage is worked out from the state each time; nothing stores it', 'export function stage(st) {'), r('A lock holds the rules, not the work', 'export const changesRules')],
    extend: 'Add the kind to kinds, judge it in check, keep it in commit, show it in view. A new condition on the stage goes in stage, a new kind a lock holds in changesRules.',
    breaks: 'Wave starts, the stage, briefs, go, and the Goals and Stack pages.',
    tests: ['test/standards.test.mjs', 'test/parts.test.mjs', 'test/pool.test.mjs', 'test/stage.test.mjs'],
  }),
  'core/view.mjs': f('server', 'Builds the one JSON view the console reads.', {
    rules: [r('It only reads: it loads the ledger and writes nothing', 'const { st, chain, config, contract } = load(project);'), r('A broken chain is reported, not thrown', 'The ledger does not replay')],
    extend: 'Add the field to the returned object, or return it from a module view hook. A count of tasks is one entry in COUNTS. Tests list the fields by name. Attention items are copied field by field, so a new one on an item is added there too.',
    breaks: 'Every console page, and the view command.',
    tests: ['test/kit.test.mjs', 'test/console-join.test.mjs'],
  }),
  'core/serve.mjs': f('server', 'The read-only server: the page, the state, change events and console files.', {
    rules: [r('GET and HEAD only', "send(req, res, 405, 'read only'"), r('This machine\'s Host only', 'this server answers only to localhost')],
    extend: 'A new address is one line in the request handler. Keep it read only.',
    breaks: 'The console, and who can read the ledger over the network.',
    tests: ['test/serve.test.mjs', 'test/console-app.test.mjs', 'test/dev.test.mjs'],
  }),
  'console/index.html': page('The frame of the page: sidebar, header, the view and the drawer.', 'Every page. app.js finds its parts by id.', {
    rules: [r('It loads only its own files', 'src="/console/app.js"')], extend: 'Add a fixed part here; anything that changes is drawn by app.js.', tests: ['test/console-app.test.mjs', 'test/serve.test.mjs'],
  }),
  'console/app.js': page('Fetches the view, listens for changes, handles clicks and repaints.', 'Loading, live updates, clicks, the drawer and Back.', {
    rules: [r('Markup is replaced only when it changed, so focus is kept', 'if (el.dataset.html === html) return false;')],
    extend: 'A new action is a name in ACTS and a data-act on the element.', tests: ['test/console-app.test.mjs', 'test/console.test.mjs'],
  }),
  'console/render.js': page('The page table, addresses, sidebar and header, as pure functions.', 'Which pages exist and where each address lands.', {
    rules: [r('A broken chain hides the work', 'if (broken(S)) return brokenPage(S);'), r('An unknown address lands on the overview', "Object.hasOwn(PAGES, id) ? id : 'overview'")],
    extend: 'A new page is one import and one row in PAGES. An address with a part after it needs its page in OPENS.',
  }),
  'console/lib.js': page('Helpers every page shares: escaping, time, money, links and cards.', 'Every page that imports it.', {
    rules: [r('Everything drawn can be escaped one way', 'export const E = (s)')],
    extend: 'Put anything two pages share here, not in a page.',
  }),
  'console/app.css': page('All the styling: colours, cards, tables, and the phone layout.', 'The look of every page, in light, dark and phone width.', {
    rules: [r('Colours are named once, for light and dark', ':root[data-theme=dark]')], extend: 'Use the named colours. Add the phone rule beside the wide one.', tests: ['test/console.test.mjs'],
  }),
  'console/pages/activity.js': page('The Activity page: every entry, newest first.', 'Activity, and the history marks in the task drawer.'),
  'console/pages/board.js': page('The Board page: tasks in lanes.', 'The Board page.'),
  'console/pages/decisions.js': page('The Decisions page, with assumptions below.', 'The Decisions page.'),
  'console/pages/drawer.js': page('The drawer for one task or one capability.', 'What every task link opens.'),
  'console/callmap.js': page('The whole system on one map, for How it works: the loop, its calls, and the lines that join it.', 'The map on the How it works page.', {
    extend: 'A call is one entry in STOPS and a stop in LINES. test/callmap.test.mjs types each one.', tests: ['test/callmap.test.mjs'],
  }),
  'console/pages/how.js': page('The How it works page: the four steps, told as one story.', 'The first page a new person sees. Its commands are run by tests.', {
    rules: [r('Every command in the story is run by test/commands.test.mjs', 'export const STEPS')], extend: 'Change STEPS. Keep each command one that runs.', tests: ['test/console.test.mjs', 'test/commands.test.mjs', 'test/flow.test.mjs'],
  }),
  'console/pages/journey.js': page('The Journey page, by phase or by people.', 'Both views of the Journey page.'),
  'console/pages/lessons.js': page('The Lessons page: why work failed and what was learned.', 'The Lessons page.'),
  'console/pages/overview.js': page('The Overview page: progress, what needs someone, what is next and what is running.', 'The page the console opens on.', { extend: 'A tile is one entry in TILES. Otherwise it is one function of the view that returns HTML. Use the helpers in console/lib.js; escape what comes from the ledger.', tests: [...PAGE_TESTS, 'test/console-signs.test.mjs'] }),
  'console/pages/pitch.js': page('The Pitch and Domain pages.', 'Both pages.'),
  'console/pages/rules.js': page('The Rules page, with the principles and approach.', 'The Rules page.'),
  'console/pages/spend.js': page('The Spend page: budget, waves, vendors, models, prices and tasks.', 'The Spend page.'),
  'console/pages/standards.js': page('The Goals and Stack pages.', 'Both pages, the approach on Rules, and the sources card on Decisions.'),
  'console/pages/timeline.js': page('The Timeline page: waves and runs over time, what is left and what is typical.', 'The Timeline page.'),
  'console/pages/waves.js': page('The list view of the Timeline.', 'The Timeline seen as a list.'),
};

// ---------- I want to add... ----------

const s = (file, say, holds) => ({ file, say, holds });
const made = (file, say) => ({ file, say, isNew: true });
/** One step over several files, or over every module that offers a hook (worked out from the modules). */
const each = (files, say) => ({ files, say });
const hooked = (hook, say) => ({ hook, say });
const MAP_STEP = s('dev/words.mjs', 'Name the new file here: its layer, job, how to extend it and what breaks.');

const recipes = [
  { id: 'command', title: 'A command', intro: 'A command that writes a new kind of line. One that only reads is a case in the switch in bin/ldgr.mjs, with a line in READERS. One that belongs to a module goes in its verbs.',
    test: { file: 'test/flow.test.mjs', say: 'In a new test/<name>.test.mjs, or beside the flow tests: run the command, read the line it wrote, and check one refusal.' },
    steps: [
      s('core/engine.mjs', 'Add the line kind.', 'export const CORE_KINDS'),
      s('core/engine.mjs', 'Add its case in check: what refuses it.', 'export function check(st, l'),
      s('core/engine.mjs', 'Add its case in commit: what it changes.', 'function commit(st, l)'),
      s('bin/ldgr.mjs', 'Add it to LINES: usage, flags, id and line.', 'const LINES = {'),
      s('bin/ldgr.mjs', 'If its id has a new key, add it to the list that names what was recorded.', 'const aboutOf = (l) => l.aim'),
      s('core/flow.mjs', 'Give it a place in FLOW, under more. A test keeps the short help under ten commands.', 'export const FLOW'),
      s('core/flow.mjs', 'Say what comes next, if anything does.', 'export function nextAfter'),
      s('docs/commands.md', 'Add its row and raise the count at the top. A test reads both.', 'There are '),
    ] },
  { id: 'module', title: 'A module', intro: 'An optional part with its own lines, rules and commands. The core asks it through hooks and does not name it.',
    test: { file: 'test/modules.test.mjs', say: 'Switch it on in a new project, write its line, refuse a bad one, switch it off and check the ledger still replays.' },
    steps: [
      made('modules/<id>.mjs', 'One object: id, kinds, init, check, commit, then only the hooks it needs. Say in on which setup answers switch it on.'),
      s('modules/index.mjs', 'Import it and list it, in name order.', 'export default [foundation'),
      s('core/flow.mjs', 'Give each of its commands a place in FLOW.', 'export const FLOW'),
      s('docs/commands.md', 'Add a row for each command, the module row, and raise the count.', 'There are '),
      s('examples/fixit/make-ledger.mjs', 'Switch it on in the example and write a line of it, then run this script with --fresh. A test wants every module on there.', "modules: ['foundation'"),
      s('console/render.js', 'Give it a name in MODULE_TITLES.', 'const MODULE_TITLES'),
      s('test/setup.test.mjs', 'If setup answers switch it on, add it to the lists of which answers give which modules.', 'const ALL = ['),
      s('test/console-fixture.mjs', 'List it in ALL, with sample data if it has a view.', 'export const ALL'),
      MAP_STEP,
    ] },
  { id: 'page', title: 'A page', intro: 'A console page is one function of the view.',
    test: { file: 'test/console.test.mjs', say: 'Draw it for every variant, and add it to the page lists in "goals lead Value". Both fail until the page is there.' },
    steps: [
      made('console/pages/<name>.js', 'Export a function of the view that returns HTML.'),
      s('console/render.js', 'Import it and add a row to PAGES: title, group, and module if it needs one.', 'export const PAGES'),
      s('test/console.test.mjs', 'Use only the tags the markup check allows, or add the new one there.', 'const TAGS = new Set('),
      s('console/app.css', 'Only if it needs styling of its own. Use the named colours.', '/* how it works */'),
      MAP_STEP,
    ] },
  { id: 'view-field', title: 'A view field', intro: 'A new value the console can show. A module field comes from its view, task or wave hook instead of core/view.mjs.',
    test: { file: 'test/kit.test.mjs', say: 'Add the name to "the view keeps the shape the console codes against". It fails until the view has it.' },
    steps: [
      s('test/console.test.mjs', 'Add the name to KEYS, in the order the view gives it.', 'const KEYS = {'),
      s('test/console-fixture.mjs', 'Put a sample value in the fixture.', 'function full(now)'),
      s('core/view.mjs', 'Return the field.', 'export function view(project'),
      s('console/lib.js', 'Read it in the page under console/pages that shows it; put a helper here if two pages do.', 'export const mod = (S, id)'),
    ] },
  { id: 'line-field', title: 'A field on a line', intro: 'A new value stored with a kind of line. Old ledgers must still replay, so the field has to be optional.',
    test: { file: 'test/limits.test.mjs', say: 'Write the line with the field and read it back; refuse a bad value; write one without it.' },
    steps: [
      s('core/engine.mjs', 'For text, say how long it may be. A field not listed gets the general limit.', 'const FORM = {'),
      s('core/engine.mjs', 'In check, refuse a bad value.', 'export function check(st, l'),
      s('core/engine.mjs', 'In commit, keep it in the state.', 'function commit(st, l)'),
      s('bin/ldgr.mjs', 'Add the flag to the verb in LINES. For a module flag use its extend instead.', 'const LINES = {'),
      s('core/engine.mjs', 'If agents should read it, add it to the brief.', 'export function brief(st, id, asked'),
      s('core/view.mjs', 'If the console should show it, follow "A view field".', 'function taskViews(st, now, read)'),
    ] },
  { id: 'fixed-words', title: 'A field with fixed words', intro: 'A value that must be one of a few words. SEVERITIES is the pattern, and BLOCK_TYPES one a project may add to. Old lines lack it, so it stays optional.',
    test: { file: 'test/engine.test.mjs', say: 'In a new test/<name>.test.mjs: each word is kept and shown, a wrong word is refused with the list, a line without one works.' },
    steps: [
      s('core/engine.mjs', 'List the words here, once, and export the list. Every other step reads it.', 'export const SEVERITIES'),
      s('core/engine.mjs', 'Refuse a wrong word in check (shown: the block case), with the list in the fix. Only when not replaying.', "if (!(t?.status === 'failed' && t.unexplained === 0) && !(t?.status === 'open' && st.on.some((m) => m.asks?.(st, t, l)))) moveFrom('in_progress');"),
      s('core/engine.mjs', 'Name that rule as always enforced. SEVERITIES only warns: for that, use soft and WARN_RULES.', 'export const DAY_ONE'),
      s('template/contract-v1.0/rules/ledger.yaml', 'List the same rule name: a test holds the two lists equal.', 'day_one:'),
      s('core/engine.mjs', 'Keep the word on the task in commit, or nothing can show it.', 't.blockedBy = l.text;'),
      s('bin/ldgr.mjs', 'Add the flag to the verb, with the words in its usage, so it can be typed.', "block: { usage: `block <id>"),
      s('core/flow.mjs', 'Put the flag in the command agents are shown, or they will not type it.', 'const ask = (st, id) =>'),
      s('core/engine.mjs', 'Print the word in the brief, so the next agent reads it.', "if (t.status === 'blocked') out.push("),
      s('core/view.mjs', 'Give the console the word, on the task.', 'validator: t.validator, priority: t.priority'),
      s('console/pages/drawer.js', 'Show the word on the task.', 'export function taskDrawer'),
      each(['test/kit.test.mjs', 'test/console.test.mjs', 'test/console-fixture.mjs'], 'Add the name to the task shape these hold, and a sample value.'),
      s('docs/commands.md', 'Show the flag where the verb is listed. A test runs what is documented.', '| `ldgr block '),
    ] },
  { id: 'attention-value', title: 'A value on an attention item', intro: 'A new value on each thing that needs someone, beside its type. Items are built in the engine and modules, copied by the view, then drawn.',
    test: { file: 'test/kit.test.mjs', say: "Add the name to the item shape, 'type tone why href id'. It fails until core/view.mjs passes the value on." },
    steps: [
      s('core/engine.mjs', 'The helper every core item is built with takes the value.', 'const item = (type, tone, why, href, id)'),
      s('core/engine.mjs', 'Give the value in each of the six core lines that start here.', "...tasks.filter((t) => t.status === 'blocked' && !answered(st, t))"),
      s('core/engine.mjs', 'Give module items a default, so one that sets none still has a value.', ".map((a) => ({ id: '', type: 'Untyped', ...a }))"),
      hooked('attention', 'Set the value on the items each of these modules returns.'),
      s('core/view.mjs', 'The view adds items of its own (broken chain, altered contract). Give them the value.', 'const wants = ['),
      s('core/view.mjs', 'The view copies items field by field: name the value, or the console never gets it.', 'attention: wants.map('),
      s('console/pages/overview.js', 'Draw it under Needs you or Agents.', 'function wants(S, a)'),
      s('console/lib.js', 'Only if it changes what is counted: the header and the card both count here.', 'export const needing'),
      s('modules/sessions.mjs', 'If agents should see it, list it in go, under what needs the owner or what is stuck.', 'const stops = all.filter('),
      s('test/console-fixture.mjs', 'Give the sample items a value.', '    attention: ['),
    ] },
  { id: 'rule', title: 'A rule', intro: 'Most rules start by warning and are enforced only once a decision cites the warnings. A module rule is listed in the module rules or dayOne instead.',
    test: { file: 'test/engine.test.mjs', say: 'Break the rule and expect the warning (or the refusal for a day-one rule), with its fix; then keep it and expect neither.' },
    steps: [
      s('core/engine.mjs', 'Warn first: add the name to WARN_RULES.', 'export const WARN_RULES'),
      s('core/engine.mjs', 'Or always enforce: add it to DAY_ONE.', 'export const DAY_ONE'),
      s('core/engine.mjs', 'Raise it in check: soft warns, bad refuses. Give the fix.', 'export function check(st, l'),
      s('template/contract-v1.0/rules/ledger.yaml', 'A day-one rule is listed here too: a test holds the two lists equal.', 'day_one:'),
    ] },
];

export default { summary, layers, arrows, passes, path, hooks, links, files, recipes };
