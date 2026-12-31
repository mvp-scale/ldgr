// The owner of a practice project at their own terminal: a stand-in terminal (../tty.mjs) types the passphrase, and the key is set the
// first time it is needed. A real project has neither: there is only the person and their terminal.
import { ledgerIn, programIn } from '../folder.mjs';
import '../own-home.mjs';
import { spawnSync } from 'node:child_process'; import { readFileSync } from 'node:fs'; import { join, resolve } from 'node:path'; import { pathToFileURL } from 'node:url';
const TTY = `--import=${pathToFileURL(resolve(import.meta.dirname, '../tty.mjs')).href}`, PASS = 'four plain words on a shelf';
export function asOwner(dir, args, tool) {
  const type = (words, a) => spawnSync('node', [programIn(dir, tool), ...a], { cwd: dir, encoding: 'utf8', env: { ...process.env, LDGR_WHO: '', NODE_OPTIONS: TTY, LDGR_TYPE: JSON.stringify(words) } });
  if (!readFileSync(join(ledgerIn(dir), 'ledger.jsonl'), 'utf8').includes('"kind":"key"')) { const k = type([PASS, PASS], ['key', '--who', 'pam']); if (k.status) return { ok: false, out: (k.stdout + k.stderr).trim() }; }
  const r = type([PASS], args);
  return { ok: r.status === 0, out: (r.status ? r.stdout + r.stderr : r.stdout).trim() };
}
