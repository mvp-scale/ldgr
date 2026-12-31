import { homedir } from 'node:os';
import { join } from 'node:path';
import { Refused } from './store.mjs';

/** The shared install's folder: LDGR_HOME when set and not empty, else .ldgr inside the user's folder. */
export function homeOf(env = process.env, user = homedir()) {
  const set = env.LDGR_HOME;
  if (set) {
    if (!set.startsWith('/')) throw new Refused(`LDGR_HOME is "${set}", which is not a full path`, 'give the whole path, from the first / on');
    return set;
  }
  return join(user, '.ldgr');
}

/** The same folder, only when it may be written: LDGR_HOME is set, or the caller says a terminal is attached. */
export function homeToWrite({ env = process.env, user = homedir(), tty }) {
  const home = homeOf(env, user);
  if (!env.LDGR_HOME && !tty) {
    throw new Refused('the shared install is changed only from a terminal', 'run it in your own terminal, or name another place with LDGR_HOME');
  }
  return home;
}
