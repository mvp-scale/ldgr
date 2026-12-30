// Found by the last review before the first public version. Each was reproduced here before it was fixed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { view } from '../core/view.mjs';
import { openProject } from '../core/store.mjs';
import { renderPage } from '../console/render.js';
import { KIT, project } from './helpers.mjs';

const see = (p) => view(openProject(p.dir)).modules.standards;
const held = (p) => see(p).practices.filter((x) => !x.superseded && !x.proposed).map((x) => x.text);
const flat = (s) => s.replace(/\s+/g, ' ');
const recon = (p, area = 'money', ...more) => p.ok('task', `Recon: ${area}`, '--recon', area, '--accept', 'a goal and practices', '--step', 'look', ...more);
const practice = (p, text, id, ...more) => p.ok('practice', text, '--check', 'c', '--area', 'money', '--from', id, ...more);
const pass = (p, id, who = 'ben') => ['verdict', id, '--result', 'pass', '--who', who, '--evidence', 'file:n'];
const done = (p, id) => p.ok('done', id, '--who', 'ana', '--evidence', 'file:n');

test('1: whoever proposed something cannot pass it, even if someone else did the task', (t) => {
  const p = project(t);
  recon(p); p.ok('start', 'T1', '--who', 'ana');
  practice(p, 'Whole cents', 'T1', '--who', 'Ben'); done(p, 'T1');
  assert.match(p.no(...pass(p, 'T1')), /self-verdict.*proposed/);
  p.ok(...pass(p, 'T1', 'cy'));
  assert.deepEqual(held(p), ['Whole cents']);
});

test('2: a recon that leaves a gap says so, and does not say the work can start', (t) => {
  const p = project(t);
  p.ok('wave', '--title', 'A', '--goal', 'b', '--area', 'money'); recon(p, 'money', '--wave', 'W1');
  p.ok('start', 'T1', '--who', 'ana'); done(p, 'T1');
  const out = p.ok(...pass(p, 'T1'));
  assert.doesNotMatch(out, /can start/); assert.match(out, /still paused: no goal that can be measured, and no practices for money/);
});

test('3: the way round a recon that the pause prints really opens the wave', (t) => {
  const p = project(t);
  p.ok('decision', 'Whole cents need no tool', '--pick', 'none', '--area', 'money', '--evidence', 'file:n');
  p.ok('wave', '--title', 'A', '--goal', 'b', '--area', 'money'); p.task('One', '--wave', 'W1');
  const out = p.no('start', 'T1', '--who', 'ana');
  assert.match(out, /ldgr standards --start base,money/); assert.match(out, /ldgr goal "what must be true, max 15 words" --measure/);
  p.ok('standards', '--start', 'base,money'); p.ok('goal', 'what must be true', '--measure', 'what is counted', '--target', '0 of 200');
  p.ok('start', 'T1', '--who', 'ana');
});

test('4: an area is a plain word in every command printed, however it was typed, and a practice has one', (t) => {
  const p = project(t);
  const out = p.ok('wave', '--title', 'A', '--goal', 'b', '--area', 'R&D; $(x)');
  assert.match(out, /--recon r-d-x /); assert.doesNotMatch(out, /[&;$]\S*(d|x)\b/);
  assert.match(p.no('practice', 'x', '--check', 'c', '--area', 'ui,database'), /one area/);
  p.ok('practice', 'Kept', '--check', 'c', '--area', 'Santé & soins');
  p.task('One', '--area', 'santé  soins');
  assert.match(p.ok('brief', 'T1'), /Kept/);
});

test('5: two recons that propose the same thing leave one of it', (t) => {
  const p = project(t);
  p.ok('practice', 'Round often', '--check', 'c', '--area', 'money');
  for (const id of ['T1', 'T2']) { recon(p, 'money', '--why', `the look of ${id}`); p.ok('start', id, '--who', 'ana'); practice(p, 'Round once', id, '--supersedes', 'S1'); p.ok('goal', 'Never lose a cent', '--measure', 'm', '--target', '0', '--from', id); done(p, id); }
  p.ok(...pass(p, 'T1')); p.ok(...pass(p, 'T2'));
  assert.deepEqual(held(p), ['Round once']);
  assert.equal(see(p).goals.filter((g) => !g.superseded && !g.proposed).length, 1);
});

test('6 and 7: --from names a task in hand, and says what to do when it is not', (t) => {
  const p = project(t);
  const goal = (from) => p.no('goal', 'g', '--measure', 'm', '--target', 't', '--from', from);
  for (const odd of ['t1', 'K1', 'x']) assert.match(goal(odd), /not a task/);
  recon(p); assert.match(goal('T1'), /fix: ldgr start T1/);
  p.ok('start', 'T1', '--who', 'ana'); done(p, 'T1'); p.ok(...pass(p, 'T1'));
  const out = goal('T1');
  assert.doesNotMatch(out, /ldgr start T1/); assert.match(out, /ldgr task "Recon/);
});

test('8: following the printed steps of a recon, or the README by hand, warns about nothing', (t) => {
  const p = project(t);
  recon(p); assert.match(p.ok('start', 'T1', '--who', 'ana'), /ldgr step T1 1/);
  const readme = readFileSync(join(KIT, 'README.md'), 'utf8');
  assert.ok((readme.match(/^ldgr step T1 /gm) ?? []).length === (/^ldgr task .*$/m.exec(readme)[0].match(/--step/g) ?? []).length);
});

test('10: a recon brief names only commands that run', (t) => {
  const p = project(t);
  recon(p, 'all'); assert.doesNotMatch(flat(p.ok('brief', 'T1')), /lessons ,/);
  p.ok('module', 'off', 'knowledge');
  assert.doesNotMatch(p.ok('brief', 'T1'), /ldgr lessons/);
});

test('11: standards cannot be switched off while a proposal waits, or it would pass unseen', (t) => {
  const p = project(t);
  recon(p); p.ok('start', 'T1', '--who', 'ana'); practice(p, 'Whole cents', 'T1');
  assert.match(p.no('module', 'off', 'standards'), /T1/);
  done(p, 'T1'); p.ok(...pass(p, 'T1')); p.ok('module', 'off', 'standards');
});

test('12: what was never held is not listed as no longer held', (t) => {
  const p = project(t);
  p.ok('practice', 'Held', '--check', 'c', '--area', 'all');
  recon(p); p.ok('start', 'T1', '--who', 'ana'); practice(p, 'Struck out', 'T1'); done(p, 'T1');
  p.ok('verdict', 'T1', '--result', 'fail', '--who', 'ben', '--evidence', 'file:n');
  assert.doesNotMatch(renderPage(view(openProject(p.dir)), 'standards', { folds: { 'st.gone': true } }), /Struck out/);
});
