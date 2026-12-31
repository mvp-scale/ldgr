import { realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { Refused } from './store.mjs';

/** Where a path really is, links followed, as far as it exists. */
export function realOf(path) {
  try { return realpathSync(path); } catch { const up = dirname(path); return up === path ? path : join(realOf(up), basename(path)); }
}

/** The shared install's folder: LDGR_HOME when set and not empty, else .ldgr inside the user's folder. */
export function homeOf(env = process.env, user = homedir()) {
  const set = env.LDGR_HOME;
  if (set) {
    if (!set.startsWith('/')) throw new Refused(`LDGR_HOME is "${set}", which is not a full path`, 'give the whole path, from the first / on');
    return set;
  }
  return join(user, '.ldgr');
}

/** The same folder, only when it may be written: a terminal is attached, or LDGR_HOME names a place that is not the user's own .ldgr. */
export function homeToWrite({ env = process.env, user = homedir(), tty }) {
  const home = homeOf(env, user);
  if (!tty && (!env.LDGR_HOME || realOf(resolve(home)) === realOf(join(user, '.ldgr')))) {
    throw new Refused('the shared install is changed only from a terminal', 'run it in your own terminal, or name another place with LDGR_HOME');
  }
  return home;
}
