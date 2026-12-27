// Sources: every outside page or document the work collected, by address and content hash, so nothing is read twice.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { LIMITS, Violation } from '../core/engine.mjs';

const norm = (h) => String(h ?? '').trim().toLowerCase();
/** What a source line says when nothing was typed with it. Anything else is its note. */
const plain = (url) => `source ${url ?? ''}`.slice(0, LIMITS.text);

function fileHash(path) {
  try {
    return createHash('sha256').update(readFileSync(path)).digest('hex');
  } catch (e) {
    throw new Violation('bad-source', `cannot read ${path}: ${e.code}`, 'give a readable file, or --hash');
  }
}

export default {
  id: 'sources',
  on: { research: ['yes'] },
  kinds: ['source'],
  dayOne: ['bad-source-line', 'duplicate-source'],
  init: () => ({ items: [] }),
  check(st, l, { bad }) {
    if (l.kind !== 'source') return;
    if (typeof l.url !== 'string' || !l.url.trim()) bad('bad-source-line', 'a source line states its address', 'add --url <address>');
    if (typeof l.content_hash !== 'string' || !norm(l.content_hash)) bad('bad-source-line', 'a source line holds a hash of its content', 'add --hash <hash> or --file <path>');
    const same = st.mod.sources.items.find((s) => norm(s.hash) === norm(l.content_hash));
    if (same) bad('duplicate-source', `this content is already recorded (${same.url}, ${same.ts.slice(0, 10)})`, 'use the recorded source; do not collect it again');
    if (l.task && !st.tasks[l.task]) bad('unknown-task', `no task "${l.task}"`, 'name a task that exists, or none');
  },
  commit(st, l) {
    if (l.kind === 'source') st.mod.sources.items.push({ ts: l.ts, url: l.url, hash: l.content_hash, task: l.task ?? null, note: l.text === plain(l.url) ? '' : l.text });
  },
  verbs: {
    source: {
      usage: 'source --url <address> (--hash <h> | --file <path>) [--task T1] ["note"]',
      flags: ['--url', '--hash', '--file', '--task'],
      line: ({ who, text, flag }) => {
        const url = flag.one('--url');
        const hash = flag.one('--hash') ?? (flag.one('--file') ? fileHash(flag.one('--file')) : undefined);
        return { kind: 'source', who, url, content_hash: hash, task: flag.one('--task'), text: text || plain(url) };
      },
    },
    'has-source': {
      usage: 'has-source <address|hash>    exit 0 when already recorded, 1 when not',
      run: ({ st, args }) => {
        if (!args[0]) { console.log('usage: ldgr has-source <address|hash>'); return 2; }
        const hits = st.mod.sources.items.filter((s) => s.url === args[0] || norm(s.hash) === norm(args[0]));
        for (const s of hits) console.log(`yes  ${s.url}  ${s.hash}  ${s.ts.slice(0, 10)}${s.task ? `  ${s.task}` : ''}`);
        if (!hits.length) console.log('no');
        return hits.length ? 0 : 1;
      },
    },
  },
  view(st) {
    const items = [...st.mod.sources.items].reverse();
    return { total: items.length, items };
  },
};
