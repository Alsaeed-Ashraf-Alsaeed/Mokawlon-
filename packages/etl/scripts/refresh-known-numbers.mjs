// Regenerates `fixtures/known-numbers.txt` from what is actually in tracked
// files. Run it when a fixture number is added or removed; the test that reads
// the list fails until you do, in both directions.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { nationalsIn } from '../src/phone-identity.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const LIST = 'packages/etl/fixtures/known-numbers.txt';
const header = readFileSync(join(REPO, LIST), 'utf8').split('\n')
  .filter((l) => l.startsWith('#') || l === '').slice(0, -1).join('\n');

const files = execFileSync('git', ['ls-files'], { cwd: REPO, encoding: 'utf8' })
  .trim().split('\n').filter((f) => f && f !== LIST);
const found = new Set();
for (const f of files) {
  let t; try { t = readFileSync(join(REPO, f), 'utf8'); } catch { continue; }
  if (t.includes('\0')) continue;
  for (const line of t.split('\n')) for (const n of nationalsIn(line)) found.add(n);
}
writeFileSync(join(REPO, LIST), `${header}\n${[...found].sort().join('\n')}\n`);
console.log(`${LIST}: ${found.size} numbers`);
