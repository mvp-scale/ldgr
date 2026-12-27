// A rerun check: prints one JSON line about the shop listing.
import { readFileSync } from 'node:fs';

const { shops } = JSON.parse(readFileSync(new URL('./data.json', import.meta.url), 'utf8'));
console.log(JSON.stringify({ shops_listed: shops.length, free_shop_first: shops[0].free }));
