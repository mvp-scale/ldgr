// The ledger and the console as one: a project driven through the real command, then every page drawn from the view it really gives.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { view } from '../core/view.mjs';
import { openProject } from '../core/store.mjs';
import { renderDrawer, renderPage } from '../console/render.js';
import { project } from './helpers.mjs';

const text = (html) => html.replace(/<[^>]*>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ');

test('what the ledger records about the stack is what the pages say', (t) => {
  const p = project(t, { research: 'yes' });
  const url = 'https://example.org/postgres', E = ['--evidence', `url:${url}`], note = ['--evidence', 'file:notes.txt'];
  const finish = (id, result = 'pass', ...more) => { p.ok('done', id, '--who', 'ana', ...note); p.ok('verdict', id, '--result', result, '--who', 'ben', ...note, ...more); };
  p.ok('goal', 'Never lose an order', '--measure', 'lost orders', '--target', '0 of 100');
  p.ok('standards', '--start', 'base,database');
  p.ok('wave', '--title', 'Sync', '--goal', 'Both shops agree', '--area', 'database', '--moves', 'G1');
  p.task('Store orders', '--wave', 'W1');
  // Two recons propose for one area: the first to pass holds, the other's pick is struck although its task passed.
  for (const n of [2, 3]) {
    p.task(`Recon ${n}`, '--recon', 'database', '--wave', 'W1'); p.ok('start', `T${n}`, '--who', 'ana');
    p.ok('decision', `Recon ${n} says so`, '--pick', n === 2 ? 'Postgres' : 'SQLite', '--area', 'database', ...E, '--from', `T${n}`, '--who', 'ana');
  }
  p.ok('source', '--url', url, '--hash', 'a1b2c3', '--task', 'T2', 'Writers do not block readers');
  finish('T2'); finish('T3');
  p.ok('decision', 'The owner says yes', '--approves', 'database', ...note, '--who', 'owner');
  p.ok('start', 'T1', '--who', 'ana'); finish('T1', 'fail', '--failed', '1,S6');
  p.ok('postmortem', 'T1', '--cause', 'skill', '--resolution', 'retry', '--who', 'ana', ...note, 'no way back was written');
  p.ok('start', 'T1', '--who', 'ana');
  p.ok('decision', 'One file is enough', '--pick', 'SQLite', '--area', 'database', '--supersedes', 'D1', ...E);
  p.ok('wave', '--title', 'Texts', '--goal', 'Riders are told', '--area', 'sms');
  p.task('Send a text', '--wave', 'W2');
  p.ok('exception', 'T4', '--rule', 'wave-not-ready', ...note, 'a trial');

  const S = view(openProject(p.dir)), ui = { now: Date.now(), waveOpen: ['W1', 'W2'], waveFilter: 'all', tlOpen: [], actOpen: [] };
  const page = (name, more = {}) => text(renderPage(S, name, { ...ui, ...more }));
  assert.match(page('decisions'), /D2 replaced by D1 database: SQLite/, 'struck by a pass, so it does not say its task failed');
  assert.doesNotMatch(page('decisions'), /did not pass/);
  assert.match(page('built'), /database SQLite .*recorded by .*waits for the owner's yes.*sms not chosen yet W2 waits for it/);
  assert.match(page('built', { open: 'database' }), /Earlier D1 Postgres: Recon 2 says so replaced by D4.*T1 Store orders In progress started on Postgres/);
  assert.match(page('built', { open: 'database' }), /saved a1b2c3.*broken on T1/);
  assert.match(page('waves'), /Built on: database: SQLite .*Held to: S1 · .*S6.*Built on: sms: not chosen yet .*Waiting: no practices for sms; nothing chosen for sms/);
  assert.match(page('lessons'), /T1 .*S6 A change to a live table can be undone no way back was written/);
  assert.match(page('rules'), /T4 wave-not-ready a trial/);
  // W2 and its task name no goal, so they are held to the one in force, as their briefs say: the chain starts at the goal for all of it.
  assert.match(page('goals'), /Parts database: SQLite waits for the owner's yes · sms: not chosen yet Waves W1 , W2 Tasks 2 of 4 passed T1 , T2 , T3 , T4/);
  assert.match(text(renderDrawer(S, { task: 'T1' }, ui)), /T1 · W1 .*Built on database: Postgres since replaced by SQLite, which waits for the owner's yes/);
  assert.match(text(renderDrawer(S, { task: 'T4' }, ui)), /Moves G1 Never lose an order Built on sms: not chosen yet/);
  assert.match(page('decisions'), /D3 yes to database The owner says yes covered database: Postgres, since replaced by D4/);
  assert.match(page('activity'), /decision database: SQLite\. One file is enough.*decision yes to database\. The owner says yes/);
  for (const id of ['T1', 'T2', 'T3', 'T4']) assert.doesNotMatch(renderDrawer(S, { task: id }, ui), /\bundefined\b|\bNaN\b|\bnull\b/, id);
});
