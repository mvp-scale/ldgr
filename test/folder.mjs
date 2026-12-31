// Where a project keeps its ledger: the one place the tests and simulations name the folder. A new project's is .ldgr/, an older one's
// .ledger/; with neither there yet, it is the one `init` makes.
import { existsSync, renameSync } from 'node:fs';
import { join } from 'node:path';

const NEW = '.ldgr', OLD = '.ledger', MADE = NEW;
// A kept run of a simulation may hold the ledger alone, without its settings, so either of the two tells.
export const ledgerIn = (dir) => join(dir, [NEW, OLD].find((name) => ['config.yaml', 'ledger.jsonl'].some((f) => existsSync(join(dir, name, f)))) ?? MADE);
/** A project just set up, given the folder's older name: for what still has to hold in a project of an older version. */
export const asOld = (dir) => renameSync(join(dir, NEW), join(dir, OLD));
/** The program a project is typed with: its own copy where an older version left one, else `tool`, the program under test. */
export const programIn = (dir, tool) => { const own = join(ledgerIn(dir), 'ldgr.mjs'); return existsSync(own) ? own : tool; };
