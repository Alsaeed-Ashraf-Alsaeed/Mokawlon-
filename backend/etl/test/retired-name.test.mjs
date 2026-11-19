// منصة مقاولون
// © 2026 مؤسسة فوز المدنية. جميع الحقوق محفوظة.
// المؤلف: السيد بدير
//
// The establishment's previous name never comes back. The owner, 19 Nov 2026:
// «the site and the app should replace [it] with the new name every where, the
// app should never have [it] but should have مؤسسة فوز المدنية». The
// registration certificate is docs/company/commercial-registration.pdf.
//
// EVERY TRACKED TEXT FILE, IN EVERY STACK, because the way the name returns is a
// new file copied from an old one: the three-line header travels with it. This
// suite is in the pre-push hook's fast subset, so a push that brings the name
// back is refused whichever lane makes it.
//
// ONE EXCEPTION: the migrations already applied. Each is byte-locked by sha256
// on every database that ran it, the shared server's included, so even a
// comment edit makes that database fail its own drift check
// (backend/db/README.md, «A COMMENT-only edit has a different deadline»). Their
// headers stay as applied. A migration numbered above FROZEN is new, unpushed
// work, and is held like any other file.
//
// The name is assembled from its words so this file does not hold it.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO } from '../src/phone-census.mjs';

const W = ['مؤسسة', 'ضحى', 'القمة', 'للمقاولات'];
const OLD = W.join(' ');
const NEW = 'مؤسسة فوز المدنية';
// The full name, and the shorter shapes fixtures were cut from it.
const RETIRED = new RegExp(`${W[1]}\\s+${W[2]}|${W[0]}\\s+${W[1]}`);

// The last migration on origin when the rename landed (19 Nov 2026).
const FROZEN = 489;
const frozen = (p) => {
  const m = /^backend\/db\/migrations\/(\d{4})_[^/]*\.sql$/.exec(p);
  return m !== null && Number(m[1]) <= FROZEN;
};

function scan() {
  const files = execFileSync('git', ['-C', REPO, 'ls-files', '-z'], { maxBuffer: 1 << 28 })
    .toString('utf8').split('\0').filter(Boolean);
  const hits = [], exempt = [];
  let read = 0;
  for (const f of files) {
    let text;
    try { text = readFileSync(join(REPO, f), 'utf8'); } catch { continue; }
    if (text.includes('\0')) continue;
    read++;
    if (!RETIRED.test(text)) continue;
    (frozen(f) ? exempt : hits).push(f);
  }
  return { hits, exempt, read };
}

describe('the establishment\'s previous name appears in no tracked file', () => {
  const { hits, exempt, read } = scan();

  test('no file outside the applied migrations names it', () => {
    assert.deepEqual(hits, [],
      `these files name the previous establishment; the name is now «${NEW}»:\n  `
      + hits.slice(0, 40).join('\n  ') + (hits.length > 40 ? `\n  … and ${hits.length - 40} more` : '')
      + '\n\n  Fix, from the repository root (a header copied from an old file is the usual cause):'
      + `\n  git grep -lz -F '${OLD}' -- . ':!backend/db/migrations' | xargs -0 perl -pi -e 's/${OLD}/${NEW}/g'`
      + '\n  An unpushed migration is fixed the same way; a PUSHED one is never edited.');
  });

  test('the scan reached the repository, and the pattern matches the real header', () => {
    // An empty `git ls-files`, or a pattern that stopped matching, would make
    // the test above pass on nothing. The applied migrations still carry the
    // header as it was written, so they are the positive control: the pattern
    // finds the name in its real form, byte for byte as it was stamped.
    assert.ok(read >= 1000, `only ${read} tracked text files were read`);
    assert.ok(exempt.length >= 200,
      `the pattern found the previous name in only ${exempt.length} applied migrations; `
      + 'it has stopped matching the header as written');
  });
});
