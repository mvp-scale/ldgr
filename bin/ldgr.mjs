#!/usr/bin/env node
// ldgr: the one command. It reads a project's ledger and is the only writer of it. Modules that are on add verbs and flags.
//   ldgr <verb> [...] [--project <dir>]     the project defaults to the nearest folder at or above this one holding .ledger/
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { ANSWERED, BLOCK_TYPES, PRICES, blockTypes, prices, brief, ready, readyToEnforce, toNumber, answered, Violation, checkRows } from '../core/engine.mjs';
import { MODULES, NeedsOwner, Refused, append, contract as releasedContract, findProject, folderOf, load, openProject, ownRules, pinHead, readConfig, readSound, reconfigure, release, shellQuote, signWith, tools, verify, versions } from '../core/store.mjs';
import { METHODS, fingerprintOf, methodOf } from '../core/owner.mjs';
import { secretAsker } from '../core/terminal.mjs';
import { lookup, view } from '../core/view.mjs';
import { serve } from '../core/serve.mjs';
import { RUN, claudeOn } from '../core/agents.mjs';
import { VERSION } from '../core/assets.mjs';
import { FLOW, SHORT, few, nextAfter, nextFor, shortOf } from '../core/flow.mjs';
import { QUESTIONS, Unanswered, draft, init, install, putBack, setModule, upgrade } from '../core/setup.mjs';

const BOOLEAN = new Set(['--yes', '--dry-run', '--adopt', '--help', '--dev', '--change', ...MODULES.flatMap((m) => Object.values(m.extend ?? {}).flatMap((e) => e.boolean ?? []))]);

// Text in the ledger is printed to a terminal: control characters in it must not move the cursor or recolour what follows.
// eslint-disable-next-line no-control-regex -- finding control characters is its job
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

/** A closed wave's fix names the open one: the command is printed as it was typed, with only the wave changed, so nothing is lost in it. */
function inOpenWave({ why, fix }) {
  const open = why.startsWith('wave-closed:') && / --wave (\S+)$/.exec(fix)?.[1];
  if (!open) return fix;
  const typed = process.argv.slice(2).flatMap((a) => /^(--[^=]+)=(.*)$/s.exec(a)?.slice(1) ?? [a]).map((a, i, all) => (all[i - 1] === '--wave' ? open : a));
  // The command, its flags and a plain value of a flag stand bare; every other word is in quotes, as printed lines are read.
  const word = (a, i) => (i === 0 || a.startsWith('--') || (typed[i - 1].startsWith('--') && /^[\w@%+=:,./-]+$/.test(a)) ? a : /["$`\\!]/.test(a) ? shellQuote(a) : `"${a}"`);
  return `file it in the open wave: ldgr ${typed.map(word).join(' ')}`;
}

/** The core's writing verbs: each makes one line, which the writer checks, chains and warns on. */
/** `--send "who: why"` as the line keeps it: who before the first colon, why after. Nothing typed is nothing kept. */
const sendOf = (raw) => {
  if (raw === undefined) return undefined;
  const at = raw.indexOf(':');
  return at < 0 ? { who: raw.trim(), why: '' } : { who: raw.slice(0, at).trim(), why: raw.slice(at + 1).trim() };
};
const LINES = {
  wave: { usage: 'wave [W1] --title "..." --goal "..." [--skill name]', flags: ['--title', '--goal', '--skill'], id: OWN_ID,
    line: ({ id, who, text, flag }) => { const title = flag.one('--title') ?? text; return { kind: 'wave', who, wave: id, title, goal: flag.one('--goal'), text: title, skills: some(flag('--skill')) }; } },
  task: { usage: 'task [T1] "title" --accept "..." [--step "..."] [--why "..."] [--wave W1] [--needs T1] [--validator "cmd"] [--severity s --blast b --evidence type:ref] [--from I1] [--skill name] [--touches a.mjs,b.mjs] [--card <file>] [--send "<agent>: why"]',
    flags: ['--title', '--why', '--accept', '--acceptance', '--step', '--wave', '--needs', '--validator', '--severity', '--blast', '--from', '--skill', '--touches', '--card', '--send'], id: OWN_ID,
    line: ({ id, who, text, ev, flag }) => { const title = flag.one('--title') ?? text; return { kind: 'task', who, task: id, title, text: title, why: flag.one('--why'),
      acceptance: [...flag('--accept'), ...flag('--acceptance')], steps: some(flag('--step')), wave: flag.one('--wave'), needs: some(flag.list('--needs')), validator: flag.one('--validator'),
      severity: flag.one('--severity'), blast: flag.one('--blast'), from: flag.one('--from'), skills: some(flag('--skill')), touches: some(flag.list('--touches')), evidence: some(ev), card: flag.one('--card'), send: sendOf(flag.one('--send')) }; } },
  start: { usage: 'start <id>', line: ({ id, who, text }) => ({ kind: 'start', who, task: needId(id, 'start'), text: text || `${id} started` }) },
  step: { usage: 'step <id> <number>', line: ({ id, who, text }) => {
    needId(id, 'step');
    if (!/^\d+$/.test(text)) usage('which step? give its number', `ldgr step ${id} 1`);
    return { kind: 'step', who, task: id, step: Number(text), text: `${id} step ${text}` };
  } },
  note: { usage: 'note <id> "what you learned"', line: ({ id, who, text }) => ({ kind: 'note', who, task: needId(id, 'note'), text }) },
  done: { usage: 'done <id> --evidence type:ref [--tokens n] [--model name]', flags: ['--tokens', '--model'],
    line: ({ id, who, ev, text, flag }) => ({ kind: 'done', who, task: needId(id, 'done'), text: text || `${id} completed`, evidence: ev,
      tokens: toNumber(flag.one('--tokens')), model: flag.one('--model') }) },
  block: { usage: `block <id> "the exact question or missing thing" --type <${BLOCK_TYPES.join('|')}>`, flags: ['--type'],
    line: ({ id, who, text, flag }) => ({ kind: 'block', who, task: needId(id, 'block'), text, type: flag.one('--type') }) },
  drop: { usage: 'drop <id> "why"', line: ({ id, who, text }) => ({ kind: 'drop', who, task: needId(id, 'drop'), text }) },
  verdict: { usage: 'verdict <id> --result pass|fail --evidence type:ref [--failed <criterion number or practice id>] [--tokens n] [--model name] ["why it failed, max 15 words"]', flags: ['--result', '--failed', '--tokens', '--model', '--why'],
    line: ({ id, who, ev, flag, st, text }) => {
      needId(id, 'verdict');
      const result = flag.one('--result');
      const t = st.tasks[id];
      const criteria = t ? (t.acceptance.length ? t.acceptance : [t.title]) : [];
      // A number is a criterion; anything else names what was broken, and the engine says whether the task was held to it.
      const named = flag.list('--failed'), failed = named.filter((x) => /^\d+$/.test(x)).map(Number);
      if (failed.some((n) => n < 1 || n > criteria.length)) usage(`--failed names a criterion by number, 1 to ${criteria.length}`);
      if (text && flag.one('--why') != null) usage('two reasons, and only one is kept', `say it once, in the quotes: ldgr verdict ${id} "why, max 15 words" --result ${result} --who <you> --evidence test:<file>`);
      return { kind: 'verdict', who, task: id, result, text: text || flag.one('--why') || `${id} ${result}`, evidence: ev, broke: some(named.filter((x) => !/^\d+$/.test(x))),
        tokens: toNumber(flag.one('--tokens')), model: flag.one('--model'),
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
  'install [--project <dir>]    put this version of the tool in your home, for every project',
  'upgrade [--project <dir>]    move an old .ledger/ project to .ldgr/',
  'ready    next tasks, in order',
  'brief <id>    everything to start one task; or the words of any goal, decision, lesson, practice or wave', 'check    the ledger replays and the released contract is intact', 'pin-head [--adopt]    repair the head pin',
  'serve [--port 18766]    the console on 127.0.0.1', 'view    the console\'s data as JSON', 'rules    the released rules as text',
  'draft    open an unreleased contract version to change', 'versions | verify | release [v1.1] --by <who>    the contract',
  'add ...    the same as task',
];

/** Every command this project has, by its first word, with the project's own types of block where it names them. */
function commands(config, types = BLOCK_TYPES) {
  const on = MODULES.filter((m) => config?.modules.includes(m.id));
  const extra = (verb) => on.map((m) => own(m.extend, verb)?.usage).filter(Boolean).map((u) => ` ${u}`).join('');
  return new Map([...READERS.map((r) => [r.split(' ')[0], r]), ...Object.entries(LINES).map(([v, d]) => [v, `${d.usage.replace(BLOCK_TYPES.join('|'), () => types.join('|'))}${extra(v)}`]),
    ...on.flatMap((m) => Object.entries(m.verbs ?? {}).map(([v, d]) => [v, d.usage]))]);
}

/** A usage line with the project's own lists where it names them. */
const ownWords = (line, from) => [[BLOCK_TYPES, blockTypes], [PRICES, prices]].reduce((s, [byDefault, of]) => s.replace(byDefault.join('|'), () => of(from).join('|')), line);

/** The few commands an agent needs, in the order of the flow; `all` lists every one. */
function help(config, all, from) {
  const known = commands(config);
  if (all) {
    const placed = new Set(FLOW.flatMap((f) => [...f.verbs, ...f.more]));
    const groups = [...FLOW.map((f) => [`${f.head}: ${f.say}`, [...f.verbs, ...f.more]]), ['Others', [...known.keys()].filter((v) => !placed.has(v))]];
    console.log('usage: ldgr <verb> [...] [--project <dir>] [--who <name>]');
    for (const [head, verbs] of groups) {
      const lines = verbs.filter((v) => known.has(v)).map((v) => `  ${ownWords(known.get(v), from)}`);
      if (lines.length) console.log(['', head, ...lines].join('\n'));
    }
  } else {
    console.log('LDGR: Learn, Do, Grade, Repeat');
    for (const f of few((v) => known.has(v))) console.log(['', `${f.head}: ${f.say}`, ...f.verbs.map((v) => { const [type, why] = shortOf(v, blockTypes(from)); const line = `  ${type}${' '.repeat(Math.max(2, 68 - type.length))}${why}`; return line.length > 110 ? `  ${type}\n${' '.repeat(70)}${why}` : line; })].join('\n'));
    console.log('\nEvery other command still works: ldgr help all');
  }
  console.log(`\nLDGR ${VERSION}. In a project, ldgr is short for: ${RUN}`);
  if (!config) console.log('Modules add more verbs; run help inside a project to see its own.');
}

/** Help on one command: each way to type it, on a line of its own. */
function helpOn(verb, config, from) {
  const line = commands(config).get(verb);
  if (!line) return false;
  console.log(ownWords(line, from).split('   |   ').join('\n'));
  return true;
}

/** How one command is typed: the short form when it is one of the few, so a wrong guess is put right in one line. */
const rightForm = (verb) => { const form = own(SHORT, verb)?.[0] ?? commands({ modules: MODULES.map((m) => m.id) }).get(verb); return form ? `ldgr ${form}` : 'ldgr help shows the few you need'; };

/** A blank of a printed line: a name in angle brackets, or words that end by saying how long they may be. */
const BLANK = /^(?:[a-z]+:)?<[^<>]+>$|, (?:max \d+|\d+-\d+) words$/;
/** The commands whose words every later agent reads. The others judge their own blanks, and say more about them. */
const TOLD = ['task', 'lesson', 'note', 'block'];
/** Refuses a printed line typed with its blanks left in: a name on any command, the words of those above. */
function filledIn(flag, words, verb) {
  const given = TOLD.includes(verb) ? [...words, ...flag.names().flatMap((name) => flag(name))] : flag('--who');
  const left = given.find((v) => typeof v === 'string' && BLANK.test(v.trim()));
  if (left) usage(`"${left}" is a blank to fill in`, 'type the line again with your own words there');
}

/** A flag nothing reads is a typo or a module that is off: say which. */
function onlyFlags(flag, allowed, verb, words = []) {
  for (const name of flag.names()) {
    if (allowed.includes(name) || ['--project', '--who'].includes(name)) continue;
    const m = MODULES.find((x) => own(x.extend, verb)?.flags?.includes(name));
    usage(m ? `${name} belongs to the ${m.id} module, which is off` : `${verb} does not take ${name}`, m ? `ldgr module on ${m.id}` : rightForm(verb));
  }
  filledIn(flag, words, ALIASES[verb] ?? verb);
}

const refusal = (why, fix) => { console.log(`refused: ${why}${fix ? `\n  fix: ${fix}` : ''}`); return 1; };

/** The state, or the reason there is none. */
function replayed(project) {
  const l = load(project);
  if (!l.chain.ok) throw new Refused(l.chain.error, l.chain.fix);
  return l;
}

const aboutOf = (l) => l.aim ?? l.practice ?? l.run ?? l.plan ?? l.lesson ?? l.assumption ?? l.decision ?? l.ceremony ?? l.opp ?? l.task ?? l.wave;

/** What a typed command writes: its one line with what the modules' flags add, or the several a module makes of that. */
function typed(def, extensions, args, extra) {
  const line = def.line(args);
  for (const e of extensions) Object.assign(line, e.line?.(args));
  return extensions.map((e) => e.lines?.(args, line)).find(Boolean) ?? { ...line, ...extra };
}

/** The next tasks, in order, each with what a module puts after it. */
function sayReady(st) {
  const list = ready(st), told = Object.values(st.tasks).filter((t) => answered(st, t));
  for (const t of told) console.log(`${t.id}  ${ANSWERED}  ${t.title}`);
  for (const t of list) console.log(`${t.task}  ${t.capability ?? '-'}  ${t.title}${st.on.map((m) => m.listed?.(st, t.task) ?? '').join('')}`);
  if (!list.length && !told.length) console.log('nothing is ready');
  const due = readyToEnforce(st);
  // The owner decides that, so no command is offered to whoever asks for work.
  if (due.length) console.log(`rules ready to enforce, if the owner approves: ${due.map((r) => `${r.rule} (${r.runs} runs)`).join(', ')}`);
  return 0;
}

/** A task's brief, with what a module's own flags ask of it, and the one thing to type next. */
function sayBrief(project, config, flag, id) {
  const extensions = MODULES.filter((m) => config.modules.includes(m.id)).map((m) => own(m.extend, 'brief')).filter(Boolean);
  onlyFlags(flag, extensions.flatMap((e) => e.flags), 'brief');
  if (!id) usage('which task?', 'ldgr brief <id>');
  const { st } = replayed(project), other = st.tasks[id] ? null : lookup(st, id);
  if (other) { console.log(other); return 0; }
  const who = flag.one('--who') ?? process.env.LDGR_WHO;
  console.log(brief(st, id, Object.assign({}, ...extensions.map((e) => e.line({ flag }))), who));
  const next = nextFor(st, id, who);
  if (next) console.log(`\nnext: ${next}`);
  return 0;
}

/** What to say of a line: that it is recorded, or under which id it already was and nothing is written. A start typed again is still
 *  told to the modules, so an agent cleared and starting again is followed where it now is. */
function outcome(r, def) {
  const [again] = r.repeated;
  if (again) return { l: again.line, told: [again.line].filter((x) => x.kind === 'start'), head: `already recorded as ${again.id}` };
  const l = r.lines[0];
  // A command that files several tasks names each.
  const about = r.lines.map(aboutOf).filter(Boolean).join(', ');
  return { l, told: r.lines, head: `${about ? `${about} ` : ''}${def.says ?? (l.kind === 'aim' ? 'goal' : l.kind)} recorded (${r.ids.join(', ')})` };
}

/** What stands under the first line: each warning, and what a module's own flag did, or did not do, to the line. */
function saidBeside(r, extensions, what) {
  for (const w of r.warnings) console.log(`warned: ${w.rule} (${w.text}; fix: ${w.fix})`);
  for (const said of extensions.map((e) => e.told?.(what)).filter(Boolean)) console.log(said);
}

async function writeLine(project, config, verb, def, extensions, { flag, words, cut }, moduleVerb) {
  const flags = [...(def.flags ?? []), '--who', ...(moduleVerb ? [] : ['--evidence', ...extensions.flatMap((e) => e.flags)])];
  onlyFlags(flag, flags, verb, words);
  const who = whoIs(flag);
  const pattern = def.id === undefined ? (moduleVerb ? null : /./) : def.id;
  const hasId = pattern && words.length > 0 && pattern.test(words[0]);
  const id = hasId ? words[0] : undefined;
  // A sentence in two pieces, one before the flags and one after a flag's value, is a value that lost its quotes: never guessed at.
  if (cut && cut.at > (hasId ? 1 : 0)) usage(`"${cut.word}" is outside the sentence, and outside ${cut.name} ${cut.value}`, `put quotes round a value of several words: ${cut.name} "${cut.value} ${cut.word}"`);
  const text = words.slice(hasId ? 1 : 0).join(' ');
  const ev = moduleVerb ? [] : evidenceOf(flag);
  // What a flag asks to be done once the line is there, and whether the line is there already.
  const then = extensions.map((e) => e.then?.(flag)).find(Boolean);
  if (then) {
    const { st } = replayed(project);
    if (extensions.some((e) => e.already?.(st, { id, who, text }))) return then(tools(project), { id, who });
  }

  // Anything slow (running a rerun command) happens before the lock is taken.
  let extra = {};
  if (extensions.some((e) => e.prepare)) {
    const { st } = replayed(project);
    for (const e of extensions) if (e.prepare) Object.assign(extra, await e.prepare({ project, st, config, id, who, flag, ev }));
  }
  let before = null;
  const r = append(project, (st) => {
    before = st;
    return typed(def, extensions, { id, who, text, ev, flag, st, config }, extra);
  }, { who, once: true });
  // A module may have something to save from a refused line: what it says follows the fix.
  if (!r.ok) return refusal(r.why, [inOpenWave(r), ...extensions.map((e) => e.refused?.({ id, flag, st: before }))].filter(Boolean).join('\n  '));
  const { l, told, head } = outcome(r, def);
  console.log(head);
  saidBeside(r, extensions, { l, again: r.repeated.length > 0, flag });
  // The line is written: a module that cannot follow it says nothing about that.
  for (const m of MODULES.filter((x) => config.modules.includes(x.id))) try { m.written?.(tools(project), r.st, told); } catch (e) { if (process.env.LDGR_DEBUG) console.error(String(e?.stack)); }
  if (then) return then(tools(project), { id, who });
  const next = nextAfter(r.st, l);
  if (next) console.log(`next: ${next}`);
  return 0;
}

function rulesText(c) {
  const r = c?.rules.ledger;
  if (!r) return 'no released contract holds the rules (ldgr release --by <who>)';
  const title = (k) => k.replace(/_/g, ' ').replace(/^./, (x) => x.toUpperCase());
  const flat = (x) => (Array.isArray(x) ? x.join(', ') : x && typeof x === 'object' ? Object.entries(x).map(([a, b]) => `${a}: ${flat(b)}`).join('; ') : String(x));
  const body = (v) => (Array.isArray(v) ? v.map((x) => `- ${flat(x)}`) : v && typeof v === 'object' ? Object.entries(v).map(([k, x]) => `- ${title(k)}: ${flat(x)}`) : [String(v)]);
  return [`The ledger's rules (contract ${c.version})`, '', r.purpose ?? '', '', ...Object.entries(r).filter(([k]) => k !== 'purpose').flatMap(([k, v]) => [title(k), ...body(v), ''])].join('\n');
}

/** How the owner types a command of this project in their own terminal. */
const ownersOwn = (words) => `the owner runs in their own terminal: ${RUN} ${words.map(shellQuote).join(' ')}`;

/** Sets the owner's key, once: the passphrase is typed twice, turned into a key and forgotten. */
async function setKey(project, flag) {
  const { st } = replayed(project);
  if (st.owner) {
    const { key, since, who } = st.owner, at = String(since), folder = folderOf(project);
    return refusal(`this project has its owner key already, set ${at.slice(0, 10)} ${at.slice(11, 16)} UTC by ${who} (line ${key.id}, key ${fingerprintOf(key)})`,
      `yours? nothing to do. To change your passphrase: ${RUN} key --change\n  If that was not you, put ${folder} back from before that line, then set yours (from version control or a backup: there is no reset).\n  Find the line: grep -n '"kind":"key"' ${folder}ledger.jsonl    When it came in: git log -p ${folder}ledger.jsonl`);
  }
  const ask = secretAsker();
  if (!ask) return refusal('this needs the owner: set the owner key', ownersOwn(['key']));
  console.error('The owner key signs your approvals, so nobody can make one by typing your name.\nYour passphrase is kept nowhere and there is no reset. Never type it in a chat with an agent.');
  if (st.approvals.length) console.error(`Made before this key, kept and marked not signed:\n${st.approvals.map((a) => `  ${a.id} by ${a.who}: ${a.said}`).join('\n')}`);
  const made = await newKey(ask);
  return made.refused ?? writeKey(project, flag, made, { key: 'K1', project: randomBytes(16).toString('hex'), sign: made.sign, text: 'owner key set' });
}

/** A new passphrase, typed twice, as a key; or `refused`, once it has said why. */
async function newKey(ask) {
  const method = METHODS[0], first = await ask(`New passphrase, at least ${method.min} characters: `);
  if ([...first.normalize('NFKC')].length < method.min) return { refused: refusal(`a passphrase has at least ${method.min} characters`, 'run it again with a longer one') };
  if (await ask('Type it again: ') !== first) return { refused: refusal('the two differ, so nothing was written', 'run it again') };
  return { method: method.id, ...method.create(first) };
}
/** Records a key line, signed with `sign`: a first key by itself, a later one by the key before it. */
function writeKey(project, flag, made, { key, project: of, sign, text }) {
  signWith({ said: null, sign });
  const who = flag.one('--who') ?? 'owner', r = append(project, { kind: 'key', who, key, project: of, method: made.method, ...made.fields, text }, { who });
  if (!r.ok) return refusal(r.why, r.fix);
  console.log(`owner key ${fingerprintOf(r.lines[0])} set (${r.ids.join(', ')}); approvals are ${key === 'K1' ? 'now signed' : 'signed with it from now on, and those before it hold'}`);
  return 0;
}
/** The owner puts a new passphrase in place of the one they have, which signs for it: what it signed before still holds. */
async function changeKey(project, flag) {
  const { st } = replayed(project), had = st.owner;
  if (!had) return refusal('this project has no owner key to change', `set one: ${RUN} key`);
  const ask = secretAsker();
  if (!ask) return refusal('this needs the owner: change the owner key', ownersOwn(['key', '--change']));
  const sign = methodOf(had.key.method)?.open(had.key, await ask('Your passphrase now: '));
  if (!sign) return refusal('that passphrase does not open the key in this ledger, so nothing was written', 'run it again');
  const made = await newKey(ask);
  return made.refused ?? writeKey(project, flag, made, { key: `K${Number(had.key.key.slice(1)) + 1}`, project: had.project, sign, text: 'owner key changed' });
}

/** A command that needs the owner: in their terminal they are shown what they sign, asked once, and the command runs again signed. With
 *  no key yet, nothing is approved. */
async function asOwner(refused, argv) {
  if (!refused.key) return refusal(`this needs the owner, and no owner key is set: ${refused.said}`, `the owner sets one, once, in their own terminal: ${RUN} key`);
  const ask = secretAsker();
  if (!ask) return refusal(refused.message, ownersOwn(argv[0] === 'ldgr' ? argv.slice(1) : argv));
  console.error(`You are signing, as the owner:\n  ${refused.said}`);
  const passphrase = await ask('Passphrase: ');
  // Slow on purpose, so done before the ledger is locked.
  const sign = methodOf(refused.key.method)?.open(refused.key, passphrase);
  if (!sign) return refusal('that passphrase does not open the key in this ledger, so nothing was written', `mistyped, or the key is not yours (${fingerprintOf(refused.key)}): ${RUN} key says who set it and what to do`);
  signWith({ said: refused.said, sign });
  return main(argv);
}

async function runInit(flag, words) {
  if (words.length) usage(`init takes no "${words[0]}"`, 'name the folder with --project <dir>');
  onlyFlags(flag, ['--yes', '--dry-run', '--answers', ...QUESTIONS.map((q) => `--${q.id}`)], 'init');
  if (putBack(flag.one('--project'), Boolean(flag.one('--dry-run')))) return 0;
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

/** `ldgr install`: this tool goes in the user's home, once, for every project. It needs no project of its own. */
function runInstall(flag, words) {
  if (words.length) usage(`install takes no "${words[0]}"`, 'it goes to ~/.ldgr, or where LDGR_HOME says');
  onlyFlags(flag, ['--project'], 'install');
  const tty = Boolean(process.stdin.isTTY && process.stderr.isTTY);
  for (const line of install({ dir: flag.one('--project'), tty })) console.log(line);
  return 0;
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
    let config = null, from = {};
    try {
      const project = at ? openProject(at) : findProject();
      config = readConfig(project);
      from = { contract: releasedContract(project), own: ownRules(project) };
    } catch { /* general help */ }
    const about = cmd === 'help' ? words[0] : cmd;
    if (about && about !== 'all' && helpOn(ALIASES[about] ?? about, config, from)) return 0;
    help(config, cmd === 'help' && words[0] === 'all', from);
    return 0;
  }
  const outside = own({ init: runInit, install: runInstall }, cmd);
  if (outside) return outside(flag, words);

  // What a program's hooks type: whatever goes wrong, it ends quietly, so it never stops the work it reports on.
  const quiet = MODULES.find((m) => own(m.hooked, cmd));
  if (quiet) {
    try {
      const project = at ? openProject(at) : findProject();
      if (readConfig(project).modules.includes(quiet.id)) await quiet.hooked[cmd]({ tools: tools(project), args: words, input: () => readFileSync(0, 'utf8'), env: process.env });
    } catch (e) { if (process.env.LDGR_DEBUG) console.error(String(e?.stack)); }
    return 0;
  }

  const project = at ? openProject(at) : findProject();
  const config = readSound(project, cmd, [...words, ...flag.names()]);
  const extensions = MODULES.filter((m) => config.modules.includes(m.id)).map((m) => own(m.extend, cmd)).filter(Boolean);
  if (own(LINES, cmd)) {
    return writeLine(project, config, cmd, LINES[cmd], extensions, { flag, words, cut });
  }
  const owner = MODULES.find((m) => own(m.verbs, cmd));
  if (owner) {
    if (!config.modules.includes(owner.id)) usage(`${cmd} belongs to the ${owner.id} module, which is off`, `ldgr module on ${owner.id}`);
    const def = owner.verbs[cmd];
    if (def.line) return writeLine(project, config, cmd, def, extensions, { flag, words, cut }, true);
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
      if (st.owner) {
        const unsigned = st.approvals.filter((a) => a.row?.signed === false).length;
        console.log(`owner key ${fingerprintOf(st.owner.key)}, set ${String(st.owner.since).slice(0, 10)} by ${st.owner.who}${unsigned ? `; ${unsigned} approval${unsigned === 1 ? ' from before it is' : 's from before it are'} not signed` : ''}`);
      }
      // Every fault of every plugin. No work is harmed by one, so the check still passes.
      for (const fault of [...st.on.flatMap((m) => m.plugged?.(st).faults ?? []), ...(st.own?.faults ?? [])]) for (const row of checkRows(fault)) console.log(row);
      return 0;
    }
    case 'key':
      onlyFlags(flag, ['--who', '--change'], cmd);
      if (words.length) usage(`key takes no "${words[0]}"`, `${RUN} key`);
      return flag('--change').length ? changeKey(project, flag) : setKey(project, flag);
    case 'pin-head':
      onlyFlags(flag, ['--adopt'], cmd);
      console.log(pinHead(project, { adopt: Boolean(flag.one('--adopt')) }));
      return 0;
    case 'ready':
      onlyFlags(flag, [], cmd);
      return sayReady(replayed(project).st);
    case 'brief':
      return sayBrief(project, config, flag, words[0]);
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

const argv = process.argv.slice(2);
try {
  process.exitCode = await main(argv).catch((e) => { if (e instanceof NeedsOwner) return asOwner(e, argv); throw e; });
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
