// Where a project keeps its ledger: the one place the tests and simulations name the folder. A new project's is .ldgr/, an older one's
// .ledger/; with neither there yet, it is the one `init` makes.
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const NEW = '.ldgr', OLD = '.ledger', MADE = OLD;
export const ledgerIn = (dir) => join(dir, [NEW, OLD].find((name) => existsSync(join(dir, name, 'config.yaml'))) ?? MADE);
