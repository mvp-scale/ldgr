// node compare.mjs <run folder> <run folder>      Says what changed between two runs: map rows, marks, tokens, time and size.
// A run folder is one under runs/; its name alone is enough. Ends with exit 0 when no result and no token count changed, else 1.
// Two runs that counted different reading are compared by their rows only.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const HERE = import.meta.dirname, [a, b] = process.argv.slice(2);
if (!a || !b) { console.log('usage: node compare.mjs <earlier run> <later run>   (folders under runs/)'); process.exit(2); }
const load = (name) => { const at = [name, join(HERE, 'runs', name), join(HERE, name)].find((p) => existsSync(join(p, 'results.json'))); if (!at) throw new Error(`no results.json in ${name}`); return { at, ...JSON.parse(readFileSync(join(at, 'results.json'), 'utf8')) }; };
const A = load(a), B = load(b), pad = (s, n) => String(s).padEnd(n), num = (x) => (typeof x === 'number' ? x.toLocaleString('en-US') : String(x));

console.log(`earlier: ${A.at}\n         LDGR ${A.meta.version} at ${A.meta.ldgr}, commit ${A.meta.commit}${A.meta.uncommitted_files ? ` + ${A.meta.uncommitted_files} uncommitted files` : ''}, tool ${A.meta.tool_sha}, driven by ${A.meta.driven_by}, seed ${A.meta.seed}`);
console.log(`later:   ${B.at}\n         LDGR ${B.meta.version} at ${B.meta.ldgr}, commit ${B.meta.commit}${B.meta.uncommitted_files ? ` + ${B.meta.uncommitted_files} uncommitted files` : ''}, tool ${B.meta.tool_sha}, driven by ${B.meta.driven_by}, seed ${B.meta.seed}`);
console.log(`\nThe tool is ${A.meta.tool_sha === B.meta.tool_sha ? 'the same file' : 'different'} in the two runs. The commands typed were ${A.numbers.commands_sha === B.numbers.commands_sha ? `the same (${A.numbers.commands})` : `different (${A.numbers.commands} and ${B.numbers.commands}): LDGR answered differently somewhere, so the agents typed differently`}.`);

// Rows
const ids = [...new Set([...Object.keys(A.results), ...Object.keys(B.results)])], moved = ids.filter((id) => A.results[id]?.result !== B.results[id]?.result);
const tally = (R) => ['passed', 'failed', 'not built yet', 'not tested', 'not reached'].map((k) => `${Object.values(R.results).filter((x) => x.result === k).length} ${k}`).join(', ');
console.log(`\nMap rows\n  earlier: ${tally(A)}\n  later:   ${tally(B)}`);
console.log(moved.length ? `  ${moved.length} rows changed result:` : '  no row changed result');
for (const id of moved) console.log(`    ${pad(id, 5)} ${A.results[id]?.result ?? 'absent'} -> ${B.results[id]?.result ?? 'absent'}\n          ${String(B.results[id]?.note ?? '').slice(0, 200)}`);
// A run that does not say whose reading it counted also counted the script's own checks: its tokens cannot be set beside an agents-only run's.
if (A.meta.counted !== B.meta.counted) {
  console.log(`\nRows only: ${A.meta.counted ? 'the later' : 'the earlier'} run counted the script's own reading in its tokens, so tokens, marks, sizes and times are not compared.`);
  console.log(moved.length ? `Changed: ${moved.length} rows.` : 'No row changed result.');
  process.exit(moved.length ? 1 : 0);
}

const marks = Object.keys({ ...A.M, ...B.M }).filter((k) => A.M[k]?.ok !== B.M[k]?.ok);
console.log(marks.length ? `  marks that changed: ${marks.map((k) => `${k} ${A.M[k]?.ok ? 'passed' : 'failed'} -> ${B.M[k]?.ok ? 'passed' : 'failed'}`).join(', ')}` : '  no mark changed');

// Numbers: tokens and sizes should not move unless LDGR does; times always move a little.
const keys = [...new Set([...Object.keys(A.numbers), ...Object.keys(B.numbers)])].filter((k) => k !== 'commands_sha'), isTime = (k) => k.startsWith('ms_');
const line = (k) => { const x = A.numbers[k], y = B.numbers[k], d = typeof x === 'number' && typeof y === 'number' ? y - x : null; return `    ${pad(k, 44)} ${pad(num(x ?? '-'), 10)} ${pad(num(y ?? '-'), 10)} ${d === null ? '' : `${d > 0 ? '+' : ''}${num(Math.round(d * 10) / 10)}${x ? ` (${d > 0 ? '+' : ''}${(100 * d / x).toFixed(1)}%)` : ''}`}`; };
const changed = keys.filter((k) => !isTime(k) && A.numbers[k] !== B.numbers[k]);
console.log(`\nTokens and sizes   ${pad('', 26)} earlier    later      change`);
for (const k of ['tokens_read', 'tokens_per_finished_task', 'repeated_percent', 'tokens_repeated_words', 'tokens_repeated_howto', 'tokens_state', 'tokens_go', 'tokens_brief', 'ledger_bytes', 'view_bytes']) console.log(line(k));
const others = changed.filter((k) => !['tokens_read', 'tokens_per_finished_task', 'repeated_percent', 'tokens_repeated_words', 'tokens_repeated_howto', 'tokens_state', 'tokens_go', 'tokens_brief', 'ledger_bytes', 'view_bytes'].includes(k));
if (others.length) { console.log('  other numbers that changed:'); for (const k of others) console.log(line(k)); }
console.log(changed.length ? `  ${changed.length} of ${keys.filter((k) => !isTime(k)).length} numbers changed` : `  none of the ${keys.filter((k) => !isTime(k)).length} numbers changed`);
console.log('\nTime (always varies a little from run to run; a change under about 15% means nothing)');
for (const k of keys.filter(isTime)) console.log(line(k));
console.log(`    ${pad('whole run, seconds', 44)} ${pad(A.meta.seconds, 10)} ${pad(B.meta.seconds, 10)}`);

const same = !moved.length && !marks.length && !changed.length;
console.log(`\n${same ? 'No change in results, marks, tokens or sizes.' : `Changed: ${moved.length} rows, ${marks.length} marks, ${changed.length} numbers.`}`);
process.exitCode = same ? 0 : 1;
