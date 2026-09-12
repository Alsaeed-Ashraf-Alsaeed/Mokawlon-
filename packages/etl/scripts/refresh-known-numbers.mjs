// Regenerates `fixtures/known-numbers.txt` from what is actually in tracked
// files. Run it when a fixture number is added or removed; the test that reads
// the list fails until you do, in both directions.
// THE SCAN, `REPO` AND `LIST` ARE ALL SHARED WITH THE CHECKER NOW, and all
// three were re-derived here before. What this writes is the baseline
// `known-numbers.test.mjs` compares against, so the two must walk the same file
// set and mean the same file by `LIST` — and the drift is silent in one
// direction. `numbersInTrackedFiles` carries the argument (`mokawlon-2f`).
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO, KNOWN_LIST as LIST, numbersInTrackedFiles } from '../src/phone-census.mjs';

const header = readFileSync(join(REPO, LIST), 'utf8').split('\n')
  .filter((l) => l.startsWith('#') || l === '').slice(0, -1).join('\n');

const found = numbersInTrackedFiles();
writeFileSync(join(REPO, LIST), `${header}\n${[...found.keys()].sort().join('\n')}\n`);
console.log(`${LIST}: ${found.size} numbers`);
