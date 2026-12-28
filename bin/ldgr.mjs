#!/usr/bin/env node
// ldgr: the one command. It reads a project's ledger and is the only writer of it. Modules that are on add verbs and flags.
//   ldgr <verb> [...] [--project <dir>]     the project defaults to the nearest folder at or above this one holding .ledger/
import { createInterface } from 'node:readline/promises';
import { READY_AFTER, brief, ready, readyToEnforce, Violation } from '../core/engine.mjs';
import { MODULES, Refused, append, findProject, load, openProject, pinHead, readConfig, reconfigure, release, verify, versions } from '../core/store.mjs';
import { view } from '../core/view.mjs';
import { serve } from '../core/serve.mjs';
import { RUN, claudeOn } from '../core/agents.mjs';
import { VERSION } from '../core/assets.mjs';
import { FLOW, SHORT, few, nextAfter, nextFor, shortOf } from '../core/flow.mjs';
import { QUESTIONS, Unanswered, draft, init, setModule, upgrade } from '../core/setup.mjs';

const BOOLEAN = new Set(['--yes', '--dry-run', '--adopt', '--help', '--dev']);

// Text in the ledger is printed to a terminal: control characters in it must not move the cursor or recolour what follows.
const clean = (s) => String(s).replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '');
for (const stream of ['log', 'error']) {
  const print = console[stream].bind(console);
  console[stream] = (...args) => print(...args.map((a) => (typeof a === 'string' ? clean(a) : a)));
}
const usage = (message, fix) => { throw new Unanswered(message, fix); };

function parse(argv) {
  const given = new Map();
  const words = [];
  // `cut` is the first word that follows a flag and its value: the rest of a value typed without quotes, or the sentence coming last.
  let last = null, cut = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') { words.push(...argv.slice(i + 1)); break; }
    if (a === '-h') { given.set('--help', [true]); continue; }
    if (!a.startsWith('--') || a.length < 3) {
      // A tool's name is one value, so one bare word straight after it is the rest of the name; a sentence there comes in quotes.
      if (last?.name === '--pick' && i === last.end + 1 && !/\s/.test(a)) usage(`"${a}" is outside the sentence, and outside --pick ${last.value}`, `put quotes round a value of several words: --pick "${last.value} ${a}"`);
      cut ??= last && { ...last, word: a, at: words.length }; words.push(a); continue;
    }
    const eq = a.indexOf('=');
    const name = eq > 0 ? a.slice(0, eq) : a;
    let value = eq > 0 ? a.slice(eq + 1) : true;
    if (value === true && !BOOLEAN.has(name)) {
      value = argv[++i];
      if (value === undefined || value.startsWith('--')) usage(`${name} needs a value`);
    }
    given.set(name, [...(given.get(name) ?? []), value]);
    if (value !== true) last = { name, value, end: i };
  }
  const flag = (name) => given.get(name) ?? [];
  flag.one = (name) => flag(name).at(-1);
  flag.list = (name) => flag(name).flatMap((v) => String(v).split(',')).map((v) => v.trim()).filter(Boolean);
  flag.names = () => [...given.keys()];
  return { flag, words, cut };
}

const evidenceOf = (flag) => flag('--evidence').map((x) => {
  const at = x.indexOf(':');
  const type = x.slice(0, Math.max(at, 0)).trim();
  const ref = x.slice(at + 1).trim();
  if (at < 0 || !type || !ref) usage(`evidence "${x}" is not type:ref`, 'for example --evidence test:login.test.js');
  return { type, ref };
});

const some = (list) => (list.length ? list : undefined);
const whoIs = (flag) => flag.one('--who') ?? (process.env.LDGR_WHO || 'agent');
/** The task a command is about. Words where the id should be mean it was left out, or run into the sentence. */
const needId = (id, verb) => (id && !/\s/.test(id) ? id : usage(`which task? ${verb} names one first`, `ldgr ${verb} ${/^[TB]\d+\b/.exec(id ?? '')?.[0] ?? '<id>'} ${['note', 'block', 'drop'].includes(verb) ? '"..."' : '...'}`));
const OWN_ID = /^[A-Za-z]{1,2}\d+$/;

/** The core's writing verbs: each makes one line, which the writer checks, chains and warns on. */
const LINES = {
  wave: { usage: 'wave [W1] --title "..." --goal "..." [--skill name]', flags: ['--title', '--goal', '--skill'], id: OWN_ID,
    line: ({ id, who, text, flag }) => { const title = flag.one('--title') ?? text; return { kind: 'wave', who, wave: id, title, goal: flag.one('--goal'), text: title, skills: some(flag('--skill')) }; } },
  task: { usage: 'task [T1] "title" --accept "..." [--step "..."] [--why "..."] [--wave W1] [--needs T1] [--validator "cmd"] [--severity s --blast b --evidence type:ref] [--from I1] [--skill name]',
    flags: ['--title', '--why', '--accept', '--acceptance', '--step', '--wave', '--needs', '--validator', '--severity', '--blast', '--from', '--skill'], id: OWN_ID,
    line: ({ id, who, text, ev, flag }) => { const title = flag.one('--title') ?? text; return { kind: 'task', who, task: id, title, text: title, why: flag.one('--why'),
      acceptance: [...flag('--accept'), ...flag('--acceptance')], steps: some(flag('--step')), wave: flag.one('--wave'), needs: some(flag.list('--needs')), validator: flag.one('--validator'),
      severity: flag.one('--severity'), blast: flag.one('--blast'), from: flag.one('--from'), skills: some(flag('--skill')), evidence: some(ev) }; } },
  start: { usage: 'start <id>', line: ({ id, who, text }) => ({ kind: 'start', who, task: needId(id, 'start'), text: text || `${id} started` }) },
  step: { usage: 'step <id> <number>', line: ({ id, who, text }) => {
    needId(id, 'step');
    if (!/^\d+$/.test(text)) usage('which step? give its number', `ldgr step ${id} 1`);
    return { kind: 'step', who, task: id, step: Number(text), text: `${id} step ${text}` };
  } },
  note: { usage: 'note <id> "what you learned"', line: ({ id, who, text }) => ({ kind: 'note', who, task: needId(id, 'note'), text }) },
  done: { usage: 'done <id> --evidence type:ref', line: ({ id, who, ev, text }) => ({ kind: 'done', who, task: needId(id, 'done'), text: text || `${id} completed`, evidence: ev }) },
  block: { usage: 'block <id> "the exact question or missing thing"', line: ({ id, who, text }) => ({ kind: 'block', who, task: needId(id, 'block'), text }) },
  drop: { usage: 'drop <id> "why"', line: ({ id, who, text }) => ({ kind: 'drop', who, task: needId(id, 'drop'), text }) },
  verdict: { usage: 'verdict <id> --result pass|fail --evidence type:ref [--failed <criterion number or practice id>]', flags: ['--result', '--failed'],
    line: ({ id, who, ev, flag, st, text }) => {
      needId(id, 'verdict');
      const result = flag.one('--result');
      const t = st.tasks[id];
      const criteria = t ? (t.acceptance.length ? t.acceptance : [t.title]) : [];
      // A number is a criterion; anything else names what was broken, and the engine says whether the task was held to it.
      const named = flag.list('--failed'), failed = named.filter((x) => /^\d+$/.test(x)).map(Number);
      if (failed.some((n) => n < 1 || n > criteria.length)) usage(`--failed names a criterion by number, 1 to ${criteria.length}`);
      return { kind: 'verdict', who, task: id, result, text: text || `${id} ${result}`, evidence: ev, broke: some(named.filter((x) => !/^\d+$/.test(x))),
        criteria: criteria.map((criterion, i) => ({ criterion, result: failed.length ? (failed.includes(i + 1) ? 'fail' : 'pass') : result })) };
    } },
  postmortem: { usage: 'postmortem <id> --cause <cause> --resolution fixed|retry|pooled|dropped --evidence type:ref "why"', flags: ['--cause', '--resolution'],
    line: ({ id, who, ev, text, flag }) => ({ kind: 'postmortem', who, task: needId(id, 'postmortem'), cause: flag.one('--cause'), resolution: flag.one('--resolution'), text, evidence: ev }) },
  opportunity: { usage: 'opportunity [I1] --cause <cause> --from <line id> "what could be better"', flags: ['--cause', '--from', '--area'], id: OWN_ID,
    line: ({ id, who, text, flag }) => ({ kind: 'opportunity', who, opp: id, cause: flag.one('--cause'), from: flag.list('--from'), area: flag.one('--area'), text }) },
  ceremony: { usage: 'ceremony [C1] --closes W1 [--retires I1] [--pattern cause=I1,I2] "what was learned"', flags: ['--closes', '--retires', '--pattern'], id: OWN_ID,
    line: ({ id, who, text, flag }) => ({ kind: 'ceremony', who, ceremony: id, closes: flag.list('--closes'), retires: some(flag.list('--retires')), text: text || `closed ${flag.list('--closes').join(', ') || 'nothing'}`,
      patterns: some(flag('--pattern').map((p) => { const [cause, ids = ''] = p.split('='); const opportunities = ids.split(',').filter(Boolean); return { cause, opportunities, count: opportunities.length }; })) }) },
  decision: { usage: 'decision [D1] "what was decided" --evidence type:ref [--rule r --mode warn|enforce] [--supersedes D1] [--for L3]', flags: ['--rule', '--mode', '--for', '--supersedes'], id: OWN_ID,
    line: ({ id, who, ev, text, flag }) => ({ kind: 'decision', who, decision: id, text, evidence: ev, rule: flag.one('--rule'), mode: flag.one('--mode'), for: flag.one('--for'), supersedes: some(flag.list('--supersedes')) }) },
  focus: { usage: 'focus --order <id> [--order <id>] --evidence type:ref "why it comes first now"', flags: ['--order'], id: null,
    line: ({ who, ev, text, flag }) => ({ kind: 'focus', who, order: flag.list('--order'), text, evidence: ev }) },
  exception: { usage: 'exception <id> --rule <rule> --evidence type:ref "why"', flags: ['--rule'],
    line: ({ id, who, ev, text, flag }) => ({ kind: 'exception', who, task: needId(id, 'exception'), rule: flag.one('--rule'), text, evidence: ev }) },
};
const ALIASES = { add: 'task', readme: 'rules' };
const own = (o, key) => (o && key !== undefined && Object.hasOwn(o, key) ? o[key] : undefined);

const READERS = [
  'init [--project <dir>] [--yes | --answers <file>] [--dry-run]    set a project up', 'module [on|off <id>]', 'claude on    add the Claude Code skill and guard',
  'upgrade [--project <dir>]    put this version of the tool in the project',
  'ready    next tasks, in order',
  'brief <id>    everything to start one task', 'check    the ledger replays and the released contract is intact', 'pin-head [--adopt]    repair the head pin',
  'serve [--port 18766]    the console on 127.0.0.1', 'view    the console\'s data as JSON', 'rules    the released rules as text',
  'draft    open an unreleased contract version to change', 'versions | verify | release [v1.1] --by <who>    the contract',
  'add ...    the same as task',
];

/** Every command this project has, by its first word. */
function commands(config) {
  const on = MODULES.filter((m) => config?.modules.includes(m.id));
  const extra = (verb) => on.map((m) => own(m.extend, verb)?.usage).filter(Boolean).map((u) => ` ${u}`).join('');
  return new Map([...READERS.map((r) => [r.split(' ')[0], r]), ...Object.entries(LINES).map(([v, d]) => [v, `${d.usage}${extra(v)}`]),
    ...on.flatMap((m) => Object.entries(m.verbs ?? {}).map(([v, d]) => [v, d.usage]))]);
}

/** The few commands an agent needs, in the order of the flow; `all` lists every one. */
function help(config, all) {
  const known = commands(config);
  if (all) {
    const placed = new Set(FLOW.flatMap((f) => [...f.verbs, ...f.more]));
    const groups = [...FLOW.map((f) => [`${f.head}: ${f.say}`, [...f.verbs, ...f.more]]), ['Others', [...known.keys()].filter((v) => !placed.has(v))]];
    console.log('usage: ldgr <verb> [...] [--project <dir>] [--who <name>]');
    for (const [head, verbs] of groups) {
      const lines = verbs.filter((v) => known.has(v)).map((v) => `  ${known.get(v)}`);
      if (lines.length) console.log(['', head, ...lines].join('\n'));
    }
  } else {
    console.log('LDGR: Learn, Do, Grade, Repeat');
    for (const f of few((v) => known.has(v))) console.log(['', `${f.head}: ${f.say}`, ...f.verbs.map((v) => { const [type, why] = shortOf(v); return `  ${type}${' '.repeat(Math.max(2, 68 - type.length))}${why}`; })].join('\n'));
    console.log('\nEvery other command still works: ldgr help all');
  }
  console.log(`\nLDGR ${VERSION}. In a project, ldgr is short for: ${RUN}`);
  if (!config) console.log('Modules add more verbs; run help inside a project to see its own.');
}

/** How one command is typed: the short form when it is one of the few, so a wrong guess is put right in one line. */
const rightForm = (verb) => { const form = own(SHORT, verb)?.[0] ?? commands({ modules: MODULES.map((m) => m.id) }).get(verb); return form ? `ldgr ${form}` : 'ldgr help shows the few you need'; };

/** A flag nothing reads is a typo or a module that is off: say which. */
function onlyFlags(flag, allowed, verb) {
  for (const name of flag.names()) {
    if (allowed.includes(name) || ['--project', '--who'].includes(name)) continue;
    const m = MODULES.find((x) => own(x.extend, verb)?.flags?.includes(name));
    usage(m ? `${name} belongs to the ${m.id} module, which is off` : `${verb} does not take ${name}`, m ? `ldgr module on ${m.id}` : rightForm(verb));
  }
}

const refusal = (why, fix) => { console.log(`refused: ${why}${fix ? `\n  fix: ${fix}` : ''}`); return 1; };

/** The state, or the reason there is none. */
function replayed(project) {
  const l = load(project);
  if (!l.chain.ok) throw new Refused(l.chain.error, l.chain.fix);
  return l;
}

async function writeLine(project, config, verb, def, extensions, { flag, words, cut }, moduleVerb) {
  const flags = [...(def.flags ?? []), '--who', ...(moduleVerb ? [] : ['--evidence', ...extensions.flatMap((e) => e.flags)])];
  onlyFlags(flag, flags, verb);
  const who = whoIs(flag);
  const pattern = def.id === undefined ? (moduleVerb ? null : /./) : def.id;
  const hasId = pattern && words.length > 0 && pattern.test(words[0]);
  const id = hasId ? words[0] : undefined;
  // A sentence in two pieces, one before the flags and one after a flag's value, is a value that lost its quotes: never guessed at.
  if (cut && cut.at > (hasId ? 1 : 0)) usage(`"${cut.word}" is outside the sentence, and outside ${cut.name} ${cut.value}`, `put quotes round a value of several words: ${cut.name} "${cut.value} ${cut.word}"`);
  const text = words.slice(hasId ? 1 : 0).join(' ');
  const ev = moduleVerb ? [] : evidenceOf(flag);

  // Anything slow (running a rerun command) happens before the lock is taken.
  let extra = {};
  if (extensions.some((e) => e.prepare)) {
    const { st } = replayed(project);
    for (const e of extensions) if (e.prepare) Object.assign(extra, await e.prepare({ project, st, config, id, flag, ev }));
  }
  const r = append(project, (st) => {
    const args = { id, who, text, ev, flag, st, config };
    const line = def.line(args);
    for (const e of extensions) Object.assign(line, e.line?.(args));
    return { ...line, ...extra };
  }, { who });
  if (!r.ok) return refusal(r.why, r.fix);
  const l = r.lines[0];
  const about = l.aim ?? l.practice ?? l.run ?? l.plan ?? l.lesson ?? l.assumption ?? l.decision ?? l.ceremony ?? l.opp ?? l.task ?? l.wave;
  console.log(`${about ? `${about} ` : ''}${l.kind === 'aim' ? 'goal' : l.kind} recorded (${r.ids.join(', ')})`);
  for (const w of r.warnings) console.log(`warned: ${w.rule} (${w.text}; fix: ${w.fix})`);
  const next = nextAfter(r.st, l);
  if (next) console.log(`next: ${next}`);
  return 0;
}

function rulesText(c) {
  const r = c?.rules.ledger;
  if (!r) return 'no released contract holds the rules (ldgr release)';
  const title = (k) => k.replace(/_/g, ' ').replace(/^./, (x) => x.toUpperCase());
  const flat = (x) => (Array.isArray(x) ? x.join(', ') : x && typeof x === 'object' ? Object.entries(x).map(([a, b]) => `${a}: ${flat(b)}`).join('; ') : String(x));
  const body = (v) => (Array.isArray(v) ? v.map((x) => `- ${flat(x)}`) : v && typeof v === 'object' ? Object.entries(v).map(([k, x]) => `- ${title(k)}: ${flat(x)}`) : [String(v)]);
  return [`The ledger's rules (contract ${c.version})`, '', r.purpose ?? '', '', ...Object.entries(r).filter(([k]) => k !== 'purpose').flatMap(([k, v]) => [title(k), ...body(v), ''])].join('\n');
}

async function runInit(flag) {
  onlyFlags(flag, ['--yes', '--dry-run', '--answers', ...QUESTIONS.map((q) => `--${q.id}`)], 'init');
  const flags = {};
  for (const q of QUESTIONS) if (flag(`--${q.id}`).length) flags[q.id] = flag(`--${q.id}`).join(',');
  const tty = Boolean(process.stdin.isTTY);
  let rl = null;
  let ask = null;
  if (tty && !flag.one('--yes') && !flag.one('--answers')) {
    rl = createInterface({ input: process.stdin, output: process.stdout });
    // Lines are queued, so answers pasted all at once are not lost between questions.
    const lines = rl[Symbol.asyncIterator]();
    ask = async (q) => {
      process.stdout.write(clean(q));
      const { value, done } = await lines.next();
      if (done) throw new Unanswered('input ended before the questions were answered', 'nothing was written');
      return value;
    };
  }
  try {
    await init({ dir: flag.one('--project'), flags, answersFile: flag.one('--answers'), yes: Boolean(flag.one('--yes')), dryRun: Boolean(flag.one('--dry-run')), tty, ask });
    return 0;
  } finally {
    rl?.close();
  }
}

async function main(argv) {
  const { flag, words: all, cut: found } = parse(argv);
  // Agents run `node .ledger/ldgr.mjs` and often type `ldgr` after it as well.
  const typed = all.length;
  if (all[0] === 'ldgr') all.shift();
  const [first, ...words] = all;
  const cut = found && { ...found, at: found.at - (typed - words.length) };
  const cmd = own(ALIASES, first) ?? first;
  const at = flag.one('--project');
  if (!cmd || cmd === 'help' || flag.one('--help')) {
    let config = null;
    try { config = readConfig(at ? openProject(at) : findProject()); } catch { /* general help */ }
    help(config, cmd === 'help' && words[0] === 'all');
    return 0;
  }
  if (cmd === 'init') {
    if (words.length) usage(`init takes no "${words[0]}"`, 'name the folder with --project <dir>');
    return runInit(flag);
  }

  const project = at ? openProject(at) : findProject();
  const config = readConfig(project);
  if (own(LINES, cmd)) {
    const extensions = MODULES.filter((m) => config.modules.includes(m.id)).map((m) => own(m.extend, cmd)).filter(Boolean);
    return writeLine(project, config, cmd, LINES[cmd], extensions, { flag, words, cut });
  }
  const owner = MODULES.find((m) => own(m.verbs, cmd));
  if (owner) {
    if (!config.modules.includes(owner.id)) usage(`${cmd} belongs to the ${owner.id} module, which is off`, `ldgr module on ${owner.id}`);
    const def = owner.verbs[cmd];
    if (def.line) return writeLine(project, config, cmd, def, [], { flag, words, cut }, true);
    onlyFlags(flag, [...(def.flags ?? []), '--who'], cmd);
    const { st, contract } = replayed(project);
    const who = whoIs(flag);
    return def.run({ project, args: words, flag, st, config, contract, who, append, evidence: evidenceOf(flag), reconfigure: (fn) => reconfigure(project, fn, { who }) });
  }

  switch (cmd) {
    case 'module': {
      onlyFlags(flag, ['--budget', '--who'], cmd);
      const [state, id] = words;
      if (!state || state === 'list') {
        for (const m of MODULES) console.log(`${config.modules.includes(m.id) ? 'on ' : 'off'}  ${m.id}`);
        return 0;
      }
      if (!['on', 'off'].includes(state) || !id) usage('say which: ldgr module on|off <id>');
      for (const line of setModule(project, state, id, { budget: flag.one('--budget'), who: whoIs(flag) })) console.log(line);
      return 0;
    }
    case 'claude':
      onlyFlags(flag, ['--who'], cmd);
      if (words[0] !== 'on') usage('say: ldgr claude on');
      for (const line of claudeOn(project)) console.log(line);
      return 0;
    case 'upgrade':
      onlyFlags(flag, [], cmd);
      for (const line of upgrade(project)) console.log(line);
      return 0;
    case 'draft':
      onlyFlags(flag, [], cmd);
      for (const line of draft(project)) console.log(line);
      return 0;
    case 'check': {
      onlyFlags(flag, [], cmd);
      const { st, chain } = replayed(project);
      const altered = verify(project, st.releases);
      for (const p of altered) refusal(`${p} (a released version is never edited; make the change in a new version)`);
      if (altered.length) return 1;
      console.log(`ledger replays: ${chain.lines} lines, ${Object.keys(st.tasks).length} tasks, ${st.warnings.length} warnings; head pin holds; contract intact`);
      return 0;
    }
    case 'pin-head':
      onlyFlags(flag, ['--adopt'], cmd);
      console.log(pinHead(project, { adopt: Boolean(flag.one('--adopt')) }));
      return 0;
    case 'ready': {
      onlyFlags(flag, [], cmd);
      const { st } = replayed(project);
      const list = ready(st);
      for (const t of list) console.log(`${t.task}  ${t.capability ?? '-'}  ${t.title}`);
      if (!list.length) console.log('nothing is ready');
      const due = readyToEnforce(st);
      if (due.length) console.log(`rules ready to enforce: ${due.map((r) => `${r.rule} (${r.runs} runs)`).join(', ')}`);
      for (const { rule } of due) {
        // The command that enforces it, citing one warning from each of the first tasks that raised it.
        const from = new Map();
        for (const w of st.warnings) if (w.rule === rule && !from.has(w.task ?? w.about)) from.set(w.task ?? w.about, w.id);
        console.log(`  ldgr decision "why it must hold" --rule ${rule} --mode enforce ${[...from.values()].slice(0, READY_AFTER).map((id) => `--evidence line:${id}`).join(' ')}`);
      }
      return 0;
    }
    case 'brief': {
      onlyFlags(flag, [], cmd);
      if (!words[0]) usage('which task?', 'ldgr brief <id>');
      const { st } = replayed(project);
      console.log(brief(st, words[0]));
      const next = nextFor(st, words[0], flag.one('--who') ?? process.env.LDGR_WHO);
      if (next) console.log(`\nnext: ${next}`);
      return 0;
    }
    case 'view':
      onlyFlags(flag, [], cmd);
      console.log(JSON.stringify(view(project), null, 1));
      return 0;
    case 'rules':
      onlyFlags(flag, [], cmd);
      console.log(rulesText(load(project).contract));
      return 0;
    case 'serve': {
      onlyFlags(flag, ['--port', '--dev'], cmd);      // --dev is for working on LDGR, so no help lists it
      const port = Number(flag.one('--port') ?? config.port ?? 18766);
      if (!Number.isInteger(port) || port < 0 || port > 65535) usage('--port is a number from 0 to 65535');
      await serve(project, { port, dev: Boolean(flag.one('--dev')) });
      return 0;
    }
    case 'versions':
      for (const v of versions(project)) console.log(`${v.name}  ${v.release ? `released ${v.release.released_on} by ${v.release.released_by}` : 'not released'}`);
      return 0;
    case 'verify': {
      const { st, chain } = load(project);
      const problems = verify(project, chain.ok ? st.releases : null);
      for (const p of problems) refusal(`${p} (a released version is never edited; make the change in a new version)`);
      if (!problems.length) console.log(`contract intact: ${versions(project).filter((v) => v.release).map((v) => v.name).join(', ') || 'nothing released yet'}`);
      return problems.length ? 1 : 0;
    }
    case 'release': {
      onlyFlags(flag, ['--by', '--open'], cmd);
      const r = release(project, words[0], { by: flag.one('--by'), open: flag('--open') });
      console.log(r.adopted ? `recorded the release of ${r.name} in the ledger: ${r.files} files` : `released ${r.name}: ${r.files} files fingerprinted and locked`);
      return 0;
    }
    default:
      return usage(`unknown verb "${cmd}"`, 'ldgr help shows the few you need');
  }
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (e) {
  // Every failure ends in a plain sentence; set LDGR_DEBUG=1 for the trace of one that was not expected.
  if (e instanceof Refused || e instanceof Violation) {
    refusal(e.rule && !(e instanceof Refused) ? `${e.rule}: ${e.message}` : e.message, e.fix);
    process.exitCode = e instanceof Unanswered ? 2 : 1;
  } else {
    if (e?.syscall) refusal(`cannot ${e.syscall} ${e.path ?? ''}: ${e.code}`, 'check that the folder and its files can be written and that the disk has room');
    else refusal(`unexpected error: ${e?.message ?? e}`, 'set LDGR_DEBUG=1 to see where it happened');
    if (process.env.LDGR_DEBUG) console.error(String(e?.stack));
    process.exitCode = 1;
  }
}
