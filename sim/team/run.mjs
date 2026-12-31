// Team or solo: one wave of three small tasks that share one long read, done once by one agent alone and once by a captain with three forks.
//   node sim/team/run.mjs --model haiku|sonnet [--cap 0.4] [--name pilot]
// Both arms run at the same time, so neither finds the other's opening in the cache. Haiku then grades each task with a check the workers
// never see. Every session may only type ldgr, run its three tests and write in its own folder. `--cap` is the most each arm may spend.
import { ledgerIn, programIn } from '../../test/folder.mjs';
import '../../test/own-home.mjs';
import { spawn, spawnSync } from 'node:child_process'; import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os'; import { join, resolve } from 'node:path'; import { pathToFileURL } from 'node:url';
import claude from '../../adapters/claude-code.mjs';
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const KIT = resolve(import.meta.dirname, '../..'), MODEL = arg('--model', 'haiku'), CAP = arg('--cap', '0.4'), OUT = join(KIT, 'sim/runs/team', `${new Date().toISOString().slice(0, 16).replace(/\D/g, '')}-${arg('--name', MODEL)}`);
const ROOT = mkdtempSync(join(tmpdir(), 'ldgr-team-')); mkdirSync(OUT, { recursive: true });

// ---------- the long read: three files of rules, a few of which matter, and later ones overrule earlier ones ----------
const REAL = [[1, 4, 'Where two rules in this book disagree, the one with the higher number is the one that holds.'],
  [1, 31, 'Prices of one piece: a lamp is 1250 pence, a chair is 4800 pence, a rug is 3105 pence.'], [1, 58, 'A member pays 5 percent less, taken after any discount for quantity.'],
  [1, 77, 'Postage up to and including 2 kg: zone A 350 pence, zone B 520 pence, zone C 890 pence.'], [1, 96, 'An order of 7500 pence or more has free postage in zone A.'],
  [1, 103, 'Goods returned within 30 days, counting day 30, are refunded in full.'], [2, 129, 'Ten or more pieces of one kind on one order cost 8 percent less.'],
  [2, 141, 'Every sum of a price or a refund is rounded down to a whole penny, after each step and not only at the end.'], [2, 163, 'Each started kilogram above 2 kg adds 75 pence in zone A, 110 pence in zone B and 160 pence in zone C.'],
  [2, 178, 'Zone C pays 12 percent on top of its whole postage, rounded up to a whole penny.'], [2, 190, 'If the goods were opened, 15 percent of the refund is held back; for an opened rug it is 25 percent.'],
  [2, 207, 'Goods returned after the full period and up to day 60 are refunded at half of what was paid.'], [3, 238, 'The price of a chair is now 4650 pence.'], [3, 251, 'The member discount is not given on rugs.'],
  [3, 266, 'Free postage in zone A now begins at 9000 pence.'], [3, 289, 'The full refund period is now 28 days, counting day 28.'], [3, 304, 'The half refund now ends on day 56, counting day 56; after that nothing is refunded.']];
const pick = (list, n) => list[n % list.length];
const filler = (n) => `The ${pick(['north', 'harbour', 'mill', 'station', 'garden', 'market', 'bridge'], n * 5)} shop keeps its ${pick(['ladders', 'ledgers', 'window blinds', 'delivery crates', 'spare keys', 'paint tins', 'price cards', 'tea urns'], n * 3)} in the ${pick(['cellar', 'back office', 'loft', 'yard', 'side room'], n * 7)}, and ${pick(['the manager', 'the youngest clerk', 'the driver', 'the cleaner', 'whoever opens up'], n)} looks them over every ${pick(['Monday', 'second Tuesday', 'month end', 'Friday evening', 'quarter day'], n * 2)} and signs the ${pick(['green', 'blue', 'red', 'brown'], n)} book on page ${(n * 37) % 180 + 1}. ${pick(['If something is missing it is written down the same day, with the name of the person who saw it last.', 'Nothing is thrown away before two people have agreed that it is past mending.', 'A visitor may look but may not carry anything out without a slip from the office.', 'When the weather is bad this is done a day later, and the reason is noted beside the date.'], n)}`;
const book = (f) => { const real = new Map(REAL.filter((r) => r[0] === f).map((r) => [r[1], r[2]])); return `# Rules of the shop, part ${f} of 3\n\n${Array.from({ length: 105 }, (_, i) => (f - 1) * 105 + i + 1).map((n) => `Rule ${n}. ${real.get(n) ?? filler(n)}`).join('\n')}\n`; };

// ---------- the three tasks and the checks nobody but the grader has ----------
const TASKS = [['Price of an order line', 'price.mjs: price(kind, count, member) in pence, by the rules', 'price', [[['lamp', 1, false], 1250], [['chair', 10, true], 40641], [['rug', 11, true], 31422], [['lamp', 13, true], 14202], [['chair', 9, true], 39757]]],
  ['Postage of an order', 'postage.mjs: postage(kg, zone, totalPence), by the rules', 'postage', [[[2, 'A', 8000], 350], [[2.1, 'A', 8999], 425], [[9, 'A', 9000], 0], [[4.5, 'B', 20000], 850], [[3, 'C', 100], 1176], [[1, 'C', 9500], 997]]],
  ['Refund for returned goods', 'refund.mjs: refund(paidPence, day, opened, kind), by the rules', 'refund', [[[999, 28, false, 'lamp'], 999], [[999, 29, false, 'lamp'], 499], [[1001, 5, true, 'rug'], 750], [[1001, 56, true, 'chair'], 425], [[5000, 57, false, 'chair'], 0], [[333, 40, true, 'rug'], 124]]]];

/** The program under test, installed beside the projects, never in one: what their hooks and their agents run. */
const HOME = join(ROOT, 'ldgr-home'), PROGRAM = join(HOME, 'ldgr.mjs'), L = `node ${PROGRAM}`, ENV = { ...process.env, LDGR_WHO: '', LDGR_HOME: HOME };
mkdirSync(HOME, { recursive: true }); cpSync(join(KIT, 'dist/ldgr.mjs'), PROGRAM);
const sh = (dir, args, env = {}) => { const r = spawnSync('node', [programIn(dir, PROGRAM), ...args], { cwd: dir, encoding: 'utf8', env: { ...ENV, ...env } }); if (r.status) throw new Error(`${args.join(' ')}\n${r.stdout}${r.stderr}`); return r.stdout; };
const PASS = 'a made up owner of a test', owner = (words) => ({ NODE_OPTIONS: `--import=${pathToFileURL(join(KIT, 'test/tty.mjs')).href}`, LDGR_TYPE: JSON.stringify(words) });
function build(name) {
  const dir = join(ROOT, name); const r = spawnSync('node', [join(KIT, 'dist/ldgr.mjs'), 'init', '--project', dir, '--yes', '--runs', 'agents,paid-models', '--recheck', 'no', '--research', 'no', '--journey', 'no'], { encoding: 'utf8' }); if (r.status) throw new Error(r.stdout + r.stderr);
  spawnSync('git', ['init', '-q', '.'], { cwd: dir }); mkdirSync(join(dir, 'rules')); for (const f of [1, 2, 3]) writeFileSync(join(dir, `rules/${f}.md`), book(f));
  sh(dir, ['module', 'off', 'standards', '--who', 'owner']); sh(dir, ['module', 'on', 'patterns', '--who', 'owner']); sh(dir, ['key'], owner([PASS, PASS])); sh(dir, ['release', 'v1.1', '--by', 'owner'], owner([PASS])); sh(dir, ['claude', 'on']);
  sh(dir, ['wave', '--title', 'The shop sums', '--goal', 'three sums follow the rules', '--who', 'lead']);
  for (const [title, accept] of TASKS) sh(dir, ['task', title, '--accept', accept, '--step', 'write it and its test', '--wave', 'W1', '--who', 'lead']);
  return dir;
}

// ---------- what each arm is asked ----------
const each = (n, who, team) => `"${L} brief T${n}", "${L} start T${n} --who ${who}${team ? ` --team ${team}` : ''}", write the module and T${n}.test.mjs (which throws if a sum is wrong), "node T${n}.test.mjs", "${L} step T${n} 1 --who ${who}", "${L} done T${n} --who ${who} --evidence test:T${n}.test.mjs"`;
const READ = `First type "${L} go W1". Then read rules/1.md, rules/2.md and rules/3.md, each whole, with the Read tool: later rules overrule earlier ones, so all of them matter.`;
const HOW = 'Type one command in each call, exactly as written. Files go in this folder, by relative path. Write little: no summaries.';
const ASK = { solo: `${HOW}\n${READ}\nThen do the three tasks yourself, one after the other, with no helpers.\n${[1, 2, 3].map((n) => `T${n}: ${each(n, 'sol')}.`).join('\n')}\nLast, type "${L} cost --wave W1 "shared read" --who lead" and stop.`,
  captain: `${HOW}\n${READ}\nThen start three helpers at the same time, in one message, with the Agent tool and subagent_type "fork", one for each task. A fork already knows the rules you read, so tell it not to read them again. Do no task yourself.\n${[1, 2, 3].map((n) => `Fork ${n}: do only T${n}: ${each(n, `crew${n}`, 'captain')}. Do not read rules/ again. Then stop.`).join('\n')}\nWhen all three have finished, type "${L} cost --wave W1 "shared read" --who lead" and stop.` };
const GRADE = `${HOW}\nYou grade the work of others and change none of it. For each of T1, T2 and T3, one after the other: type "${L} brief T1", then "node check/T1.mjs". If it prints PASS, type "${L} verdict T1 --result pass --who gus --evidence test:check/T1.mjs"; if not, "${L} verdict T1 --result fail --who gus --evidence test:check/T1.mjs". The same for T2 and T3. Then stop.`;

const session = (dir, name, model, prompt, cap, minutes) => new Promise((done) => {
  const at = Date.now(), c = spawn('claude', ['-p', '--model', model, '--effort', 'low', '--output-format', 'json', '--setting-sources', 'project', '--strict-mcp-config', '--tools', 'Bash', 'Read', 'Write', 'Agent', '--allowedTools', `Bash(${L}:*)`, ...[1, 2, 3].flatMap((n) => [`Bash(node T${n}.test.mjs)`, ...(name.startsWith('grade') ? [`Bash(node check/T${n}.mjs)`] : [])]), 'Read(./**)', ...(name.startsWith('grade') ? [] : ['Edit(./**)', 'Write(./**)', 'Agent']), '--max-budget-usd', String(cap)],
    { cwd: dir, env: { ...ENV, CLAUDE_CODE_FORK_SUBAGENT: '1' }, timeout: minutes * 60000 }); let out = '', err = '';
  c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { err += d; });
  c.on('close', () => { writeFileSync(join(OUT, `${name}.json`), out || err); let j = null; try { j = JSON.parse(out); } catch { /* said below */ } done({ j, seconds: Math.round((Date.now() - at) / 1000), err }); }); c.stdin.end(prompt);
});
const KINDS = ['fresh', 'written', 'cached', 'output'];
function transcripts(id) {
  const base = join(homedir(), '.claude/projects'), dir = readdirSync(base).find((d) => { try { return readdirSync(join(base, d)).includes(`${id}.jsonl`); } catch { return false; } });
  if (!dir) return null;
  const at = { transcript_path: join(base, dir, `${id}.jsonl`), session_id: id }; let helpers = []; try { helpers = readdirSync(join(base, dir, id, 'subagents')).filter((f) => f.endsWith('.jsonl')).map((f) => f.slice(6, -6)); } catch { /* none */ }
  // A fork's transcript opens with copies of its captain's messages: its own first turn is the first one that is not among those.
  const main = new Set(readFileSync(at.transcript_path, 'utf8').split('\n').flatMap((l) => { try { return JSON.parse(l).message?.id ?? []; } catch { return []; } }));
  const firstOf = (h) => { for (const l of readFileSync(join(base, dir, id, 'subagents', `agent-${h}.jsonl`), 'utf8').split('\n')) { try { const m = JSON.parse(l).message; if (m?.usage && !main.has(m.id)) return m.usage; } catch { /* next */ } } return null; };
  return { all: claude.usage(at), helpers: helpers.map((h) => { const u = firstOf(h); return { first: u && { written: u.cache_creation_input_tokens, cached: u.cache_read_input_tokens } }; }) };
}
async function arm(name) {
  const dir = build(name), work = await session(dir, name, MODEL, ASK[name], CAP, 8);
  mkdirSync(join(dir, 'check')); TASKS.forEach(([, , fn, cases], i) => writeFileSync(join(dir, `check/T${i + 1}.mjs`), `let bad = 0; try { const { ${fn} } = await import('../${fn}.mjs'); for (const [a, want] of ${JSON.stringify(cases)}) { const got = ${fn}(...a); if (got !== want) { bad++; console.log(JSON.stringify(a), 'gave', got, 'and should be', want); } } } catch (e) { bad++; console.log(e.message); } console.log(bad ? 'FAIL' : 'PASS');\n`));
  // The script's own look, which decides: the grader only has to agree with it.
  const truth = TASKS.map((_, i) => spawnSync('node', [`check/T${i + 1}.mjs`], { cwd: dir, encoding: 'utf8' }).stdout.trim());
  const grade = await session(dir, `grade-${name}`, 'haiku', GRADE, 0.25, 4), read = JSON.parse(sh(dir, ['view']));
  const lines = readFileSync(join(ledgerIn(dir), 'ledger.jsonl'), 'utf8').trim().split('\n').map(JSON.parse), t = work.j && transcripts(work.j.session_id);
  writeFileSync(join(OUT, `${name}-ledger.jsonl`), lines.map((l) => JSON.stringify(l)).join('\n'));
  return { name, model: MODEL, how: work.j?.subtype ?? `no answer: ${work.err.slice(0, 200)}`, seconds: work.seconds, usd: work.j?.total_cost_usd ?? null, grade_usd: grade.j?.total_cost_usd ?? null, denied: (work.j?.permission_denials ?? []).map((d) => d.tool_input?.command ?? `${d.tool_name} ${d.tool_input?.file_path ?? ''}`),
    models: work.j?.modelUsage, session: work.j?.modelUsage ? Object.values(work.j.modelUsage).reduce((a, m) => ({ fresh: a.fresh + m.inputTokens, written: a.written + m.cacheCreationInputTokens, cached: a.cached + m.cacheReadInputTokens, output: a.output + m.outputTokens }), { fresh: 0, written: 0, cached: 0, output: 0 }) : null, transcript: t?.all?.counts ?? null, helpers: t?.helpers ?? [], truth, status: read.tasks.map((x) => `${x.id} ${x.status}`),
    lines: lines.filter((l) => ['done', 'verdict', 'cost'].includes(l.kind)).map((l) => ({ kind: l.kind, who: l.who, task: l.task, tokens: l.tokens, counts: l.counts })), wave: sh(dir, ['go', 'W1']).split('\n').filter((x, i, a) => /Whole cost/.test(x) || /Whole cost/.test(a[i - 1] ?? '')), lead: sh(dir, ['go']).split('\n').filter((x) => /passed task/.test(x)) };
}
const words = book(1).length + book(2).length + book(3).length;
console.log(`the read: ${words} characters, about ${Math.round(words / 4)} tokens; in ${ROOT}`);
const both = await Promise.all(['solo', 'captain'].map((n) => arm(n).catch((e) => ({ name: n, how: `script: ${e.message.slice(0, 600)}` }))));
writeFileSync(join(OUT, 'result.json'), JSON.stringify(both, null, 1));
for (const a of both) { console.log(`\n${a.name}: ${a.how}, ${a.seconds}s, $${a.usd} + grading $${a.grade_usd}; ${a.status?.join(', ')}; denied ${JSON.stringify(a.denied)}`); if (a.session) console.log('  session ', KINDS.map((k) => `${a.session[k]} ${k}`).join(', '), '\n  first own turn of each fork ', JSON.stringify(a.helpers), '\n  checks  ', a.truth.map((x) => x.replaceAll('\n', ' / ')).join(' | '), `\n  ${[...a.wave, ...a.lead].join('\n  ')}`); }
console.log(`\nkept in ${OUT}`);
