// Build server/src/precor-catalogue.json by walking Precor's QR short codes.
// Usage: node server/scripts/scrape-precor.mjs [prefix ...]   (default: vsl)
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolvePrecorCode } from '../src/precor.js';

const OUT = new URL('../src/precor-catalogue.json', import.meta.url);
const prefixes = process.argv.slice(2).length ? process.argv.slice(2) : ['vsl'];
const CONCURRENCY = 4; // be polite to Precor's servers

const codes = prefixes.flatMap((p) => Array.from({ length: 900 }, (_, i) => `${p}${i + 100}`));
// Merge with what's already there so scraping another prefix doesn't drop earlier finds.
const found = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')).filter((m) => !prefixes.some((p) => m.code.startsWith(p))) : [];
let next = 0;

async function worker() {
  while (next < codes.length) {
    const code = codes[next++];
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const m = await resolvePrecorCode(code);
        if (m) { found.push(m); console.log(`${m.code}\t${m.name}`); }
        break;
      } catch (err) {
        if (attempt === 3) console.error(`${code}\tfailed: ${err.message}`);
        else await new Promise((r) => setTimeout(r, 1000 * attempt));
      }
    }
  }
}

await Promise.all(Array.from({ length: CONCURRENCY }, worker));
found.sort((a, b) => a.code.localeCompare(b.code));
writeFileSync(OUT, JSON.stringify(found, null, 2) + '\n');
console.log(`\n${found.length} machines written to ${OUT.pathname}`);
