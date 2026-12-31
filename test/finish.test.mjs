// One report at the finish: what a task used is said once, money already spent is never refused, what is left and what is typical are
// read from the record, closed waves are grouped, and jobs stay on while one runs.
import { ledgerIn } from './folder.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { view } from '../core/view.mjs';
import { append, openProject } from '../core/store.mjs';
import { ADAPTERS, hear } from '../modules/reports.mjs';
import { tools } from '../core/store.mjs';
import claude from '../adapters/claude-code.mjs';
import { footer, renderDrawer, renderPage, navGroups } from '../console/render.js';
import { buildView } from './console-fixture.mjs';
import { fillDraft, project, tmp } from './helpers.mjs';
const NOW = Date.parse('2026-12-20T12:00:00Z');

const EV = ['--evidence', 'test:a'];
const see = (p) => view(openProject(p.dir));
const text = (html) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const still = (more = {}) => ({ now: Date.now(), waveOpen: [], tlOpen: [], actOpen: [], ...more });
const paid = (t, flags = []) => project(t, { runs: 'agents,paid-models', flags });
function inHand(p, title = 'Slots', who = 'ana') {
  const id = /^(T\d+)/.exec(p.task(title))[1];
  p.ok('start', id, '--who', who);
  p.ok('step', id, '1', '--who', who);
  return id;
}

test('done takes what the work used once; what is not said is unknown, never zero', (t) => {
  const p = paid(t);
  const a = inHand(p), b = inHand(p, 'Prices', 'bo');
  p.ok('done', a, ...EV, '--who', 'ana', '--tokens', '1200', '--model', 'small-1', '--cost', '0.4', '--price', 'batch', '--vendor', 'alpha');
  const out = p.ok('done', b, ...EV, '--who', 'bo');
  assert.match(out, new RegExp(`Cost of ${b} is unknown[\\s\\S]*ldgr cost --usd <n> --task ${b}`));
  const v = see(p), [one, two] = v.tasks, s = v.modules.spend;
  assert.deepEqual([one.used, one.usd], [{ tokens: 1200, model: 'small-1', price: 'batch' }, 0.4]);
  assert.deepEqual([two.used, two.usd], [{ tokens: null, model: null, price: null }, null]);
  assert.deepEqual([s.total, s.tokens, s.uncosted], [0.4, 1200, 1]);
  assert.deepEqual(s.by_model, [{ name: 'small-1', usd: 0.4, tokens: 1200 }]);
  assert.deepEqual(s.by_price, [{ name: 'batch', usd: 0.4, tokens: 1200 }]);
  assert.deepEqual(s.by_task, [{ name: a, usd: 0.4, tokens: 1200 }]);
  assert.deepEqual(s.by_vendor, [{ vendor: 'alpha', usd: 0.4 }]);
  const page = text(renderPage(v, 'spend', still({ view: 'model' })));
  assert.match(page, /By model .*small-1 .*1,200 .*\$0\.400/);
  assert.match(page, /By batch or real time .*Batch/);
  assert.match(page, /1 finished task has no recorded cost: T2 ?\. Unknown, not \$0/);
  assert.match(text(renderDrawer(v, { task: a }, still())), /Used 1,200 tokens · small-1 · batch price · \$0\.400/);
  assert.match(text(renderDrawer(v, { task: b }, still())), /Used tokens unknown · cost unknown/);
});

test('a wrong figure at done is refused with how to put it right, and the money is not lost', (t) => {
  const p = paid(t);
  const id = inHand(p);
  assert.match(p.no('done', id, ...EV, '--who', 'ana', '--price', 'cheap'), /bad-used: "cheap"[\s\S]*batch, realtime/);
  assert.match(p.no('done', id, ...EV, '--who', 'ana', '--tokens', '1.5'), /bad-used/);
  assert.match(p.no('done', id, ...EV, '--who', 'ana', '--cost', 'two'), /bad-amount/);
  assert.match(p.no('done', id, '--who', 'ana', '--cost', '2'), new RegExp(`no-evidence[\\s\\S]*ldgr cost --usd 2 --task ${id}`));
});

test('money already spent is never refused, and no decision can make it so', (t) => {
  const p = paid(t, ['--budget', '1']);
  const ids = ['One', 'Two', 'Three'].map((name) => inHand(p, name));
  for (const id of ids) assert.match(p.ok('cost', '--usd', '2', '--task', id), /warned: cost-over-guard/);
  assert.doesNotMatch(p.ok('ready'), /cost-over-guard/);
  assert.ok(!see(p).attention.some((a) => a.id === 'cost-over-guard'));
  const warned = p.lines().filter((l) => l.kind === 'warning' && l.rule === 'cost-over-guard').map((l) => `line:${l.id}`);
  assert.match(p.no('decision', 'stop it', '--rule', 'cost-over-guard', '--mode', 'enforce', ...warned.flatMap((w) => ['--evidence', w])), /only warns/);
  // A ledger that enforced it before this was so records the money all the same.
  const r = append(openProject(p.dir), { kind: 'note', who: 'a', task: ids[0], text: 'before' });
  assert.ok(r.ok);
  p.ok('done', ids[0], ...EV, '--who', 'ana', '--cost', '5');
  assert.equal(see(p).modules.spend.total, 11);
});

test('a cost given at done releases what was held back for the task, and says when it is counted on top', (t) => {
  const p = paid(t);
  const id = inHand(p);
  p.ok('plan', '--est', '3', '--task', id);
  p.ok('cost', '--usd', '1', '--task', id);
  p.ok('plan', '--est', '2', '--task', id, '--run', 'job-1');
  const out = p.ok('done', id, ...EV, '--who', 'ana', '--cost', '2');
  assert.match(out, /warned: cost-added .*\$1\.00 already/);
  const s = see(p).modules.spend;
  assert.deepEqual([s.total, s.reserved], [3, 2], 'a run\'s own plan waits for the run\'s cost');
});

test('tokens on old cost lines count, with the spend module and without', (t) => {
  const p = paid(t);
  const id = inHand(p);
  p.ok('cost', '--usd', '1', '--task', id, '--tokens', '500');
  p.ok('cost', '--usd', '0', '--tokens', '20');
  assert.equal(see(p).modules.spend.tokens, 520);
  p.ok('module', 'off', 'spend');
  assert.equal(see(p).tasks[0].used.tokens, 500);
});

test('a job cannot be switched off while one runs', (t) => {
  const p = project(t, { runs: 'agents,jobs' });
  p.ok('run', '--what', 'load test');
  assert.match(p.no('module', 'off', 'runs'), /runs stays on: 1 run is still running \(R1\)[\s\S]*ldgr run R1 --state done/);
  p.ok('run', 'R1', '--state', 'done');
  p.ok('module', 'off', 'runs');
});

// ---------- the adapter fills it in ----------

test('what a program\'s transcript says is filled in at done, and what was typed wins', (t) => {
  const p = paid(t);
  p.task();
  const dir = tmp(t), transcript = join(dir, 's1.jsonl');
  const message = (id, tokens) => `${JSON.stringify({ message: { id, model: 'claude-test', usage: { input_tokens: tokens, output_tokens: 0, service_tier: 'standard' } } })}\n`;
  writeFileSync(transcript, message('m1', 100));
  const hook = (name, more = {}) => hear(tools(openProject(p.dir)), claude, { hook_event_name: name, session_id: 's1', transcript_path: transcript, ...more }, {});
  const started = p.ok('start', 'T1', '--who', 'ana');
  hook('PostToolUse', { tool_name: 'Bash', tool_input: { command: 'node .ledger/ldgr.mjs start T1 --who ana' }, tool_response: { stdout: started } });
  appendFileSync(transcript, message('m2', 900));
  hook('PreToolUse', { tool_name: 'Bash', tool_input: { command: 'node .ledger/ldgr.mjs done T1 --who ana --evidence test:a' } });
  p.ok('done', 'T1', ...EV, '--who', 'ana');
  const done = p.lines().find((l) => l.kind === 'done');
  assert.deepEqual([done.tokens, done.model, done.price, done.usd], [900, 'claude-test', 'realtime', undefined]);
});

test('the program\'s own limits are the adapter\'s, and its price tier is read or unknown', (t) => {
  assert.equal(ADAPTERS['claude-code'].callMs, 600000);
  const file = join(tmp(t), 't.jsonl');
  const read = (...tiers) => { writeFileSync(file, tiers.map((service_tier, i) => JSON.stringify({ message: { id: `m${i}`, usage: { input_tokens: 1, service_tier } } })).join('\n')); return claude.usage({ transcript_path: file, session_id: 'x' }).price; };
  assert.deepEqual([read('standard', 'priority'), read('batch'), read('batch', 'standard'), read(undefined)], ['realtime', 'batch', null, null]);
});

// ---------- what is left, and what is typical ----------

test('what is left is counted by phase and area, and an area with no tasks says not planned', (t) => {
  const p = project(t, { journey: 'yes' });
  fillDraft(p.dir);
  const at = join(ledgerIn(p.dir), 'contract', 'v1.1', 'journey.yaml');
  appendFileSync(at, '  - { id: D99, stage: empty, name: Payments, capabilities: [] }\n');
  const space = see(p);
  assert.equal(space.left.phases.length, 0, 'no journey until it is released');
  const yaml = spawnSync(process.execPath, ['-e', `const Y=require('yaml'),fs=require('fs'),f=${JSON.stringify(at)},j=Y.parse(fs.readFileSync(f,'utf8'));j.stages.push({id:'empty',name:'Pay'});fs.writeFileSync(f,Y.stringify(j))`], { cwd: join(import.meta.dirname, '..'), encoding: 'utf8' });
  assert.equal(yaml.status, 0, yaml.stderr);
  p.owner('release', 'v1.1', '--by', 'owner');
  const capability = see(p).modules.journey.stages[0].domains[0].capabilities[0].id;
  p.ok('task', 'Slots', '--accept', 'x', '--step', 'a', '--step', 'b', '--capability', capability);
  p.ok('task', 'Loose', '--accept', 'x', '--step', 'a');
  p.ok('start', 'T1', '--who', 'ana');
  p.ok('step', 'T1', '1', '--who', 'ana');
  const left = see(p).left;
  assert.deepEqual([left.tasks, left.steps], [{ passed: 0, left: 2 }, { closed: 1, open: 2 }]);
  const [first, second] = left.phases;
  assert.deepEqual([first.areas[0].tasks, first.areas[0].steps], [{ passed: 0, left: 1 }, { closed: 1, open: 1 }]);
  assert.deepEqual(second.areas[0].tasks, { passed: 0, left: 0 });
  assert.deepEqual(left.adrift.tasks, { passed: 0, left: 1 });
  const S = see(p), page = text(renderPage(S, 'timeline', still()));
  assert.match(page, /What is left .*0 tasks passed, 2 left · 1 step closed, 2 open/);
  assert.match(page, /Payments not planned/);
  assert.match(page, /In no area 1 /);
  assert.ok(navGroups(S).flatMap((g) => g.pages).some((x) => x.id === 'timeline'), 'a project with a journey has the Timeline');
});

test('what is typical is the middle of what finished tasks recorded, with how many; nothing is estimated', (t) => {
  const p = paid(t);
  assert.deepEqual(see(p).left.typical.of, 0);
  for (const [name, tokens, cost] of [['One', '100', '1'], ['Two', '300', null], ['Three', null, '3']]) {
    const id = inHand(p, name);
    p.ok('done', id, ...EV, '--who', 'ana', ...(tokens ? ['--tokens', tokens] : []), ...(cost ? ['--cost', cost] : []));
    p.ok('verdict', id, '--result', 'pass', '--who', 'ben', ...EV);
  }
  const { typical } = see(p).left;
  assert.deepEqual([typical.of, typical.attempts, typical.tokens, typical.usd], [3, { mid: 1, n: 3 }, { mid: 200, n: 2 }, { mid: 2, n: 2 }]);
  assert.equal(typical.seconds.n, 3);
  const page = text(renderPage(see(p), 'timeline', still()));
  assert.match(page, /Typical finished task .*200 .*2 of 3 recorded/);
  assert.doesNotMatch(page, /estimat|forecast|expected/i);
});

test('thirty waves stay readable: the closed ones are one row until it is opened', () => {
  const S = buildView('all', NOW), closed = S.waves.filter((w) => w.status === 'closed').length;
  for (let i = 5; i <= 30; i++) S.waves.push({ ...S.waves[0], id: `W${i}`, title: `Wave ${i}`, status: 'closed', tasks: [S.tasks[0].id] });
  const rows = (html) => html.split('class="wv click"').length - 1, shut = renderPage(S, 'timeline', still({ view: 'list' }));
  assert.ok(rows(shut) <= S.waves.length - closed - 26 + 1, `${rows(shut)} rows`);
  assert.match(text(shut), new RegExp(`Closed waves ${closed + 26}`));
  assert.ok(rows(renderPage(S, 'timeline', still({ view: 'list', folds: { 'waves.closed': true } }))) >= 30);
  assert.ok(renderPage(S, 'timeline', still({ view: 'list', open: 'W9' })).includes('data-at="W9"'), 'an address still finds its wave');
  const bars = (tlOpen) => [...renderPage(S, 'timeline', still({ tlOpen, now: NOW })).matchAll(/class="lab(?: thin)?"/g)].length;
  assert.ok(bars([]) < 8, `${bars([])} rows`);
  assert.ok(bars(['~closed']) >= 30);
});

test('every printed block line that names the agent is refused whole by a shell until a type is picked', (t) => {
  const p = project(t);
  p.task();
  p.ok('start', 'T1', '--who', 'dee');
  const out = [p.ok('go', '--who', 'dee'), p.ok('step', 'T1', '1', '--who', 'dee', '--sure', 'low')].join('\n');
  const lines = out.split('\n').map((l) => /ldgr block T1 .*--type .*/.exec(l)?.[0]).filter(Boolean);
  assert.ok(lines.length >= 2, out);
  for (const line of lines) assert.notEqual(spawnSync('bash', ['-n', '-c', line]).status, 0, line);
});

test('an answer waiting for an agent that took other work is on the Overview, and go tells only its asker to go on', (t) => {
  const p = project(t);
  p.task('One'); p.task('Two'); p.task('Three');
  p.ok('start', 'T1', '--who', 'dee');
  p.ok('block', 'T1', 'Which colour?', '--type', 'access', '--who', 'dee');
  p.ok('start', 'T2', '--who', 'bo');
  p.ok('answer', 'T1', 'blue', '--who', 'ben');
  assert.doesNotMatch(p.ok('go', '--who', 'bo'), /T1 is answered, ready to carry on: go on/);
  const out = p.ok('go', '--who', 'dee');
  assert.match(out, /^ {2}T1 is answered, ready to carry on: go on with it/m);
  const list = out.split('Next\n')[1];
  assert.ok(list.indexOf('T1 is answered, ready to carry on') >= 0 && !/You take T2 over/.test(list), list);
  p.ok('start', 'T3', '--who', 'dee');
  assert.ok(see(p).attention.some((a) => a.type === 'Note' && a.id === 'T1' && /is answered, ready to carry on: dee goes on/.test(a.why)));
});

test('Activity shows how sure a step was', (t) => {
  const p = project(t);
  p.task();
  p.ok('start', 'T1', '--who', 'ana');
  p.ok('step', 'T1', '1', '--who', 'ana', '--sure', 'medium');
  const S = see(p);
  // The page shows one row a task: its lines are inside the row, without the id again, and all of them are a filter away.
  assert.match(text(renderPage(S, 'activity', { ...still(), actOpen: ['T1'] })), /step 1, sure medium/);
  assert.match(text(renderPage(S, 'activity', { ...still(), filters: { activity: 'lines' } })), /T1 step 1, sure medium/);
});

test('the Spend page stays readable with thirty waves: closed waves and a long list of tasks are folded', () => {
  const S = buildView('all', NOW);
  for (let i = 5; i <= 30; i++) { S.waves.push({ ...S.waves[0], id: `W${i}`, status: 'closed' }); S.modules.spend.by_wave.push({ wave: `W${i}`, usd: 1, budget: null, used: null, over: false }); }
  S.modules.spend.by_task = Array.from({ length: 40 }, (_, i) => ({ name: `T${i}`, usd: 1, tokens: null }));
  const html = renderPage(S, 'spend', still()), [waves, rest] = html.split('data-id="spend.closed"');
  assert.match(waves.split('By wave')[1], /W2<\/b>/);
  assert.doesNotMatch(waves.split('By wave')[1], /W30<\/b>/);
  assert.match(text(rest.split('</h4>')[0]), /Closed waves 27/);
  assert.match(html, /data-id="spend\.tasks" data-open="false"/);
  assert.match(renderPage({ ...S, modules: { ...S.modules, spend: { ...S.modules.spend, by_task: S.modules.spend.by_task.slice(0, 3) } } }, 'spend', still()), /data-id="spend\.tasks" data-open="true"/);
});

// ---------- a missing cost is unknown in the headline figures too ----------

const cardOf = (html, title) => text(html.split('<div class="card">').find((c) => c.startsWith(`<h3>${title}</h3>`)) ?? '');
const shown = (p) => { const S = see(p); return { S, spend: renderPage(S, 'spend', still()), overview: renderPage(S, 'overview', still()), foot: text(footer(S)), go: p.ok('go') }; };

test('work finished with no cost recorded reads unknown in every headline figure, never $0', (t) => {
  const p = paid(t, ['--budget', '10']);
  assert.match(p.ok('go'), /^Spend: \$0\.00 of \$10\.00 guard, \$0\.00 reserved$/m, 'before anything is finished, nothing was spent');
  p.ok('module', 'off', 'standards', '--who', 'owner');
  p.ok('wave', '--title', 'First', '--goal', 'it works', '--budget', '4');
  p.task('Slots', '--wave', 'W1', '--budget', '2');
  p.ok('start', 'T1', '--who', 'ana');
  p.ok('done', 'T1', ...EV, '--who', 'ana');
  const { S, spend, overview, foot, go } = shown(p);
  assert.equal(S.modules.spend.total, null);
  assert.match(cardOf(spend, 'Spent'), /^ ?Spent unknown /);
  assert.match(text(spend), /1 finished task has no recorded cost: T1/);
  assert.match(text(spend), /Know what the work costs\. spent unknown, limit \$10\.00/);
  assert.match(cardOf(spend, 'Left'), /Left \$10\.00 /);
  assert.match(cardOf(spend, 'By wave'), /W1 unknown \$4\.00 unknown/);
  assert.match(cardOf(overview, 'Budget'), /^ ?Budget unknown .*1 finished task has no recorded cost/);
  assert.match(overview, /aria-label="unknown spent of \$10\.00"/);
  assert.match(foot, /cost unknown, limit \$10\.00/);
  assert.match(go, /^Spend: unknown, guard \$10\.00, \$0\.00 reserved, 1 finished task has no recorded cost$/m);
  assert.match(p.ok('brief', 'T1'), /^spend {4}unknown of \$2\.00$/m);
  for (const [where, said] of Object.entries({ spend: cardOf(spend, 'Spent'), budget: cardOf(overview, 'Budget'), foot, byWave: cardOf(spend, 'By wave') })) assert.doesNotMatch(said, /\$0\.00/, where);
});

test('where some cost is recorded the sum stays, with how many are unknown beside it', (t) => {
  const p = paid(t);
  const a = inHand(p), b = inHand(p, 'Prices', 'bo');
  p.ok('done', a, ...EV, '--who', 'ana', '--cost', '0.4');
  p.ok('done', b, ...EV, '--who', 'bo');
  const { S, spend, overview, go } = shown(p);
  assert.equal(S.modules.spend.total, 0.4);
  assert.match(cardOf(spend, 'Spent'), /Spent \$0\.400 \$0\.400 today /);
  assert.match(cardOf(overview, 'Budget'), /Budget \$0\.400 no limit set · 1 finished task has no recorded cost/);
  assert.match(go, /^Spend: \$0\.400, \$0\.00 reserved, 1 finished task has no recorded cost$/m);
});

test('a cost of zero that was recorded is $0, not unknown', (t) => {
  const p = paid(t);
  const a = inHand(p);
  p.ok('done', a, ...EV, '--who', 'ana', '--cost', '0');
  assert.equal(see(p).modules.spend.total, 0);
  assert.match(p.ok('go'), /^Spend: \$0\.00, \$0\.00 reserved$/m);
});

// ---------- the prices are the contract's ----------

/** Releases a version of the contract whose ledger rules name these prices. */
function priced(p, version, list) {
  p.ok('draft');
  const rules = join(ledgerIn(p.dir), 'contract', version, 'rules', 'ledger.yaml');
  writeFileSync(rules, `${readFileSync(rules, 'utf8').replace(/^prices:.*\n/m, '')}\nprices: [${list}]\n`);
  p.owner('release', version, '--by', 'owner');
}

test('a project names one more price in its contract, with no change to the tool', (t) => {
  const p = paid(t);
  assert.match(p.ok('help', 'all'), /cost --usd .*--price <batch\|realtime>\]/);
  priced(p, 'v1.1', 'batch, realtime, flex');
  const help = p.ok('help', 'all');
  assert.equal(help.match(/--price <batch\|realtime\|flex>\]/g)?.length, 2, help);
  const a = inHand(p), b = inHand(p, 'Prices', 'bo');
  p.ok('cost', '--usd', '0.1', '--task', a, '--price', 'flex');
  p.ok('done', b, ...EV, '--who', 'bo', '--price', 'flex');
  assert.match(p.no('cost', '--usd', '1', '--price', 'cheap'), /bad-used: "cheap"[\s\S]*batch, realtime, flex/);
  assert.match(text(renderPage(see(p), 'spend', still({ view: 'model' }))), /By batch or real time .*flex/);
  // A price a line recorded stays on it, whatever the list says later.
  priced(p, 'v1.2', 'batch, realtime');
  p.ok('check');
  assert.deepEqual(see(p).tasks.map((x) => x.used.price), ['flex', 'flex']);
});

test('a price the program counted that the project does not list is left out, never refused', (t) => {
  const p = paid(t);
  priced(p, 'v1.1', 'batch, flex');
  p.task();
  const dir = tmp(t), transcript = join(dir, 's1.jsonl');
  const message = (id, tokens) => `${JSON.stringify({ message: { id, model: 'claude-test', usage: { input_tokens: tokens, output_tokens: 0, service_tier: 'standard' } } })}\n`;
  writeFileSync(transcript, message('m1', 100));
  const hook = (name, more = {}) => hear(tools(openProject(p.dir)), claude, { hook_event_name: name, session_id: 's1', transcript_path: transcript, ...more }, {});
  const started = p.ok('start', 'T1', '--who', 'ana');
  hook('PostToolUse', { tool_name: 'Bash', tool_input: { command: 'node .ledger/ldgr.mjs start T1 --who ana' }, tool_response: { stdout: started } });
  appendFileSync(transcript, message('m2', 900));
  hook('PreToolUse', { tool_name: 'Bash', tool_input: { command: 'node .ledger/ldgr.mjs done T1 --who ana --evidence test:a' } });
  p.ok('done', 'T1', ...EV, '--who', 'ana');
  const done = p.lines().find((l) => l.kind === 'done');
  assert.deepEqual([done.tokens, done.price], [900, undefined]);
});
