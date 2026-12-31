import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeOf, homeToWrite } from '../core/home.mjs';

test('homeOf: the default folder is .ldgr inside the user folder', () => {
  assert.equal(homeOf({}, '/people/ana'), '/people/ana/.ldgr');
});

test('homeOf: LDGR_HOME wins when set, and an empty one is ignored', () => {
  assert.equal(homeOf({ LDGR_HOME: '/tmp/h' }, '/people/ana'), '/tmp/h');
  assert.equal(homeOf({ LDGR_HOME: '' }, '/people/ana'), '/people/ana/.ldgr');
});

test('homeOf: a relative LDGR_HOME is refused', () => {
  assert.throws(
    () => homeOf({ LDGR_HOME: 'h' }, '/people/ana'),
    (e) => e.message === 'LDGR_HOME is "h", which is not a full path' &&
      e.fix === 'give the whole path, from the first / on',
  );
});

test('homeToWrite: written only from a terminal, or where LDGR_HOME names a place', () => {
  const refusal = (e) => e.message === 'the shared install is changed only from a terminal' &&
    e.fix === 'run it in your own terminal, or name another place with LDGR_HOME';
  assert.throws(() => homeToWrite({ env: {}, user: '/people/ana', tty: false }), refusal);
  assert.equal(homeToWrite({ env: {}, user: '/people/ana', tty: true }), '/people/ana/.ldgr');
  assert.equal(homeToWrite({ env: { LDGR_HOME: '/tmp/h' }, user: '/people/ana', tty: false }), '/tmp/h');
});

test('homeToWrite: with no terminal, LDGR_HOME may not name the user’s own .ldgr, however it is written', () => {
  const refusal = /only from a terminal/;
  assert.throws(() => homeToWrite({ env: { LDGR_HOME: '/people/ana/.ldgr' }, user: '/people/ana', tty: false }), refusal);
  assert.throws(() => homeToWrite({ env: { LDGR_HOME: '/people/ana/x/../.ldgr' }, user: '/people/ana', tty: false }), refusal);
});
