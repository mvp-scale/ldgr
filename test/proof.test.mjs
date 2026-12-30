// A proof that names a file must be there: `test:` and `file:` are looked up from the project folder when the line is written, and never
// again. A command, a commit or an address is taken as said.
import assert from 'node:assert/strict';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { test } from 'node:test';
import { append, openProject } from '../core/store.mjs';
import { atTerminal, project, tmp } from './helpers.mjs';

const put = (p, name, text = '') => { mkdirSync(dirname(join(p.dir, name)), { recursive: true }); writeFileSync(join(p.dir, name), text); };
/** The command is refused for the proof it names, says where it looked, and writes nothing. */
function refused(p, path, ...args) {
  const before = p.read(), out = p.no(...args);
  assert.match(out, /^refused: proof-missing: /m, out);
  assert.ok(out.includes(`looked for ${path}`), out);
  assert.equal(p.read(), before, 'nothing is written');
  return out;
}

test('a test: or file: proof that is not there is refused, on every line that cites one', (t) => {
  const p = project(t), at = join(p.dir, 'no/such/file'), gone = ['--evidence', 'test:no/such/file'], here = ['--evidence', 'test:here.mjs'];
  put(p, 'here.mjs');
  p.task();
  p.ok('start', 'T1', '--who', 'ana');
  refused(p, at, 'done', 'T1', '--who', 'ana', ...gone);
  refused(p, at, 'done', 'T1', '--who', 'ana', ...here, ...gone);                                   // one of two is enough
  p.ok('done', 'T1', '--who', 'ana', ...here);
  refused(p, at, 'verdict', 'T1', '--result', 'fail', '--who', 'ben', '--evidence', 'file:no/such/file');
  p.ok('verdict', 'T1', '--result', 'fail', '--who', 'ben', ...here);
  const why = ['postmortem', 'T1', '--cause', 'skill', '--resolution', 'retry', '--who', 'ben', 'it was rushed'];
  refused(p, at, ...why, ...gone);
  p.ok(...why, ...here);
  refused(p, at, 'decision', 'We round up', '--who', 'ana', ...gone);
  refused(p, at, 'focus', '--order', 'T1', '--who', 'ana', ...gone, 'it comes first');
  refused(p, at, 'task', 'B1', 'Cents go missing', '--accept', 'none lost', '--severity', 'high', '--blast', 'system', '--who', 'ana', ...gone);
  p.ok('goal', 'Bills split to the cent', '--measure', 'bills that differ', '--target', '0 of 200', '--who', 'ana');
  refused(p, at, 'goal', 'G1', '--now', '0 of 200', '--who', 'ana', ...gone);
  p.ok('goal', 'G1', '--now', '0 of 200', '--who', 'ana', ...here);
});

test('nobody is asked to sign a line that would be refused for its proof', (t) => {
  const p = project(t), at = join(p.dir, 'no/such/file');
  const args = ['exception', 'T1', '--rule', 'no-steps', '--evidence', 'test:no/such/file', '--who', 'owner', 'one step is enough'];
  p.task();
  const without = refused(p, at, ...args);                                                          // no key yet
  p.key();
  const before = p.read(), signing = p.call(args, { env: atTerminal() });
  for (const out of [without, signing.out]) {
    assert.match(out, /proof-missing/);
    assert.doesNotMatch(out, /passphrase|needs the owner/i, out);
  }
  assert.equal(signing.code, 1, signing.out);
  assert.equal(p.read(), before);
});

test('a line that is wrong in a more telling way is refused for that', (t) => {
  const p = project(t);
  p.task();
  p.ok('start', 'T1', '--who', 'ana');
  p.ok('done', 'T1', '--who', 'ana', '--evidence', 'command:npm test');
  assert.match(p.no('verdict', 'T1', '--result', 'pass', '--who', 'ana', '--evidence', 'test:no/such/file'), /self-verdict/);
});

test('a path is read as people write it, with a :line or a #part, in the project or outside it', (t) => {
  const p = project(t), away = join(tmp(t), 'away.log');
  writeFileSync(away, '');
  put(p, 'tests/login.test.mjs');
  put(p, 'odd#name:2.txt');
  let n = 0;
  const cite = (ref) => ['decision', `Choice number ${(n += 1)}`, '--who', 'ana', '--evidence', ref];
  for (const ref of ['test:tests/login.test.mjs', 'test:tests/login.test.mjs:12', 'file:tests/login.test.mjs:12:5', 'file:tests/login.test.mjs:12-20',
    'test:tests/login.test.mjs#rejects a bad password', 'file:tests/login.test.mjs#L3', 'test:tests/login.test.mjs#case #2', 'test:tests',
    'file:odd#name:2.txt', 'file:odd#name:2.txt:7', `file:${away}`, `file:${relative(p.dir, away)}:3`]) p.ok(...cite(ref));
  // What is not a test or a file is taken as said.
  for (const ref of ['command:npm run no-such', 'commit:0123abc', 'url:https://example.org/none', 'validate:npm test green']) p.ok(...cite(ref));
  refused(p, join(p.dir, 'tests/gone.mjs'), ...cite('test:tests/gone.mjs:12'));
  refused(p, join(p.dir, 'tests/gone.mjs'), ...cite('path:tests/gone.mjs:12'));                          // a file by another name
  refused(p, join(p.dir, 'tests/gone.mjs'), ...cite('test:tests/gone.mjs#a part'));
  refused(p, `${away}.old`, ...cite(`file:${away}.old`));
  refused(p, join(p.dir, ':3'), ...cite('file::3'));                                                  // a line of no file
});

test('the way out it names works as typed', (t) => {
  const p = project(t);
  p.task();
  p.ok('start', 'T1', '--who', 'ana');
  const out = refused(p, join(p.dir, 'no.mjs'), 'done', 'T1', '--who', 'ana', '--evidence', 'test:no.mjs');
  const fix = /--evidence command:"([^"]+)"/.exec(out);
  assert.ok(fix, out);
  p.ok('done', 'T1', '--who', 'ana', '--evidence', `command:${fix[1]}`);
});

test('history is not judged again, and an imported line is taken as it was', (t) => {
  const p = project(t);
  put(p, 'once.mjs');
  p.task();
  p.ok('start', 'T1', '--who', 'ana');
  p.ok('done', 'T1', '--who', 'ana', '--evidence', 'test:once.mjs');
  rmSync(join(p.dir, 'once.mjs'));
  p.ok('check');
  p.ok('brief', 'T1');
  p.ok('verdict', 'T1', '--result', 'pass', '--who', 'ben', '--evidence', 'command:npm test');
  const old = append(openProject(p.dir), { kind: 'decision', who: 'ana', text: 'Cents go to the first', imported: true, evidence: [{ type: 'file', ref: 'long/gone.md' }] });
  assert.equal(old.ok, true, old.why);
});
