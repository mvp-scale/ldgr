// What a brief must not lose: why the last try failed, the question a blocked task waits on, and the decisions and assumptions that apply.
import assert from 'node:assert/strict';
import test from 'node:test';
import { LIMITS } from '../core/engine.mjs';
import { project } from './helpers.mjs';

const flat = (s) => s.replace(/\s+/g, ' ');
const base = (t) => { const p = project(t); p.ok('standards', '--start', 'base,money'); p.ok('goal', 'No wrong balance', '--measure', 'wrong balances', '--target', '0 of 200'); return p; };
const failed = (p) => {
  p.ok('start', 'T1', '--who', 'ana'); p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a');
  p.ok('verdict', 'T1', '--result', 'fail', '--failed', '1', '--who', 'ben', '--evidence', 'test:b', 'the link does not open on a phone');
};

test('a retry is told why the last try failed, until the task passes', (t) => {
  const p = base(t);
  p.task();
  assert.doesNotMatch(p.ok('brief', 'T1'), /^failed/m);
  failed(p);
  assert.match(flat(p.ok('brief', 'T1')), /failed the link does not open on a phone not met: 1\. it works/);
  p.ok('postmortem', 'T1', '--cause', 'task-definition', '--resolution', 'retry', '--who', 'ana', '--evidence', 'test:b', 'nobody named the phone');
  p.ok('start', 'T1', '--who', 'cat');
  assert.match(flat(p.ok('brief', 'T1')), /failed the link does not open on a phone not met: 1\. it works because nobody named the phone \(task-definition\)/);
  p.ok('done', 'T1', '--who', 'cat', '--evidence', 'test:c'); p.ok('verdict', 'T1', '--result', 'pass', '--who', 'ben', '--evidence', 'test:d');
  assert.doesNotMatch(p.ok('brief', 'T1'), /^(failed|because)/m);
});

test('a second failure does not carry the reason given for the first', (t) => {
  const p = base(t);
  p.task(); failed(p);
  p.ok('postmortem', 'T1', '--cause', 'skill', '--resolution', 'retry', '--who', 'ana', '--evidence', 'test:b', 'the first reason');
  failed(p);
  assert.doesNotMatch(p.ok('brief', 'T1'), /the first reason/);
});

test('a verdict with no words still says what was not met and where the proof is', (t) => {
  const p = base(t);
  p.task(); p.ok('start', 'T1', '--who', 'ana'); p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:a');
  p.ok('verdict', 'T1', '--result', 'fail', '--who', 'ben', '--evidence', 'test:b');
  assert.match(flat(p.ok('brief', 'T1')), /failed see test:b not met: 1\. it works/);
});

test('a blocked task says what it waits on, and stops saying so once it moves again', (t) => {
  const p = base(t);
  p.task(); p.ok('start', 'T1', '--who', 'ana'); p.ok('block', 'T1', 'which payment provider?', '--who', 'ana');
  assert.match(p.ok('brief', 'T1'), /^waits on which payment provider\?$/m);
  p.ok('answer', 'T1', 'the one we have', '--who', 'ben');
  p.ok('start', 'T1', '--who', 'ana');
  assert.doesNotMatch(p.ok('brief', 'T1'), /^waits on/m);
});

test('a brief carries the standing decisions for its area and for every area, and no others', (t) => {
  const p = base(t);
  p.task('Take a deposit', '--area', 'money'); p.task('Draw a page', '--area', 'ui');
  const decide = (text, ...rest) => p.ok('decision', text, '--evidence', 'file:notes.txt', '--who', 'owner', ...rest);
  decide('Deposits are a flat fee', '--area', 'money');
  decide('Deposits are 10 percent', '--area', 'Money', '--supersedes', 'D1');
  decide('Written in TypeScript', '--area', 'all');
  const [money, ui] = ['T1', 'T2'].map((id) => p.ok('brief', id));
  assert.match(money, /^decided {2}D2 Deposits are 10 percent$/m);
  assert.doesNotMatch(money, /flat fee/);
  assert.match(ui, /^decided {2}D3 Written in TypeScript$/m);
  assert.doesNotMatch(ui, /Deposits/);
});

test('a decision with no area is kept, and its writer is told that no brief shows it', (t) => {
  const p = base(t);
  const said = p.ok('decision', 'Deposits are a flat fee', '--evidence', 'file:n', '--who', 'owner');
  assert.match(said, /No brief will show D1.*--area <area>\|all --supersedes D1/);
  assert.doesNotMatch(p.ok('decision', 'With an area', '--area', 'money', '--evidence', 'file:n', '--who', 'owner'), /No brief/);
  p.task('Take a deposit', '--area', 'money');
  assert.doesNotMatch(p.ok('brief', 'T1'), /flat fee/);
});

test('a brief carries the assumptions near its task, whole, and drops the replaced ones', (t) => {
  const p = base(t), long = 'riders will pay a tenth up front '.repeat(6).slice(0, 105).trim();
  p.task('Take a deposit', '--area', 'money');
  p.ok('assumption', 'Riders will pay a flat fee', '--scope', 'money'); p.ok('assumption', long, '--scope', 'money', '--supersedes', 'A1');
  p.ok('assumption', 'Screens are small', '--scope', 'ui');
  const b = p.ok('brief', 'T1');
  assert.ok(flat(b).includes(`assumed A2 ${long}`), b);
  assert.doesNotMatch(b, /flat fee|Screens are small/);
  for (const l of b.split('\n')) assert.ok(l.length <= LIMITS.width, l);
});
