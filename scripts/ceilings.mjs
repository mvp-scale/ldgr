// The second half of npm run lint. ESLint counts the functions over a limit, file by file, but not how far over each one is: one that was
// already too large could go on growing. This holds each to the number it has in eslint-ceilings.json.
//   node scripts/ceilings.mjs [--lower]     --lower saves the new numbers after functions got smaller; it never raises one
import { ESLint } from 'eslint';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const KIT = resolve(import.meta.dirname, '..'), KEPT = join(KIT, 'eslint-ceilings.json');

/** Each function over a limit, with its number: "file rule function". Those with the same name are told apart by their order. */
async function sizes() {
  const eslint = new ESLint({ cwd: KIT, applySuppressions: true }), found = {};
  for (const file of await eslint.lintFiles(['adapters', 'bin', 'core', 'modules', 'console'])) {
    for (const { ruleId, message } of file.suppressedMessages) {
      const size = /\((\d+)\)|complexity of (\d+)/.exec(message);
      if (!size) continue;
      const name = `${relative(KIT, file.filePath)} ${ruleId} ${message.split(' has ')[0]}`;
      let key = name;
      for (let n = 2; Object.hasOwn(found, key); n++) key = `${name} (${n})`;
      found[key] = Number(size[1] ?? size[2]);
    }
  }
  return found;
}

const now = await sizes(), kept = JSON.parse(readFileSync(KEPT, 'utf8'));
const grown = Object.keys(now).filter((key) => now[key] > (kept[key] ?? 0));
for (const key of grown) console.log(`${key}: ${now[key]}, was ${kept[key] ?? 'not on the list'}. Make it smaller.`);
if (grown.length) process.exitCode = 1;
else if (process.argv.includes('--lower')) writeFileSync(KEPT, `${JSON.stringify(now, null, 2)}\n`);
else console.log(`${Object.keys(now).length} sizes over a limit, none grown`);
