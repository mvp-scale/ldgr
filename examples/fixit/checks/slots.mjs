// A rerun check: prints one JSON line about the slots a rider is offered.
import { readFileSync } from 'node:fs';

const { slots } = JSON.parse(readFileSync(new URL('./data.json', import.meta.url), 'utf8'));
console.log(JSON.stringify({ offered: slots.filter((s) => !s.taken).slice(0, 3).map((s) => s.at) }));
