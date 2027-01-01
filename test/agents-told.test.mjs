// What agents in a project are told: which `go` is theirs, when to stop and ask, and a note before stopping. The words are short, so each
// sentence is held here, in AGENTS.md, in the Claude Code skill and in the command list.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { skillText } from '../core/agents.mjs';
import { KIT, project } from './helpers.mjs';

const LEVELS = ['`ldgr go --who <you>`', '`ldgr go`', '`ldgr go all`', '`ldgr go W1`'];
const SENTENCES = {
  'stop and ask': /touches a goal, the stack or another package's files[^\n]*`block`[^\n]*Any other choice[^\n]*`note`/,
  'a note before stopping': /Before you stop[^\n]*`note`[^\n]*never written cannot be listed/,
  'safe to clear': /first line[^\n]*safe to clear/,
};
/** Said where the program takes `--eta`, which the reports module adds. */
const HOW_LONG = /how long it should take[^\n]*`--eta \+45m`[^\n]*move it/;

function says(where, text) {
  for (const level of LEVELS) assert.ok(text.includes(level), `${where} does not name ${level}`);
  for (const [what, re] of Object.entries(SENTENCES)) assert.match(text, re, `${where}: ${what}`);
}

test('agents are told the levels of go, to stop and ask, and to note before stopping', (t) => {
  const p = project(t);
  says('AGENTS.md', readFileSync(join(p.dir, 'AGENTS.md'), 'utf8'));
  says('the skill', skillText(['sessions', 'reports']));
  assert.match(readFileSync(join(p.dir, 'AGENTS.md'), 'utf8'), HOW_LONG);
  assert.match(skillText(['sessions', 'reports']), HOW_LONG);
  assert.doesNotMatch(skillText(['sessions']), /--eta/);
});

test('each level named is the screen it prints', (t) => {
  const p = project(t);
  p.ok('wave', '--title', 'First', '--goal', 'g');
  const top = (...args) => p.ok('go', ...args).split('\n')[0];
  assert.match(top('--who', 'ana'), /^ana · worker · safe to clear: /);
  assert.match(top(), / · lead · safe to clear: /);
  assert.match(top('all'), / · planner · safe to clear: /);
  assert.match(top('W1'), / · planner W1 · safe to clear: /);
});

test('without sessions the skill names no go, and still says when to stop and ask', () => {
  const skill = skillText([]);
  assert.doesNotMatch(skill, /ldgr go|safe to clear/);
  assert.match(skill, SENTENCES['stop and ask']);
  assert.match(skill, /Before you stop[^\n]*`note`/);
});

test('the command list says the same', () => {
  const text = readFileSync(join(KIT, 'docs', 'commands.md'), 'utf8');
  for (const level of ['`ldgr go`', '`ldgr go --who ana`', '`ldgr go all`', '`ldgr go W1`']) assert.ok(text.includes(level), level);
  assert.match(text, /touches a goal, the stack or another package's files/);
  assert.match(text, /never written cannot be listed/);
  assert.match(text, /safe to clear/);
});
